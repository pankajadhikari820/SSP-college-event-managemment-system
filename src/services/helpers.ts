import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, normalizeTimestamps, OperationType } from '../lib/firebase';
import { getRuntimeFirebaseConfig, reportAuthDiagnostic } from '../lib/runtimeConfig';
import { parseCsvToRecords } from '../shared/csv';
import type { ClubMembership, ClubPermission, UserProfile } from '../shared/types';

export class ServiceError extends Error {
  status: number;
  code?: string;
  data?: unknown;

  constructor(message: string, status: number, code?: string, data?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export interface AuthenticatedActor {
  uid: string;
  email: string;
  profile: UserProfile;
}

export const REQUIRED_USER_PROFILE_FIELDS = [
  'uid',
  'email',
  'name',
  'role',
  'disabled',
  'createdAt',
  'updatedAt',
  'createdBy',
] as const;

function isTimestampLike(val: unknown): boolean {
  if (!val || typeof val !== 'object') return false;
  return typeof (val as { toDate?: unknown }).toDate === 'function';
}

export function inspectUserProfileFields(
  raw: Record<string, unknown> | undefined,
  expectedUid: string,
): string[] {
  if (!raw) return ['document_missing'];
  const missing: string[] = [];

  if (typeof raw.uid !== 'string' || raw.uid !== expectedUid) missing.push('uid');
  if (typeof raw.email !== 'string' || raw.email.trim().length < 3) missing.push('email');
  if (typeof raw.name !== 'string' || raw.name.trim().length < 2) missing.push('name');
  if (
    raw.role !== 'admin' &&
    raw.role !== 'teacher' &&
    raw.role !== 'staff' &&
    raw.role !== 'student'
  ) {
    missing.push('role');
  }
  if (typeof raw.disabled !== 'boolean') missing.push('disabled');
  if (!isTimestampLike(raw.createdAt) && typeof raw.createdAt !== 'string') {
    missing.push('createdAt');
  }
  if (!isTimestampLike(raw.updatedAt) && typeof raw.updatedAt !== 'string') {
    missing.push('updatedAt');
  }
  if (typeof raw.createdBy !== 'string' || raw.createdBy.trim().length === 0) {
    missing.push('createdBy');
  }

  return missing;
}

export function requiresFirstLoginPasswordSetup(
  profile:
    | Pick<UserProfile, 'role' | 'mustChangePassword' | 'accountStatus' | 'firstLoginCompleted'>
    | null
    | undefined,
): boolean {
  if (!profile) return false;
  // Admin account and Admin authentication flow are strictly exempt from first-login password setup.
  if (profile.role === 'admin') return false;
  return Boolean(
    profile.mustChangePassword ||
      profile.accountStatus === 'FIRST_LOGIN_PENDING' ||
      profile.firstLoginCompleted === false,
  );
}

const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomIndices(count: number): Uint8Array {
  const bytes = new Uint8Array(count);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function generateConfirmationCode(prefix = 'REG'): string {
  const bytes = randomIndices(6);
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += JOIN_CODE_ALPHABET[bytes[i] % JOIN_CODE_ALPHABET.length];
  }
  return `SSP-${prefix}-${code}`;
}

export function generateJoinCode(): string {
  const bytes = randomIndices(9);
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 3; i += 1) {
    part1 += JOIN_CODE_ALPHABET[bytes[i] % JOIN_CODE_ALPHABET.length];
  }
  for (let i = 3; i < 9; i += 1) {
    part2 += JOIN_CODE_ALPHABET[bytes[i] % JOIN_CODE_ALPHABET.length];
  }
  return `SSP-${part1}-${part2}`;
}

export function parsePageParams(params: URLSearchParams, defaultSize = 12): {
  page: number;
  pageSize: number;
} {
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const pageSize = Math.min(
    50,
    Math.max(1, Number.parseInt(params.get('pageSize') ?? String(defaultSize), 10) || defaultSize),
  );
  return { page, pageSize };
}

export async function requireAuthenticatedActor(): Promise<AuthenticatedActor> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new ServiceError('Authentication required.', 401);
  }
  const path = `users/${currentUser.uid}`;
  const runtimeCfg = await getRuntimeFirebaseConfig();
  const authEmail = (currentUser.email ?? '').trim().toLowerCase();

  let snap;
  try {
    snap = await getDoc(doc(db, 'users', currentUser.uid));
  } catch (err) {
    await reportAuthDiagnostic({
      event: 'auth_profile_read_error',
      projectId: runtimeCfg.projectId,
      databaseId: runtimeCfg.databaseId,
      uid: currentUser.uid,
      email: authEmail,
      code: 'PROFILE_READ_FAILED',
      missingFields: [],
      reason: err instanceof Error ? err.message : 'Unable to read users/{uid} document',
    });
    handleFirestoreError(err, OperationType.GET, path);
  }

  const rawData = snap.exists() ? (snap.data() as Record<string, unknown>) : undefined;
  const missingFields = inspectUserProfileFields(rawData, currentUser.uid);
  const isConfiguredAdminEmail = Boolean(
    runtimeCfg.adminEmail && authEmail && authEmail === runtimeCfg.adminEmail,
  );
  const needsAdminRepair =
    isConfiguredAdminEmail &&
    (!snap.exists() ||
      missingFields.length > 0 ||
      rawData?.role !== 'admin' ||
      rawData?.disabled === true ||
      !isTimestampLike(rawData?.createdAt) ||
      !isTimestampLike(rawData?.updatedAt));

  if (needsAdminRepair) {
    const repairReasons = [...missingFields];
    if (rawData && rawData.role !== 'admin') repairReasons.push('role!=admin');
    if (rawData && rawData.disabled === true) repairReasons.push('disabled==true');
    if (rawData && !isTimestampLike(rawData.createdAt)) repairReasons.push('createdAt!=Timestamp');

    try {
      const existingName =
        typeof rawData?.name === 'string' && rawData.name.trim().length >= 2
          ? rawData.name.trim()
          : (currentUser as { displayName?: string | null }).displayName?.trim() || 'SSP Head';
      const existingDept =
        typeof rawData?.department === 'string' && rawData.department.trim().length > 0
          ? rawData.department.trim()
          : 'Administration';
      const existingPhone =
        typeof rawData?.phone === 'string' && rawData.phone.trim().length > 0
          ? rawData.phone.trim()
          : null;
      const existingCreatedBy =
        typeof rawData?.createdBy === 'string' && rawData.createdBy.trim().length > 0
          ? rawData.createdBy.trim()
          : currentUser.uid;

      const bootstrapSnap = await getDoc(doc(db, 'settings', 'bootstrap'));
      const batch = writeBatch(db);
      const adminProfileFields = {
        uid: currentUser.uid,
        email: authEmail,
        name: existingName,
        role: 'admin' as const,
        studentId: null,
        department: existingDept,
        semester: null,
        phone: existingPhone,
        disabled: false,
        mustChangePassword: false,
        firstLoginCompleted: true,
        accountStatus: 'ACTIVE' as const,
        createdBy: existingCreatedBy,
      };

      batch.set(doc(db, 'users', currentUser.uid), {
        ...adminProfileFields,
        createdAt: isTimestampLike(rawData?.createdAt) ? rawData!.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'directoryProfiles', currentUser.uid), toDirectoryProjection(adminProfileFields));

      if (!bootstrapSnap.exists()) {
        batch.set(doc(db, 'settings', 'bootstrap'), {
          id: 'bootstrap',
          initialized: true,
          initializedBy: currentUser.uid,
          adminEmail: authEmail,
          updatedAt: serverTimestamp(),
          updatedBy: currentUser.uid,
        });
      } else {
        const bData = bootstrapSnap.data() as Record<string, unknown>;
        if (bData.adminEmail !== authEmail) {
          batch.update(doc(db, 'settings', 'bootstrap'), {
            adminEmail: authEmail,
            updatedAt: serverTimestamp(),
            updatedBy: currentUser.uid,
          });
        }
      }

      await batch.commit();
      snap = await getDoc(doc(db, 'users', currentUser.uid));

      await reportAuthDiagnostic({
        event: 'auth_admin_profile_repaired',
        projectId: runtimeCfg.projectId,
        databaseId: runtimeCfg.databaseId,
        uid: currentUser.uid,
        email: authEmail,
        code: 'ADMIN_PROFILE_REPAIRED',
        missingFields: repairReasons,
        reason: `Auto-provisioned or repaired ADMIN_EMAIL profile on login (${repairReasons.join(', ')})`,
      });
    } catch (repairErr) {
      const reasonMsg =
        repairErr instanceof Error ? repairErr.message : 'Admin auto-provision/repair failed';
      await reportAuthDiagnostic({
        event: 'auth_admin_profile_repair_failed',
        projectId: runtimeCfg.projectId,
        databaseId: runtimeCfg.databaseId,
        uid: currentUser.uid,
        email: authEmail,
        code: 'ADMIN_PROFILE_REPAIR_FAILED',
        missingFields: repairReasons,
        reason: reasonMsg,
      });
      throw new ServiceError(
        `Unable to provision Admin profile in Firestore (${runtimeCfg.projectId}/${runtimeCfg.databaseId}): ${reasonMsg}`,
        403,
        'ADMIN_PROFILE_REPAIR_FAILED',
      );
    }
  }

  if (!snap.exists()) {
    await reportAuthDiagnostic({
      event: 'auth_profile_missing',
      projectId: runtimeCfg.projectId,
      databaseId: runtimeCfg.databaseId,
      uid: currentUser.uid,
      email: authEmail,
      code: 'PROFILE_MISSING',
      missingFields: ['document_missing'],
      reason: `Document users/${currentUser.uid} does not exist and signed-in email does not match ADMIN_EMAIL (${runtimeCfg.adminEmail ?? 'unset'}).`,
    });
    throw new ServiceError(
      'This account has been deleted',
      403,
      'PROFILE_MISSING',
    );
  }

  const finalRaw = snap.data() as Record<string, unknown>;
  const remainingMissing = inspectUserProfileFields(finalRaw, currentUser.uid);
  if (remainingMissing.length > 0) {
    await reportAuthDiagnostic({
      event: 'auth_profile_incomplete',
      projectId: runtimeCfg.projectId,
      databaseId: runtimeCfg.databaseId,
      uid: currentUser.uid,
      email: authEmail,
      code: 'PROFILE_INVALID',
      missingFields: remainingMissing,
      reason: `Document users/${currentUser.uid} is missing required fields: ${remainingMissing.join(', ')}`,
    });
    throw new ServiceError(
      `Account profile is incomplete (missing: ${remainingMissing.join(', ')}). Contact the SSP Head (Admin).`,
      403,
      'PROFILE_INVALID',
    );
  }

  const profile = normalizeTimestamps(finalRaw as unknown as UserProfile);
  if (profile.disabled) {
    await reportAuthDiagnostic({
      event: 'auth_account_disabled',
      projectId: runtimeCfg.projectId,
      databaseId: runtimeCfg.databaseId,
      uid: currentUser.uid,
      email: authEmail,
      code: 'ACCOUNT_DISABLED',
      missingFields: [],
      reason: 'User account has disabled=true on users/{uid}.',
    });
    throw new ServiceError('Your SSP account has been disabled.', 403, 'ACCOUNT_DISABLED');
  }
  return {
    uid: currentUser.uid,
    email: currentUser.email ?? profile.email,
    profile,
  };
}

