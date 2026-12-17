import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  store,
  authRegistry,
  appState,
  ensureCol,
  resetMockState,
  mockFirebaseApp,
  mockFirebaseAuth,
  mockFirebaseFirestore,
} = vi.hoisted(() => {
  const store = new Map<string, Map<string, Record<string, unknown>>>();
  const authRegistry = new Map<
    string,
    { uid: string; email: string; displayName?: string; password?: string }
  >();
  const appState: {
    primaryUser: { uid: string; email: string } | null;
    secondaryUser: { uid: string; email: string } | null;
    apps: Array<{ name: string }>;
    autoIdSeq: number;
    failDeleteCollections: Set<string>;
  } = {
    primaryUser: null,
    secondaryUser: null,
    apps: [],
    autoIdSeq: 0,
    failDeleteCollections: new Set<string>(),
  };

  function ensureCol(name: string): Map<string, Record<string, unknown>> {
    let col = store.get(name);
    if (!col) {
      col = new Map();
      store.set(name, col);
    }
    return col;
  }

  class MockTimestamp {
    private ms: number;
    constructor(ms = Date.now()) {
      this.ms = ms;
    }
    toDate() {
      return new Date(this.ms);
    }
    static now() {
      return new MockTimestamp(Date.now());
    }
  }

  const SERVER_TIMESTAMP_SENTINEL = { __mockServerTimestamp: true };

  function cloneFirestoreValue<T>(val: T): T {
    if (val === null || val === undefined || typeof val !== 'object') return val;
    if (val instanceof MockTimestamp) {
      return new MockTimestamp(val.toDate().getTime()) as unknown as T;
    }
    if ('__mockServerTimestamp' in (val as Record<string, unknown>)) {
      return { __mockServerTimestamp: true } as unknown as T;
    }
    if (Array.isArray(val)) {
      return val.map((item) => cloneFirestoreValue(item)) as unknown as T;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = cloneFirestoreValue(v);
    }
    return out as T;
  }

  function resolveServerTimestamps(val: unknown): unknown {
    if (
      val &&
      typeof val === 'object' &&
      '__mockServerTimestamp' in (val as Record<string, unknown>)
    ) {
      return new MockTimestamp(Date.now());
    }
    if (val instanceof MockTimestamp) {
      return new MockTimestamp(val.toDate().getTime());
    }
    if (Array.isArray(val)) {
      return val.map(resolveServerTimestamps);
    }
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        out[k] = resolveServerTimestamps(v);
      }
      return out;
    }
    return val;
  }

  interface DocRef {
    id: string;
    colName: string;
    path: string;
  }

  interface QueryConstraint {
    kind: 'where' | 'limit';
    field?: string;
    op?: string;
    value?: unknown;
    limitCount?: number;
  }

  interface QueryRef {
    colName: string;
    constraints: QueryConstraint[];
  }

  function makeSnap(colName: string, docId: string, raw?: Record<string, unknown>) {
    return {
      id: docId,
      exists: () => Boolean(raw),
      ref: { id: docId, colName, path: `${colName}/${docId}` } as DocRef,
      data: () => (raw ? cloneFirestoreValue(raw) : undefined),
    };
  }

  function matchesFilter(docData: Record<string, unknown>, c: QueryConstraint): boolean {
    if (c.kind !== 'where' || !c.field) return true;
    const val = docData[c.field];
    if (c.op === '==') return val === c.value;
    if (c.op === 'in' && Array.isArray(c.value)) return c.value.includes(val);
    return true;
  }

  const primaryAuthObj = {
    appName: '[DEFAULT]',
    get currentUser() {
      return appState.primaryUser;
    },
  };

  const secondaryAuthObj = {
    appName: 'ssp-provisioner',
    get currentUser() {
      return appState.secondaryUser;
    },
  };

  const mockFirebaseApp = {
    initializeApp(_cfg: unknown, name = '[DEFAULT]') {
      const existing = appState.apps.find((a) => a.name === name);
      if (existing) return existing;
      const created = { name };
      appState.apps.push(created);
      return created;
    },
    getApps() {
      return appState.apps;
    },
    getApp(name = '[DEFAULT]') {
      return appState.apps.find((a) => a.name === name) ?? appState.apps[0];
    },
  };

  const mockFirebaseAuth = {
    inMemoryPersistence: { type: 'NONE' },
    EmailAuthProvider: {
      credential(email: string, password: string) {
        return { email: email.trim().toLowerCase(), password };
      },
    },
    getAuth(app?: { name: string }) {
      return app?.name === 'ssp-provisioner' ? secondaryAuthObj : primaryAuthObj;
    },
    async setPersistence() {
      return undefined;
    },
    async createUserWithEmailAndPassword(
      authObj: { appName: string },
      email: string,
      password?: string,
    ) {
      const norm = email.trim().toLowerCase();
      if (authRegistry.has(norm)) {
        const err = new Error('auth/email-already-in-use') as Error & { code: string };
        err.code = 'auth/email-already-in-use';
        throw err;
      }
      const uid = `u_${++appState.autoIdSeq}`;
      const user = { uid, email: norm, password };
      authRegistry.set(norm, user);
      if (authObj.appName === 'ssp-provisioner') {
        appState.secondaryUser = { uid, email: norm };
      } else {
        appState.primaryUser = { uid, email: norm };
      }
      return { user: { uid, email: norm } };
    },
    async signInWithEmailAndPassword(
      authObj: { appName: string },
      email: string,
      password?: string,
    ) {
      const norm = email.trim().toLowerCase();
      const found = authRegistry.get(norm);
      if (!found) {
        const err = new Error('auth/user-not-found') as Error & { code: string };
        err.code = 'auth/user-not-found';
        throw err;
      }
      if (found.password !== undefined && found.password !== password) {
        const err = new Error('auth/invalid-credential') as Error & { code: string };
        err.code = 'auth/invalid-credential';
        throw err;
      }
      if (authObj.appName === 'ssp-provisioner') {
        appState.secondaryUser = { uid: found.uid, email: found.email };
      } else {
        appState.primaryUser = { uid: found.uid, email: found.email };
      }
      return { user: { uid: found.uid, email: found.email } };
    },
    async updateProfile() {
      return undefined;
    },
    async signOut(authObj: { appName: string }) {
      if (authObj.appName === 'ssp-provisioner') {
        appState.secondaryUser = null;
      } else {
        appState.primaryUser = null;
      }
    },
    onAuthStateChanged() {
      return () => undefined;
    },
  };

  async function getDocImpl(ref: DocRef) {
    const raw = ensureCol(ref.colName).get(ref.id);
    return makeSnap(ref.colName, ref.id, raw);
  }

  async function setDocImpl(ref: DocRef, data: Record<string, unknown>, opts?: { merge?: boolean }) {
    const col = ensureCol(ref.colName);
    const resolved = resolveServerTimestamps(cloneFirestoreValue(data)) as Record<string, unknown>;
    if (opts?.merge && col.has(ref.id)) {
      col.set(ref.id, { ...col.get(ref.id), ...resolved });
    } else {
      col.set(ref.id, resolved);
    }
  }

  async function updateDocImpl(ref: DocRef, data: Record<string, unknown>) {
    const col = ensureCol(ref.colName);
    const existing = col.get(ref.id) ?? {};
    const resolved = resolveServerTimestamps(cloneFirestoreValue(data)) as Record<string, unknown>;
    col.set(ref.id, { ...existing, ...resolved });
  }

  async function deleteDocImpl(ref: DocRef) {
    if (appState.failDeleteCollections.has(ref.colName)) {
      throw new Error(`Simulated permission failure deleting ${ref.path}`);
    }
    ensureCol(ref.colName).delete(ref.id);
  }

  const mockFirebaseFirestore = {
    Timestamp: MockTimestamp,
    getFirestore() {
      return { _mockDb: true };
    },
    async getDocFromServer(ref: DocRef) {
      return getDocImpl(ref);
    },
    collection(_db: unknown, colName: string) {
      return { colName, constraints: [] } as QueryRef;
    },
    doc(dbOrCol: unknown, pathOrId?: string, ...rest: string[]) {
      if (typeof pathOrId === 'string' && rest.length > 0) {
        const colName = pathOrId;
        const id = rest[0];
        return { id, colName, path: `${colName}/${id}` } as DocRef;
      }
      const q = dbOrCol as QueryRef;
      if (q && q.colName) {
        const id = pathOrId ?? `auto_${++appState.autoIdSeq}`;
        return { id, colName: q.colName, path: `${q.colName}/${id}` } as DocRef;
      }
      throw new Error('Unsupported doc() call in mock');
    },
    where(field: string, op: string, value: unknown): QueryConstraint {
      return { kind: 'where', field, op, value };
    },
    limit(n: number): QueryConstraint {
      return { kind: 'limit', limitCount: n };
    },
    query(target: QueryRef, ...constraints: QueryConstraint[]): QueryRef {
      return {
        colName: target.colName,
        constraints: [...target.constraints, ...constraints],
      };
    },
    serverTimestamp() {
      return SERVER_TIMESTAMP_SENTINEL;
    },
    getDoc: getDocImpl,
    async getDocs(q: QueryRef) {
      const col = ensureCol(q.colName);
      const limitConstraint = q.constraints.find((c) => c.kind === 'limit');
      const maxDocs = limitConstraint?.limitCount ?? 1000;
      const docs = Array.from(col.entries())
        .filter(([, data]) => q.constraints.every((c) => matchesFilter(data, c)))
        .slice(0, maxDocs)
        .map(([id, data]) => makeSnap(q.colName, id, data));
      return {
        docs,
        empty: docs.length === 0,
        size: docs.length,
      };
    },
    setDoc: setDocImpl,
    updateDoc: updateDocImpl,
    deleteDoc: deleteDocImpl,
    writeBatch() {
      const ops: Array<() => Promise<void>> = [];
      return {
        set(ref: DocRef, data: Record<string, unknown>, opts?: { merge?: boolean }) {
          ops.push(() => setDocImpl(ref, data, opts));
        },
        update(ref: DocRef, data: Record<string, unknown>) {
          ops.push(() => updateDocImpl(ref, data));
        },
        delete(ref: DocRef) {
          ops.push(() => deleteDocImpl(ref));
        },
        async commit() {
          for (const op of ops) await op();
        },
      };
    },
    async runTransaction<T>(
      _db: unknown,
      fn: (tx: {
        get: (ref: DocRef) => ReturnType<typeof getDocImpl>;
        set: (ref: DocRef, data: Record<string, unknown>, opts?: { merge?: boolean }) => void;
        update: (ref: DocRef, data: Record<string, unknown>) => void;
        delete: (ref: DocRef) => void;
      }) => Promise<T>,
    ): Promise<T> {
      const ops: Array<() => Promise<void>> = [];
      const tx = {
        get: (ref: DocRef) => getDocImpl(ref),
        set: (ref: DocRef, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
          ops.push(() => setDocImpl(ref, data, opts));
        },
        update: (ref: DocRef, data: Record<string, unknown>) => {
          ops.push(() => updateDocImpl(ref, data));
        },
        delete: (ref: DocRef) => {
          ops.push(() => deleteDocImpl(ref));
        },
      };
      const result = await fn(tx);
      for (const op of ops) await op();
      return result;
    },
  };

  return {
    store,
    authRegistry,
    appState,
    ensureCol,
    resetMockState: () => {
      store.clear();
      authRegistry.clear();
      appState.primaryUser = null;
      appState.secondaryUser = null;
      appState.apps = [];
      appState.autoIdSeq = 0;
      appState.failDeleteCollections.clear();
    },
    mockFirebaseApp,
    mockFirebaseAuth,
    mockFirebaseFirestore,
  };
});

