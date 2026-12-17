import { sendPasswordResetEmail } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  normalizeTimestamps,
  OperationType,
  provisionAuthAccountViaSecondaryApp,
} from '../lib/firebase';
import { CustomHashMap } from '../dsa/HashMap';
import { CustomHashSet } from '../dsa/HashSet';
import {
  assignCoordinatorSchema,
  assignPositionSchema,
  createClubSchema,
  createPositionSchema,
  createUserSchema,
  csvStudentRowSchema,
  joinCodeSchema,
  joinRequestSchema,
  mediaUploadSchema,
  membershipActionSchema,
  safeIdSchema,
  updateClubSchema,
  updateUserSchema,
} from '../shared/validation';
import type {
  Club,
  ClubMembership,
  ClubPosition,
  ClubWorkspaceSummary,
  FacultyAssignment,
  PositionAssignment,
  UserProfile,
} from '../shared/types';
import {
  buildStudentSnapshot,
  checkJoinCodeRateLimit,
  clearJoinCodeFailures,
  createNotification,
  generateJoinCode,
  getClubOfficerMembership,
  hasClubPermission,
  inspectUserProfileFields,
  parseCsv,
  parsePageParams,
  recordJoinCodeFailure,
  ServiceError,
  toDirectoryProjection,
  writeAuditLog,
  type AuthenticatedActor,
} from './helpers';

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function handlePhase1PublicRoutes(
  method: string,
  segments: string[],
  params: URLSearchParams,
): Promise<unknown | null> {
  if (method === 'GET' && segments.length === 1 && segments[0] === 'health') {
    return {
      ok: true,
      service: 'ssp-client-sdk',
      mode: 'firebase-client-sdk',
      timestamp: new Date().toISOString(),
    };
  }

  if (method === 'GET' && segments[0] === 'public' && segments[1] === 'clubs') {
    if (segments.length === 3) {
      const clubIdCheck = safeIdSchema.safeParse(segments[2]);
      if (!clubIdCheck.success) throw new ServiceError('Invalid club ID', 400);
      let snap;
      try {
        snap = await getDoc(doc(db, 'clubs', clubIdCheck.data));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `clubs/${clubIdCheck.data}`);
      }
      if (!snap.exists()) throw new ServiceError('Club not found', 404);
      const club = normalizeTimestamps(snap.data() as Club);
      if (club.visibility !== 'public' || club.archived) {
        throw new ServiceError('Club not found', 404);
      }
      return { club };
    }

    let snap;
    try {
      snap = await getDocs(
        query(
          collection(db, 'clubs'),
          where('visibility', '==', 'public'),
          where('archived', '==', false),
          limit(200),
        ),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'clubs');
    }

    let items = snap.docs.map((d) => normalizeTimestamps(d.data() as Club));
    const search = (params.get('search') ?? '').trim().toLowerCase();
    const category = (params.get('category') ?? '').trim();
    const sort = params.get('sort') ?? 'name_asc';

    if (category && category !== 'all') {
      items = items.filter((c) => c.category === category);
    }
    if (search) {
      items = items.filter(
        (c) =>
          c.name.toLowerCase().includes(search) ||
          c.category.toLowerCase().includes(search) ||
          c.description.toLowerCase().includes(search),
      );
    }

    if (sort === 'members_desc') {
      items.sort((a, b) => b.memberCount - a.memberCount);
    } else if (sort === 'newest') {
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else {
      items.sort((a, b) => a.name.localeCompare(b.name));
    }

    const { page, pageSize } = parsePageParams(params);
    return {
      clubs: items.slice((page - 1) * pageSize, page * pageSize),
      total: items.length,
      page,
      pageSize,
    };
  }

  return null;
}