export async function getClubOfficerMembership(
  clubId: string,
  uid: string,
): Promise<ClubMembership | null> {
  const path = `memberships/${clubId}_${uid}`;
  try {
    const snap = await getDoc(doc(db, 'memberships', `${clubId}_${uid}`));
    if (!snap.exists()) return null;
    const membership = normalizeTimestamps(snap.data() as ClubMembership);
    if (membership.status !== 'approved') return null;
    return membership;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function hasClubPermission(
  membership: ClubMembership | null | undefined,
  permission: ClubPermission,
): boolean {
  if (!membership || membership.status !== 'approved') return false;
  return Array.isArray(membership.permissions) && membership.permissions.includes(permission);
}

export async function getStudentApprovedClubIds(uid: string): Promise<string[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'memberships'),
        where('uid', '==', uid),
        where('status', '==', 'approved'),
      ),
    );
    return snap.docs.map((d) => (d.data() as ClubMembership).clubId);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'memberships');
  }
}

export async function getCoordinatorClubIds(uid: string): Promise<string[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'clubs'), where('facultyCoordinatorUid', '==', uid)),
    );
    return snap.docs.map((d) => d.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'clubs');
  }
}

export async function getOfficerPermittedClubIds(
  uid: string,
  permissions: ClubPermission[],
): Promise<string[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'memberships'),
        where('uid', '==', uid),
        where('status', '==', 'approved'),
      ),
    );
    return snap.docs
      .map((d) => d.data() as ClubMembership)
      .filter((m) => permissions.some((p) => hasClubPermission(m, p)))
      .map((m) => m.clubId);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'memberships');
  }
}

