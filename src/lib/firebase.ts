import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  sendPasswordResetEmail,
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

const effectiveProjectId =
  import.meta.env.VITE_FIREBASE_PROJECT_ID || appletConfig.projectId;
const isBundledAppletProject = effectiveProjectId === appletConfig.projectId;

export const firebaseConfig = isBundledAppletProject
  ? {
      apiKey: appletConfig.apiKey,
      authDomain: appletConfig.authDomain,
      projectId: appletConfig.projectId,
      appId: appletConfig.appId,
      storageBucket: appletConfig.storageBucket,
      messagingSenderId: appletConfig.messagingSenderId,
    }
  : {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY || appletConfig.apiKey,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || appletConfig.authDomain,
      projectId: effectiveProjectId,
      appId: import.meta.env.VITE_FIREBASE_APP_ID || appletConfig.appId,
      storageBucket: appletConfig.storageBucket,
      messagingSenderId: appletConfig.messagingSenderId,
    };

export const databaseId = isBundledAppletProject
  ? appletConfig.firestoreDatabaseId
  : import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || '(default)';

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

function generateTemporaryPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  let pwd = '';
  for (let i = 0; i < bytes.length; i += 1) {
    pwd += alphabet[bytes[i] % alphabet.length];
  }
  return pwd;
}

/**
 * Provisions a new Firebase Auth account via the isolated secondary app instance,
 * dispatches a Firebase password setup/reset email, and immediately signs out the secondary user.
 */
export async function provisionAuthAccountViaSecondaryApp(
  email: string,
  displayName: string,
  password?: string,
): Promise<{ uid: string; resetEmailSent: boolean; alreadyExistedInAuth: boolean }> {
  const secAuth = await getSecondaryProvisionerAuth();
  const normalizedEmail = email.trim().toLowerCase();
  const explicitPassword = password?.trim() ?? '';
  const hasExplicitPassword = explicitPassword.length >= 6;
  const effectivePassword = hasExplicitPassword ? explicitPassword : generateTemporaryPassword();

  try {
    const cred = await createUserWithEmailAndPassword(secAuth, normalizedEmail, effectivePassword);
    await updateProfile(cred.user, { displayName: displayName.trim() });
    let resetEmailSent = false;
    if (!hasExplicitPassword) {
      try {
        await sendPasswordResetEmail(secAuth, normalizedEmail);
        resetEmailSent = true;
      } catch {
        resetEmailSent = false;
      }
    }
    return { uid: cred.user.uid, resetEmailSent, alreadyExistedInAuth: false };
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    const msg = err instanceof Error ? err.message : String(err);
    const isAlreadyInUse =
      code === 'auth/email-already-in-use' || msg.includes('auth/email-already-in-use');

    if (isAlreadyInUse) {
      if (hasExplicitPassword) {
        try {
          const signInCred = await signInWithEmailAndPassword(
            secAuth,
            normalizedEmail,
            effectivePassword,
          );
          return {
            uid: signInCred.user.uid,
            resetEmailSent: false,
            alreadyExistedInAuth: true,
          };
        } catch {
          throw new Error(
            `Auth account ${normalizedEmail} already exists without a Firestore profile, and the supplied CSV password did not match.`,
          );
        }
      }
      throw new Error(
        `Auth account ${normalizedEmail} already exists without a Firestore profile. Include their password in CSV to repair the profile, or enable Firebase Admin SDK.`,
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

if (typeof window !== 'undefined') {
  void testConnection();
}