export async function handlePhase1Routes(
  actor: AuthenticatedActor,
  method: string,
  segments: string[],
  params: URLSearchParams,
  body: unknown,
): Promise<unknown | null> {
  // GET /api/me
  if (method === 'GET' && segments.length === 1 && segments[0] === 'me') {
    const [memberSnap, notifSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'memberships'),
          where('uid', '==', actor.uid),
          where('status', '==', 'approved'),
        ),
      ),
      getDocs(
        query(
          collection(db, 'notifications'),
          where('uid', '==', actor.uid),
          where('read', '==', false),
          limit(50),
        ),
      ),
    ]);

    const memberships = memberSnap.docs.map((d) => normalizeTimestamps(d.data() as ClubMembership));
    const officerMemberships = memberships.filter(
      (m) => Array.isArray(m.permissions) && m.permissions.length > 0 && m.positionId,
    );

    const workspaces: ClubWorkspaceSummary[] = [];
    if (officerMemberships.length > 0) {
      const clubMap = new CustomHashMap<Club>(Math.max(8, officerMemberships.length * 2));
      const clubSnaps = await Promise.all(
        officerMemberships.map((m) => getDoc(doc(db, 'clubs', m.clubId)).catch(() => null)),
      );
      for (const cSnap of clubSnaps) {
        if (cSnap && cSnap.exists()) {
          const c = normalizeTimestamps(cSnap.data() as Club);
          clubMap.set(c.id, c);
        }
      }
      for (const m of officerMemberships) {
        const club = clubMap.get(m.clubId);
        if (club && !club.archived) {
          workspaces.push({
            clubId: m.clubId,
            clubName: club.name,
            positionId: m.positionId!,
            positionTitle: m.positionTitle ?? 'Officer',
            permissions: m.permissions,
          });
        }
      }
    }

    return {
      profile: actor.profile,
      workspaces,
      unreadNotifications: notifSnap.size,
    };
  }

  // POST /api/media
  if (method === 'POST' && segments.length === 1 && segments[0] === 'media') {
    const parsed = mediaUploadSchema.safeParse(body);
    if (!parsed.success) {
      throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid media payload', 400);
    }
    const bytes = decodeBase64ToBytes(parsed.data.base64Data);
    if (bytes.byteLength === 0 || bytes.byteLength > 153600) {
      throw new ServiceError('Compressed WebP image must be under 150 KB.', 400);
    }
    if (
      bytes.byteLength < 12 ||
      String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'RIFF' ||
      String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) !== 'WEBP'
    ) {
      throw new ServiceError('File content must be a valid WebP image.', 400);
    }

    const ref = doc(collection(db, 'media'));
    try {
      await setDoc(ref, {
        id: ref.id,
        mimeType: 'image/webp',
        base64Data: parsed.data.base64Data,
        sizeBytes: bytes.byteLength,
        width: parsed.data.width,
        height: parsed.data.height,
        isPublic: parsed.data.isPublic,
        purpose: parsed.data.purpose,
        createdAt: serverTimestamp(),
        createdBy: actor.uid,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `media/${ref.id}`);
    }
    return { mediaId: ref.id, sizeBytes: bytes.byteLength };
  }

  // Notifications
  if (segments[0] === 'notifications') {
    if (method === 'GET' && segments.length === 1) {
      const snap = await getDocs(
        query(collection(db, 'notifications'), where('uid', '==', actor.uid), limit(50)),
      );
      const items = snap.docs
        .map((d) => normalizeTimestamps(d.data() as { createdAt: string }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { notifications: items };
    }
    if (method === 'POST' && segments.length === 2 && segments[1] === 'read-all') {
      const snap = await getDocs(
        query(
          collection(db, 'notifications'),
          where('uid', '==', actor.uid),
          where('read', '==', false),
          limit(100),
        ),
      );
      const batch = writeBatch(db);
      for (const docSnap of snap.docs) {
        batch.update(docSnap.ref, { read: true });
      }
      await batch.commit();
      return { marked: snap.size };
    }
    if (method === 'PATCH' && segments.length === 3 && segments[2] === 'read') {
      const idCheck = safeIdSchema.safeParse(segments[1]);
      if (!idCheck.success) throw new ServiceError('Invalid notification ID', 400);
      const ref = doc(db, 'notifications', idCheck.data);
      const snap = await getDoc(ref);
      if (!snap.exists() || (snap.data() as { uid: string }).uid !== actor.uid) {
        throw new ServiceError('Notification not found', 404);
      }
      await updateDoc(ref, { read: true });
      return { ok: true };
    }
  }

  // Users management (Admin only, secondary Firebase app provisioning)
  if (segments[0] === 'users') {
    if (actor.profile.role !== 'admin') {
      throw new ServiceError('Only the SSP Head (Admin) can manage accounts.', 403);
    }

    if (method === 'GET' && segments.length === 1) {
      const roleFilter = (params.get('role') ?? '').trim();
      const statusFilter = (params.get('status') ?? '').trim();
      const search = (params.get('search') ?? '').trim().toLowerCase();
      const sort = params.get('sort') ?? 'name_asc';
      const { page, pageSize } = parsePageParams(params);

      let snap;
      try {
        snap = await getDocs(query(collection(db, 'users'), limit(500)));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'users');
      }
      let users = snap.docs.map((d) => normalizeTimestamps(d.data() as UserProfile));

      if (roleFilter && roleFilter !== 'all') {
        users = users.filter((u) => u.role === roleFilter);
      }
      if (statusFilter === 'active') {
        users = users.filter((u) => !u.disabled);
      } else if (statusFilter === 'disabled') {
        users = users.filter((u) => u.disabled);
      }
      if (search) {
        users = users.filter(
          (u) =>
            u.name.toLowerCase().includes(search) ||
            u.email.toLowerCase().includes(search) ||
            (u.studentId ?? '').toLowerCase().includes(search) ||
            (u.department ?? '').toLowerCase().includes(search),
        );
      }

      if (sort === 'studentId_asc') {
        users.sort((a, b) => (a.studentId ?? '').localeCompare(b.studentId ?? ''));
      } else if (sort === 'newest') {
        users.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      } else {
        users.sort((a, b) => a.name.localeCompare(b.name));
      }

      return {
        users: users.slice((page - 1) * pageSize, page * pageSize),
        total: users.length,
        page,
        pageSize,
      };
    }

    if (method === 'POST' && segments.length === 1) {
      const parsed = createUserSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid user input', 400);
      }
      const data = parsed.data;
      if (data.role === 'student' && !data.studentId) {
        throw new ServiceError('Student ID is required for student accounts.', 400);
      }
      const emailLower = data.email.toLowerCase();
      const normalizedSid =
        data.role === 'student' && data.studentId ? data.studentId.trim().toUpperCase() : null;

      if (normalizedSid) {
        const existingSid = await getDocs(
          query(collection(db, 'users'), where('studentId', '==', normalizedSid), limit(1)),
        );
        if (!existingSid.empty) {
          throw new ServiceError(`Student ID ${normalizedSid} is already assigned.`, 409);
        }
      }

      const existingEmail = await getDocs(
        query(collection(db, 'users'), where('email', '==', emailLower), limit(1)),
      );
      if (!existingEmail.empty) {
        throw new ServiceError(`An account with email ${emailLower} already exists.`, 409);
      }

      const { uid, resetEmailSent } = await provisionAuthAccountViaSecondaryApp(
        emailLower,
        data.name,
      );

      const nowIso = new Date().toISOString();
      const profile: UserProfile = {
        uid,
        email: emailLower,
        name: data.name,
        role: data.role,
        studentId: normalizedSid,
        department: data.department || null,
        semester: data.role === 'student' ? (data.semester ?? null) : null,
        phone: data.phone || null,
        disabled: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: actor.uid,
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'users', uid), {
        ...profile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'directoryProfiles', uid), toDirectoryProjection(profile));
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
      }

      await writeAuditLog(actor.uid, 'create_user', 'user', uid, {
        role: data.role,
        email: profile.email,
        provisioningMethod: 'secondary_firebase_app',
      });

      return {
        user: profile,
        resetLink: null,
        resetEmailSent,
      };
    }

    if (method === 'POST' && segments.length === 2 && segments[1] === 'import-csv') {
      const payload = body as
        | {
            csvText?: string;
            rows?: Array<{
              rowNumber?: number;
              studentId?: string;
              name?: string;
              email?: string;
              department?: string;
              semester?: number | string | null;
              password?: string;
              phone?: string;
            }>;
          }
        | undefined;

      type NormalizedInputRow = {
        rowNumber: number;
        email: string;
        name: string;
        studentId: string;
        department: string;
        semester: number | null;
        password?: string;
        phone: string;
      };

      const inputRows: NormalizedInputRow[] = [];
      if (Array.isArray(payload?.rows) && payload.rows.length > 0) {
        if (payload.rows.length > 50) {
          throw new ServiceError('Maximum 50 rows allowed per batch request.', 400);
        }
        payload.rows.forEach((r, idx) => {
          const semNum =
            r.semester !== undefined && r.semester !== null && String(r.semester).trim() !== ''
              ? Number(r.semester)
              : null;
          inputRows.push({
            rowNumber: r.rowNumber ?? idx + 2,
            email: (r.email ?? '').trim(),
            name: (r.name ?? '').replace(/\s+/g, ' ').trim(),
            studentId: (r.studentId ?? '').replace(/\s+/g, '').trim(),
            department: (r.department ?? '').replace(/\s+/g, ' ').trim(),
            semester: semNum !== null && Number.isFinite(semNum) ? semNum : null,
            password: r.password?.trim() || undefined,
            phone: (r.phone ?? '').trim(),
          });
        });
      } else if (payload?.csvText && typeof payload.csvText === 'string') {
        const rawRows = parseCsv(payload.csvText);
        if (rawRows.length === 0) {
          throw new ServiceError('CSV contains no data rows.', 400);
        }
        if (rawRows.length > 200) {
          throw new ServiceError('Import limit is 200 students per CSV upload.', 400);
        }
        rawRows.forEach((raw, idx) => {
          const semStr = (raw.semester ?? '').trim();
          const semNum = semStr ? Number(semStr) : null;
          inputRows.push({
            rowNumber: idx + 2,
            email: (raw.email ?? '').trim(),
            name: (raw.name ?? '').replace(/\s+/g, ' ').trim(),
            studentId: (raw.studentId ?? raw.studentid ?? raw.student_id ?? raw['student id'] ?? '')
              .replace(/\s+/g, '')
              .trim(),
            department: (raw.department ?? '').replace(/\s+/g, ' ').trim(),
            semester: semNum !== null && Number.isFinite(semNum) ? semNum : null,
            password: raw.password?.trim() || undefined,
            phone: (raw.phone ?? '').trim(),
          });
        });
      } else {
        throw new ServiceError('csvText or rows is required', 400);
      }

      const seenEmails = new CustomHashSet(Math.max(16, inputRows.length * 2));
      const seenStudentIds = new CustomHashSet(Math.max(16, inputRows.length * 2));

      const created: Array<{ row: number; uid: string; email: string; studentId: string; resetEmailSent: boolean }> = [];
      const repaired: Array<{ row: number; uid: string; email: string; studentId: string; reason: string }> = [];
      const skippedDuplicates: Array<{ row: number; email?: string; studentId?: string; reason: string }> = [];
      const errors: Array<{ row: number; email?: string; studentId?: string; reason: string }> = [];

      for (const item of inputRows) {
        const parsedRow = csvStudentRowSchema.safeParse({
          email: item.email,
          name: item.name,
          studentId: item.studentId,
          department: item.department,
          semester: item.semester,
          password: item.password,
          phone: item.phone,
        });

        if (!parsedRow.success) {
          errors.push({
            row: item.rowNumber,
            email: item.email,
            studentId: item.studentId,
            reason: parsedRow.error.issues[0]?.message ?? 'Invalid row fields',
          });
          continue;
        }

        const rowData = parsedRow.data;
        const emailLower = rowData.email.toLowerCase();
        const studentIdNorm = rowData.studentId.toUpperCase();

        if (!seenEmails.add(emailLower)) {
          skippedDuplicates.push({
            row: item.rowNumber,
            email: emailLower,
            studentId: studentIdNorm,
            reason: `Duplicate email in batch: ${emailLower}`,
          });
          continue;
        }
        if (!seenStudentIds.add(studentIdNorm)) {
          skippedDuplicates.push({
            row: item.rowNumber,
            email: emailLower,
            studentId: studentIdNorm,
            reason: `Duplicate Student ID in batch: ${studentIdNorm}`,
          });
          continue;
        }

        const [existingEmail, existingSid] = await Promise.all([
          getDocs(query(collection(db, 'users'), where('email', '==', emailLower), limit(1))),
          getDocs(query(collection(db, 'users'), where('studentId', '==', studentIdNorm), limit(1))),
        ]);

        if (!existingEmail.empty) {
          const existingDoc = existingEmail.docs[0];
          const existingRaw = existingDoc.data() as Record<string, unknown>;
          const missingFields = inspectUserProfileFields(existingRaw, existingDoc.id);
          if (missingFields.length > 0) {
            const nowIso = new Date().toISOString();
            const repairedProfile: UserProfile = {
              uid: existingDoc.id,
              email: emailLower,
              name: rowData.name,
              role: 'student',
              studentId: studentIdNorm,
              department: rowData.department || null,
              semester: rowData.semester ?? null,
              phone: rowData.phone || null,
              disabled: false,
              createdAt: nowIso,
              updatedAt: nowIso,
              createdBy: actor.uid,
            };
            const batch = writeBatch(db);
            batch.set(doc(db, 'users', existingDoc.id), {
              ...repairedProfile,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            batch.set(doc(db, 'directoryProfiles', existingDoc.id), toDirectoryProjection(repairedProfile));
            await batch.commit();
            repaired.push({
              row: item.rowNumber,
              uid: existingDoc.id,
              email: emailLower,
              studentId: studentIdNorm,
              reason: `Repaired incomplete Firestore profile (${missingFields.join(', ')})`,
            });
          } else {
            skippedDuplicates.push({
              row: item.rowNumber,
              email: emailLower,
              studentId: studentIdNorm,
              reason: `Already exists in SSP (${emailLower})`,
            });
          }
          continue;
        }

        if (!existingSid.empty) {
          skippedDuplicates.push({
            row: item.rowNumber,
            email: emailLower,
            studentId: studentIdNorm,
            reason: `Student ID already assigned (${studentIdNorm})`,
          });
          continue;
        }

        try {
          const { uid, resetEmailSent, alreadyExistedInAuth } =
            await provisionAuthAccountViaSecondaryApp(
              emailLower,
              rowData.name,
              rowData.password,
            );
          const nowIso = new Date().toISOString();
          const profile: UserProfile = {
            uid,
            email: emailLower,
            name: rowData.name,
            role: 'student',
            studentId: studentIdNorm,
            department: rowData.department || null,
            semester: rowData.semester ?? null,
            phone: rowData.phone || null,
            disabled: false,
            createdAt: nowIso,
            updatedAt: nowIso,
            createdBy: actor.uid,
          };
          const batch = writeBatch(db);
          batch.set(doc(db, 'users', uid), {
            ...profile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'directoryProfiles', uid), toDirectoryProjection(profile));
          await batch.commit();

          if (alreadyExistedInAuth) {
            repaired.push({
              row: item.rowNumber,
              uid,
              email: emailLower,
              studentId: studentIdNorm,
              reason: 'Auth user existed without Firestore profile; profile created',
            });
          } else {
            created.push({
              row: item.rowNumber,
              uid,
              email: emailLower,
              studentId: studentIdNorm,
              resetEmailSent,
            });
          }
        } catch (err) {
          errors.push({
            row: item.rowNumber,
            email: emailLower,
            studentId: studentIdNorm,
            reason: err instanceof Error ? err.message : 'Failed to create user',
          });
        }
      }

      await writeAuditLog(actor.uid, 'import_students_csv', 'users', 'batch', {
        totalRows: inputRows.length,
        createdCount: created.length,
        repairedCount: repaired.length,
        duplicateCount: skippedDuplicates.length,
        errorCount: errors.length,
      });

      return {
        createdCount: created.length,
        repairedCount: repaired.length,
        duplicateCount: skippedDuplicates.length,
        errorCount: errors.length,
        created,
        repaired,
        skippedDuplicates,
        errors,
      };
    }

    if (method === 'PATCH' && segments.length === 2) {
      const uidCheck = safeIdSchema.safeParse(segments[1]);
      if (!uidCheck.success) throw new ServiceError('Invalid user ID', 400);
      const parsed = updateUserSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid update payload', 400);
      }
      const targetUid = uidCheck.data;
      if (targetUid === actor.uid && parsed.data.disabled === true) {
        throw new ServiceError('You cannot disable your own admin account.', 400);
      }

      const userRef = doc(db, 'users', targetUid);
      const snap = await getDoc(userRef);
      if (!snap.exists()) throw new ServiceError('User not found', 404);
      const current = normalizeTimestamps(snap.data() as UserProfile);

      const updates: Record<string, unknown> = {};
      if (parsed.data.name !== undefined) updates.name = parsed.data.name;
      if (parsed.data.department !== undefined) updates.department = parsed.data.department;
      if (parsed.data.semester !== undefined) updates.semester = parsed.data.semester;
      if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone;
      if (parsed.data.disabled !== undefined) updates.disabled = parsed.data.disabled;

      const merged: UserProfile = {
        ...current,
        ...updates,
        updatedAt: new Date().toISOString(),
      } as UserProfile;

      const batch = writeBatch(db);
      batch.update(userRef, {
        ...updates,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'directoryProfiles', targetUid), toDirectoryProjection(merged));
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
      }

      await writeAuditLog(actor.uid, 'update_user', 'user', targetUid, updates);
      return { user: merged };
    }

    if (method === 'POST' && segments.length === 3 && segments[2] === 'reset-password') {
      const uidCheck = safeIdSchema.safeParse(segments[1]);
      if (!uidCheck.success) throw new ServiceError('Invalid user ID', 400);
      const snap = await getDoc(doc(db, 'users', uidCheck.data));
      if (!snap.exists()) throw new ServiceError('User not found', 404);
      const user = normalizeTimestamps(snap.data() as UserProfile);
      await sendPasswordResetEmail(auth, user.email);
      await writeAuditLog(actor.uid, 'send_password_reset_email', 'user', user.uid, {
        email: user.email,
      });
      return {
        email: user.email,
        emailSent: true,
        resetLink: null,
        message: `Password reset email dispatched to ${user.email} via Firebase Authentication.`,
      };
    }
  }

  // Clubs, join codes, coordinators, memberships, positions
  if (segments[0] === 'clubs') {
    if (method === 'POST' && segments.length === 2 && segments[1] === 'lookup-by-code') {
      const rate = checkJoinCodeRateLimit(actor.uid);
      if (!rate.allowed) {
        throw new ServiceError(
          `Too many invalid join code attempts. Try again in ${rate.retryAfterSeconds}s.`,
          429,
        );
      }

      const parsedCode = joinCodeSchema.safeParse((body as { joinCode?: string })?.joinCode);
      if (!parsedCode.success) {
        recordJoinCodeFailure(actor.uid);
        throw new ServiceError(parsedCode.error.issues[0]?.message ?? 'Invalid join code format', 400);
      }

      let lookupSnap;
      try {
        lookupSnap = await getDoc(doc(db, 'joinCodeLookup', parsedCode.data));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `joinCodeLookup/${parsedCode.data}`);
      }
      if (!lookupSnap.exists()) {
        recordJoinCodeFailure(actor.uid);
        throw new ServiceError('Join code is invalid or has been revoked.', 404);
      }
      const lookup = lookupSnap.data() as { clubId: string; active: boolean };
      if (!lookup.active) {
        recordJoinCodeFailure(actor.uid);
        throw new ServiceError('Join code is invalid or has been revoked.', 404);
      }

      const clubSnap = await getDoc(doc(db, 'clubs', lookup.clubId));
      if (!clubSnap.exists()) throw new ServiceError('Club not found.', 404);
      const club = normalizeTimestamps(clubSnap.data() as Club);
      if (club.archived) {
        throw new ServiceError('This club is currently archived and not accepting requests.', 400);
      }

      clearJoinCodeFailures(actor.uid);
      const existingMembership = await getDoc(doc(db, 'memberships', `${club.id}_${actor.uid}`));

      return {
        club: {
          id: club.id,
          name: club.name,
          category: club.category,
          description: club.description,
          rules: club.rules,
          capacity: club.capacity,
          memberCount: club.memberCount,
          visibility: club.visibility,
          facultyCoordinatorName: club.facultyCoordinatorName ?? null,
        },
        existingMembership: existingMembership.exists()
          ? normalizeTimestamps(existingMembership.data())
          : null,
      };
    }

    if (method === 'GET' && segments.length === 1) {
      const search = (params.get('search') ?? '').trim().toLowerCase();
      const category = (params.get('category') ?? '').trim();
      const includeArchived = params.get('includeArchived') === 'true';
      const { page, pageSize } = parsePageParams(params);

      let clubs: Club[] = [];
      if (actor.profile.role === 'admin') {
        const snap = await getDocs(query(collection(db, 'clubs'), limit(200)));
        clubs = snap.docs.map((d) => normalizeTimestamps(d.data() as Club));
      } else if (actor.profile.role === 'teacher') {
        const snap = await getDocs(
          query(
            collection(db, 'clubs'),
            where('facultyCoordinatorUid', '==', actor.uid),
            limit(100),
          ),
        );
        clubs = snap.docs.map((d) => normalizeTimestamps(d.data() as Club));
      } else {
        const clubsSnap = await getDocs(
          query(collection(db, 'clubs'), where('archived', '==', false), limit(200)),
        );
        clubs = clubsSnap.docs.map((d) => normalizeTimestamps(d.data() as Club));
      }

      if (!includeArchived) {
        clubs = clubs.filter((c) => !c.archived);
      }
      if (category && category !== 'all') {
        clubs = clubs.filter((c) => c.category === category);
      }
      if (search) {
        clubs = clubs.filter(
          (c) =>
            c.name.toLowerCase().includes(search) ||
            c.category.toLowerCase().includes(search) ||
            c.description.toLowerCase().includes(search),
        );
      }
      clubs.sort((a, b) => a.name.localeCompare(b.name));

      return {
        clubs: clubs.slice((page - 1) * pageSize, page * pageSize),
        total: clubs.length,
        page,
        pageSize,
      };
    }

    if (method === 'POST' && segments.length === 1) {
      if (actor.profile.role !== 'admin') {
        throw new ServiceError('Only Admin can create clubs.', 403);
      }
      const parsed = createClubSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid club input', 400);
      }
      const data = parsed.data;

      let coordinator: UserProfile | null = null;
      if (data.facultyCoordinatorUid) {
        const coordSnap = await getDoc(doc(db, 'users', data.facultyCoordinatorUid));
        if (!coordSnap.exists() || (coordSnap.data() as UserProfile).role !== 'teacher') {
          throw new ServiceError('Selected faculty coordinator must be a teacher account.', 400);
        }
        coordinator = normalizeTimestamps(coordSnap.data() as UserProfile);
      }

      let president: UserProfile | null = null;
      if (data.presidentUid) {
        const presSnap = await getDoc(doc(db, 'users', data.presidentUid));
        if (!presSnap.exists() || (presSnap.data() as UserProfile).role !== 'student') {
          throw new ServiceError('Selected club president must be a student account.', 400);
        }
        president = normalizeTimestamps(presSnap.data() as UserProfile);
      }

      const clubRef = doc(collection(db, 'clubs'));
      const nowIso = new Date().toISOString();
      const joinCode = generateJoinCode();

      const club: Club = {
        id: clubRef.id,
        name: data.name,
        category: data.category,
        description: data.description,
        rules: data.rules ?? '',
        contactEmail: data.contactEmail,
        visibility: data.visibility,
        capacity: data.capacity,
        memberCount: president ? 1 : 0,
        logoMediaId: data.logoMediaId ?? null,
        coverMediaId: data.coverMediaId ?? null,
        facultyCoordinatorUid: coordinator?.uid ?? null,
        facultyCoordinatorName: coordinator?.name ?? null,
        presidentUid: president?.uid ?? null,
        presidentName: president?.name ?? null,
        archived: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: actor.uid,
      };

      const batch = writeBatch(db);
      batch.set(clubRef, {
        ...club,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'clubSecrets', clubRef.id), {
        clubId: clubRef.id,
        joinCode,
        revoked: false,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'joinCodeLookup', joinCode), {
        joinCode,
        clubId: clubRef.id,
        active: true,
        updatedAt: serverTimestamp(),
      });

      if (coordinator) {
        const faRef = doc(collection(db, 'facultyAssignments'));
        const fa: FacultyAssignment = {
          id: faRef.id,
          clubId: clubRef.id,
          uid: coordinator.uid,
          coordinatorName: coordinator.name,
          coordinatorEmail: coordinator.email,
          active: true,
          assignedBy: actor.uid,
          startedAt: nowIso,
          endedAt: null,
        };
        batch.set(faRef, {
          ...fa,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (president) {
        const posRef = doc(collection(db, 'positions'));
        const pos: ClubPosition = {
          id: posRef.id,
          clubId: clubRef.id,
          title: 'President',
          permissions: [
            'manage_members',
            'manage_events',
            'take_attendance',
            'post_announcements',
            'view_reports',
          ],
          active: true,
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: actor.uid,
        };
        batch.set(posRef, {
          ...pos,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const membershipId = `${clubRef.id}_${president.uid}`;
        const membership: ClubMembership = {
          id: membershipId,
          clubId: clubRef.id,
          clubName: club.name,
          uid: president.uid,
          status: 'approved',
          joinNote: 'Assigned as founding President',
          reviewNote: 'Assigned by Admin',
          positionId: posRef.id,
          positionTitle: pos.title,
          permissions: pos.permissions,
          joinedAt: nowIso,
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: actor.uid,
          student: buildStudentSnapshot(president),
        };
        batch.set(doc(db, 'memberships', membershipId), {
          ...membership,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const assignRef = doc(collection(db, 'positionAssignments'));
        const assign: PositionAssignment = {
          id: assignRef.id,
          clubId: clubRef.id,
          uid: president.uid,
          memberName: president.name,
          positionId: posRef.id,
          positionTitle: pos.title,
          permissions: pos.permissions,
          active: true,
          assignedBy: actor.uid,
          startedAt: nowIso,
          endedAt: null,
        };
        batch.set(assignRef, {
          ...assign,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `clubs/${clubRef.id}`);
      }

      if (coordinator) {
        await createNotification(
          actor.uid,
          coordinator.uid,
          'Assigned as Faculty Coordinator',
          `You were assigned as Faculty Coordinator for ${club.name}.`,
          `/portal/clubs/${club.id}`,
        );
      }
      if (president) {
        await createNotification(
          actor.uid,
          president.uid,
          'Appointed Club President',
          `You were appointed President of ${club.name}. Your Club Workspace is now active.`,
          `/portal/clubs/${club.id}`,
        );
      }
      await writeAuditLog(actor.uid, 'create_club', 'club', club.id, { name: club.name });

      return { club, joinCode };
    }

    // /api/clubs/:clubId/...
    const clubIdCheck = safeIdSchema.safeParse(segments[1]);
    if (!clubIdCheck.success) throw new ServiceError('Invalid club ID', 400);
    const clubId = clubIdCheck.data;
    const clubRef = doc(db, 'clubs', clubId);
    let clubSnap;
    try {
      clubSnap = await getDoc(clubRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `clubs/${clubId}`);
    }
    if (!clubSnap.exists()) throw new ServiceError('Club not found', 404);
    const club = normalizeTimestamps(clubSnap.data() as Club);

    const isClubCoordinator =
      actor.profile.role === 'teacher' && club.facultyCoordinatorUid === actor.uid;
    const officerMembership =
      actor.profile.role === 'student' ? await getClubOfficerMembership(clubId, actor.uid) : null;

    if (method === 'GET' && segments.length === 2) {
      if (actor.profile.role === 'teacher' && !isClubCoordinator) {
        throw new ServiceError('Teachers can only access assigned clubs.', 403);
      }
      const myMembershipSnap = await getDoc(doc(db, 'memberships', `${clubId}_${actor.uid}`));
      return {
        club,
        myMembership: myMembershipSnap.exists()
          ? normalizeTimestamps(myMembershipSnap.data())
          : null,
      };
    }

    if (method === 'PATCH' && segments.length === 2) {
      if (actor.profile.role !== 'admin') {
        throw new ServiceError('Only Admin can edit or archive clubs.', 403);
      }
      const parsed = updateClubSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid club update', 400);
      }
      const cleanUpdates: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(parsed.data)) {
        if (v !== undefined) cleanUpdates[k] = v;
      }
      await updateDoc(clubRef, {
        ...cleanUpdates,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(
        actor.uid,
        parsed.data.archived ? 'archive_club' : 'update_club',
        'club',
        clubId,
        cleanUpdates,
      );
      return { club: { ...club, ...cleanUpdates, updatedAt: new Date().toISOString() } };
    }

    if (method === 'POST' && segments.length === 3 && segments[2] === 'coordinator') {
      if (actor.profile.role !== 'admin') {
        throw new ServiceError('Only Admin can assign or replace faculty coordinators.', 403);
      }
      const parsed = assignCoordinatorSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError('Valid facultyCoordinatorUid is required.', 400);
      }
      const newCoordSnap = await getDoc(doc(db, 'users', parsed.data.facultyCoordinatorUid));
      if (!newCoordSnap.exists() || (newCoordSnap.data() as UserProfile).role !== 'teacher') {
        throw new ServiceError('Selected coordinator must be an active teacher account.', 400);
      }
      const newCoord = normalizeTimestamps(newCoordSnap.data() as UserProfile);
      if (newCoord.disabled) {
        throw new ServiceError('Cannot assign a disabled teacher account.', 400);
      }

      const previousUid = club.facultyCoordinatorUid;
      if (previousUid === newCoord.uid) {
        throw new ServiceError('This teacher is already the faculty coordinator.', 400);
      }

      const nowIso = new Date().toISOString();
      const activeAssignments = await getDocs(
        query(
          collection(db, 'facultyAssignments'),
          where('clubId', '==', clubId),
          where('active', '==', true),
        ),
      );

      const batch = writeBatch(db);
      for (const oldDoc of activeAssignments.docs) {
        batch.update(oldDoc.ref, { active: false, endedAt: nowIso, updatedAt: serverTimestamp() });
      }

      const newFaRef = doc(collection(db, 'facultyAssignments'));
      batch.set(newFaRef, {
        id: newFaRef.id,
        clubId,
        uid: newCoord.uid,
        coordinatorName: newCoord.name,
        coordinatorEmail: newCoord.email,
        active: true,
        assignedBy: actor.uid,
        startedAt: nowIso,
        endedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(clubRef, {
        facultyCoordinatorUid: newCoord.uid,
        facultyCoordinatorName: newCoord.name,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      if (previousUid) {
        await createNotification(
          actor.uid,
          previousUid,
          'Faculty Coordinator Updated',
          `Your coordinator assignment for ${club.name} was transferred to ${newCoord.name}. Historical records remain preserved.`,
          '/portal/clubs',
        );
      }
      await createNotification(
        actor.uid,
        newCoord.uid,
        'Assigned as Faculty Coordinator',
        `You have been assigned as Faculty Coordinator for ${club.name}.`,
        `/portal/clubs/${clubId}`,
      );
      await writeAuditLog(actor.uid, 'replace_faculty_coordinator', 'club', clubId, {
        previousUid: previousUid ?? null,
        newUid: newCoord.uid,
      });

      return {
        club: {
          ...club,
          facultyCoordinatorUid: newCoord.uid,
          facultyCoordinatorName: newCoord.name,
          updatedAt: nowIso,
        },
      };
    }

    if (segments[2] === 'secret') {
      const canViewSecret =
        actor.profile.role === 'admin' ||
        isClubCoordinator ||
        hasClubPermission(officerMembership, 'manage_members');

      if (method === 'GET' && segments.length === 3) {
        if (!canViewSecret) {
          throw new ServiceError('Not authorized to view club join code.', 403);
        }
        const secretSnap = await getDoc(doc(db, 'clubSecrets', clubId));
        return { secret: secretSnap.exists() ? normalizeTimestamps(secretSnap.data()) : null };
      }

      if (actor.profile.role !== 'admin') {
        throw new ServiceError('Only Admin can regenerate or revoke join codes.', 403);
      }

      if (method === 'POST' && segments.length === 4 && segments[3] === 'regenerate') {
        const oldSecretSnap = await getDoc(doc(db, 'clubSecrets', clubId));
        const oldCode = oldSecretSnap.exists()
          ? (oldSecretSnap.data() as { joinCode?: string }).joinCode
          : undefined;
        const joinCode = generateJoinCode();
        const nowIso = new Date().toISOString();
        const batch = writeBatch(db);
        if (oldCode && oldCode !== joinCode) {
          batch.delete(doc(db, 'joinCodeLookup', oldCode));
        }
        batch.set(doc(db, 'clubSecrets', clubId), {
          clubId,
          joinCode,
          revoked: false,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'joinCodeLookup', joinCode), {
          joinCode,
          clubId,
          active: true,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        await writeAuditLog(actor.uid, 'regenerate_join_code', 'club', clubId);
        return { secret: { clubId, joinCode, revoked: false, updatedAt: nowIso } };
      }

      if (method === 'POST' && segments.length === 4 && segments[3] === 'revoke') {
        const oldSecretSnap = await getDoc(doc(db, 'clubSecrets', clubId));
        if (!oldSecretSnap.exists()) throw new ServiceError('Club join code not found.', 404);
        const existingSecret = normalizeTimestamps(
          oldSecretSnap.data() as { clubId: string; joinCode: string; revoked: boolean },
        );
        const nowIso = new Date().toISOString();
        const batch = writeBatch(db);
        batch.update(doc(db, 'clubSecrets', clubId), {
          revoked: true,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'joinCodeLookup', existingSecret.joinCode), {
          joinCode: existingSecret.joinCode,
          clubId,
          active: false,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        await writeAuditLog(actor.uid, 'revoke_join_code', 'club', clubId);
        return { secret: { ...existingSecret, revoked: true, updatedAt: nowIso } };
      }
    }

    if (method === 'POST' && segments.length === 3 && segments[2] === 'join-requests') {
      if (actor.profile.role !== 'student') {
        throw new ServiceError('Only student accounts can submit club join requests.', 403);
      }
      if (club.archived) {
        throw new ServiceError('Cannot join an archived club.', 400);
      }

      const rate = checkJoinCodeRateLimit(actor.uid);
      if (!rate.allowed) {
        throw new ServiceError(
          `Too many failed join code attempts. Try again in ${rate.retryAfterSeconds}s.`,
          429,
        );
      }

      const parsed = joinRequestSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid join request', 400);
      }

      const lookupSnap = await getDoc(doc(db, 'joinCodeLookup', parsed.data.joinCode));
      if (!lookupSnap.exists()) {
        recordJoinCodeFailure(actor.uid);
        throw new ServiceError('Join code does not match or has been revoked.', 400);
      }
      const lookup = lookupSnap.data() as { clubId: string; active: boolean };
      if (!lookup.active || lookup.clubId !== clubId) {
        recordJoinCodeFailure(actor.uid);
        throw new ServiceError('Join code does not match or has been revoked.', 400);
      }

      clearJoinCodeFailures(actor.uid);
      const membershipId = `${clubId}_${actor.uid}`;
      const membershipRef = doc(db, 'memberships', membershipId);
      const nowIso = new Date().toISOString();
      const studentSnap = buildStudentSnapshot(actor.profile);

      const createdMembership = await runTransaction(db, async (tx) => {
        const existingSnap = await tx.get(membershipRef);
        if (existingSnap.exists()) {
          const existing = normalizeTimestamps(existingSnap.data() as ClubMembership);
          if (existing.status === 'approved') {
            throw new ServiceError('You are already an approved member of this club.', 409);
          }
          if (existing.status === 'pending') {
            throw new ServiceError('You already have a pending join request for this club.', 409);
          }
          if (existing.status === 'suspended') {
            throw new ServiceError('Suspended members cannot re-apply.', 403);
          }
          tx.update(membershipRef, {
            status: 'pending',
            joinNote: parsed.data.joinNote || null,
            reviewNote: null,
            joinCode: parsed.data.joinCode,
            student: studentSnap,
            updatedAt: serverTimestamp(),
          });
          return {
            ...existing,
            status: 'pending' as const,
            joinNote: parsed.data.joinNote || null,
            reviewNote: null,
            student: studentSnap,
            updatedAt: nowIso,
          };
        }

        const fresh: ClubMembership = {
          id: membershipId,
          clubId,
          clubName: club.name,
          uid: actor.uid,
          status: 'pending',
          joinNote: parsed.data.joinNote || null,
          reviewNote: null,
          positionId: null,
          positionTitle: null,
          permissions: [],
          joinedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: actor.uid,
          student: studentSnap,
        };
        tx.set(membershipRef, {
          ...fresh,
          joinCode: parsed.data.joinCode,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return fresh;
      });

      if (club.facultyCoordinatorUid) {
        await createNotification(
          actor.uid,
          club.facultyCoordinatorUid,
          'New Club Join Request',
          `${actor.profile.name} requested to join ${club.name}.`,
          `/portal/clubs/${clubId}`,
        );
      }

      return { membership: createdMembership };
    }

    if (method === 'POST' && segments.length === 3 && segments[2] === 'withdraw') {
      const membershipRef = doc(db, 'memberships', `${clubId}_${actor.uid}`);
      const snap = await getDoc(membershipRef);
      if (!snap.exists()) throw new ServiceError('Membership request not found.', 404);
      const m = normalizeTimestamps(snap.data() as ClubMembership);
      if (m.status !== 'pending' && m.status !== 'info_requested') {
        throw new ServiceError('Only pending or info-requested applications can be withdrawn.', 400);
      }
      await updateDoc(membershipRef, {
        status: 'withdrawn',
        updatedAt: serverTimestamp(),
      });
      return { status: 'withdrawn' };
    }

    if (segments[2] === 'memberships') {
      const canReadMembers =
        actor.profile.role === 'admin' ||
        isClubCoordinator ||
        hasClubPermission(officerMembership, 'manage_members') ||
        hasClubPermission(officerMembership, 'view_reports');

      const canManageMembers =
        actor.profile.role === 'admin' ||
        isClubCoordinator ||
        hasClubPermission(officerMembership, 'manage_members');

      if (method === 'GET' && segments.length === 3) {
        if (!canReadMembers) {
          throw new ServiceError('Not authorized to view club memberships.', 403);
        }
        const statusFilter = (params.get('status') ?? '').trim();
        const search = (params.get('search') ?? '').trim().toLowerCase();
        const { page, pageSize } = parsePageParams(params);

        const memSnap = await getDocs(
          query(collection(db, 'memberships'), where('clubId', '==', clubId), limit(300)),
        );
        let memberships = memSnap.docs.map((d) => normalizeTimestamps(d.data() as ClubMembership));

        // Enrich missing snapshots for Admin/Teacher via CustomHashMap over directoryProfiles
        if (actor.profile.role === 'admin' || actor.profile.role === 'teacher') {
          const missingUids = Array.from(
            new Set(memberships.filter((m) => !m.student).map((m) => m.uid)),
          );
          if (missingUids.length > 0) {
            const userMap = new CustomHashMap<UserProfile>(Math.max(16, missingUids.length * 2));
            for (let i = 0; i < missingUids.length; i += 25) {
              const snaps = await Promise.all(
                missingUids.slice(i, i + 25).map((uid) => getDoc(doc(db, 'directoryProfiles', uid)).catch(() => null)),
              );
              for (const s of snaps) {
                if (s && s.exists()) {
                  const u = normalizeTimestamps(s.data() as UserProfile);
                  userMap.set(u.uid, u);
                }
              }
            }
            memberships = memberships.map((m) => {
              if (m.student) return m;
              const u = userMap.get(m.uid);
              return u ? { ...m, student: buildStudentSnapshot(u) } : m;
            });
          }
        }

        if (statusFilter && statusFilter !== 'all') {
          memberships = memberships.filter((m) => m.status === statusFilter);
        }
        if (search) {
          memberships = memberships.filter(
            (m) =>
              (m.student?.name ?? '').toLowerCase().includes(search) ||
              (m.student?.email ?? '').toLowerCase().includes(search) ||
              (m.student?.studentId ?? '').toLowerCase().includes(search),
          );
        }

        memberships.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        return {
          memberships: memberships.slice((page - 1) * pageSize, page * pageSize),
          total: memberships.length,
          page,
          pageSize,
        };
      }

      if (method === 'PATCH' && segments.length === 4) {
        if (!canManageMembers) {
          throw new ServiceError('Not authorized to manage club memberships.', 403);
        }
        const targetUidCheck = safeIdSchema.safeParse(segments[3]);
        if (!targetUidCheck.success) throw new ServiceError('Invalid target student UID.', 400);
        const targetUid = targetUidCheck.data;
        if (targetUid === actor.uid) {
          throw new ServiceError('You cannot approve or modify your own membership.', 403);
        }

        const parsed = membershipActionSchema.safeParse(body);
        if (!parsed.success) {
          throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid membership status', 400);
        }

        const membershipRef = doc(db, 'memberships', `${clubId}_${targetUid}`);
        const nowIso = new Date().toISOString();
        const updatedMembership = await runTransaction(db, async (tx) => {
          const [mSnap, cSnap] = await Promise.all([tx.get(membershipRef), tx.get(clubRef)]);
          if (!mSnap.exists() || !cSnap.exists()) {
            throw new ServiceError('Membership record not found.', 404);
          }
          const current = normalizeTimestamps(mSnap.data() as ClubMembership);
          const currentClub = normalizeTimestamps(cSnap.data() as Club);
          const nextStatus = parsed.data.status;
          const wasApproved = current.status === 'approved';
          const willBeApproved = nextStatus === 'approved';

          let nextMemberCount = currentClub.memberCount;
          if (!wasApproved && willBeApproved) {
            if (currentClub.memberCount >= currentClub.capacity) {
              throw new ServiceError('Club has reached maximum member capacity.', 409);
            }
            nextMemberCount += 1;
          } else if (wasApproved && !willBeApproved) {
            nextMemberCount = Math.max(0, nextMemberCount - 1);
          }

          tx.update(membershipRef, {
            status: nextStatus,
            reviewNote: parsed.data.reviewNote || null,
            joinedAt: willBeApproved ? (current.joinedAt ?? nowIso) : current.joinedAt ?? null,
            permissions: willBeApproved ? current.permissions : [],
            positionId: willBeApproved ? current.positionId ?? null : null,
            positionTitle: willBeApproved ? current.positionTitle ?? null : null,
            updatedAt: serverTimestamp(),
          });
          tx.update(clubRef, {
            memberCount: nextMemberCount,
            updatedAt: serverTimestamp(),
          });

          return {
            ...current,
            status: nextStatus,
            reviewNote: parsed.data.reviewNote || null,
            joinedAt: willBeApproved ? (current.joinedAt ?? nowIso) : current.joinedAt ?? null,
            permissions: willBeApproved ? current.permissions : [],
            positionId: willBeApproved ? current.positionId ?? null : null,
            positionTitle: willBeApproved ? current.positionTitle ?? null : null,
            updatedAt: nowIso,
          };
        });

        await createNotification(
          actor.uid,
          targetUid,
          `Membership ${parsed.data.status.replace('_', ' ')}`,
          `Your membership status for ${club.name} is now ${parsed.data.status.replace('_', ' ')}.${parsed.data.reviewNote ? ` Note: ${parsed.data.reviewNote}` : ''}`,
          `/portal/clubs/${clubId}`,
        );
        await writeAuditLog(actor.uid, 'update_membership', 'membership', `${clubId}_${targetUid}`, {
          status: parsed.data.status,
        });

        return { membership: updatedMembership };
      }
    }

    if (segments[2] === 'positions') {
      const canViewPositions =
        actor.profile.role === 'admin' || isClubCoordinator || Boolean(officerMembership);
      const canManagePositions =
        actor.profile.role === 'admin' ||
        isClubCoordinator ||
        hasClubPermission(officerMembership, 'manage_members');

      if (method === 'GET' && segments.length === 3) {
        if (!canViewPositions) {
          throw new ServiceError('Not authorized to view club positions.', 403);
        }
        const [posSnap, assignSnap, faSnap] = await Promise.all([
          getDocs(query(collection(db, 'positions'), where('clubId', '==', clubId), limit(50))),
          getDocs(query(collection(db, 'positionAssignments'), where('clubId', '==', clubId), limit(100))),
          getDocs(query(collection(db, 'facultyAssignments'), where('clubId', '==', clubId), limit(50))),
        ]);

        const positions = posSnap.docs.map((d) => normalizeTimestamps(d.data() as ClubPosition));
        const positionHistory = assignSnap.docs
          .map((d) => normalizeTimestamps(d.data() as PositionAssignment))
          .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
        const coordinatorHistory = faSnap.docs
          .map((d) => normalizeTimestamps(d.data() as FacultyAssignment))
          .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

        return { positions, positionHistory, coordinatorHistory };
      }

      if (method === 'POST' && segments.length === 3) {
        if (!canManagePositions) {
          throw new ServiceError('Not authorized to configure club positions.', 403);
        }
        const parsed = createPositionSchema.safeParse(body);
        if (!parsed.success) {
          throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid position payload', 400);
        }
        const nowIso = new Date().toISOString();
        const posRef = doc(collection(db, 'positions'));
        const pos: ClubPosition = {
          id: posRef.id,
          clubId,
          title: parsed.data.title,
          permissions: parsed.data.permissions,
          active: true,
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: actor.uid,
        };
        await setDoc(posRef, {
          ...pos,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(actor.uid, 'create_position', 'position', pos.id, {
          clubId,
          title: pos.title,
        });
        return { position: pos };
      }

      if (method === 'POST' && segments.length === 4 && segments[3] === 'assign') {
        if (!canManagePositions) {
          throw new ServiceError('Not authorized to assign club positions.', 403);
        }
        const parsed = assignPositionSchema.safeParse(body);
        if (!parsed.success) {
          throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid assignment payload', 400);
        }
        if (parsed.data.uid === actor.uid) {
          throw new ServiceError('Nobody can assign a position to themselves.', 403);
        }

        const [posSnap, memSnap] = await Promise.all([
          getDoc(doc(db, 'positions', parsed.data.positionId)),
          getDoc(doc(db, 'memberships', `${clubId}_${parsed.data.uid}`)),
        ]);

        if (!posSnap.exists() || (posSnap.data() as ClubPosition).clubId !== clubId) {
          throw new ServiceError('Position not found in this club.', 404);
        }
        if (!memSnap.exists() || (memSnap.data() as ClubMembership).status !== 'approved') {
          throw new ServiceError('Only approved club members can be assigned a position.', 400);
        }

        const position = normalizeTimestamps(posSnap.data() as ClubPosition);
        const memData = normalizeTimestamps(memSnap.data() as ClubMembership);
        let memberName = memData.student?.name;
        if (!memberName && (actor.profile.role === 'admin' || actor.profile.role === 'teacher')) {
          const dirSnap = await getDoc(doc(db, 'directoryProfiles', parsed.data.uid)).catch(() => null);
          if (dirSnap && dirSnap.exists()) {
            memberName = (dirSnap.data() as { name: string }).name;
          }
        }
        memberName = memberName || parsed.data.uid;

        const nowIso = new Date().toISOString();
        const prevAssignments = await getDocs(
          query(
            collection(db, 'positionAssignments'),
            where('clubId', '==', clubId),
            where('uid', '==', parsed.data.uid),
            where('active', '==', true),
          ),
        );

        const batch = writeBatch(db);
        for (const prev of prevAssignments.docs) {
          batch.update(prev.ref, { active: false, endedAt: nowIso, updatedAt: serverTimestamp() });
        }

        const newAssignRef = doc(collection(db, 'positionAssignments'));
        const newAssign: PositionAssignment = {
          id: newAssignRef.id,
          clubId,
          uid: parsed.data.uid,
          memberName,
          positionId: position.id,
          positionTitle: position.title,
          permissions: position.permissions,
          active: true,
          assignedBy: actor.uid,
          startedAt: nowIso,
          endedAt: null,
        };
        batch.set(newAssignRef, {
          ...newAssign,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(memSnap.ref, {
          positionId: position.id,
          positionTitle: position.title,
          permissions: position.permissions,
          updatedAt: serverTimestamp(),
        });
        if (position.title.toLowerCase() === 'president') {
          batch.update(clubRef, {
            presidentUid: parsed.data.uid,
            presidentName: memberName,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();

        await createNotification(
          actor.uid,
          parsed.data.uid,
          'Club Position Assigned',
          `You have been assigned the position "${position.title}" in ${club.name}.`,
          `/portal/clubs/${clubId}`,
        );
        await writeAuditLog(actor.uid, 'assign_position', 'membership', `${clubId}_${parsed.data.uid}`, {
          positionId: position.id,
          positionTitle: position.title,
        });

        return { assignment: newAssign };
      }
    }
  }

  // GET /api/my-memberships
  if (method === 'GET' && segments.length === 1 && segments[0] === 'my-memberships') {
    const snap = await getDocs(
      query(collection(db, 'memberships'), where('uid', '==', actor.uid), limit(100)),
    );
    const memberships = snap.docs
      .map((d) => normalizeTimestamps(d.data() as ClubMembership))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { memberships };
  }

  return null;
}
