/**
 * DEMO SEED SCRIPT (Optional - run manually only for local/staging demos)
 * Never imported or executed automatically by the application.
 * Uses ONLY the Firebase Client SDK (primary Admin sign-in + secondary app instance for demo users).
 *
 * Usage:
 *   ADMIN_EMAIL="head@ssp.edu.in" ADMIN_PASSWORD="StrongPassword123!" npx tsx scripts/seed-demo.ts
 */
import 'dotenv/config';
import { initializeApp } from 'firebase/app';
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
import { doc, getFirestore, serverTimestamp, writeBatch } from 'firebase/firestore';
import appletConfig from '../firebase-applet-config.json';
import { generateJoinCode } from '../src/services/helpers';
import type { Club, ClubMembership, ClubPosition, UserProfile } from '../src/shared/types';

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

async function ensureDemoUser(params: {
  secAuth: Auth;
  db: ReturnType<typeof getFirestore>;
  adminUid: string;
  email: string;
  name: string;
  role: 'teacher' | 'student';
  password: string;
  studentId?: string;
  department: string;
  semester?: number;
}): Promise<UserProfile> {
  const email = params.email.toLowerCase();
  let uid: string;

  try {
    const cred = await createUserWithEmailAndPassword(params.secAuth, email, params.password);
    uid = cred.user.uid;
    await updateProfile(cred.user, { displayName: params.name });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/email-already-in-use') {
      const cred = await signInWithEmailAndPassword(params.secAuth, email, params.password);
      uid = cred.user.uid;
    } else {
      throw err;
    }
  } finally {
    await signOut(params.secAuth).catch(() => undefined);
  }

  const nowIso = new Date().toISOString();
  const profile: UserProfile = {
    uid,
    email,
    name: params.name,
    role: params.role,
    studentId: params.studentId ?? null,
    department: params.department,
    semester: params.semester ?? null,
    phone: null,
    disabled: false,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: params.adminUid,
  };

  const batch = writeBatch(params.db);
  batch.set(
    doc(params.db, 'users', uid),
    {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  batch.set(
    doc(params.db, 'directoryProfiles', uid),
    {
      uid: profile.uid,
      email: profile.email,
      name: profile.name,
      role: profile.role,
      studentId: profile.studentId,
      department: profile.department,
      semester: profile.semester,
      disabled: false,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  await batch.commit();

  return profile;
}

async function seedDemo() {
  const adminEmail = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const adminPassword = (process.env.ADMIN_PASSWORD ?? '').trim();
  const demoPassword = process.env.DEMO_USER_PASSWORD ?? 'DemoCampus@2026';

  if (!adminEmail || !adminPassword) {
    console.error(
      'Error: ADMIN_EMAIL and ADMIN_PASSWORD are required to seed demo records via Firestore rules.',
    );
    process.exit(1);
  }

  const { cfg, dbId } = getClientConfig();
  const primaryApp = initializeApp(cfg, 'ssp-seed-admin');
  const primaryAuth = getAuth(primaryApp);
  const secondaryApp = initializeApp(cfg, 'ssp-seed-provisioner');
  const secAuth = getAuth(secondaryApp);
  await setPersistence(secAuth, inMemoryPersistence);

  const db = dbId && dbId !== '(default)' ? getFirestore(primaryApp, dbId) : getFirestore(primaryApp);

  const adminCred = await signInWithEmailAndPassword(primaryAuth, adminEmail, adminPassword);
  const adminUid = adminCred.user.uid;

  const teacher1 = await ensureDemoUser({
    secAuth,
    db,
    adminUid,
    email: 'ananya.sharma@ssp.edu.in',
    name: 'Prof. Ananya Sharma',
    role: 'teacher',
    password: demoPassword,
    department: 'Computer Science & Engineering',
  });

  const student1 = await ensureDemoUser({
    secAuth,
    db,
    adminUid,
    email: 'aarav.patel@ssp.edu.in',
    name: 'Aarav Patel',
    role: 'student',
    password: demoPassword,
    studentId: 'SSP2024CS014',
    department: 'Computer Science & Engineering',
    semester: 5,
  });

  const student2 = await ensureDemoUser({
    secAuth,
    db,
    adminUid,
    email: 'diya.menon@ssp.edu.in',
    name: 'Diya Menon',
    role: 'student',
    password: demoPassword,
    studentId: 'SSP2024EC028',
    department: 'Electronics & Communication',
    semester: 5,
  });

  const nowIso = new Date().toISOString();
  const clubId = 'demo-robotics-club';
  const joinCode = generateJoinCode();

  const club: Club = {
    id: clubId,
    name: 'SSP Robotics & Embedded Systems Club',
    category: 'Technical',
    description:
      'Hands-on hardware prototyping, autonomous rovers, ROS workshops, and inter-college robotics competitions at SSP.',
    rules: 'Maintain lab safety logs and 75% practice attendance for hardware kits.',
    contactEmail: 'robotics@ssp.edu.in',
    visibility: 'public',
    capacity: 60,
    memberCount: 2,
    logoMediaId: null,
    coverMediaId: null,
    facultyCoordinatorUid: teacher1.uid,
    facultyCoordinatorName: teacher1.name,
    presidentUid: student1.uid,
    presidentName: student1.name,
    archived: false,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: adminUid,
  };

  const presPos: ClubPosition = {
    id: 'demo-pos-president',
    clubId,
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
    createdBy: adminUid,
  };

  const mem1: ClubMembership = {
    id: `${clubId}_${student1.uid}`,
    clubId,
    clubName: club.name,
    uid: student1.uid,
    status: 'approved',
    joinNote: 'Demo founding president',
    reviewNote: 'Approved',
    positionId: presPos.id,
    positionTitle: presPos.title,
    permissions: presPos.permissions,
    joinedAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: adminUid,
    student: {
      uid: student1.uid,
      name: student1.name,
      email: student1.email,
      studentId: student1.studentId,
      department: student1.department,
      semester: student1.semester,
      disabled: false,
    },
  };

  const mem2: ClubMembership = {
    id: `${clubId}_${student2.uid}`,
    clubId,
    clubName: club.name,
    uid: student2.uid,
    status: 'approved',
    joinNote: 'Interested in embedded firmware',
    reviewNote: 'Approved',
    positionId: null,
    positionTitle: null,
    permissions: [],
    joinedAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: adminUid,
    student: {
      uid: student2.uid,
      name: student2.name,
      email: student2.email,
      studentId: student2.studentId,
      department: student2.department,
      semester: student2.semester,
      disabled: false,
    },
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'clubs', clubId), {
    ...club,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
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
  batch.set(doc(db, 'positions', presPos.id), {
    ...presPos,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'facultyAssignments', 'demo-fac-robotics'), {
    id: 'demo-fac-robotics',
    clubId,
    clubName: club.name,
    uid: teacher1.uid,
    name: teacher1.name,
    email: teacher1.email,
    active: true,
    assignedAt: serverTimestamp(),
    endedAt: null,
    assignedBy: adminUid,
  });
  batch.set(doc(db, 'positionAssignments', 'demo-pos-assign-pres'), {
    id: 'demo-pos-assign-pres',
    clubId,
    clubName: club.name,
    uid: student1.uid,
    studentName: student1.name,
    positionId: presPos.id,
    positionTitle: presPos.title,
    permissions: presPos.permissions,
    active: true,
    assignedAt: serverTimestamp(),
    endedAt: null,
    assignedBy: adminUid,
  });
  batch.set(doc(db, 'memberships', mem1.id), {
    ...mem1,
    joinedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'memberships', mem2.id), {
    ...mem2,
    joinedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'clubGraphEdges', clubId), {
    clubId,
    clubName: club.name,
    category: club.category,
    memberUids: [student1.uid, student2.uid],
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  console.log(
    `Demo seed completed. Join code: ${joinCode}. Users: ${teacher1.email}, ${student1.email}, ${student2.email}`,
  );
  process.exit(0);
}

seedDemo().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