vi.mock('firebase/app', () => mockFirebaseApp);
vi.mock('firebase/auth', () => mockFirebaseAuth);
vi.mock('firebase/firestore', () => mockFirebaseFirestore);

import { handleClientApiRequest } from '../src/services/clientRouter';
import { resetRuntimeConfigCache } from '../src/lib/runtimeConfig';
import { ServiceError } from '../src/services/helpers';
import type { DeleteUserResult } from '../src/shared/types';

async function callClientApi(
  method: string,
  path: string,
  asUid?: string,
  body?: unknown,
): Promise<{ status: number; data: Record<string, unknown>; code?: string; errData?: unknown }> {
  if (asUid) {
    appState.primaryUser = { uid: asUid, email: `${asUid}@ssp.edu.in` };
  } else {
    appState.primaryUser = null;
  }

  try {
    const res = await handleClientApiRequest<Record<string, unknown>>(path, { method, body });
    return { status: method === 'POST' ? 201 : 200, data: res ?? {} };
  } catch (err) {
    if (err instanceof ServiceError) {
      return {
        status: err.status,
        data: { error: err.message },
        code: err.code,
        errData: err.data,
      };
    }
    throw err;
  }
}

function seedAccount(
  uid: string,
  role: 'admin' | 'teacher' | 'student',
  name: string,
  studentId?: string,
) {
  const email = `${uid}@ssp.edu.in`;
  authRegistry.set(email, { uid, email, displayName: name, password: 'OldPassword#99' });
  const now = new Date().toISOString();
  ensureCol('users').set(uid, {
    uid,
    email,
    name,
    role,
    studentId: studentId ?? null,
    department: 'Computer Engineering',
    semester: role === 'student' ? 5 : null,
    phone: null,
    disabled: false,
    mustChangePassword: false,
    createdAt: now,
    updatedAt: now,
    createdBy: 'admin_1',
  });
  ensureCol('directoryProfiles').set(uid, {
    uid,
    email,
    name,
    role,
    studentId: studentId ?? null,
    department: 'Computer Engineering',
    semester: role === 'student' ? 5 : null,
    disabled: false,
    updatedAt: now,
  });
}

