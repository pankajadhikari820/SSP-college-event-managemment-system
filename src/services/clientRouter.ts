import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { handlePhase1PublicRoutes, handlePhase1Routes } from './phase1';
import { handlePhase2PublicRoutes, handlePhase2Routes } from './phase2';
import { handlePhase3PublicRoutes, handlePhase3Routes } from './phase3';
import {
  requireAuthenticatedActor,
  requiresFirstLoginPasswordSetup,
  ServiceError,
  toDirectoryProjection,
  writeAuditLog,
} from './helpers';

function parseUrlAndParams(rawPath: string): {
  segments: string[];
  params: URLSearchParams;
} {
  const parsed = new URL(rawPath, 'http://ssp.local');
  let pathname = parsed.pathname;
  if (pathname.startsWith('/api/')) {
    pathname = pathname.slice(4);
  } else if (pathname === '/api') {
    pathname = '/';
  }
  if (!pathname.startsWith('/')) pathname = `/${pathname}`;
  const segments = pathname.split('/').filter(Boolean);
  return { segments, params: parsed.searchParams };
}

let bootstrapInProgress = false;

export function isBootstrapInProgress(): boolean {
  return bootstrapInProgress;
}

export async function isBootstrapInitialized(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'bootstrap'));
    return snap.exists();
  } catch {
    return true;
  }
}

export async function bootstrapFirstAdmin(input: {
  name: string;
  email: string;
  password: string;
  department?: string;
  phone?: string;
}): Promise<void> {
  const alreadyInitialized = await isBootstrapInitialized();
  if (alreadyInitialized) {
    throw new ServiceError(
      'SSP Admin bootstrap is already completed. Sign in with your Admin credentials.',
      409,
    );
  }

  bootstrapInProgress = true;
  try {
    const emailLower = input.email.trim().toLowerCase();
    const cleanName = input.name.trim();
    const cred = await createUserWithEmailAndPassword(auth, emailLower, input.password);
    await updateProfile(cred.user, { displayName: cleanName });

    const uid = cred.user.uid;
    const profile = {
      uid,
      email: emailLower,
      name: cleanName,
      role: 'admin' as const,
      studentId: null,
      department: input.department?.trim() || 'Administration',
      semester: null,
      phone: input.phone?.trim() || null,
      disabled: false,
      mustChangePassword: false,
      firstLoginCompleted: true,
      accountStatus: 'ACTIVE' as const,
      createdBy: uid,
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid), {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'directoryProfiles', uid), toDirectoryProjection(profile));
    batch.set(doc(db, 'settings', 'bootstrap'), {
      id: 'bootstrap',
      initialized: true,
      initializedBy: uid,
      adminEmail: emailLower,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }

    await writeAuditLog(uid, 'bootstrap_first_admin', 'settings', 'bootstrap', {
      email: emailLower,
      name: cleanName,
    });
  } finally {
    bootstrapInProgress = false;
  }
}

export async function handleClientApiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const { segments, params } = parseUrlAndParams(path);

  let parsedBody = options.body;
  if (typeof options.body === 'string' && options.body.trim().length > 0) {
    try {
      parsedBody = JSON.parse(options.body);
    } catch {
      throw new ServiceError('Invalid JSON request payload.', 400);
    }
  }

  const p1Public = await handlePhase1PublicRoutes(method, segments, params);
  if (p1Public !== null) return p1Public as T;

  const p2Public = await handlePhase2PublicRoutes(method, segments, params);
  if (p2Public !== null) return p2Public as T;

  const p3Public = await handlePhase3PublicRoutes(method, segments);
  if (p3Public !== null) return p3Public as T;

  const actor = await requireAuthenticatedActor();

  if (requiresFirstLoginPasswordSetup(actor.profile)) {
    const isMeRoute = method === 'GET' && segments.length === 1 && segments[0] === 'me';
    const isCompletePasswordRoute =
      method === 'POST' &&
      segments.length === 2 &&
      segments[0] === 'auth' &&
      segments[1] === 'complete-password-change';
    if (!isMeRoute && !isCompletePasswordRoute) {
      throw new ServiceError(
        'You must change your default password before accessing the SSP portal.',
        403,
        'PASSWORD_CHANGE_REQUIRED',
      );
    }
  }

  const p1 = await handlePhase1Routes(actor, method, segments, params, parsedBody);
  if (p1 !== null) return p1 as T;

  const p2 = await handlePhase2Routes(actor, method, segments, params, parsedBody);
  if (p2 !== null) return p2 as T;

  const p3 = await handlePhase3Routes(actor, method, segments, params, parsedBody);
  if (p3 !== null) return p3 as T;

  throw new ServiceError(`Route not found: ${method} ${path}`, 404);
}
