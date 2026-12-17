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
    resetEmailsSent: string[];
  } = {
    primaryUser: null,
    secondaryUser: null,
    apps: [],
    autoIdSeq: 0,
    resetEmailsSent: [],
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
    async updateProfile(user: { uid: string; email: string }, profile: { displayName?: string }) {
      const rec = authRegistry.get(user.email);
      if (rec && profile.displayName) {
        rec.displayName = profile.displayName;
      }
    },
    async updatePassword(user: { uid: string; email: string }, newPassword: string) {
      const rec = authRegistry.get(user.email.trim().toLowerCase());
      if (!rec) throw new Error('auth/user-not-found');
      rec.password = newPassword;
    },
    async reauthenticateWithCredential(
      user: { uid: string; email: string },
      cred: { email: string; password: string },
    ) {
      const rec = authRegistry.get(user.email.trim().toLowerCase());
      if (!rec || (rec.password !== undefined && rec.password !== cred.password)) {
        const err = new Error('auth/invalid-credential') as Error & { code: string };
        err.code = 'auth/invalid-credential';
        throw err;
      }
      return { user };
    },
    async sendPasswordResetEmail(_authObj: unknown, email: string) {
      appState.resetEmailsSent.push(email.trim().toLowerCase());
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
      appState.resetEmailsSent = [];
    },
    mockFirebaseApp,
    mockFirebaseAuth,
    mockFirebaseFirestore,
  };
});

vi.mock('firebase/app', () => mockFirebaseApp);
vi.mock('firebase/auth', () => mockFirebaseAuth);
vi.mock('firebase/firestore', () => mockFirebaseFirestore);

import {
  bootstrapFirstAdmin,
  handleClientApiRequest,
  isBootstrapInitialized,
} from '../src/services/clientRouter';
import { resetRuntimeConfigCache } from '../src/lib/runtimeConfig';
import {
  REQUIRED_USER_PROFILE_FIELDS,
  requiresFirstLoginPasswordSetup,
  ServiceError,
} from '../src/services/helpers';
import { previewStudentCsv } from '../src/shared/csv';
import { deriveAttendanceQrToken, parseAttendanceQrPayload, QR_SLOT_MS } from '../src/services/qrCrypto';
import { resolveRuntimeFirebaseAlignment } from '../server';

async function callClientApi(
  method: string,
  path: string,
  asUid?: string,
  body?: unknown,
): Promise<{ status: number; data: Record<string, unknown> }> {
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
      return { status: err.status, data: { error: err.message } };
    }
    throw err;
  }
}

function seedAccount(
  uid: string,
  role: 'admin' | 'teacher' | 'student' | 'staff',
  name: string,
  studentId?: string,
  disabled = false,
) {
  const email = `${uid}@ssp.edu.in`;
  authRegistry.set(email, { uid, email, displayName: name, password: 'ExistingUser@123' });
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
    disabled,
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
    disabled,
    updatedAt: now,
  });
}