describe('Permanent User Deletion, Blocked Login & Re-Add Restoration', () => {
  beforeEach(() => {
    resetMockState();
    resetRuntimeConfigCache();
    vi.unstubAllEnvs();
    seedAccount('admin_1', 'admin', 'SSP Head');
    seedAccount('admin_2', 'admin', 'Deputy Admin');
    seedAccount('teacher_1', 'teacher', 'Prof. Deshmukh');
    seedAccount('student_1', 'student', 'Aarav Mehta', 'SSP24001');
    seedAccount('student_2', 'student', 'Bhavna Joshi', 'SSP24002');
  });

  it('prevents deleting admin accounts or self-deletion', async () => {
    const selfDel = await callClientApi('DELETE', '/api/users/admin_1', 'admin_1');
    expect(selfDel.status).toBe(403);

    const otherAdminDel = await callClientApi('DELETE', '/api/users/admin_2', 'admin_1');
    expect(otherAdminDel.status).toBe(403);

    const nonAdminAttempt = await callClientApi('DELETE', '/api/users/student_1', 'student_2');
    expect(nonAdminAttempt.status).toBe(403);
  });

  it('cascades permanent student deletion, frees seats & promotes waitlist, preserves certificates & attendance, blocks login, and restores same UID on re-add', async () => {
    // Seed club, membership, president, positionAssignment, event, registrations + waitlist, notification, attendance, and certificate
    const clubRes = await callClientApi('POST', '/api/clubs', 'admin_1', {
      name: 'SSP AI Guild',
      category: 'Technical',
      description: 'Applied AI and ML research society on campus.',
      rules: 'Be respectful.',
      contactEmail: 'ai@ssp.edu.in',
      visibility: 'public',
      capacity: 40,
      facultyCoordinatorUid: 'teacher_1',
      presidentUid: 'student_1',
    });
    const clubId = (clubRes.data.club as { id: string }).id;
    const joinCode = clubRes.data.joinCode as string;

    // Student 2 joins as approved member too (club.memberCount becomes 2)
    await callClientApi('POST', `/api/clubs/${clubId}/join-requests`, 'student_2', { joinCode });
    await callClientApi('PATCH', `/api/clubs/${clubId}/memberships/student_2`, 'admin_1', {
      status: 'approved',
    });
    expect(ensureCol('clubs').get(clubId)?.memberCount).toBe(2);
    expect(ensureCol('clubs').get(clubId)?.presidentUid).toBe('student_1');

    // Create published college event with capacity = 1; student_1 registers, student_2 waitlisted
    const now = Date.now();
    const evRes = await callClientApi('POST', '/api/events', 'admin_1', {
      type: 'college',
      title: 'AI Symposium 2026',
      description: 'Campus wide symposium on applied artificial intelligence.',
      category: 'Seminar',
      venue: { name: 'Main Auditorium', lat: 18.5204, lng: 73.8567, radiusMeters: 100 },
      startAt: new Date(now + 86_400_000).toISOString(),
      endAt: new Date(now + 90_000_000).toISOString(),
      registrationOpenAt: new Date(now - 3_600_000).toISOString(),
      registrationCloseAt: new Date(now + 43_200_000).toISOString(),
      capacity: 1,
      eligibility: 'All SSP Students',
      participationMode: 'individual',
      minTeamSize: 1,
      maxTeamSize: 1,
      customQuestions: [],
      visibility: 'public',
    });
    const eventId = (evRes.data.event as { id: string }).id;
    await callClientApi('POST', `/api/events/${eventId}/transition`, 'admin_1', { action: 'submit' });

    const reg1 = await callClientApi('POST', `/api/events/${eventId}/register`, 'student_1', {});
    expect((reg1.data.registration as { status: string }).status).toBe('registered');
    const reg2 = await callClientApi('POST', `/api/events/${eventId}/register`, 'student_2', {});
    expect((reg2.data.registration as { status: string }).status).toBe('waitlisted');

    // Preserve historical attendance & issued certificate for student_1
    ensureCol('attendance').set(`sess_hist_student_1`, {
      id: 'sess_hist_student_1',
      sessionId: 'sess_hist',
      type: 'EVENT',
      targetId: eventId,
      targetTitle: 'AI Symposium 2026',
      uid: 'student_1',
      method: 'qr_gps',
      markedBy: 'student_1',
      checkedInAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
    ensureCol('certificates').set(`${eventId}_student_1_participation`, {
      id: `${eventId}_student_1_participation`,
      certificateNumber: 'SSP-CERT-2026-DEL1',
      eventId,
      eventTitle: 'AI Symposium 2026',
      eventDate: new Date().toISOString(),
      uid: 'student_1',
      recipientName: 'Aarav Mehta',
      type: 'participation',
      signatoryName: 'SSP Head',
      signatoryTitle: 'SSP Head',
      status: 'issued',
      submittedBy: 'admin_1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    ensureCol('publicCertificates').set('SSP-CERT-2026-DEL1', {
      certificateNumber: 'SSP-CERT-2026-DEL1',
      status: 'valid',
      recipientName: 'Aarav Mehta',
      eventTitle: 'AI Symposium 2026',
      eventDate: new Date().toISOString(),
      type: 'participation',
      signatoryName: 'SSP Head',
      signatoryTitle: 'SSP Head',
      issuedAt: new Date().toISOString(),
    });

    // Execute permanent deletion of student_1
    const delRes = await callClientApi('DELETE', '/api/users/student_1', 'admin_1');
    expect(delRes.status).toBe(200);
    const result = delRes.data as unknown as DeleteUserResult;
    expect(result.deleted).toBe(true);
    expect(result.consoleGuidance).toBe(
      'Data deleted. To remove the login account, delete student_1@ssp.edu.in in Firebase Console > Authentication > Users.',
    );
    expect(result.counts.waitlistPromoted).toBe(1);

    // 1. Removed collections
    expect(ensureCol('users').get('student_1')).toBeUndefined();
    expect(ensureCol('directoryProfiles').get('student_1')).toBeUndefined();
    expect(ensureCol('memberships').get(`${clubId}_student_1`)).toBeUndefined();
    expect(ensureCol('clubs').get(clubId)?.memberCount).toBe(1);
    expect(ensureCol('clubs').get(clubId)?.presidentUid).toBeNull();
    expect(
      Array.from(ensureCol('positionAssignments').values()).filter((p) => p.uid === 'student_1'),
    ).toHaveLength(0);
    expect(ensureCol('registrations').get(`${eventId}_student_1`)).toBeUndefined();
    expect(
      Array.from(ensureCol('notifications').values()).filter((n) => n.uid === 'student_1'),
    ).toHaveLength(0);

    // 2. Freed seat & promoted waitlisted student_2
    expect(ensureCol('registrations').get(`${eventId}_student_2`)?.status).toBe('registered');
    expect(ensureCol('eventWaitlist').get(`${eventId}_student_2`)?.status).toBe('promoted');
    expect(ensureCol('events').get(eventId)?.registeredCount).toBe(1);
    expect(ensureCol('events').get(eventId)?.waitlistCount).toBe(0);

    // 3. Preserved attendance & certificates
    expect(ensureCol('attendance').get('sess_hist_student_1')).toBeDefined();
    expect(ensureCol('certificates').get(`${eventId}_student_1_participation`)).toBeDefined();
    expect(ensureCol('publicCertificates').get('SSP-CERT-2026-DEL1')).toBeDefined();

    // 4. deletedUsers tombstone + audit log
    const tomb = ensureCol('deletedUsers').get('student_1');
    expect(tomb).toBeDefined();
    expect(tomb?.email).toBe('student_1@ssp.edu.in');
    expect(tomb?.name).toBe('Aarav Mehta');
    expect(tomb?.role).toBe('student');
    expect(tomb?.studentId).toBe('SSP24001');
    expect(tomb?.deletedBy).toBe('admin_1');
    expect(
      Array.from(ensureCol('auditLogs').values()).some(
        (l) => l.action === 'delete_user' && l.targetId === 'student_1',
      ),
    ).toBe(true);

    // 5. Blocked login: signed-in Auth user without a profile gets "This account has been deleted"
    const blockedMe = await callClientApi('GET', '/api/me', 'student_1');
    expect(blockedMe.status).toBe(403);
    expect(blockedMe.code).toBe('PROFILE_MISSING');
    expect(blockedMe.data.error).toBe('This account has been deleted');

    const blockedClubs = await callClientApi('GET', '/api/clubs', 'student_1');
    expect(blockedClubs.status).toBe(403);
    expect(blockedClubs.data.error).toBe('This account has been deleted');

    // 6. Re-adding the same email recreates profile with the same UID from deletedUsers & old password still applies
    const reAddRes = await callClientApi('POST', '/api/users', 'admin_1', {
      name: 'Aarav Mehta Restored',
      email: 'student_1@ssp.edu.in',
      role: 'student',
      studentId: 'SSP24001',
      department: 'Computer Engineering',
      semester: 6,
    });
    expect(reAddRes.status).toBe(201);
    expect(reAddRes.data.restoredFromDeleted).toBe(true);
    expect((reAddRes.data.user as { uid: string }).uid).toBe('student_1');
    expect(ensureCol('users').get('student_1')?.mustChangePassword).toBe(false);
    expect(ensureCol('directoryProfiles').get('student_1')?.name).toBe('Aarav Mehta Restored');
    expect(ensureCol('deletedUsers').get('student_1')).toBeUndefined();
    expect(authRegistry.get('student_1@ssp.edu.in')?.password).toBe('OldPassword#99');

    // Restored student can log in and access /api/me again
    const restoredMe = await callClientApi('GET', '/api/me', 'student_1');
    expect(restoredMe.status).toBe(200);
  });

  it('clears teacher facultyCoordinator assignments on delete and restores via CSV import using the same UID', async () => {
    const clubRes = await callClientApi('POST', '/api/clubs', 'admin_1', {
      name: 'SSP Robotics',
      category: 'Technical',
      description: 'Autonomous systems club.',
      rules: 'Safety first.',
      contactEmail: 'robo@ssp.edu.in',
      visibility: 'public',
      capacity: 30,
      facultyCoordinatorUid: 'teacher_1',
    });
    const clubId = (clubRes.data.club as { id: string }).id;
    expect(ensureCol('clubs').get(clubId)?.facultyCoordinatorUid).toBe('teacher_1');

    // Delete teacher_1
    const delTeacher = await callClientApi('DELETE', '/api/users/teacher_1', 'admin_1');
    expect(delTeacher.status).toBe(200);
    expect(ensureCol('clubs').get(clubId)?.facultyCoordinatorUid).toBeNull();
    expect(ensureCol('clubs').get(clubId)?.facultyCoordinatorName).toBeNull();
    expect(
      Array.from(ensureCol('facultyAssignments').values()).filter((f) => f.uid === 'teacher_1'),
    ).toHaveLength(0);
    expect(ensureCol('deletedUsers').get('teacher_1')?.role).toBe('teacher');

    // Now delete student_2 and restore student_2 via CSV import
    const delStudent2 = await callClientApi('DELETE', '/api/users/student_2', 'admin_1');
    expect(delStudent2.status).toBe(200);
    expect(ensureCol('deletedUsers').get('student_2')).toBeDefined();

    const csvRes = await callClientApi('POST', '/api/users/import-csv', 'admin_1', {
      rows: [
        {
          rowNumber: 2,
          studentId: 'SSP24002',
          name: 'Bhavna Joshi Restored',
          email: 'student_2@ssp.edu.in',
          department: 'Computer Engineering',
          semester: 6,
        },
      ],
    });
    expect(csvRes.status).toBe(201);
    expect(csvRes.data.repairedCount).toBe(1);
    const repairedRows = csvRes.data.repaired as Array<{ uid: string; reason: string }>;
    expect(repairedRows[0].uid).toBe('student_2');
    expect(repairedRows[0].reason).toContain('old password still applies');
    expect(ensureCol('users').get('student_2')?.uid).toBe('student_2');
    expect(ensureCol('users').get('student_2')?.mustChangePassword).toBe(false);
    expect(ensureCol('deletedUsers').get('student_2')).toBeUndefined();
  });

  it('reports partial failures cleanly and supports idempotent retry without double-decrementing club counts', async () => {
    const clubRes = await callClientApi('POST', '/api/clubs', 'admin_1', {
      name: 'SSP Music Society',
      category: 'Cultural',
      description: 'Campus instrumental and vocal collective.',
      rules: 'Care for instruments.',
      contactEmail: 'music@ssp.edu.in',
      visibility: 'public',
      capacity: 30,
    });
    const clubId = (clubRes.data.club as { id: string }).id;
    const joinCode = clubRes.data.joinCode as string;

    await callClientApi('POST', `/api/clubs/${clubId}/join-requests`, 'student_1', { joinCode });
    await callClientApi('PATCH', `/api/clubs/${clubId}/memberships/student_1`, 'admin_1', {
      status: 'approved',
    });
    expect(ensureCol('clubs').get(clubId)?.memberCount).toBe(1);

    // Seed a notification for student_1 and inject transient delete failure on notifications
    ensureCol('notifications').set('notif_1', {
      id: 'notif_1',
      uid: 'student_1',
      title: 'Welcome',
      body: 'Hello',
      read: false,
      createdAt: new Date().toISOString(),
      createdBy: 'admin_1',
    });
    appState.failDeleteCollections.add('notifications');

    const partialRes = await callClientApi('DELETE', '/api/users/student_1', 'admin_1');
    expect(partialRes.status).toBe(500);
    expect(partialRes.code).toBe('PARTIAL_DELETE_FAILURE');
    const partial = partialRes.errData as DeleteUserResult;
    expect(partial.failedSteps).toHaveLength(1);
    expect(partial.failedSteps[0].step).toBe('notifications');
    expect(ensureCol('clubs').get(clubId)?.memberCount).toBe(0);
    expect(ensureCol('notifications').get('notif_1')).toBeDefined();
    expect(ensureCol('deletedUsers').get('student_1')).toBeDefined();

    // Clear failure and retry deletion
    appState.failDeleteCollections.delete('notifications');
    const retryRes = await callClientApi('DELETE', '/api/users/student_1', 'admin_1');
    expect(retryRes.status).toBe(200);
    expect((retryRes.data as unknown as DeleteUserResult).deleted).toBe(true);
    expect(ensureCol('notifications').get('notif_1')).toBeUndefined();
    expect(ensureCol('clubs').get(clubId)?.memberCount).toBe(0);
  });
});