export function toDirectoryProjection(profile: {
  uid: string;
  email: string;
  name: string;
  role: string;
  studentId?: string | null;
  department?: string | null;
  semester?: number | null;
  disabled: boolean;
}): DocumentData {
  return {
    uid: profile.uid,
    email: profile.email,
    name: profile.name,
    role: profile.role,
    studentId: profile.studentId ?? null,
    department: profile.department ?? null,
    semester: profile.semester ?? null,
    disabled: profile.disabled,
    updatedAt: serverTimestamp(),
  };
}

export async function writeAuditLog(
  actorUid: string,
  action: string,
  targetType: string,
  targetId: string,
  details?: Record<string, unknown>,
): Promise<void> {
  const ref = doc(collection(db, 'auditLogs'));
  try {
    await setDoc(ref, {
      id: ref.id,
      actorUid,
      action,
      targetType,
      targetId,
      details: details ?? {},
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `auditLogs/${ref.id}`);
  }
}

export async function createNotification(
  actorUid: string,
  targetUid: string,
  title: string,
  body: string,
  link?: string,
): Promise<void> {
  const ref = doc(collection(db, 'notifications'));
  try {
    await setDoc(ref, {
      id: ref.id,
      uid: targetUid,
      title: title.slice(0, 160),
      body: body.slice(0, 500),
      link: link ? link.slice(0, 256) : null,
      read: false,
      createdAt: serverTimestamp(),
      createdBy: actorUid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${ref.id}`);
  }
}

// Client-side join-code throttle helper (note: enforced in browser state; rules enforce allow list: admin only)
const joinCodeFailures = new Map<string, { count: number; windowStart: number }>();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_JOIN_CODE_FAILURES = 5;

export function checkJoinCodeRateLimit(uid: string): {
  allowed: boolean;
  retryAfterSeconds?: number;
} {
  const entry = joinCodeFailures.get(uid);
  if (!entry) return { allowed: true };
  const now = Date.now();
  if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    joinCodeFailures.delete(uid);
    return { allowed: true };
  }
  if (entry.count >= MAX_JOIN_CODE_FAILURES) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((RATE_LIMIT_WINDOW_MS - (now - entry.windowStart)) / 1000),
    };
  }
  return { allowed: true };
}

export function recordJoinCodeFailure(uid: string): void {
  const now = Date.now();
  const entry = joinCodeFailures.get(uid);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    joinCodeFailures.set(uid, { count: 1, windowStart: now });
  } else {
    entry.count += 1;
  }
}

export function clearJoinCodeFailures(uid: string): void {
  joinCodeFailures.delete(uid);
}

/**
 * Parses CSV text into raw string records using standard RFC-4180 quote handling.
 */
export function parseCsv(csvText: string): Array<Record<string, string>> {
  return parseCsvToRecords(csvText).records;
}

export async function checkEventEligibility(
  session: { type: 'EVENT' | 'PRACTICE'; targetId: string; clubId?: string | null },
  uid: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (session.type === 'EVENT') {
    const [evSnap, regSnap] = await Promise.all([
      getDoc(doc(db, 'events', session.targetId)),
      getDoc(doc(db, 'registrations', `${session.targetId}_${uid}`)),
    ]);
    if (!evSnap.exists()) {
      return { ok: false, reason: 'Associated event no longer exists.' };
    }
    const ev = evSnap.data() as { status: string };
    if (ev.status === 'cancelled' || ev.status === 'rejected') {
      return { ok: false, reason: `Cannot check in because the event is ${ev.status}.` };
    }
    if (!regSnap.exists()) {
      return { ok: false, reason: 'You must be registered for this event to check in.' };
    }
    const reg = regSnap.data() as { status: string };
    if (reg.status !== 'registered') {
      return {
        ok: false,
        reason: `Only confirmed registrations can check in (current status: ${reg.status}).`,
      };
    }
    return { ok: true };
  }

  if (!session.clubId) {
    return { ok: false, reason: 'Practice session is missing club reference.' };
  }
  const memSnap = await getDoc(doc(db, 'memberships', `${session.clubId}_${uid}`));
  if (!memSnap.exists()) {
    return { ok: false, reason: 'Only approved club members can check in to practice sessions.' };
  }
  const mem = memSnap.data() as ClubMembership;
  if (mem.status !== 'approved') {
    return { ok: false, reason: `Membership status is ${mem.status}; approved membership required.` };
  }
  return { ok: true };
}

export function buildStudentSnapshot(u: Pick<UserProfile, 'uid' | 'name' | 'email' | 'studentId' | 'department' | 'semester'> & { disabled?: boolean }) {
  return {
    uid: u.uid,
    name: u.name,
    email: u.email,
    studentId: u.studentId ?? null,
    department: u.department ?? null,
    semester: u.semester ?? null,
    disabled: Boolean(u.disabled),
  };
}
