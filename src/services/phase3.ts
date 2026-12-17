import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, normalizeTimestamps, OperationType } from '../lib/firebase';
import { binarySearchStudentById } from '../dsa/BinarySearch';
import { DateRangeBST } from '../dsa/BinarySearchTree';
import { mergeSort } from '../dsa/MergeSort';
import { recommendClubsBFS, type ClubGraphEdge } from '../dsa/GraphBFS';
import { findConnectedClubGroupsDFS } from '../dsa/GraphDFS';
import {
  announcementSchema,
  certificateActionSchema,
  feedbackSchema,
  galleryAddSchema,
  safeIdSchema,
  submitCertificateSchema,
} from '../shared/validation';
import type {
  AnnouncementItem,
  AttendanceRecord,
  AuditLogItem,
  CertificateRecord,
  Club,
  ClubMembership,
  EventRecord,
  EventRegistration,
  FeedbackItem,
  GalleryPhoto,
  PublicCertificateView,
  UserProfile,
} from '../shared/types';
import {
  createNotification,
  generateConfirmationCode,
  getClubOfficerMembership,
  getCoordinatorClubIds,
  getOfficerPermittedClubIds,
  getStudentApprovedClubIds,
  hasClubPermission,
  parsePageParams,
  ServiceError,
  writeAuditLog,
  type AuthenticatedActor,
} from './helpers';

async function loadClubGraphFromEdges(): Promise<{
  clubIds: string[];
  adjacency: Map<string, ClubGraphEdge[]>;
}> {
  const [clubsSnap, edgesSnap] = await Promise.all([
    getDocs(query(collection(db, 'clubs'), where('archived', '==', false), limit(200))),
    getDocs(query(collection(db, 'clubGraphEdges'), limit(500))),
  ]);

  const clubIds = clubsSnap.docs.map((d) => d.id);
  const adjacency = new Map<string, ClubGraphEdge[]>();
  for (const id of clubIds) adjacency.set(id, []);

  for (const d of edgesSnap.docs) {
    const edge = d.data() as { clubA: string; clubB: string; weight: number };
    if (adjacency.has(edge.clubA) && adjacency.has(edge.clubB)) {
      adjacency.get(edge.clubA)!.push({ targetClubId: edge.clubB, weight: edge.weight });
      adjacency.get(edge.clubB)!.push({ targetClubId: edge.clubA, weight: edge.weight });
    }
  }
  return { clubIds, adjacency };
}

/**
 * Syncs PII-free pairwise edges in `clubGraphEdges` when Admin inspects analytics
 * or when a student with >= 2 approved clubs requests club recommendations.
 */
async function syncStudentClubEdges(clubIds: string[]): Promise<void> {
  if (clubIds.length < 2) return;
  const unique = Array.from(new Set(clubIds)).sort();
  for (let i = 0; i < unique.length; i += 1) {
    for (let j = i + 1; j < unique.length; j += 1) {
      const a = unique[i];
      const b = unique[j];
      const edgeId = `${a}_${b}`;
      const edgeRef = doc(db, 'clubGraphEdges', edgeId);
      const existing = await getDoc(edgeRef).catch(() => null);
      if (!existing || !existing.exists()) {
        await setDoc(edgeRef, {
          id: edgeId,
          clubA: a,
          clubB: b,
          weight: 1,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
    }
  }
}

export async function handlePhase3PublicRoutes(
  method: string,
  segments: string[],
): Promise<unknown | null> {
  if (
    method === 'GET' &&
    segments[0] === 'public' &&
    segments[1] === 'certificates' &&
    segments.length === 3
  ) {
    const certNumCheck = safeIdSchema.safeParse(segments[2].trim().toUpperCase());
    if (!certNumCheck.success) throw new ServiceError('Invalid certificate ID format.', 400);
    let snap;
    try {
      snap = await getDoc(doc(db, 'publicCertificates', certNumCheck.data));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `publicCertificates/${certNumCheck.data}`);
    }
    if (!snap.exists()) {
      return { status: 'not_found', certificate: null };
    }
    const cert = normalizeTimestamps(snap.data() as PublicCertificateView);
    return { status: cert.status, certificate: cert };
  }

  if (method === 'GET' && segments[0] === 'public' && segments[1] === 'announcements') {
    const snap = await getDocs(
      query(
        collection(db, 'announcements'),
        where('scope', '==', 'college'),
        where('published', '==', true),
        limit(30),
      ),
    );
    const announcements = snap.docs
      .map((d) => normalizeTimestamps(d.data() as AnnouncementItem))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt));
    return { announcements };
  }

  return null;
}

