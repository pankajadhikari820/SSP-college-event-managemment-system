import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type Auth,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  Timestamp,
  type DocumentData,
} from 'firebase/firestore';
import appletConfig from '../../firebase-applet-config.json';

export const DEFAULT_INITIAL_PASSWORD = 'admin123';

const bundledProjectId = appletConfig.projectId.trim();
const envProjectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim();
const envDatabaseId = (import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || '').trim();
const effectiveProjectId = envProjectId || bundledProjectId;
const isBundledAppletProject = effectiveProjectId === bundledProjectId;

export const firebaseConfig = isBundledAppletProject
  ? {
      apiKey: appletConfig.apiKey,
      authDomain: appletConfig.authDomain,
      projectId: bundledProjectId,
      appId: appletConfig.appId,
      storageBucket: appletConfig.storageBucket,
      messagingSenderId: appletConfig.messagingSenderId,
    }
  : {
      apiKey: (import.meta.env.VITE_FIREBASE_API_KEY || '').trim() || appletConfig.apiKey,
      authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim() || appletConfig.authDomain,
      projectId: effectiveProjectId,
      appId: (import.meta.env.VITE_FIREBASE_APP_ID || '').trim() || appletConfig.appId,
      storageBucket: appletConfig.storageBucket,
      messagingSenderId: appletConfig.messagingSenderId,
    };

export const databaseId = isBundledAppletProject
  ? appletConfig.firestoreDatabaseId.trim()
  : envDatabaseId || '(default)';

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db =
  databaseId && databaseId !== '(default)'
    ? getFirestore(app, databaseId)
    : getFirestore(app);

let secondaryAppInstance: FirebaseApp | null = null;
let secondaryAuthInstance: Auth | null = null;

/**
 * Returns an isolated secondary Firebase Auth instance configured with inMemoryPersistence
 * so an Admin creating student/teacher accounts never overwrites their own signed-in session.
 */
export async function getSecondaryProvisionerAuth(): Promise<Auth> {
  if (!secondaryAppInstance) {
    const existing = getApps().find((a) => a.name === 'ssp-provisioner');
    secondaryAppInstance = existing ?? initializeApp(firebaseConfig, 'ssp-provisioner');
  }
  if (!secondaryAuthInstance) {
    secondaryAuthInstance = getAuth(secondaryAppInstance);
    await setPersistence(secondaryAuthInstance, inMemoryPersistence);
  }
  return secondaryAuthInstance;
}

/**
 * Provisions a new Firebase Auth account via the isolated secondary app instance
 * using DEFAULT_INITIAL_PASSWORD ("admin123") without emailing reset links,
 * and immediately signs out the secondary user so the Admin session stays intact.
 */
export async function provisionAuthAccountViaSecondaryApp(
  email: string,
  displayName: string,
  repairFallbackPassword?: string,
): Promise<{ uid: string; alreadyExistedInAuth: boolean }> {
  const secAuth = await getSecondaryProvisionerAuth();
  const normalizedEmail = email.trim().toLowerCase();

  try {
    const cred = await createUserWithEmailAndPassword(
      secAuth,
      normalizedEmail,
      DEFAULT_INITIAL_PASSWORD,
    );
    await updateProfile(cred.user, { displayName: displayName.trim() });
    return { uid: cred.user.uid, alreadyExistedInAuth: false };
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    const msg = err instanceof Error ? err.message : String(err);
    const isAlreadyInUse =
      code === 'auth/email-already-in-use' || msg.includes('auth/email-already-in-use');

    if (isAlreadyInUse) {
      const candidates = [DEFAULT_INITIAL_PASSWORD];
      const trimmedFallback = repairFallbackPassword?.trim() ?? '';
      if (trimmedFallback.length >= 6 && trimmedFallback !== DEFAULT_INITIAL_PASSWORD) {
        candidates.push(trimmedFallback);
      }

      for (const candidatePwd of candidates) {
        try {
          const signInCred = await signInWithEmailAndPassword(
            secAuth,
            normalizedEmail,
            candidatePwd,
          );
          return {
            uid: signInCred.user.uid,
            alreadyExistedInAuth: true,
          };
        } catch {
          // Try next candidate password
        }
      }

      throw new Error(
        `Auth account ${normalizedEmail} already exists without a Firestore profile, and could not be signed into with the default password.`,
      );
    }
    throw err;
  } finally {
    await signOut(secAuth).catch(() => undefined);
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Recursively converts Firestore Timestamp values into ISO-8601 strings
 * so UI sorting and IST formatters behave identically to JSON API responses.
 */
export function normalizeTimestamps<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (value instanceof Timestamp) {
    return value.toDate().toISOString() as unknown as T;
  }
  if (
    typeof value === 'object' &&
    'toDate' in (value as Record<string, unknown>) &&
    typeof (value as unknown as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as unknown as { toDate: () => Date }).toDate().toISOString() as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeTimestamps(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: DocumentData = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = normalizeTimestamps(v);
    }
    return out as T;
  }
  return value;
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function formatFirebaseAuthError(
  error: unknown,
  fallback = 'Authentication failed. Please try again.',
): string {
  const code = (error as { code?: string } | null)?.code ?? '';
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const combined = `${code} ${msg}`.toLowerCase();

  if (
    combined.includes('auth/invalid-credential') ||
    combined.includes('auth/wrong-password') ||
    combined.includes('auth/user-not-found')
  ) {
    return 'Incorrect email or password, or no matching campus account exists yet. Double-check your credentials or use "First-time setup or forgot password?" below.';
  }
  if (combined.includes('auth/invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (combined.includes('auth/user-disabled')) {
    return 'This account has been disabled in Firebase Authentication. Contact the SSP Head (Admin).';
  }
  if (combined.includes('auth/too-many-requests')) {
    return 'Too many failed sign-in attempts. Please wait a few minutes before trying again.';
  }
  if (combined.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists in Firebase Authentication. Try signing in instead.';
  }
  if (combined.includes('auth/weak-password')) {
    return 'Password is too weak. Choose a stronger password with at least 8 characters.';
  }
  if (combined.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is disabled in Firebase Console. Enable Email/Password under Authentication -> Sign-in method.';
  }
  if (combined.includes('auth/network-request-failed')) {
    return 'Network error while contacting Firebase Authentication. Check your connection and retry.';
  }

  return msg || fallback;
}

if (typeof window !== 'undefined') {
  void testConnection();
}
