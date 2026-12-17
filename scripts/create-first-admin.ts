/**
 * Local CLI script to bootstrap the first SSP Head (Admin) account using ONLY the Firebase Client SDK.
 * No Firebase Admin SDK or Service Account key is required.
 *
 * Usage:
 *   ADMIN_EMAIL="head@ssp.edu.in" ADMIN_PASSWORD="StrongPassword123!" ADMIN_NAME="Dr. SSP Head" npx tsx scripts/create-first-admin.ts
 */
import 'dotenv/config';
import { initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, getAuth, signInWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { doc, getDoc, getFirestore, serverTimestamp, writeBatch } from 'firebase/firestore';
import appletConfig from '../firebase-applet-config.json';

function readArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

function getClientConfig() {
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    appletConfig.projectId;
  const isBundled = projectId === appletConfig.projectId;
  const cfg = isBundled
    ? {
        apiKey: appletConfig.apiKey,
        authDomain: appletConfig.authDomain,
        projectId: appletConfig.projectId,
        appId: appletConfig.appId,
        storageBucket: appletConfig.storageBucket,
        messagingSenderId: appletConfig.messagingSenderId,
      }
    : {
        apiKey: process.env.VITE_FIREBASE_API_KEY || appletConfig.apiKey,
        authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || appletConfig.authDomain,
        projectId,
        appId: process.env.VITE_FIREBASE_APP_ID || appletConfig.appId,
        storageBucket: appletConfig.storageBucket,
        messagingSenderId: appletConfig.messagingSenderId,
      };
  const dbId = isBundled
    ? appletConfig.firestoreDatabaseId
    : process.env.FIREBASE_DATABASE_ID ||
      process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
      '(default)';
  return { cfg, dbId };
}

async function main() {
  const email = (readArg('--email') ?? process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = (readArg('--password') ?? process.env.ADMIN_PASSWORD ?? '').trim();
  const name = (readArg('--name') ?? process.env.ADMIN_NAME ?? 'SSP Head').trim();

  if (!email || !password || password.length < 8) {
    console.error(
      'Error: Provide ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars) via env vars or --email / --password flags.',
    );
    process.exit(1);
  }

  const { cfg, dbId } = getClientConfig();
  const app = initializeApp(cfg, 'ssp-bootstrap-cli');
  const auth = getAuth(app);
  const db = dbId && dbId !== '(default)' ? getFirestore(app, dbId) : getFirestore(app);

  const bootstrapSnap = await getDoc(doc(db, 'settings', 'bootstrap'));
  if (bootstrapSnap.exists()) {
    console.error('Error: First Admin bootstrap is already completed (settings/bootstrap exists).');
    process.exit(1);
  }

  let user;
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    user = cred.user;
    await updateProfile(user, { displayName: name });
    console.log(`Created Auth user: ${email} (${user.uid})`);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/email-already-in-use') {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      user = cred.user;
      console.log(`Signed into existing Auth user: ${email} (${user.uid})`);
    } else {
      throw err;
    }
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', user.uid), {
    uid: user.uid,
    email,
    name,
    role: 'admin',
    studentId: null,
    department: 'Administration',
    semester: null,
    phone: null,
    disabled: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: user.uid,
  });
  batch.set(doc(db, 'directoryProfiles', user.uid), {
    uid: user.uid,
    email,
    name,
    role: 'admin',
    studentId: null,
    department: 'Administration',
    semester: null,
    disabled: false,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'settings', 'bootstrap'), {
    id: 'bootstrap',
    initialized: true,
    initializedBy: user.uid,
    adminEmail: email,
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
  });

  await batch.commit();
  console.log(`SSP Head (admin) profile initialized for ${email} (${user.uid}).`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Failed to bootstrap first admin:', err);
  process.exit(1);
});