export async function handlePhase3Routes(
  actor: AuthenticatedActor,
  method: string,
  segments: string[],
  params: URLSearchParams,
  body: unknown,
): Promise<unknown | null> {
  // 1. STUDENT ACTIVITY PROFILE
  if (method === 'GET' && segments[0] === 'activity-profile' && segments.length === 1) {
    const studentIdQuery = (params.get('studentId') ?? '').trim();
    const searchQuery = (params.get('search') ?? '').trim().toLowerCase();
    const clubFilter = (params.get('clubId') ?? '').trim();
    const statusFilter = (params.get('status') ?? '').trim();
    const positionFilter = (params.get('position') ?? '').trim().toLowerCase();
    const semesterFilter = params.get('semester') ? Number(params.get('semester')) : null;
    const fromDate = (params.get('from') ?? '').trim();
    const toDate = (params.get('to') ?? '').trim();

    let targetStudent: UserProfile | null = null;
    let coordinatorClubIds: string[] = [];

    if (actor.profile.role === 'student' || actor.profile.role === 'staff') {
      targetStudent = actor.profile;
    } else if (actor.profile.role === 'admin') {
      const usersSnap = await getDocs(
        query(collection(db, 'users'), where('role', '==', 'student'), limit(500)),
      );
      const students = usersSnap.docs.map((d) => normalizeTimestamps(d.data() as UserProfile));
      if (studentIdQuery) {
        const sortedBySid = [...students].sort((a, b) =>
          (a.studentId ?? '').localeCompare(b.studentId ?? ''),
        );
        targetStudent = binarySearchStudentById(sortedBySid, studentIdQuery);
      } else if (searchQuery) {
        targetStudent =
          students.find(
            (s) =>
              s.name.toLowerCase().includes(searchQuery) ||
              s.email.toLowerCase().includes(searchQuery) ||
              (s.studentId ?? '').toLowerCase() === searchQuery,
          ) ?? null;
      } else {
        targetStudent = students[0] ?? null;
      }
    } else {
      // Teacher: directoryProfiles + assigned clubs memberships
      coordinatorClubIds = await getCoordinatorClubIds(actor.uid);
      if (coordinatorClubIds.length === 0) {
        throw new ServiceError('No matching student profile found within your access scope.', 404);
      }
      const [dirSnap, ...clubMemSnaps] = await Promise.all([
        getDocs(query(collection(db, 'directoryProfiles'), where('role', '==', 'student'), limit(500))),
        ...coordinatorClubIds.map((cid) =>
          getDocs(query(collection(db, 'memberships'), where('clubId', '==', cid), limit(300))),
        ),
      ]);
      const allowedUids = new Set<string>();
      for (const s of clubMemSnaps) {
        for (const d of s.docs) allowedUids.add((d.data() as ClubMembership).uid);
      }
      const students = dirSnap.docs
        .map((d) => normalizeTimestamps(d.data() as UserProfile))
        .filter((s) => allowedUids.has(s.uid));

      if (studentIdQuery) {
        const sortedBySid = [...students].sort((a, b) =>
          (a.studentId ?? '').localeCompare(b.studentId ?? ''),
        );
        targetStudent = binarySearchStudentById(sortedBySid, studentIdQuery);
      } else if (searchQuery) {
        targetStudent =
          students.find(
            (s) =>
              s.name.toLowerCase().includes(searchQuery) ||
              s.email.toLowerCase().includes(searchQuery) ||
              (s.studentId ?? '').toLowerCase() === searchQuery,
          ) ?? null;
      } else {
        targetStudent = students[0] ?? null;
      }
    }

    if (!targetStudent) {
      throw new ServiceError('No matching student profile found within your access scope.', 404);
    }

    let memberships: ClubMembership[] = [];
    let positionHistory: Array<{ clubId?: string; positionTitle?: string; [key: string]: unknown }> = [];
    let registrations: EventRegistration[] = [];
    let attendance: AttendanceRecord[] = [];
    let certificates: CertificateRecord[] = [];

    if (actor.profile.role === 'teacher') {
      const perClub = await Promise.all(
        coordinatorClubIds.map((cid) =>
          Promise.all([
            getDocs(
              query(
                collection(db, 'memberships'),
                where('clubId', '==', cid),
                where('uid', '==', targetStudent!.uid),
                limit(50),
              ),
            ),
            getDocs(
              query(
                collection(db, 'positionAssignments'),
                where('clubId', '==', cid),
                where('uid', '==', targetStudent!.uid),
                limit(50),
              ),
            ),
            getDocs(
              query(
                collection(db, 'registrations'),
                where('clubId', '==', cid),
                where('uid', '==', targetStudent!.uid),
                limit(100),
              ),
            ),
            getDocs(
              query(
                collection(db, 'attendance'),
                where('clubId', '==', cid),
                where('uid', '==', targetStudent!.uid),
                limit(100),
              ),
            ),
            getDocs(
              query(
                collection(db, 'certificates'),
                where('clubId', '==', cid),
                where('uid', '==', targetStudent!.uid),
                limit(100),
              ),
            ),
          ]),
        ),
      );
      for (const [mS, pS, rS, aS, cS] of perClub) {
        memberships.push(...mS.docs.map((d) => normalizeTimestamps(d.data() as ClubMembership)));
        positionHistory.push(...pS.docs.map((d) => normalizeTimestamps(d.data() as typeof positionHistory[number])));
        registrations.push(...rS.docs.map((d) => normalizeTimestamps(d.data() as EventRegistration)));
        attendance.push(...aS.docs.map((d) => normalizeTimestamps(d.data() as AttendanceRecord)));
        certificates.push(...cS.docs.map((d) => normalizeTimestamps(d.data() as CertificateRecord)));
      }
      certificates = certificates.filter((c) => c.status === 'issued');
    } else {
      const [memSnap, posSnap, regSnap, attSnap, certSnap] = await Promise.all([
        getDocs(query(collection(db, 'memberships'), where('uid', '==', targetStudent.uid), limit(100))),
        getDocs(
          query(collection(db, 'positionAssignments'), where('uid', '==', targetStudent.uid), limit(100)),
        ),
        getDocs(query(collection(db, 'registrations'), where('uid', '==', targetStudent.uid), limit(200))),
        getDocs(query(collection(db, 'attendance'), where('uid', '==', targetStudent.uid), limit(200))),
        getDocs(query(collection(db, 'certificates'), where('uid', '==', targetStudent.uid), limit(200))),
      ]);
      memberships = memSnap.docs.map((d) => normalizeTimestamps(d.data() as ClubMembership));
      positionHistory = posSnap.docs.map((d) => normalizeTimestamps(d.data() as typeof positionHistory[number]));
      registrations = regSnap.docs.map((d) => normalizeTimestamps(d.data() as EventRegistration));
      attendance = attSnap.docs.map((d) => normalizeTimestamps(d.data() as AttendanceRecord));
      certificates = certSnap.docs
        .map((d) => normalizeTimestamps(d.data() as CertificateRecord))
        .filter((c) => c.status === 'issued' || actor.profile.role === 'admin');
    }

    if (clubFilter && clubFilter !== 'all') {
      memberships = memberships.filter((m) => m.clubId === clubFilter);
      positionHistory = positionHistory.filter((p) => p.clubId === clubFilter);
      registrations = registrations.filter((r) => r.clubId === clubFilter);
      attendance = attendance.filter((a) => a.clubId === clubFilter);
      certificates = certificates.filter((c) => c.clubId === clubFilter);
    }
    if (statusFilter && statusFilter !== 'all') {
      memberships = memberships.filter((m) => m.status === statusFilter);
    }
    if (positionFilter) {
      positionHistory = positionHistory.filter((p) =>
        String(p.positionTitle ?? '').toLowerCase().includes(positionFilter),
      );
    }
    if (semesterFilter && targetStudent.semester !== semesterFilter) {
      registrations = [];
      attendance = [];
    }

    if (fromDate || toDate) {
      const startMs = fromDate ? new Date(`${fromDate}T00:00:00+05:30`).getTime() : 0;
      const endMs = toDate
        ? new Date(`${toDate}T23:59:59+05:30`).getTime()
        : Number.MAX_SAFE_INTEGER;

      const regTree = new DateRangeBST<EventRegistration>();
      for (const r of registrations) regTree.insert(new Date(r.createdAt).getTime(), r);
      registrations = regTree.rangeSearch(startMs, endMs);

      const attTree = new DateRangeBST<AttendanceRecord>();
      for (const a of attendance) attTree.insert(new Date(a.checkedInAt).getTime(), a);
      attendance = attTree.rangeSearch(startMs, endMs);
    }

    const practiceAttendanceCount = attendance.filter((a) => a.type === 'PRACTICE').length;
    const approvedClubIds = memberships.filter((m) => m.status === 'approved').map((m) => m.clubId);
    let totalApprovedClubPracticeSessions = 0;
    if (approvedClubIds.length > 0) {
      const psSnap = await getDocs(
        query(collection(db, 'practiceSessions'), where('status', '==', 'approved'), limit(300)),
      );
      totalApprovedClubPracticeSessions = psSnap.docs.filter((d) =>
        approvedClubIds.includes((d.data() as { clubId: string }).clubId),
      ).length;
    }
    const practiceAttendancePercentage =
      totalApprovedClubPracticeSessions > 0
        ? Math.min(100, Math.round((practiceAttendanceCount / totalApprovedClubPracticeSessions) * 100))
        : 0;

    return {
      student: targetStudent,
      memberships,
      positionHistory,
      registrations: mergeSort(registrations, (a, b) => b.createdAt.localeCompare(a.createdAt)),
      attendance: mergeSort(attendance, (a, b) => b.checkedInAt.localeCompare(a.checkedInAt)),
      certificates,
      summary: {
        verifiedParticipationCount: attendance.filter((a) => a.type === 'EVENT').length,
        practiceAttendancePercentage,
        volunteeringCount: certificates.filter((c) => c.type === 'volunteer').length,
        issuedCertificatesCount: certificates.filter((c) => c.status === 'issued').length,
      },
    };
  }

  // 2. CERTIFICATES PIPELINE
  if (segments[0] === 'certificates') {
    if (method === 'GET' && segments.length === 1) {
      const byId = new Map<string, CertificateRecord>();
      if (actor.profile.role === 'admin') {
        const snap = await getDocs(query(collection(db, 'certificates'), limit(400)));
        for (const d of snap.docs) {
          const c = normalizeTimestamps(d.data() as CertificateRecord);
          byId.set(c.id, c);
        }
      } else if (actor.profile.role === 'teacher') {
        const clubIds = await getCoordinatorClubIds(actor.uid);
        const snaps = await Promise.all(
          clubIds.map((cid) =>
            getDocs(query(collection(db, 'certificates'), where('clubId', '==', cid), limit(200))),
          ),
        );
        for (const s of snaps) {
          for (const d of s.docs) {
            const c = normalizeTimestamps(d.data() as CertificateRecord);
            byId.set(c.id, c);
          }
        }
      } else {
        const [ownSnap, managedClubIds] = await Promise.all([
          getDocs(query(collection(db, 'certificates'), where('uid', '==', actor.uid), limit(200))),
          getOfficerPermittedClubIds(actor.uid, ['manage_events', 'view_reports']),
        ]);
        for (const d of ownSnap.docs) {
          const c = normalizeTimestamps(d.data() as CertificateRecord);
          byId.set(c.id, c);
        }
        const snaps = await Promise.all(
          managedClubIds.map((cid) =>
            getDocs(query(collection(db, 'certificates'), where('clubId', '==', cid), limit(200))),
          ),
        );
        for (const s of snaps) {
          for (const d of s.docs) {
            const c = normalizeTimestamps(d.data() as CertificateRecord);
            byId.set(c.id, c);
          }
        }
      }
      const items = Array.from(byId.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { certificates: items };
    }

    if (method === 'POST' && segments.length === 2 && segments[1] === 'submit') {
      const parsed = submitCertificateSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(
          parsed.error.issues[0]?.message ?? 'Invalid certificate submission',
          400,
        );
      }
      const evSnap = await getDoc(doc(db, 'events', parsed.data.eventId));
      if (!evSnap.exists()) throw new ServiceError('Event not found', 404);
      const ev = normalizeTimestamps(evSnap.data() as EventRecord);

      let canSubmit = actor.profile.role === 'admin';
      let club: Club | null = null;
      if (ev.clubId) {
        const clubSnap = await getDoc(doc(db, 'clubs', ev.clubId)).catch(() => null);
        if (clubSnap && clubSnap.exists()) club = normalizeTimestamps(clubSnap.data() as Club);
        const isCoord = Boolean(
          club && actor.profile.role === 'teacher' && club.facultyCoordinatorUid === actor.uid,
        );
        const officerMem = await getClubOfficerMembership(ev.clubId, actor.uid);
        canSubmit = canSubmit || isCoord || hasClubPermission(officerMem, 'manage_events');
      }
      if (!canSubmit) {
        throw new ServiceError('Not authorized to submit certificates for this event.', 403);
      }

      // Build recipient snapshot lookup from event registrations (+ existing certificates to avoid missing-doc gets)
      const regQ = ev.clubId
        ? query(
            collection(db, 'registrations'),
            where('clubId', '==', ev.clubId),
            where('eventId', '==', ev.id),
            limit(500),
          )
        : query(collection(db, 'registrations'), where('eventId', '==', ev.id), limit(500));
      const existingCertQ = ev.clubId
        ? query(
            collection(db, 'certificates'),
            where('clubId', '==', ev.clubId),
            where('eventId', '==', ev.id),
            limit(500),
          )
        : query(collection(db, 'certificates'), where('eventId', '==', ev.id), limit(500));

      const [regSnap, existingCertSnap] = await Promise.all([
        getDocs(regQ),
        getDocs(existingCertQ),
      ]);
      const recipientMap = new Map<string, { name: string; studentId?: string | null }>();
      for (const d of regSnap.docs) {
        const reg = d.data() as EventRegistration;
        if (reg.student) recipientMap.set(reg.uid, reg.student);
      }
      const existingCertIds = new Set<string>(existingCertSnap.docs.map((d) => d.id));

      const created: CertificateRecord[] = [];
      const skipped: Array<{ uid: string; reason: string }> = [];
      const nowIso = new Date().toISOString();

      for (const entry of parsed.data.entries) {
        const certId = `${ev.id}_${entry.uid}_${entry.type}`;
        const certRef = doc(db, 'certificates', certId);
        if (existingCertIds.has(certId)) {
          skipped.push({ uid: entry.uid, reason: 'Duplicate certificate for event/student/type' });
          continue;
        }
        existingCertIds.add(certId);

        let recipient = recipientMap.get(entry.uid);
        if (!recipient && (actor.profile.role === 'admin' || actor.profile.role === 'teacher')) {
          const dirSnap = await getDoc(doc(db, 'directoryProfiles', entry.uid)).catch(() => null);
          if (dirSnap && dirSnap.exists()) {
            recipient = dirSnap.data() as { name: string; studentId?: string | null };
          }
        }
        if (!recipient && ev.clubId) {
          const mSnap = await getDoc(doc(db, 'memberships', `${ev.clubId}_${entry.uid}`)).catch(() => null);
          if (mSnap && mSnap.exists()) {
            const ms = (mSnap.data() as { student?: { name: string; studentId?: string | null } }).student;
            if (ms) recipient = ms;
          }
        }
        if (!recipient) {
          skipped.push({ uid: entry.uid, reason: 'Student profile not found in event roster' });
          continue;
        }

        const cert: CertificateRecord = {
          id: certId,
          certificateNumber: generateConfirmationCode('CERT'),
          eventId: ev.id,
          eventTitle: ev.title,
          eventDate: ev.startAt,
          clubId: ev.clubId ?? null,
          clubName: ev.clubName ?? 'SSP Campus',
          uid: entry.uid,
          recipientName: recipient.name,
          recipientStudentId: recipient.studentId ?? null,
          type: entry.type,
          customTitle: entry.type === 'custom' ? entry.customTitle ?? 'Special Recognition' : null,
          signatoryName: 'SSP Head',
          signatoryTitle: 'Head of Student Affairs & Campus Activities',
          status: ev.type === 'college' ? 'pending_admin' : 'pending_coordinator',
          revokeReason: null,
          submittedBy: actor.uid,
          verifiedBy: null,
          approvedBy: null,
          issuedAt: null,
          revokedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        try {
          await setDoc(certRef, {
            ...cert,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `certificates/${certId}`);
        }
        created.push(cert);
      }

      if (created.length > 0) {
        await runTransaction(db, async (tx) => {
          const freshEv = await tx.get(evSnap.ref);
          if (freshEv.exists()) {
            tx.update(evSnap.ref, {
              participationSubmitted: true,
              updatedAt: serverTimestamp(),
            });
          }
        });
      }

      if (created.length > 0 && club?.facultyCoordinatorUid) {
        await createNotification(
          actor.uid,
          club.facultyCoordinatorUid,
          'Certificates Pending Verification',
          `${created.length} certificate(s) for "${ev.title}" require coordinator verification.`,
          '/portal/certificates',
        );
      }

      return { created, skipped };
    }

    if (method === 'POST' && segments.length === 3 && segments[2] === 'action') {
      const certIdCheck = safeIdSchema.safeParse(segments[1]);
      if (!certIdCheck.success) throw new ServiceError('Invalid certificate ID', 400);
      const parsed = certificateActionSchema.safeParse(body);
      if (!parsed.success) throw new ServiceError('Invalid certificate action', 400);
      const certRef = doc(db, 'certificates', certIdCheck.data);
      const nowIso = new Date().toISOString();

      const updated = await runTransaction(db, async (tx) => {
        const snap = await tx.get(certRef);
        if (!snap.exists()) throw new ServiceError('Certificate not found.', 404);
        const cert = normalizeTimestamps(snap.data() as CertificateRecord);

        if (parsed.data.action === 'coordinator_verify') {
          if (actor.profile.role !== 'teacher' && actor.profile.role !== 'admin') {
            throw new ServiceError('Insufficient role for certificate action.', 403);
          }
          if (cert.submittedBy === actor.uid) {
            throw new ServiceError('Cannot verify or approve your own submission.', 403);
          }
          if (cert.status !== 'pending_coordinator') {
            throw new ServiceError('Invalid certificate state transition.', 400);
          }
          tx.update(certRef, {
            status: 'pending_admin',
            verifiedBy: actor.uid,
            updatedAt: serverTimestamp(),
          });
          return { ...cert, status: 'pending_admin' as const, verifiedBy: actor.uid, updatedAt: nowIso };
        }

        if (parsed.data.action === 'admin_approve') {
          if (actor.profile.role !== 'admin') {
            throw new ServiceError('Insufficient role for certificate action.', 403);
          }
          if (cert.submittedBy === actor.uid && cert.clubId) {
            throw new ServiceError('Cannot verify or approve your own submission.', 403);
          }
          if (cert.status !== 'pending_admin' && cert.status !== 'pending_coordinator') {
            throw new ServiceError('Invalid certificate state transition.', 400);
          }
          tx.update(certRef, {
            status: 'issued',
            approvedBy: actor.uid,
            issuedAt: nowIso,
            updatedAt: serverTimestamp(),
          });
          const publicView: PublicCertificateView = {
            certificateNumber: cert.certificateNumber,
            status: 'valid',
            recipientName: cert.recipientName,
            recipientStudentId: cert.recipientStudentId ?? null,
            eventTitle: cert.eventTitle,
            eventDate: cert.eventDate,
            clubName: cert.clubName ?? null,
            type: cert.type,
            customTitle: cert.customTitle ?? null,
            signatoryName: cert.signatoryName,
            signatoryTitle: cert.signatoryTitle,
            issuedAt: nowIso,
            revokedAt: null,
            revokeReason: null,
          };
          tx.set(doc(db, 'publicCertificates', cert.certificateNumber), publicView);
          return {
            ...cert,
            status: 'issued' as const,
            approvedBy: actor.uid,
            issuedAt: nowIso,
            updatedAt: nowIso,
          };
        }

        if (parsed.data.action === 'reject') {
          if (actor.profile.role !== 'admin' && actor.profile.role !== 'teacher') {
            throw new ServiceError('Insufficient role for certificate action.', 403);
          }
          const reason = parsed.data.reason || 'Rejected during review';
          tx.update(certRef, {
            status: 'rejected',
            revokeReason: reason,
            updatedAt: serverTimestamp(),
          });
          return { ...cert, status: 'rejected' as const, revokeReason: reason, updatedAt: nowIso };
        }

        // revoke
        if (actor.profile.role !== 'admin') {
          throw new ServiceError('Insufficient role for certificate action.', 403);
        }
        if (!parsed.data.reason || parsed.data.reason.trim().length < 4) {
          throw new ServiceError('Revocation reason is required.', 400);
        }
        const reason = parsed.data.reason.trim();
        tx.update(certRef, {
          status: 'revoked',
          revokeReason: reason,
          revokedAt: nowIso,
          updatedAt: serverTimestamp(),
        });
        tx.update(doc(db, 'publicCertificates', cert.certificateNumber), {
          status: 'revoked',
          revokedAt: nowIso,
          revokeReason: reason,
        });
        return {
          ...cert,
          status: 'revoked' as const,
          revokeReason: reason,
          revokedAt: nowIso,
          updatedAt: nowIso,
        };
      });

      if (updated.status === 'issued') {
        await createNotification(
          actor.uid,
          updated.uid,
          'Certificate Issued',
          `Your ${updated.type} certificate for "${updated.eventTitle}" (${updated.certificateNumber}) is ready to download.`,
          '/portal/certificates',
        );
      } else if (updated.status === 'revoked') {
        await createNotification(
          actor.uid,
          updated.uid,
          'Certificate Revoked',
          `Certificate ${updated.certificateNumber} was revoked. Reason: ${updated.revokeReason}`,
          '/portal/certificates',
        );
      }
      await writeAuditLog(actor.uid, `certificate_${parsed.data.action}`, 'certificate', updated.id, {
        certificateNumber: updated.certificateNumber,
        reason: parsed.data.reason,
      });

      return { certificate: updated };
    }
  }

  // 3. ANNOUNCEMENTS
  if (segments[0] === 'announcements') {
    if (method === 'GET' && segments.length === 1) {
      const byId = new Map<string, AnnouncementItem>();
      if (actor.profile.role === 'admin') {
        const snap = await getDocs(query(collection(db, 'announcements'), limit(100)));
        for (const d of snap.docs) {
          const item = normalizeTimestamps(d.data() as AnnouncementItem);
          byId.set(item.id, item);
        }
      } else {
        const collegeSnap = await getDocs(
          query(collection(db, 'announcements'), where('scope', '==', 'college'), limit(50)),
        );
        for (const d of collegeSnap.docs) {
          const item = normalizeTimestamps(d.data() as AnnouncementItem);
          byId.set(item.id, item);
        }
        const clubIds =
          actor.profile.role === 'teacher'
            ? await getCoordinatorClubIds(actor.uid)
            : await getStudentApprovedClubIds(actor.uid);
        const clubSnaps = await Promise.all(
          clubIds.map((cid) =>
            getDocs(
              query(
                collection(db, 'announcements'),
                where('scope', '==', 'club'),
                where('clubId', '==', cid),
                limit(50),
              ),
            ),
          ),
        );
        for (const s of clubSnaps) {
          for (const d of s.docs) {
            const item = normalizeTimestamps(d.data() as AnnouncementItem);
            byId.set(item.id, item);
          }
        }
      }
      const items = Array.from(byId.values()).sort(
        (a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt),
      );
      return { announcements: items };
    }

    if (method === 'POST' && segments.length === 1) {
      const parsed = announcementSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid announcement', 400);
      }
      const data = parsed.data;
      let clubName: string | null = null;
      if (data.scope === 'college') {
        if (actor.profile.role !== 'admin') {
          throw new ServiceError('Only Admin can post college-wide announcements.', 403);
        }
      } else {
        if (!data.clubId) throw new ServiceError('Club announcements require clubId.', 400);
        const clubSnap = await getDoc(doc(db, 'clubs', data.clubId));
        if (!clubSnap.exists()) throw new ServiceError('Club not found.', 404);
        const club = normalizeTimestamps(clubSnap.data() as Club);
        clubName = club.name;
        const isCoord = actor.profile.role === 'teacher' && club.facultyCoordinatorUid === actor.uid;
        const officerMem = await getClubOfficerMembership(club.id, actor.uid);
        if (
          actor.profile.role !== 'admin' &&
          !isCoord &&
          !hasClubPermission(officerMem, 'post_announcements')
        ) {
          throw new ServiceError('Not authorized to post announcements for this club.', 403);
        }
      }

      const ref = doc(collection(db, 'announcements'));
      const nowIso = new Date().toISOString();
      const item: AnnouncementItem = {
        id: ref.id,
        scope: data.scope,
        clubId: data.clubId ?? null,
        clubName,
        title: data.title,
        body: data.body,
        pinned: data.pinned,
        published: true,
        authorName: actor.profile.name,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: actor.uid,
      };
      await setDoc(ref, {
        ...item,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (data.scope === 'club' && data.clubId) {
        const memSnap = await getDocs(
          query(
            collection(db, 'memberships'),
            where('clubId', '==', data.clubId),
            where('status', '==', 'approved'),
            limit(300),
          ),
        );
        await Promise.all(
          memSnap.docs
            .map((d) => (d.data() as ClubMembership).uid)
            .filter((uid) => uid !== actor.uid)
            .map((uid) =>
              createNotification(
                actor.uid,
                uid,
                `${clubName}: ${data.title}`,
                data.body.slice(0, 140),
                '/portal/announcements',
              ),
            ),
        );
      }

      return { announcement: item };
    }
  }

  // 4. EVENT FEEDBACK & PHOTO GALLERY
  if (segments[0] === 'events' && segments.length >= 3) {
    const eventIdCheck = safeIdSchema.safeParse(segments[1]);
    if (!eventIdCheck.success) return null;
    const eventId = eventIdCheck.data;

    if (segments[2] === 'feedback') {
      if (method === 'GET' && segments.length === 3) {
        const snap = await getDocs(
          query(collection(db, 'feedback'), where('eventId', '==', eventId), limit(200)),
        );
        return { feedback: snap.docs.map((d) => normalizeTimestamps(d.data())) };
      }
      if (method === 'POST' && segments.length === 3) {
        const parsed = feedbackSchema.safeParse(body);
        if (!parsed.success) {
          throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid feedback', 400);
        }
        const evSnap = await getDoc(doc(db, 'events', eventId));
        if (!evSnap.exists()) throw new ServiceError('Event not found', 404);
        const ev = evSnap.data() as EventRecord;
        if (ev.status !== 'completed') {
          throw new ServiceError('Feedback is only open after the event is completed.', 400);
        }
        const attSnap = await getDocs(
          query(
            collection(db, 'attendance'),
            where('targetId', '==', eventId),
            where('uid', '==', actor.uid),
            limit(1),
          ),
        );
        if (attSnap.empty) {
          throw new ServiceError('Only attendees who checked in can submit event feedback.', 403);
        }
        const fbRef = doc(db, 'feedback', `${eventId}_${actor.uid}`);
        const fb: FeedbackItem = {
          id: fbRef.id,
          eventId,
          uid: actor.uid,
          authorName: actor.profile.name,
          rating: parsed.data.rating,
          comment: parsed.data.comment,
          createdAt: new Date().toISOString(),
        };
        await setDoc(fbRef, { ...fb, createdAt: serverTimestamp() });
        return { feedback: fb };
      }
    }

    if (segments[2] === 'gallery') {
      if (method === 'GET' && segments.length === 3) {
        const snap = await getDocs(
          query(collection(db, 'gallery'), where('eventId', '==', eventId), limit(10)),
        );
        const photos = snap.docs
          .map((d) => normalizeTimestamps(d.data() as GalleryPhoto))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        return { photos };
      }
      if (method === 'POST' && segments.length === 3) {
        const parsed = galleryAddSchema.safeParse(body);
        if (!parsed.success) throw new ServiceError('Invalid gallery photo payload', 400);
        const evSnap = await getDoc(doc(db, 'events', eventId));
        if (!evSnap.exists()) throw new ServiceError('Event not found', 404);
        const ev = normalizeTimestamps(evSnap.data() as EventRecord);

        let allowed = actor.profile.role === 'admin';
        if (!allowed && ev.clubId) {
          const clubSnap = await getDoc(doc(db, 'clubs', ev.clubId)).catch(() => null);
          const coordUid = clubSnap?.exists()
            ? (clubSnap.data() as Club).facultyCoordinatorUid
            : null;
          const officerMem = await getClubOfficerMembership(ev.clubId, actor.uid);
          allowed = coordUid === actor.uid || hasClubPermission(officerMem, 'manage_events');
        }
        if (!allowed) {
          throw new ServiceError('Not authorized to upload event gallery photos.', 403);
        }

        const existingSnap = await getDocs(
          query(collection(db, 'gallery'), where('eventId', '==', eventId), limit(11)),
        );
        if (existingSnap.size >= 10) {
          throw new ServiceError('Event gallery limit reached (maximum 10 photos per event).', 400);
        }
        const photoRef = doc(collection(db, 'gallery'));
        const photo: GalleryPhoto = {
          id: photoRef.id,
          eventId,
          mediaId: parsed.data.mediaId,
          caption: parsed.data.caption,
          isPublic: ev.visibility === 'public',
          createdAt: new Date().toISOString(),
          createdBy: actor.uid,
        };
        await setDoc(photoRef, { ...photo, createdAt: serverTimestamp() });
        return { photo };
      }
      if (method === 'DELETE' && segments.length === 4) {
        if (actor.profile.role !== 'admin') {
          throw new ServiceError('Only Admin can remove gallery photos.', 403);
        }
        await deleteDoc(doc(db, 'gallery', segments[3]));
        return { deleted: true };
      }
    }
  }

  // 5. RECOMMENDATIONS (Graph BFS)
  if (method === 'GET' && segments[0] === 'recommendations' && segments[1] === 'clubs') {
    const myClubIds = await getStudentApprovedClubIds(actor.uid);
    if (myClubIds.length >= 2) {
      await syncStudentClubEdges(myClubIds);
    }
    const [clubsSnap, graph] = await Promise.all([
      getDocs(query(collection(db, 'clubs'), where('archived', '==', false), limit(200))),
      loadClubGraphFromEdges(),
    ]);

    const recs = recommendClubsBFS(graph.adjacency, myClubIds, 4);
    const clubMap = new Map(clubsSnap.docs.map((d) => [d.id, normalizeTimestamps(d.data() as Club)]));

    const recommendations = recs
      .map((r) => {
        const club = clubMap.get(r.clubId);
        if (!club) return null;
        return {
          ...r,
          club: {
            id: club.id,
            name: club.name,
            category: club.category,
            memberCount: club.memberCount,
            capacity: club.capacity,
          },
        };
      })
      .filter(Boolean);

    return { recommendations };
  }

  // 6. ANALYTICS & CONNECTED CLUB GROUPS (Graph DFS)
  if (method === 'GET' && segments[0] === 'analytics' && segments.length === 1) {
    let viewReportClubIds: string[] = [];
    if (actor.profile.role === 'student' || actor.profile.role === 'staff') {
      viewReportClubIds = await getOfficerPermittedClubIds(actor.uid, ['view_reports']);
      if (viewReportClubIds.length === 0) {
        throw new ServiceError('View reports permission required for analytics.', 403);
      }
    } else if (actor.profile.role === 'teacher') {
      viewReportClubIds = await getCoordinatorClubIds(actor.uid);
    }

    const clubFilter = (params.get('clubId') ?? '').trim();
    const fromDate = (params.get('from') ?? '').trim();
    const toDate = (params.get('to') ?? '').trim();

    let clubs: Club[] = [];
    let events: EventRecord[] = [];
    let regs: EventRegistration[] = [];
    let attendance: AttendanceRecord[] = [];
    let certs: CertificateRecord[] = [];
    let studentSemesterMap = new Map<string, number>();

    if (actor.profile.role === 'admin') {
      const [clubsSnap, eventsSnap, regsSnap, attSnap, certsSnap, usersSnap, memSnap] =
        await Promise.all([
          getDocs(query(collection(db, 'clubs'), where('archived', '==', false), limit(200))),
          getDocs(query(collection(db, 'events'), limit(400))),
          getDocs(query(collection(db, 'registrations'), limit(1000))),
          getDocs(query(collection(db, 'attendance'), limit(1000))),
          getDocs(query(collection(db, 'certificates'), limit(1000))),
          getDocs(query(collection(db, 'users'), where('role', '==', 'student'), limit(500))),
          getDocs(query(collection(db, 'memberships'), where('status', '==', 'approved'), limit(1000))),
        ]);

      clubs = clubsSnap.docs.map((d) => normalizeTimestamps(d.data() as Club));
      events = eventsSnap.docs.map((d) => normalizeTimestamps(d.data() as EventRecord));
      regs = regsSnap.docs.map((d) => normalizeTimestamps(d.data() as EventRegistration));
      attendance = attSnap.docs.map((d) => normalizeTimestamps(d.data() as AttendanceRecord));
      certs = certsSnap.docs.map((d) => normalizeTimestamps(d.data() as CertificateRecord));
      for (const d of usersSnap.docs) {
        const u = d.data() as UserProfile;
        studentSemesterMap.set(u.uid, u.semester ?? 0);
      }

      // Sync clubGraphEdges from real approved memberships so BFS/DFS stays up to date
      const clubsByStudent = new Map<string, string[]>();
      for (const d of memSnap.docs) {
        const m = d.data() as ClubMembership;
        const arr = clubsByStudent.get(m.uid) ?? [];
        arr.push(m.clubId);
        clubsByStudent.set(m.uid, arr);
      }
      for (const sClubs of clubsByStudent.values()) {
        if (sClubs.length >= 2) await syncStudentClubEdges(sClubs);
      }
    } else {
      const targetClubIds =
        clubFilter && clubFilter !== 'all'
          ? viewReportClubIds.filter((id) => id === clubFilter)
          : viewReportClubIds;

      const clubSnaps = await Promise.all(targetClubIds.map((cid) => getDoc(doc(db, 'clubs', cid))));
      clubs = clubSnaps
        .filter((s) => s.exists())
        .map((s) => normalizeTimestamps(s.data() as Club))
        .filter((c) => !c.archived);

      const perClubSnaps = await Promise.all(
        targetClubIds.map((cid) =>
          Promise.all([
            getDocs(query(collection(db, 'events'), where('clubId', '==', cid), limit(200))),
            getDocs(query(collection(db, 'registrations'), where('clubId', '==', cid), limit(300))),
            getDocs(query(collection(db, 'attendance'), where('clubId', '==', cid), limit(300))),
            getDocs(query(collection(db, 'certificates'), where('clubId', '==', cid), limit(300))),
          ]),
        ),
      );
      for (const [eS, rS, aS, cS] of perClubSnaps) {
        events.push(...eS.docs.map((d) => normalizeTimestamps(d.data() as EventRecord)));
        regs.push(...rS.docs.map((d) => normalizeTimestamps(d.data() as EventRegistration)));
        attendance.push(...aS.docs.map((d) => normalizeTimestamps(d.data() as AttendanceRecord)));
        certs.push(...cS.docs.map((d) => normalizeTimestamps(d.data() as CertificateRecord)));
      }
      for (const a of attendance) {
        if (a.student?.semester) studentSemesterMap.set(a.uid, a.student.semester);
      }
    }

    if (clubFilter && clubFilter !== 'all') {
      events = events.filter((e) => e.clubId === clubFilter);
      regs = regs.filter((r) => r.clubId === clubFilter);
      attendance = attendance.filter((a) => a.clubId === clubFilter);
      certs = certs.filter((c) => c.clubId === clubFilter);
    }
    if (fromDate) {
      events = events.filter((e) => e.startAt.slice(0, 10) >= fromDate);
      attendance = attendance.filter((a) => a.checkedInAt.slice(0, 10) >= fromDate);
    }
    if (toDate) {
      events = events.filter((e) => e.startAt.slice(0, 10) <= toDate);
      attendance = attendance.filter((a) => a.checkedInAt.slice(0, 10) <= toDate);
    }

    const trendMap = new Map<string, number>();
    for (const a of attendance) {
      const month = a.checkedInAt.slice(0, 7);
      trendMap.set(month, (trendMap.get(month) ?? 0) + 1);
    }
    const attendanceTrend = Array.from(trendMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, checkIns]) => ({ month, checkIns }));

    const semMap = new Map<string, number>();
    for (const a of attendance) {
      const sem = studentSemesterMap.get(a.uid) ?? a.student?.semester ?? 0;
      const label = sem > 0 ? `Sem ${sem}` : 'Unassigned';
      semMap.set(label, (semMap.get(label) ?? 0) + 1);
    }
    const participationBySemester = Array.from(semMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([semester, count]) => ({ semester, count }));

    const clubEventCounts = new Map<string, number>();
    for (const e of events) {
      if (e.clubId) clubEventCounts.set(e.clubId, (clubEventCounts.get(e.clubId) ?? 0) + 1);
    }
    const mostActiveClubs = clubs
      .map((c) => ({
        id: c.id,
        name: c.name,
        members: c.memberCount,
        events: clubEventCounts.get(c.id) ?? 0,
      }))
      .sort((a, b) => b.members + b.events * 5 - (a.members + a.events * 5))
      .slice(0, 8);

    const graph = actor.profile.role === 'admin' ? await loadClubGraphFromEdges() : null;
    const clubNameMap = new Map(clubs.map((c) => [c.id, c.name]));
    const connectedGroups = graph
      ? findConnectedClubGroupsDFS(graph.clubIds, graph.adjacency).map((group) =>
          group.map((id) => ({ id, name: clubNameMap.get(id) ?? id })),
        )
      : [];

    return {
      totals: {
        clubs: clubs.length,
        members: clubs.reduce((sum, c) => sum + c.memberCount, 0),
        events: events.length,
        registrations: regs.filter((r) => r.status === 'registered').length,
        attendanceCheckIns: attendance.length,
        issuedCertificates: certs.filter((c) => c.status === 'issued').length,
      },
      attendanceTrend,
      participationBySemester,
      mostActiveClubs,
      connectedGroups,
    };
  }

  // 7. AUDIT LOG VIEWER (Admin only)
  if (method === 'GET' && segments[0] === 'audit-logs' && segments.length === 1) {
    if (actor.profile.role !== 'admin') {
      throw new ServiceError('Only Admin can read audit logs.', 403);
    }
    const actionFilter = (params.get('action') ?? '').trim().toLowerCase();
    const search = (params.get('search') ?? '').trim().toLowerCase();
    const { page, pageSize } = parsePageParams(params, 15);

    const snap = await getDocs(query(collection(db, 'auditLogs'), limit(400)));
    let logs = snap.docs
      .map((d) => normalizeTimestamps(d.data() as AuditLogItem))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    if (actionFilter && actionFilter !== 'all') {
      logs = logs.filter((l) => l.action.toLowerCase().includes(actionFilter));
    }
    if (search) {
      logs = logs.filter(
        (l) =>
          l.action.toLowerCase().includes(search) ||
          l.targetType.toLowerCase().includes(search) ||
          l.targetId.toLowerCase().includes(search) ||
          l.actorUid.toLowerCase().includes(search),
      );
    }

    return {
      logs: logs.slice((page - 1) * pageSize, page * pageSize),
      total: logs.length,
      page,
      pageSize,
    };
  }

  return null;
}