describe('Client-SDK Governance, Security & Lifecycle Workflows', () => {
  beforeEach(() => {
    resetMockState();
    resetRuntimeConfigCache();
    vi.unstubAllEnvs();
    seedAccount('admin_1', 'admin', 'SSP Head');
    seedAccount('teacher_1', 'teacher', 'Prof. Kulkarni');
    seedAccount('teacher_2', 'teacher', 'Prof. Deshmukh');
    seedAccount('student_1', 'student', 'Aarav Mehta', 'SSP24001');
    seedAccount('student_2', 'student', 'Bhavna Joshi', 'SSP24002');
    seedAccount('student_3', 'student', 'Chirag Nair', 'SSP24003');
    seedAccount('disabled_u', 'student', 'Blocked User', 'SSP24099', true);
  });

  it('supports one-time first-admin bootstrap and secondary-app provisioning without dropping Admin session', async () => {
    expect(await isBootstrapInitialized()).toBe(false);
    await bootstrapFirstAdmin({
      name: 'Initial Head',
      email: 'head.init@ssp.edu.in',
      password: 'StrongPassword123!',
    });
    expect(await isBootstrapInitialized()).toBe(true);
    expect(appState.primaryUser?.email).toBe('head.init@ssp.edu.in');

    // Second bootstrap attempt is blocked
    await expect(
      bootstrapFirstAdmin({
        name: 'Rogue Admin',
        email: 'rogue@ssp.edu.in',
        password: 'StrongPassword123!',
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Admin creates a new student, teacher, and staff via secondary app with "admin123" and stays logged in
    const createRes = await callClientApi('POST', '/api/users', 'admin_1', {
      name: 'Neha Verma',
      email: 'neha.verma@ssp.edu.in',
      role: 'student',
      studentId: 'SSP24055',
      department: 'IT',
      semester: 3,
    });
    expect(createRes.status).toBe(201);
    const nehaUser = createRes.data.user as {
      uid: string;
      mustChangePassword?: boolean;
      firstLoginCompleted?: boolean;
      accountStatus?: string;
    };
    expect(nehaUser.mustChangePassword).toBe(true);
    expect(nehaUser.firstLoginCompleted).toBe(false);
    expect(nehaUser.accountStatus).toBe('FIRST_LOGIN_PENDING');
    expect(authRegistry.get('neha.verma@ssp.edu.in')?.password).toBe('admin123');
    expect(appState.primaryUser?.uid).toBe('admin_1');
    expect(appState.secondaryUser).toBeNull();
    expect(appState.resetEmailsSent).toEqual([]);

    const createTeacherRes = await callClientApi('POST', '/api/users', 'admin_1', {
      name: 'Prof. Arjun Nair',
      email: 'arjun.nair@ssp.edu.in',
      role: 'teacher',
      department: 'CSE',
    });
    expect(createTeacherRes.status).toBe(201);
    const teacherUser = createTeacherRes.data.user as {
      uid: string;
      mustChangePassword?: boolean;
      firstLoginCompleted?: boolean;
      accountStatus?: string;
    };
    expect(teacherUser.mustChangePassword).toBe(true);
    expect(teacherUser.firstLoginCompleted).toBe(false);
    expect(teacherUser.accountStatus).toBe('FIRST_LOGIN_PENDING');
    expect(authRegistry.get('arjun.nair@ssp.edu.in')?.password).toBe('admin123');

    const createStaffRes = await callClientApi('POST', '/api/users', 'admin_1', {
      name: 'Ramesh Joshi',
      email: 'ramesh.staff@ssp.edu.in',
      role: 'staff',
      department: 'Registrar Office',
    });
    expect(createStaffRes.status).toBe(201);
    const staffUser = createStaffRes.data.user as {
      uid: string;
      mustChangePassword?: boolean;
      firstLoginCompleted?: boolean;
      accountStatus?: string;
    };
    expect(staffUser.mustChangePassword).toBe(true);
    expect(staffUser.firstLoginCompleted).toBe(false);
    expect(staffUser.accountStatus).toBe('FIRST_LOGIN_PENDING');
    expect(authRegistry.get('ramesh.staff@ssp.edu.in')?.password).toBe('admin123');
    expect(appState.resetEmailsSent).toEqual([]);

    // Admin is strictly exempt from first-login password setup even if stale flags exist
    expect(
      requiresFirstLoginPasswordSetup({
        role: 'admin',
        mustChangePassword: true,
        accountStatus: 'FIRST_LOGIN_PENDING',
      }),
    ).toBe(false);
    const adminMe = await callClientApi('GET', '/api/me', 'admin_1');
    expect(adminMe.status).toBe(200);
    expect(
      requiresFirstLoginPasswordSetup(
        adminMe.data.profile as { role: 'admin'; mustChangePassword?: boolean; accountStatus?: 'ACTIVE' },
      ),
    ).toBe(false);

    // Admin password-reset endpoint is removed in Starter-Tier Client-SDK mode
    const removedResetRes = await callClientApi(
      'POST',
      `/api/users/${nehaUser.uid}/reset-password`,
      'admin_1',
    );
    expect(removedResetRes.status).toBe(404);

    // CSV bulk import (even without password column) uses HashSet dedup, sets admin123 + FIRST_LOGIN_PENDING, and preserves Admin session
    const csvRes = await callClientApi('POST', '/api/users/import-csv', 'admin_1', {
      csvText: [
        'studentId,name,email,department,semester',
        'SSP24060,Kiran Rao,kiran@ssp.edu.in,CSE,4',
        'SSP24061,Kiran Dup,kiran@ssp.edu.in,CSE,4',
      ].join('\n'),
    });
    expect(csvRes.status).toBe(201);
    expect(csvRes.data.createdCount).toBe(1);
    expect(csvRes.data.duplicateCount).toBe(1);
    expect(authRegistry.get('kiran@ssp.edu.in')?.password).toBe('admin123');
    const kiranUid = authRegistry.get('kiran@ssp.edu.in')!.uid;
    expect(ensureCol('users').get(kiranUid)?.mustChangePassword).toBe(true);
    expect(ensureCol('users').get(kiranUid)?.firstLoginCompleted).toBe(false);
    expect(ensureCol('users').get(kiranUid)?.accountStatus).toBe('FIRST_LOGIN_PENDING');
    expect(appState.resetEmailsSent).toEqual([]);
    expect(appState.primaryUser?.uid).toBe('admin_1');

    // First login as Neha (Student) with "admin123": portal APIs are blocked until password is changed
    await mockFirebaseAuth.signInWithEmailAndPassword(
      mockFirebaseAuth.getAuth(),
      'neha.verma@ssp.edu.in',
      'admin123',
    );
    appState.primaryUser = { uid: nehaUser.uid, email: 'neha.verma@ssp.edu.in' };
    const mePending = await handleClientApiRequest<{
      profile: { role: 'student'; mustChangePassword?: boolean; firstLoginCompleted?: boolean; accountStatus?: 'FIRST_LOGIN_PENDING' | 'ACTIVE' };
      workspaces: unknown[];
    }>('/api/me');
    expect(requiresFirstLoginPasswordSetup(mePending.profile)).toBe(true);
    expect(mePending.profile.accountStatus).toBe('FIRST_LOGIN_PENDING');
    expect(mePending.profile.firstLoginCompleted).toBe(false);
    expect(mePending.workspaces).toEqual([]);

    await expect(handleClientApiRequest('/api/clubs')).rejects.toMatchObject({
      status: 403,
      code: 'PASSWORD_CHANGE_REQUIRED',
    });

    // Complete password change (Auth updatePassword + /api/auth/complete-password-change + signOut)
    await mockFirebaseAuth.updatePassword(
      { uid: nehaUser.uid, email: 'neha.verma@ssp.edu.in' },
      'NehaSecure#2026',
    );
    const completeRes = await handleClientApiRequest<{ ok: boolean }>('/api/auth/complete-password-change', {
      method: 'POST',
    });
    expect(completeRes.ok).toBe(true);
    expect(ensureCol('users').get(nehaUser.uid)?.mustChangePassword).toBe(false);
    expect(ensureCol('users').get(nehaUser.uid)?.firstLoginCompleted).toBe(true);
    expect(ensureCol('users').get(nehaUser.uid)?.accountStatus).toBe('ACTIVE');

    // Sign out after password change -> old password rejected, new password succeeds
    await mockFirebaseAuth.signOut(mockFirebaseAuth.getAuth());
    await expect(
      mockFirebaseAuth.signInWithEmailAndPassword(
        mockFirebaseAuth.getAuth(),
        'neha.verma@ssp.edu.in',
        'admin123',
      ),
    ).rejects.toMatchObject({ code: 'auth/invalid-credential' });
    await mockFirebaseAuth.signInWithEmailAndPassword(
      mockFirebaseAuth.getAuth(),
      'neha.verma@ssp.edu.in',
      'NehaSecure#2026',
    );
    const meAfter = await handleClientApiRequest<{
      profile: { role: 'student'; mustChangePassword?: boolean; firstLoginCompleted?: boolean; accountStatus?: 'FIRST_LOGIN_PENDING' | 'ACTIVE' };
    }>('/api/me');
    expect(requiresFirstLoginPasswordSetup(meAfter.profile)).toBe(false);
    expect(meAfter.profile.accountStatus).toBe('ACTIVE');
    expect(meAfter.profile.firstLoginCompleted).toBe(true);
    const clubsAfter = await handleClientApiRequest<{ clubs: unknown[] }>('/api/clubs');
    expect(Array.isArray(clubsAfter.clubs)).toBe(true);

    // Same first-login flow works for Staff and Teacher roles
    for (const acct of [
      { email: 'ramesh.staff@ssp.edu.in', uid: staffUser.uid, newPass: 'StaffPass#2026' },
      { email: 'arjun.nair@ssp.edu.in', uid: teacherUser.uid, newPass: 'TeacherPass#2026' },
    ]) {
      await mockFirebaseAuth.signInWithEmailAndPassword(mockFirebaseAuth.getAuth(), acct.email, 'admin123');
      await expect(handleClientApiRequest('/api/events')).rejects.toMatchObject({
        status: 403,
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
      await mockFirebaseAuth.updatePassword({ uid: acct.uid, email: acct.email }, acct.newPass);
      await handleClientApiRequest('/api/auth/complete-password-change', { method: 'POST' });
      await mockFirebaseAuth.signOut(mockFirebaseAuth.getAuth());
      await mockFirebaseAuth.signInWithEmailAndPassword(mockFirebaseAuth.getAuth(), acct.email, acct.newPass);
      const eventsOk = await handleClientApiRequest<{ events: unknown[] }>('/api/events');
      expect(Array.isArray(eventsOk.events)).toBe(true);
      const actProfileOk = await handleClientApiRequest<{ student: { uid: string } }>('/api/activity-profile').catch(
        (e) => e,
      );
      if (acct.email.includes('staff')) {
        expect((actProfileOk as { student: { uid: string } }).student.uid).toBe(acct.uid);
      }
    }

    // Forgot Password sends reset email ONLY when explicitly requested
    expect(appState.resetEmailsSent).toEqual([]);
    await mockFirebaseAuth.sendPasswordResetEmail(mockFirebaseAuth.getAuth(), 'neha.verma@ssp.edu.in');
    expect(appState.resetEmailsSent).toEqual(['neha.verma@ssp.edu.in']);

    // Existing users without mustChangePassword remain unaffected
    const existingStudentClubs = await callClientApi('GET', '/api/clubs', 'student_1');
    expect(existingStudentClubs.status).toBe(200);
  });

  it('rejects unauthorized requests, disabled accounts, and expired/tampered rotating QR tokens', async () => {
    const noAuth = await callClientApi('GET', '/api/me');
    expect(noAuth.status).toBe(401);

    const disabledRes = await callClientApi('GET', '/api/me', 'disabled_u');
    expect(disabledRes.status).toBe(403);

    const nonAdminClub = await callClientApi('POST', '/api/clubs', 'student_1', {
      name: 'Unauthorized Club',
    });
    expect(nonAdminClub.status).toBe(403);

    // Expired & malformed QR validation
    const now = Date.now();
    const expiredQr = await deriveAttendanceQrToken('sess_1', 'seed_abc', now - QR_SLOT_MS * 2);
    const expiredCheck = parseAttendanceQrPayload(expiredQr.payload, now);
    expect(expiredCheck.valid).toBe(false);

    const malformedCheck = parseAttendanceQrPayload('INVALID:PAYLOAD', now);
    expect(malformedCheck.valid).toBe(false);
  });

  it('completes full lifecycle: club -> join -> approval -> event -> registration/waitlist -> QR+GPS -> certificate -> revoke -> public verify', async () => {
    // 1. Admin creates club with teacher_1 as coordinator & student_1 as President
    const clubRes = await callClientApi('POST', '/api/clubs', 'admin_1', {
      name: 'SSP Robotics Guild',
      category: 'Technical',
      description: 'Autonomous robotics and embedded engineering club at SSP.',
      rules: 'Attend weekly lab safety briefings.',
      contactEmail: 'robotics@ssp.edu.in',
      visibility: 'public',
      capacity: 50,
      facultyCoordinatorUid: 'teacher_1',
      presidentUid: 'student_1',
    });
    expect(clubRes.status).toBe(201);
    const clubId = (clubRes.data.club as { id: string }).id;
    const joinCode = clubRes.data.joinCode as string;
    expect(joinCode).toMatch(/^SSP-[A-Z0-9]{3}-[A-Z0-9]{6}$/);

    // 2. Replace coordinator preserves old record and notifies both teachers
    const replaceRes = await callClientApi('POST', `/api/clubs/${clubId}/coordinator`, 'admin_1', {
      facultyCoordinatorUid: 'teacher_2',
    });
    expect(replaceRes.status).toBe(201);
    const faDocs = Array.from(ensureCol('facultyAssignments').values());
    expect(faDocs).toHaveLength(2);
    expect(faDocs.find((f) => f.uid === 'teacher_1')?.active).toBe(false);
    expect(faDocs.find((f) => f.uid === 'teacher_2')?.active).toBe(true);

    // 3. Student 2 & Student 3 join via join code; duplicate join is blocked
    const join2 = await callClientApi('POST', `/api/clubs/${clubId}/join-requests`, 'student_2', {
      joinCode,
      joinNote: 'Built ROS bots',
    });
    expect(join2.status).toBe(201);

    const dupJoin = await callClientApi('POST', `/api/clubs/${clubId}/join-requests`, 'student_2', {
      joinCode,
    });
    expect(dupJoin.status).toBe(409);

    // Approve student_2; suspend student_3 and confirm suspended member cannot rejoin
    const app2 = await callClientApi('PATCH', `/api/clubs/${clubId}/memberships/student_2`, 'student_1', {
      status: 'approved',
    });
    expect(app2.status).toBe(200);

    await callClientApi('POST', `/api/clubs/${clubId}/join-requests`, 'student_3', { joinCode });
    await callClientApi('PATCH', `/api/clubs/${clubId}/memberships/student_3`, 'teacher_2', {
      status: 'suspended',
    });
    const rejoinSuspended = await callClientApi('POST', `/api/clubs/${clubId}/join-requests`, 'student_3', {
      joinCode,
    });
    expect(rejoinSuspended.status).toBe(403);

    // Self-position assignment blocked
    const positions = Array.from(ensureCol('positions').values());
    const selfPos = await callClientApi('POST', `/api/clubs/${clubId}/positions/assign`, 'student_1', {
      uid: 'student_1',
      positionId: positions[0].id,
    });
    expect(selfPos.status).toBe(403);

    // 4. Student 1 (President) proposes a club event with capacity=1; self-approval blocked
    const now = Date.now();
    const evCreate = await callClientApi('POST', '/api/events', 'student_1', {
      type: 'club',
      clubId,
      title: 'RoboSprint Finals',
      description: 'Campus autonomous rover race at SSP Main Ground.',
      category: 'Competition',
      venue: { name: 'SSP Main Ground', lat: 18.5204, lng: 73.8567, radiusMeters: 100 },
      startAt: new Date(now + 86_400_000).toISOString(),
      endAt: new Date(now + 90_000_000).toISOString(),
      registrationOpenAt: new Date(now - 3_600_000).toISOString(),
      registrationCloseAt: new Date(now + 43_200_000).toISOString(),
      capacity: 1,
      eligibility: 'All SSP Students',
      instructions: 'Bring student ID card',
      participationMode: 'individual',
      minTeamSize: 1,
      maxTeamSize: 1,
      customQuestions: [],
      visibility: 'public',
    });
    expect(evCreate.status).toBe(201);
    const eventId = (evCreate.data.event as { id: string }).id;

    expect(
      (await callClientApi('POST', `/api/events/${eventId}/transition`, 'student_1', { action: 'submit' }))
        .status,
    ).toBe(201);

    // Self-approval blocked for event proposer
    expect(
      (
        await callClientApi('POST', `/api/events/${eventId}/transition`, 'student_1', {
          action: 'faculty_approve',
        })
      ).status,
    ).toBe(403);

    // Teacher 2 approves (faculty) -> Admin approves -> Published
    expect(
      (
        await callClientApi('POST', `/api/events/${eventId}/transition`, 'teacher_2', {
          action: 'faculty_approve',
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await callClientApi('POST', `/api/events/${eventId}/transition`, 'admin_1', {
          action: 'admin_approve',
        })
      ).status,
    ).toBe(201);

    // 5. Registrations + Capacity=1 + Duplicate + FIFO Waitlist Promotion
    const reg2 = await callClientApi('POST', `/api/events/${eventId}/register`, 'student_2', {});
    expect(reg2.status).toBe(201);
    expect((reg2.data.registration as { status: string }).status).toBe('registered');

    const dupReg2 = await callClientApi('POST', `/api/events/${eventId}/register`, 'student_2', {});
    expect(dupReg2.status).toBe(409);

    const reg3 = await callClientApi('POST', `/api/events/${eventId}/register`, 'student_3', {});
    expect(reg3.status).toBe(201);
    expect((reg3.data.registration as { status: string }).status).toBe('waitlisted');

    // Student 2 cancels -> Student 3 is promoted automatically!
    const cancel2 = await callClientApi(
      'POST',
      `/api/events/${eventId}/cancel-registration`,
      'student_2',
      {},
    );
    expect(cancel2.status).toBe(201);
    expect(cancel2.data.promotedUid).toBe('student_3');

    // 6. Attendance window + outside geofence + QR check-in + duplicate check-in
    const attWin = await callClientApi('POST', '/api/attendance/sessions', 'student_1', {
      type: 'EVENT',
      targetId: eventId,
      radiusMeters: 100,
      maxGpsAccuracyMeters: 150,
    });
    expect(attWin.status).toBe(201);
    const attSessionId = (attWin.data.session as { id: string }).id;
    const qrRes = await callClientApi('GET', `/api/attendance/sessions/${attSessionId}/qr`, 'student_1');
    const activeQr = qrRes.data.payload as string;

    const outsideCheckIn = await callClientApi('POST', '/api/attendance/check-in', 'student_3', {
      qrPayload: activeQr,
      lat: 18.5304, // >1 km away
      lng: 73.8567,
      accuracyMeters: 15,
    });
    expect(outsideCheckIn.status).toBe(403);

    const validCheckIn = await callClientApi('POST', '/api/attendance/check-in', 'student_3', {
      qrPayload: activeQr,
      lat: 18.52045,
      lng: 73.85675,
      accuracyMeters: 12,
    });
    expect(validCheckIn.status).toBe(201);

    const dupCheckIn = await callClientApi('POST', '/api/attendance/check-in', 'student_3', {
      qrPayload: activeQr,
      lat: 18.52045,
      lng: 73.85675,
      accuracyMeters: 12,
    });
    expect(dupCheckIn.status).toBe(409);

    // 7. Certificate submission -> Coordinator verify -> Admin issue -> Revoke -> Public Verify
    await callClientApi('POST', `/api/events/${eventId}/transition`, 'student_1', {
      action: 'mark_completed',
    });

    const submitCert = await callClientApi('POST', '/api/certificates/submit', 'student_1', {
      eventId,
      entries: [{ uid: 'student_3', type: 'participation' }],
    });
    expect(submitCert.status).toBe(201);
    const cert = (submitCert.data.created as Array<{ id: string; certificateNumber: string }>)[0];

    expect(
      (
        await callClientApi('POST', `/api/certificates/${cert.id}/action`, 'teacher_2', {
          action: 'coordinator_verify',
        })
      ).status,
    ).toBe(201);

    expect(
      (
        await callClientApi('POST', `/api/certificates/${cert.id}/action`, 'admin_1', {
          action: 'admin_approve',
        })
      ).status,
    ).toBe(201);

    const verifyValid = await callClientApi('GET', `/api/public/certificates/${cert.certificateNumber}`);
    expect(verifyValid.status).toBe(200);
    expect(verifyValid.data.status).toBe('valid');

    // Revoke requires reason
    const revokeNoReason = await callClientApi('POST', `/api/certificates/${cert.id}/action`, 'admin_1', {
      action: 'revoke',
      reason: '',
    });
    expect(revokeNoReason.status).toBe(400);

    const revokeOk = await callClientApi('POST', `/api/certificates/${cert.id}/action`, 'admin_1', {
      action: 'revoke',
      reason: 'Disqualified after post-event audit',
    });
    expect(revokeOk.status).toBe(201);

    const verifyRevoked = await callClientApi('GET', `/api/public/certificates/${cert.certificateNumber}`);
    expect(verifyRevoked.status).toBe(200);
    expect(verifyRevoked.data.status).toBe('revoked');

    // 8. Cancelled event blocks registration & check-in
    const ev2 = await callClientApi('POST', '/api/events', 'admin_1', {
      type: 'college',
      title: 'Cancelled Seminar',
      description: 'Test event to verify cancellation blocks registration.',
      category: 'Seminar',
      venue: { name: 'Auditorium', lat: 18.5204, lng: 73.8567, radiusMeters: 100 },
      startAt: new Date(now + 86_400_000).toISOString(),
      endAt: new Date(now + 90_000_000).toISOString(),
      registrationOpenAt: new Date(now - 3_600_000).toISOString(),
      registrationCloseAt: new Date(now + 43_200_000).toISOString(),
      capacity: 30,
      eligibility: 'All SSP Students',
      participationMode: 'individual',
      minTeamSize: 1,
      maxTeamSize: 1,
      customQuestions: [],
      visibility: 'public',
    });
    const ev2Id = (ev2.data.event as { id: string }).id;
    await callClientApi('POST', `/api/events/${ev2Id}/transition`, 'admin_1', { action: 'submit' });
    await callClientApi('POST', `/api/events/${ev2Id}/transition`, 'admin_1', { action: 'cancel' });

    const regCancelled = await callClientApi('POST', `/api/events/${ev2Id}/register`, 'student_2', {});
    expect(regCancelled.status).toBe(400);
  });

  it('aligns frontend & server Firebase config and auto-provisions/repairs ONLY ADMIN_EMAIL on login with sanitized diagnostics', async () => {
    vi.stubEnv('VITE_FIREBASE_FIRESTORE_DATABASE_ID', 'ais-applet-f6f215be-1264-4ff3-a966-422434b7ece3');
    const alignment = resolveRuntimeFirebaseAlignment();
    expect(alignment.aligned).toBe(true);
    expect(alignment.projectId).toBe('dynamic-acolyte-3lhpf');
    expect(alignment.databaseId).toBe('ai-studio-f6f215be-1264-4ff3-a966-422434b7ece3');
    expect(alignment.serverProjectId).toBe(alignment.projectId);
    expect(alignment.serverDatabaseId).toBe(alignment.databaseId);
    expect(alignment.ignoredDatabaseOverride).toBe('ais-applet-f6f215be-1264-4ff3-a966-422434b7ece3');

    // 1. Configure ADMIN_EMAIL for login-time provisioning
    vi.stubEnv('VITE_ADMIN_EMAIL', 'designated.head@ssp.edu.in');
    resetRuntimeConfigCache();

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      // Signed-in Auth user matches ADMIN_EMAIL, but users/{uid} does NOT exist yet
      appState.primaryUser = { uid: 'auth_admin_uid', email: 'designated.head@ssp.edu.in' };
      const firstLogin = await handleClientApiRequest<{ profile: Record<string, unknown> }>('/api/me');
      expect(firstLogin.profile.uid).toBe('auth_admin_uid');
      expect(firstLogin.profile.email).toBe('designated.head@ssp.edu.in');
      expect(firstLogin.profile.role).toBe('admin');
      expect(firstLogin.profile.disabled).toBe(false);

      const storedUser = ensureCol('users').get('auth_admin_uid');
      expect(storedUser).toBeDefined();
      for (const field of REQUIRED_USER_PROFILE_FIELDS) {
        expect(storedUser?.[field]).not.toBeUndefined();
      }
      expect(ensureCol('directoryProfiles').get('auth_admin_uid')?.role).toBe('admin');
      expect(ensureCol('settings').get('bootstrap')?.adminEmail).toBe('designated.head@ssp.edu.in');

      // 2. Corrupt the ADMIN_EMAIL user profile (wrong role, disabled, missing createdBy, string timestamp) -> auto-repairs on login
      ensureCol('users').set('auth_admin_uid', {
        uid: 'auth_admin_uid',
        email: 'designated.head@ssp.edu.in',
        name: 'Designated Head',
        role: 'student',
        disabled: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
      const repairedLogin = await handleClientApiRequest<{ profile: Record<string, unknown> }>('/api/me');
      expect(repairedLogin.profile.role).toBe('admin');
      expect(repairedLogin.profile.disabled).toBe(false);
      expect(ensureCol('users').get('auth_admin_uid')?.createdBy).toBe('auth_admin_uid');
      expect(warnSpy).toHaveBeenCalled();

      // 3. Non-ADMIN_EMAIL user without a users/{uid} doc is NEVER auto-provisioned and logs failure reason without secrets
      appState.primaryUser = { uid: 'unprovisioned_other', email: 'intruder@ssp.edu.in' };
      await expect(handleClientApiRequest('/api/me')).rejects.toMatchObject({
        status: 403,
        code: 'PROFILE_MISSING',
      });
      expect(ensureCol('users').get('unprovisioned_other')).toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith(
        '[SSP Auth Profile Failure]',
        expect.stringContaining('"projectId":"dynamic-acolyte-3lhpf"'),
      );
      expect(errorSpy).toHaveBeenCalledWith(
        '[SSP Auth Profile Failure]',
        expect.stringContaining('"uid":"unprovisioned_other"'),
      );
      expect(errorSpy).toHaveBeenCalledWith(
        '[SSP Auth Profile Failure]',
        expect.stringContaining('"missingFields":["document_missing"]'),
      );

      // 4. Non-ADMIN_EMAIL user with incomplete fields fails with PROFILE_INVALID and reports missingFields
      ensureCol('users').set('partial_student', {
        uid: 'partial_student',
        email: 'partial@ssp.edu.in',
        role: 'student',
      });
      appState.primaryUser = { uid: 'partial_student', email: 'partial@ssp.edu.in' };
      await expect(handleClientApiRequest('/api/me')).rejects.toMatchObject({
        status: 403,
        code: 'PROFILE_INVALID',
      });
      expect(errorSpy).toHaveBeenCalledWith(
        '[SSP Auth Profile Failure]',
        expect.stringContaining('"missingFields":["name","disabled","createdAt","updatedAt","createdBy"]'),
      );
    } finally {
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it('previews CSV with BOM, CRLF, extra spaces, mixed-case headers and repairs existing Auth accounts without profiles', async () => {
    const csvWithBomAndCrlf =
      '\uFEFF  Student ID ,  NAME ,  Email  , Department , Semester , Password  \r\n' +
      ' SSP24101 , Asha Nair , asha.nair@ssp.edu.in , CSE , 5 , Pass@2026 \r\n' +
      ' SSP24102 , Orphan User , orphan.auth@ssp.edu.in , ECE , 4 , Orphan@123 \r\n' +
      ' SSP24103 , Asha Dup , asha.nair@ssp.edu.in , CSE , 5 , Pass@2026 \r\n' +
      ' SSP24104 , Short Pass , bad.pass@ssp.edu.in , IT , 9 , 123 \r\n';

    const preview = previewStudentCsv(csvWithBomAndCrlf, { requirePassword: true });
    expect(preview.missingRequiredHeaders).toEqual([]);
    expect(preview.rows).toHaveLength(4);
    expect(preview.validCount).toBe(2);
    expect(preview.duplicateCount).toBe(1);
    expect(preview.errorCount).toBe(1);
    expect(preview.rows[0].studentId).toBe('SSP24101');
    expect(preview.rows[0].password).toBe('Pass@2026');

    // Pre-seed an Auth-only user with NO Firestore users/{uid} document
    authRegistry.set('orphan.auth@ssp.edu.in', {
      uid: 'orphan_auth_uid_9',
      email: 'orphan.auth@ssp.edu.in',
      displayName: 'Orphan User',
      password: 'Orphan@123',
    });

    const batchRows = preview.rows
      .filter((r) => r.status === 'valid' && r.semester !== null)
      .map((r) => ({
        rowNumber: r.rowNumber,
        studentId: r.studentId,
        name: r.name,
        email: r.email,
        department: r.department,
        semester: r.semester!,
        password: r.password,
      }));

    const res = await callClientApi('POST', '/api/users/import-csv', 'admin_1', {
      rows: batchRows,
    });

    expect(res.status).toBe(201);
    expect(res.data.createdCount).toBe(1);
    expect(res.data.repairedCount).toBe(1);
    expect(res.data.duplicateCount).toBe(0);
    expect(res.data.errorCount).toBe(0);

    const repairedProfile = ensureCol('users').get('orphan_auth_uid_9');
    expect(repairedProfile).toBeDefined();
    expect(repairedProfile?.role).toBe('student');
    expect(repairedProfile?.disabled).toBe(false);
    expect(repairedProfile?.studentId).toBe('SSP24102');
    for (const field of REQUIRED_USER_PROFILE_FIELDS) {
      expect(repairedProfile?.[field]).not.toBeUndefined();
    }
    expect(ensureCol('directoryProfiles').get('orphan_auth_uid_9')?.role).toBe('student');
    expect(appState.primaryUser?.uid).toBe('admin_1');
    expect(appState.secondaryUser).toBeNull();
  });

  it('rotates QR every 10 seconds, accepting current and previous 10s slots while rejecting 2-slot-old tokens', async () => {
    expect(QR_SLOT_MS).toBe(10_000);
    const now = 1_780_000_005_000;
    const sessionId = 'att_sess_10s';
    const secret = '0123456789abcdef0123456789abcdef';

    const currentToken = await deriveAttendanceQrToken(sessionId, secret, now);
    const prevSlotToken = await deriveAttendanceQrToken(sessionId, secret, now - QR_SLOT_MS);
    const twoSlotsOldToken = await deriveAttendanceQrToken(sessionId, secret, now - QR_SLOT_MS * 2);
    const futureSlotToken = await deriveAttendanceQrToken(sessionId, secret, now + QR_SLOT_MS);

    expect(parseAttendanceQrPayload(currentToken.payload, now)).toMatchObject({
      valid: true,
      sessionId,
      slot: currentToken.slot,
    });
    expect(parseAttendanceQrPayload(prevSlotToken.payload, now)).toMatchObject({
      valid: true,
      sessionId,
      slot: prevSlotToken.slot,
    });

    const expiredCheck = parseAttendanceQrPayload(twoSlotsOldToken.payload, now);
    expect(expiredCheck.valid).toBe(false);

    const futureCheck = parseAttendanceQrPayload(futureSlotToken.payload, now);
    expect(futureCheck.valid).toBe(false);
  });

  it('supports student registration on first visit (missing reg doc), re-registration after cancel, and event cancellation across college and club roles', async () => {
    seedAccount('admin_1', 'admin', 'SSP Head');
    seedAccount('teacher_coord', 'teacher', 'Dr. Coord');
    seedAccount('teacher_other', 'teacher', 'Dr. Other');
    seedAccount('officer_1', 'student', 'Club Officer', 'SSP24001');
    seedAccount('student_reg', 'student', 'Reg Student', 'SSP24002');
    seedAccount('student_plain', 'student', 'Plain Student', 'SSP24003');

    const now = Date.now();
    // Create club with teacher_coord and officer_1 (manage_events)
    const clubRes = await callClientApi('POST', '/api/clubs', 'admin_1', {
      name: 'AI Guild',
      category: 'Technical',
      description: 'Campus AI club for workshops and hackathons.',
      rules: 'Respect lab guidelines.',
      contactEmail: 'aiguild@ssp.edu.in',
      visibility: 'public',
      capacity: 100,
      facultyCoordinatorUid: 'teacher_coord',
    });
    expect(clubRes.status).toBe(201);
    const clubId = (clubRes.data.club as { id: string }).id;

    ensureCol('memberships').set(`${clubId}_officer_1`, {
      id: `${clubId}_officer_1`,
      clubId,
      clubName: 'AI Guild',
      uid: 'officer_1',
      status: 'approved',
      positionId: 'pos_ev',
      positionTitle: 'Event Lead',
      permissions: ['manage_events'],
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      createdBy: 'admin_1',
    });

    // 1. College event WITHOUT clubId property at all (simulates legacy/missing clubId doc)
    const collegeEvId = 'college_legacy_ev_1';
    ensureCol('events').set(collegeEvId, {
      id: collegeEvId,
      type: 'college',
      title: 'Legacy College Orientation',
      description: 'Orientation event without clubId property on document.',
      category: 'Seminar',
      venue: { name: 'Main Hall', lat: 18.5204, lng: 73.8567, radiusMeters: 100 },
      startAt: new Date(now + 86_400_000).toISOString(),
      endAt: new Date(now + 90_000_000).toISOString(),
      registrationOpenAt: new Date(now - 3_600_000).toISOString(),
      registrationCloseAt: new Date(now + 43_200_000).toISOString(),
      capacity: 50,
      registeredCount: 0,
      waitlistCount: 0,
      eligibility: 'All SSP Students',
      participationMode: 'individual',
      minTeamSize: 1,
      maxTeamSize: 1,
      customQuestions: [],
      organizers: ['admin_1'],
      organizerNames: ['SSP Head'],
      visibility: 'public',
      status: 'published',
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      createdBy: 'admin_1',
    });

    // First-time student detail fetch when registrations/{eventId_uid} does not exist yet
    const detailBeforeReg = await callClientApi('GET', `/api/events/${collegeEvId}`, 'student_reg');
    expect(detailBeforeReg.status).toBe(200);
    expect(detailBeforeReg.data.myRegistration).toBeNull();

    // Register -> Cancel -> Re-register on the same composite registration doc
    const firstReg = await callClientApi('POST', `/api/events/${collegeEvId}/register`, 'student_reg', {});
    expect(firstReg.status).toBe(201);
    expect((firstReg.data.registration as { status: string }).status).toBe('registered');

    const cancelReg = await callClientApi(
      'POST',
      `/api/events/${collegeEvId}/cancel-registration`,
      'student_reg',
      {},
    );
    expect(cancelReg.status).toBe(201);

    const reReg = await callClientApi('POST', `/api/events/${collegeEvId}/register`, 'student_reg', {});
    expect(reReg.status).toBe(201);
    expect((reReg.data.registration as { status: string }).status).toBe('registered');

    // Admin cancels the college event (missing clubId) with undefined note -> audit log stores null
    const adminCancelCollege = await callClientApi(
      'POST',
      `/api/events/${collegeEvId}/transition`,
      'admin_1',
      { action: 'cancel' },
    );
    expect(adminCancelCollege.status).toBe(201);
    expect((adminCancelCollege.data.event as { status: string }).status).toBe('cancelled');

    const cancelAudits = Array.from(ensureCol('auditLogs').values()).filter(
      (a) => a.action === 'event_cancel' && a.targetId === collegeEvId,
    );
    expect(cancelAudits).toHaveLength(1);
    expect((cancelAudits[0].details as { note: unknown }).note).not.toBeUndefined();

    // 2. Club event cancellation tests: Admin, Faculty Coordinator, and manage_events Officer
    const createClubEvent = async (title: string) => {
      const evRes = await callClientApi('POST', '/api/events', 'officer_1', {
        type: 'club',
        clubId,
        title,
        description: 'Club workshop event used to verify cancellation across roles.',
        category: 'Workshop',
        venue: { name: 'Lab 2', lat: 18.5204, lng: 73.8567, radiusMeters: 100 },
        startAt: new Date(now + 86_400_000).toISOString(),
        endAt: new Date(now + 90_000_000).toISOString(),
        registrationOpenAt: new Date(now - 3_600_000).toISOString(),
        registrationCloseAt: new Date(now + 43_200_000).toISOString(),
        capacity: 40,
        eligibility: 'All SSP Students',
        participationMode: 'individual',
        minTeamSize: 1,
        maxTeamSize: 1,
        customQuestions: [],
        visibility: 'public',
      });
      expect(evRes.status).toBe(201);
      const id = (evRes.data.event as { id: string }).id;
      await callClientApi('POST', `/api/events/${id}/transition`, 'officer_1', { action: 'submit' });
      await callClientApi('POST', `/api/events/${id}/transition`, 'teacher_coord', {
        action: 'faculty_approve',
      });
      await callClientApi('POST', `/api/events/${id}/transition`, 'admin_1', {
        action: 'admin_approve',
      });
      return id;
    };

    const clubEvForAdmin = await createClubEvent('AI Workshop A');
    const clubEvForCoord = await createClubEvent('AI Workshop B');
    const clubEvForOfficer = await createClubEvent('AI Workshop C');

    // Register student_reg on clubEvForCoord so notifications are tested too
    const clubReg = await callClientApi('POST', `/api/events/${clubEvForCoord}/register`, 'student_reg', {});
    expect(clubReg.status).toBe(201);

    // Non-coordinator teacher and plain student cannot cancel
    expect(
      (
        await callClientApi('POST', `/api/events/${clubEvForCoord}/transition`, 'teacher_other', {
          action: 'cancel',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await callClientApi('POST', `/api/events/${clubEvForCoord}/transition`, 'student_plain', {
          action: 'cancel',
        })
      ).status,
    ).toBe(403);

    // Admin cancels club event
    expect(
      (
        await callClientApi('POST', `/api/events/${clubEvForAdmin}/transition`, 'admin_1', {
          action: 'cancel',
        })
      ).status,
    ).toBe(201);

    // Faculty coordinator cancels club event (and notifies registered student)
    const coordCancel = await callClientApi(
      'POST',
      `/api/events/${clubEvForCoord}/transition`,
      'teacher_coord',
      { action: 'cancel', note: 'Speaker rescheduled' },
    );
    expect(coordCancel.status).toBe(201);
    expect((coordCancel.data.event as { status: string }).status).toBe('cancelled');

    // Officer with manage_events cancels club event
    const officerCancel = await callClientApi(
      'POST',
      `/api/events/${clubEvForOfficer}/transition`,
      'officer_1',
      { action: 'cancel' },
    );
    expect(officerCancel.status).toBe(201);
    expect((officerCancel.data.event as { status: string }).status).toBe('cancelled');
  });

  it('handles firstLoginCompleted=false activation, enforces PATCH capacity/immutability guards, allows Admin-proposed club event approval after faculty review, and verifies student waitlist FIFO + my-registrations + roster', async () => {
    const now = Date.now();
    // 1. User with only firstLoginCompleted=false still requires setup and completes activation cleanly
    const staffEmail = 'staff_pending@ssp.edu.in';
    authRegistry.set(staffEmail, {
      uid: 'staff_pending',
      email: staffEmail,
      displayName: 'Pending Staff',
      password: 'admin123',
    });
    const isoNow = new Date(now).toISOString();
    ensureCol('users').set('staff_pending', {
      uid: 'staff_pending',
      email: staffEmail,
      name: 'Pending Staff',
      role: 'staff',
      studentId: null,
      department: 'Administration',
      semester: null,
      phone: null,
      disabled: false,
      mustChangePassword: false,
      firstLoginCompleted: false,
      accountStatus: 'ACTIVE',
      createdAt: isoNow,
      updatedAt: isoNow,
      createdBy: 'admin_1',
    });
    ensureCol('directoryProfiles').set('staff_pending', {
      uid: 'staff_pending',
      email: staffEmail,
      name: 'Pending Staff',
      role: 'staff',
      studentId: null,
      department: 'Administration',
      semester: null,
      disabled: false,
      updatedAt: isoNow,
    });

    const blockedMe = await callClientApi('GET', '/api/events', 'staff_pending');
    expect(blockedMe.status).toBe(403);
    expect(String(blockedMe.data.error)).toMatch(/password|first-login|setup/i);

    const activateRes = await callClientApi('POST', '/api/auth/complete-password-change', 'staff_pending');
    expect(activateRes.status).toBe(201);
    const updatedUser = ensureCol('users').get('staff_pending');
    expect(updatedUser?.mustChangePassword).toBe(false);
    expect(updatedUser?.firstLoginCompleted).toBe(true);
    expect(updatedUser?.accountStatus).toBe('ACTIVE');

    // Re-calling complete-password-change is idempotent
    const secondCall = await callClientApi('POST', '/api/auth/complete-password-change', 'staff_pending');
    expect(secondCall.status).toBe(201);
    expect(secondCall.data.alreadyCompleted).toBe(true);

    // 2. Admin-proposed club event -> faculty_approve -> admin_approve succeeds cleanly (no deadlock)
    seedAccount('admin_ev', 'admin', 'SSP Admin');
    seedAccount('coord_ev', 'teacher', 'Coord');
    seedAccount('stu_a', 'student', 'Student A', 'SSP26A');
    seedAccount('stu_b', 'student', 'Student B', 'SSP26B');

    const clubRes = await callClientApi('POST', '/api/clubs', 'admin_ev', {
      name: 'Robotics Guild',
      category: 'Technical',
      description: 'Campus robotics and autonomous hardware collective.',
      contactEmail: 'robotics@ssp.edu.in',
      visibility: 'public',
      capacity: 50,
      facultyCoordinatorUid: 'coord_ev',
    });
    expect(clubRes.status).toBe(201);
    const clubId = (clubRes.data.club as { id: string }).id;

    const adminClubEvRes = await callClientApi('POST', '/api/events', 'admin_ev', {
      type: 'club',
      clubId,
      title: 'RoboSprint Finals',
      description: 'Annual inter-department robotics sprint challenge.',
      category: 'Workshop',
      venue: { name: 'Robotics Arena', lat: 18.5204, lng: 73.8567, radiusMeters: 100 },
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
    expect(adminClubEvRes.status).toBe(201);
    const evId = (adminClubEvRes.data.event as { id: string }).id;

    expect(
      (await callClientApi('POST', `/api/events/${evId}/transition`, 'admin_ev', { action: 'submit' })).status,
    ).toBe(201);

    // Admin CANNOT skip faculty review on own pending_faculty proposal
    expect(
      (await callClientApi('POST', `/api/events/${evId}/transition`, 'admin_ev', { action: 'admin_approve' })).status,
    ).toBe(403);

    // Faculty Coordinator approves -> pending_admin
    const facApprove = await callClientApi('POST', `/api/events/${evId}/transition`, 'coord_ev', {
      action: 'faculty_approve',
    });
    expect(facApprove.status).toBe(201);
    expect((facApprove.data.event as { status: string }).status).toBe('pending_admin');

    // Admin CAN finalize pending_admin club event -> published
    const admPublish = await callClientApi('POST', `/api/events/${evId}/transition`, 'admin_ev', {
      action: 'admin_approve',
    });
    expect(admPublish.status).toBe(201);
    expect((admPublish.data.event as { status: string }).status).toBe('published');

    // Cannot request_changes on already published event
    expect(
      (await callClientApi('POST', `/api/events/${evId}/transition`, 'admin_ev', { action: 'request_changes' })).status,
    ).toBe(400);

    // 3. Registration, duplicate guard, waitlist FIFO promotion, PATCH capacity guard, roster & my-registrations
    const regA = await callClientApi('POST', `/api/events/${evId}/register`, 'stu_a', {});
    expect(regA.status).toBe(201);
    expect((regA.data.registration as { status: string }).status).toBe('registered');

    // Duplicate blocked
    expect((await callClientApi('POST', `/api/events/${evId}/register`, 'stu_a', {})).status).toBe(409);

    // Second student waitlisted
    const regB = await callClientApi('POST', `/api/events/${evId}/register`, 'stu_b', {});
    expect(regB.status).toBe(201);
    expect((regB.data.registration as { status: string }).status).toBe('waitlisted');

    // Immutable type edit rejected cleanly (400)
    expect(
      (await callClientApi('PATCH', `/api/events/${evId}`, 'admin_ev', { type: 'college' })).status,
    ).toBe(400);

    // Increase capacity to 2 succeeds, then verify roster & my-registrations
    expect(
      (await callClientApi('PATCH', `/api/events/${evId}`, 'admin_ev', { capacity: 2 })).status,
    ).toBe(200);

    // Cancel Student A -> Student B promoted automatically
    const cancelA = await callClientApi('POST', `/api/events/${evId}/cancel-registration`, 'stu_a', {});
    expect(cancelA.status).toBe(201);
    expect(cancelA.data.promotedUid).toBe('stu_b');

    const myRegsB = await callClientApi('GET', '/api/my-registrations', 'stu_b');
    expect(myRegsB.status).toBe(200);
    expect((myRegsB.data.registrations as Array<{ eventId: string; status: string }>)[0].status).toBe(
      'registered',
    );

    const roster = await callClientApi('GET', `/api/events/${evId}/registrations`, 'coord_ev');
    expect(roster.status).toBe(200);
    expect((roster.data.registrations as unknown[]).length).toBe(2);
  });

  it('enforces student-only registration, blocks first-login pending users, rejects closed/cancelled/rejected events, supports team registration, and handles waitlist overflow & re-registration', async () => {
    const now = Date.now();
    seedAccount('reg_admin', 'admin', 'Reg Admin');
    seedAccount('reg_teacher', 'teacher', 'Reg Teacher');
    seedAccount('reg_staff', 'staff', 'Reg Staff');
    seedAccount('reg_stu_1', 'student', 'Student One', 'SSP26R1');
    seedAccount('reg_stu_2', 'student', 'Student Two', 'SSP26R2');

    // Pending first-login student cannot register
    const pendingStuEmail = 'pending_reg_stu@ssp.edu.in';
    authRegistry.set(pendingStuEmail, {
      uid: 'reg_stu_pending',
      email: pendingStuEmail,
      displayName: 'Pending Reg Student',
      password: 'admin123',
    });
    const isoNow = new Date(now).toISOString();
    ensureCol('users').set('reg_stu_pending', {
      uid: 'reg_stu_pending',
      email: pendingStuEmail,
      name: 'Pending Reg Student',
      role: 'student',
      studentId: 'SSP26PEND',
      department: 'CSE',
      semester: 4,
      phone: null,
      disabled: false,
      mustChangePassword: true,
      firstLoginCompleted: false,
      accountStatus: 'FIRST_LOGIN_PENDING',
      createdAt: isoNow,
      updatedAt: isoNow,
      createdBy: 'reg_admin',
    });

    // Team event published
    const teamEvRes = await callClientApi('POST', '/api/events', 'reg_admin', {
      type: 'college',
      title: 'Inter-Dept Hackathon',
      description: 'Team-based campus hackathon for student innovators.',
      category: 'Hackathon',
      venue: { name: 'Innovation Center', lat: 18.5204, lng: 73.8567, radiusMeters: 120 },
      startAt: new Date(now + 86_400_000).toISOString(),
      endAt: new Date(now + 100_000_000).toISOString(),
      registrationOpenAt: new Date(now - 3_600_000).toISOString(),
      registrationCloseAt: new Date(now + 43_200_000).toISOString(),
      capacity: 1,
      eligibility: 'All Students',
      participationMode: 'team',
      minTeamSize: 2,
      maxTeamSize: 3,
      customQuestions: [{ id: 'q_stack', label: 'Primary Tech Stack', required: true, type: 'text' }],
      visibility: 'public',
    });
    expect(teamEvRes.status).toBe(201);
    const teamEvId = (teamEvRes.data.event as { id: string }).id;
    expect(
      (await callClientApi('POST', `/api/events/${teamEvId}/transition`, 'reg_admin', { action: 'submit' })).status,
    ).toBe(201);

    // Non-students rejected (403)
    for (const uid of ['reg_teacher', 'reg_staff', 'reg_admin']) {
      const res = await callClientApi('POST', `/api/events/${teamEvId}/register`, uid, {
        teamName: 'Invalid Non-Student Team',
        teamMembers: [{ name: 'Peer', studentId: 'SSP999', email: 'peer@ssp.edu.in' }],
        answers: { q_stack: 'TypeScript' },
      });
      expect(res.status).toBe(403);
    }

    // First-login pending student rejected (403)
    const pendingRes = await callClientApi('POST', `/api/events/${teamEvId}/register`, 'reg_stu_pending', {
      teamName: 'Pending Team',
      teamMembers: [{ name: 'Peer', studentId: 'SSP998', email: 'peer2@ssp.edu.in' }],
      answers: { q_stack: 'TypeScript' },
    });
    expect(pendingRes.status).toBe(403);

    // Missing required question / team members rejected (400)
    expect(
      (
        await callClientApi('POST', `/api/events/${teamEvId}/register`, 'reg_stu_1', {
          teamName: 'Solo Team',
          teamMembers: [],
          answers: { q_stack: 'React' },
        })
      ).status,
    ).toBe(400);

    // Valid team registration succeeds -> creates team doc + registration doc + updates event counts
    const teamReg = await callClientApi('POST', `/api/events/${teamEvId}/register`, 'reg_stu_1', {
      teamName: 'ByteBuilders',
      teamMembers: [{ name: 'Teammate One', studentId: 'SSP26TM1', email: 'tm1@ssp.edu.in' }],
      answers: { q_stack: 'React + Firebase' },
    });
    expect(teamReg.status).toBe(201);
    const createdTeamId = (teamReg.data.registration as { teamId: string | null; status: string }).teamId;
    expect(createdTeamId).toBeTruthy();
    expect((teamReg.data.registration as { status: string }).status).toBe('registered');
    expect(ensureCol('teams').has(createdTeamId!)).toBe(true);
    expect(ensureCol('registrations').get(`${teamEvId}_reg_stu_1`)?.clubId).toBeNull();
    expect(ensureCol('events').get(teamEvId)?.registeredCount).toBe(1);

    // Second student waitlisted -> cancel first -> second auto-promoted -> first re-registers as waitlisted
    const waitReg = await callClientApi('POST', `/api/events/${teamEvId}/register`, 'reg_stu_2', {
      teamName: 'CloudCrafters',
      teamMembers: [{ name: 'Teammate Two', studentId: 'SSP26TM2', email: 'tm2@ssp.edu.in' }],
      answers: { q_stack: 'Go + Firestore' },
    });
    expect(waitReg.status).toBe(201);
    expect((waitReg.data.registration as { status: string }).status).toBe('waitlisted');

    const cancelFirst = await callClientApi('POST', `/api/events/${teamEvId}/cancel-registration`, 'reg_stu_1', {});
    expect(cancelFirst.status).toBe(201);
    expect(cancelFirst.data.promotedUid).toBe('reg_stu_2');

    const reRegFirst = await callClientApi('POST', `/api/events/${teamEvId}/register`, 'reg_stu_1', {
      teamName: 'ByteBuilders Reborn',
      teamMembers: [{ name: 'Teammate One', studentId: 'SSP26TM1', email: 'tm1@ssp.edu.in' }],
      answers: { q_stack: 'React + Firebase' },
    });
    expect(reRegFirst.status).toBe(201);
    expect((reRegFirst.data.registration as { status: string }).status).toBe('waitlisted');

    // Closed-window and cancelled events reject registrations cleanly (400)
    const closedEvId = 'closed_window_ev';
    ensureCol('events').set(closedEvId, {
      id: closedEvId,
      type: 'college',
      clubId: null,
      clubName: null,
      title: 'Expired Registration Event',
      description: 'Window already closed event for test coverage.',
      category: 'Seminar',
      posterMediaId: null,
      venue: { name: 'Hall B', lat: 18.5204, lng: 73.8567, radiusMeters: 100 },
      startAt: new Date(now + 86_400_000).toISOString(),
      endAt: new Date(now + 90_000_000).toISOString(),
      registrationOpenAt: new Date(now - 7_200_000).toISOString(),
      registrationCloseAt: new Date(now - 60_000).toISOString(),
      capacity: 50,
      registeredCount: 0,
      waitlistCount: 0,
      eligibility: 'All Students',
      instructions: null,
      participationMode: 'individual',
      minTeamSize: 1,
      maxTeamSize: 1,
      customQuestions: [],
      organizers: ['reg_admin'],
      organizerNames: ['Reg Admin'],
      visibility: 'public',
      status: 'published',
      reviewNote: null,
      participationSubmitted: false,
      createdAt: isoNow,
      updatedAt: isoNow,
      createdBy: 'reg_admin',
    });
    expect(
      (await callClientApi('POST', `/api/events/${closedEvId}/register`, 'reg_stu_1', {})).status,
    ).toBe(400);

    expect(
      (await callClientApi('POST', `/api/events/${teamEvId}/transition`, 'reg_admin', { action: 'cancel' })).status,
    ).toBe(201);
    expect(
      (await callClientApi('POST', `/api/events/${teamEvId}/register`, 'reg_stu_1', {
        teamName: 'Late Team',
        teamMembers: [{ name: 'Teammate One', studentId: 'SSP26TM1', email: 'tm1@ssp.edu.in' }],
        answers: { q_stack: 'React' },
      })).status,
    ).toBe(400);

    const rejectedEvId = 'rejected_ev';
    ensureCol('events').set(rejectedEvId, {
      ...(ensureCol('events').get(closedEvId) ?? {}),
      id: rejectedEvId,
      registrationCloseAt: new Date(now + 43_200_000).toISOString(),
      status: 'rejected',
    });
    expect(
      (await callClientApi('POST', `/api/events/${rejectedEvId}/register`, 'reg_stu_1', {})).status,
    ).toBe(400);
  });

  it('covers all 14 audit scenarios: legacy empty clubId registration, re-registration waitlist cleanup, cancellation by Admin/Coordinator/Officer & 403 by Student, Faculty approval policy toggle & anti-self-approval/wrong-coord guards, and membership info_requested -> approve/reject/position flows', async () => {
    const now = Date.now();
    const isoNow = new Date(now).toISOString();

    seedAccount('audit_admin', 'admin', 'Audit Admin');
    seedAccount('audit_coord_a', 'teacher', 'Coord Alpha');
    seedAccount('audit_coord_b', 'teacher', 'Coord Beta');
    seedAccount('audit_officer', 'student', 'Club Officer', 'SSP26AUD0');
    seedAccount('audit_stu1', 'student', 'Audit Student 1', 'SSP26AUD1');
    seedAccount('audit_stu2', 'student', 'Audit Student 2', 'SSP26AUD2');
    seedAccount('audit_outsider', 'student', 'Outsider Student', 'SSP26AUD9');

    // Create Club A (coord A) and Club B (coord B)
    const clubARes = await callClientApi('POST', '/api/clubs', 'audit_admin', {
      name: 'Audit Club Alpha',
      category: 'Technical',
      description: 'Audit test club alpha for faculty approval and membership permissions.',
      contactEmail: 'alpha@ssp.edu.in',
      visibility: 'public',
      capacity: 10,
      facultyCoordinatorUid: 'audit_coord_a',
    });
    expect(clubARes.status).toBe(201);
    const clubAId = (clubARes.data.club as { id: string }).id;
    const clubAJoinCode = (clubARes.data.joinCode as string);

    const clubBRes = await callClientApi('POST', '/api/clubs', 'audit_admin', {
      name: 'Audit Club Beta',
      category: 'Cultural',
      description: 'Audit test club beta to verify wrong-coordinator denial.',
      contactEmail: 'beta@ssp.edu.in',
      visibility: 'public',
      capacity: 10,
      facultyCoordinatorUid: 'audit_coord_b',
    });
    expect(clubBRes.status).toBe(201);

    // Unauthorized student cannot review memberships (Scenario 14)
    const stu1Join = await callClientApi('POST', `/api/clubs/${clubAId}/join-requests`, 'audit_stu1', {
      joinCode: clubAJoinCode,
      joinNote: 'Excited to contribute',
    });
    expect(stu1Join.status).toBe(201);
    expect((stu1Join.data.membership as { status: string }).status).toBe('pending');

    expect(
      (
        await callClientApi('PATCH', `/api/clubs/${clubAId}/memberships/audit_stu1`, 'audit_outsider', {
          status: 'approved',
        })
      ).status,
    ).toBe(403);

    // Faculty coordinator requests info -> student re-applies -> coordinator approves -> position assignment (Scenario 13)
    const reqInfo = await callClientApi('PATCH', `/api/clubs/${clubAId}/memberships/audit_stu1`, 'audit_coord_a', {
      status: 'info_requested',
      reviewNote: 'Share your weekly availability',
    });
    expect(reqInfo.status).toBe(200);
    expect((reqInfo.data.membership as { status: string }).status).toBe('info_requested');
    expect(ensureCol('clubs').get(clubAId)?.memberCount).toBe(0);

    const reApply = await callClientApi('POST', `/api/clubs/${clubAId}/join-requests`, 'audit_stu1', {
      joinCode: clubAJoinCode,
      joinNote: 'Available Tue/Thu evenings',
    });
    expect(reApply.status).toBe(201);
    expect((reApply.data.membership as { status: string }).status).toBe('pending');

    // Join audit_officer + audit_stu2; reject audit_stu2; approve audit_officer & grant manage_members + manage_events
    expect(
      (
        await callClientApi('POST', `/api/clubs/${clubAId}/join-requests`, 'audit_officer', {
          joinCode: clubAJoinCode,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await callClientApi('POST', `/api/clubs/${clubAId}/join-requests`, 'audit_stu2', {
          joinCode: clubAJoinCode,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await callClientApi('PATCH', `/api/clubs/${clubAId}/memberships/audit_stu2`, 'audit_coord_a', {
          status: 'rejected',
          reviewNote: 'Please apply next semester',
        })
      ).status,
    ).toBe(200);

    expect(
      (
        await callClientApi('PATCH', `/api/clubs/${clubAId}/memberships/audit_officer`, 'audit_coord_a', {
          status: 'approved',
        })
      ).status,
    ).toBe(200);

    const posRes = await callClientApi('POST', `/api/clubs/${clubAId}/positions`, 'audit_coord_a', {
      title: 'President',
      permissions: ['manage_members', 'manage_events'],
    });
    expect(posRes.status).toBe(201);
    const presPosId = (posRes.data.position as { id: string }).id;

    const assignPres = await callClientApi('POST', `/api/clubs/${clubAId}/positions/assign`, 'audit_coord_a', {
      uid: 'audit_officer',
      positionId: presPosId,
    });
    expect(assignPres.status).toBe(201);
    expect(ensureCol('clubs').get(clubAId)?.presidentUid).toBe('audit_officer');

    // Officer with manage_members approves audit_stu1 (Scenario 13)
    const officerApprove = await callClientApi('PATCH', `/api/clubs/${clubAId}/memberships/audit_stu1`, 'audit_officer', {
      status: 'approved',
    });
    expect(officerApprove.status).toBe(200);
    expect(ensureCol('clubs').get(clubAId)?.memberCount).toBe(2);

    // Suspending President clears club.presidentUid atomically
    expect(
      (
        await callClientApi('PATCH', `/api/clubs/${clubAId}/memberships/audit_officer`, 'audit_coord_a', {
          status: 'suspended',
        })
      ).status,
    ).toBe(200);
    expect(ensureCol('clubs').get(clubAId)?.presidentUid).toBeNull();
    expect(ensureCol('clubs').get(clubAId)?.memberCount).toBe(1);

    // Re-approve audit_officer and re-assign position for event tests
    expect(
      (
        await callClientApi('PATCH', `/api/clubs/${clubAId}/memberships/audit_officer`, 'audit_coord_a', {
          status: 'approved',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await callClientApi('POST', `/api/clubs/${clubAId}/positions/assign`, 'audit_coord_a', {
          uid: 'audit_officer',
          positionId: presPosId,
        })
      ).status,
    ).toBe(201);

    // Scenario 10, 11, 12: Club Officer proposes event -> wrong coord blocked -> Admin cannot skip faculty -> Coord approves -> Admin approves
    const clubEvCreate = await callClientApi('POST', '/api/events', 'audit_officer', {
      type: 'club',
      clubId: clubAId,
      title: 'Alpha Robotics Showcase',
      description: 'Live autonomous rover demonstration and workshop.',
      category: 'Workshop',
      venue: { name: 'Main Atrium', lat: 18.5204, lng: 73.8567, radiusMeters: 100 },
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
    expect(clubEvCreate.status).toBe(201);
    const ev1Id = (clubEvCreate.data.event as { id: string }).id;
    expect(
      (await callClientApi('POST', `/api/events/${ev1Id}/transition`, 'audit_officer', { action: 'submit' })).status,
    ).toBe(201);

    // Self-approval denied (Scenario 11)
    expect(
      (await callClientApi('POST', `/api/events/${ev1Id}/transition`, 'audit_officer', { action: 'faculty_approve' })).status,
    ).toBe(403);
    // Wrong club coordinator denied (Scenario 12)
    expect(
      (await callClientApi('POST', `/api/events/${ev1Id}/transition`, 'audit_coord_b', { action: 'faculty_approve' })).status,
    ).toBe(403);
    // Admin cannot call faculty_approve or skip pending_faculty
    expect(
      (await callClientApi('POST', `/api/events/${ev1Id}/transition`, 'audit_admin', { action: 'faculty_approve' })).status,
    ).toBe(403);
    expect(
      (await callClientApi('POST', `/api/events/${ev1Id}/transition`, 'audit_admin', { action: 'admin_approve' })).status,
    ).toBe(403);

    // Assigned coordinator approves -> pending_admin (Scenario 10)
    const facRes = await callClientApi('POST', `/api/events/${ev1Id}/transition`, 'audit_coord_a', {
      action: 'faculty_approve',
      note: 'Budget & safety approved',
    });
    expect(facRes.status).toBe(201);
    expect((facRes.data.event as { status: string }).status).toBe('pending_admin');

    // Admin approves -> published
    const admRes = await callClientApi('POST', `/api/events/${ev1Id}/transition`, 'audit_admin', {
      action: 'admin_approve',
      note: 'Published to campus calendar',
    });
    expect(admRes.status).toBe(201);
    expect((admRes.data.event as { status: string }).status).toBe('published');

    // When requireAdminEventApproval == false, Faculty Coordinator approval publishes directly!
    expect(
      (await callClientApi('PATCH', '/api/settings/policy', 'audit_admin', { requireAdminEventApproval: false })).status,
    ).toBe(200);
    const evDirectRes = await callClientApi('POST', '/api/events', 'audit_officer', {
      type: 'club',
      clubId: clubAId,
      title: 'Direct Publish Tech Talk',
      description: 'Tech talk published directly upon faculty approval.',
      category: 'Seminar',
      venue: { name: 'Auditorium', lat: 18.5204, lng: 73.8567, radiusMeters: 100 },
      startAt: new Date(now + 172_800_000).toISOString(),
      endAt: new Date(now + 176_400_000).toISOString(),
      registrationOpenAt: new Date(now - 3_600_000).toISOString(),
      registrationCloseAt: new Date(now + 86_400_000).toISOString(),
      capacity: 10,
      eligibility: 'All SSP Students',
      participationMode: 'individual',
      minTeamSize: 1,
      maxTeamSize: 1,
      customQuestions: [],
      visibility: 'public',
    });
    const evDirectId = (evDirectRes.data.event as { id: string }).id;
    expect(
      (await callClientApi('POST', `/api/events/${evDirectId}/transition`, 'audit_officer', { action: 'submit' })).status,
    ).toBe(201);
    const directApprove = await callClientApi('POST', `/api/events/${evDirectId}/transition`, 'audit_coord_a', {
      action: 'faculty_approve',
    });
    expect(directApprove.status).toBe(201);
    expect((directApprove.data.event as { status: string }).status).toBe('published');

    // Scenario 1, 2, 3, 4: Legacy college event with clubId: '' registers cleanly; waitlist + re-reg work
    const legacyCollegeId = 'legacy_college_ev';
    ensureCol('events').set(legacyCollegeId, {
      id: legacyCollegeId,
      type: 'college',
      clubId: '',
      clubName: null,
      title: 'Legacy College Convocation',
      description: 'College-wide event with legacy empty clubId string.',
      category: 'General',
      posterMediaId: null,
      venue: { name: 'Convocation Hall', lat: 18.5204, lng: 73.8567, radiusMeters: 150 },
      startAt: new Date(now + 86_400_000).toISOString(),
      endAt: new Date(now + 90_000_000).toISOString(),
      registrationOpenAt: new Date(now - 3_600_000).toISOString(),
      registrationCloseAt: new Date(now + 43_200_000).toISOString(),
      capacity: 1,
      registeredCount: 0,
      waitlistCount: 0,
      eligibility: 'All SSP Students',
      instructions: null,
      participationMode: 'individual',
      minTeamSize: 1,
      maxTeamSize: 1,
      customQuestions: [],
      organizers: ['audit_admin'],
      organizerNames: ['Audit Admin'],
      visibility: 'public',
      status: 'published',
      reviewNote: null,
      participationSubmitted: false,
      createdAt: isoNow,
      updatedAt: isoNow,
      createdBy: 'audit_admin',
    });

    const legReg1 = await callClientApi('POST', `/api/events/${legacyCollegeId}/register`, 'audit_stu1', {});
    expect(legReg1.status).toBe(201);
    expect((legReg1.data.registration as { clubId: string | null }).clubId).toBeNull();
    expect((await callClientApi('POST', `/api/events/${legacyCollegeId}/register`, 'audit_stu1', {})).status).toBe(409);

    const legReg2 = await callClientApi('POST', `/api/events/${legacyCollegeId}/register`, 'audit_stu2', {});
    expect(legReg2.status).toBe(201);
    expect((legReg2.data.registration as { status: string }).status).toBe('waitlisted');

    expect((await callClientApi('POST', `/api/events/${legacyCollegeId}/cancel-registration`, 'audit_stu2', {})).status).toBe(201);
    expect((await callClientApi('POST', `/api/events/${legacyCollegeId}/cancel-registration`, 'audit_stu1', {})).status).toBe(201);

    // Re-registering when seat is free updates eventWaitlist from waiting/cancelled cleanly
    const legReReg2 = await callClientApi('POST', `/api/events/${legacyCollegeId}/register`, 'audit_stu2', {});
    expect(legReReg2.status).toBe(201);
    expect((legReReg2.data.registration as { status: string }).status).toBe('registered');
    expect(ensureCol('eventWaitlist').get(`${legacyCollegeId}_audit_stu2`)?.status).toBe('cancelled');

    // Scenarios 6, 7, 8, 9: Event cancellation RBAC (Student 403; Officer, Coordinator, Admin allowed + notifications sent)
    expect(
      (await callClientApi('POST', `/api/events/${ev1Id}/transition`, 'audit_outsider', { action: 'cancel', note: 'Unauthorized' })).status,
    ).toBe(403);

    // Register audit_stu1 on ev1Id before officer cancels
    expect((await callClientApi('POST', `/api/events/${ev1Id}/register`, 'audit_stu1', {})).status).toBe(201);
    const officerCancel = await callClientApi('POST', `/api/events/${ev1Id}/transition`, 'audit_officer', {
      action: 'cancel',
      note: 'Venue unavailable',
    });
    expect(officerCancel.status).toBe(201);
    expect((officerCancel.data.event as { status: string }).status).toBe('cancelled');
    const cancelNotifs = Array.from(ensureCol('notifications').values()).filter(
      (n) => n.uid === 'audit_stu1' && n.title === 'Event Cancelled',
    );
    expect(cancelNotifs.length).toBe(1);

    // Coordinator cancels evDirectId
    const coordCancel = await callClientApi('POST', `/api/events/${evDirectId}/transition`, 'audit_coord_a', {
      action: 'cancel',
      note: 'Schedule conflict',
    });
    expect(coordCancel.status).toBe(201);
    expect((coordCancel.data.event as { status: string }).status).toBe('cancelled');

    // Admin cancels legacyCollegeId
    const adminCancel = await callClientApi('POST', `/api/events/${legacyCollegeId}/transition`, 'audit_admin', {
      action: 'cancel',
      note: 'Weather advisory',
    });
    expect(adminCancel.status).toBe(201);
    expect((adminCancel.data.event as { status: string }).status).toBe('cancelled');
  });
});



