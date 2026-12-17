import 'dotenv/config';
import express, { type Express } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

interface AppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

function loadBundledAppletConfig(): AppletConfig {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(currentDir, '../firebase-applet-config.json'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      try {
        return JSON.parse(fs.readFileSync(candidate, 'utf8')) as AppletConfig;
      } catch {
        // Ignore malformed local override and fall back to env vars
      }
    }
  }

  return {
    projectId: '',
    firestoreDatabaseId: '(default)',
  };
}

export function resolveRuntimeFirebaseAlignment() {
  const appletConfig = loadBundledAppletConfig();

  const envProjectId = (process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  const bundledProjectId = (appletConfig.projectId || '').trim();
  const effectiveProjectId = envProjectId || bundledProjectId;
  const isBundledAppletProject =
    Boolean(bundledProjectId) && effectiveProjectId === bundledProjectId;

  const frontendProjectId = isBundledAppletProject
    ? bundledProjectId
    : effectiveProjectId;
  const frontendDatabaseId = isBundledAppletProject
    ? (appletConfig.firestoreDatabaseId || '(default)').trim()
    : (process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || '(default)').trim();

  const envDatabaseOverride = (process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || '').trim();
  const ignoredDatabaseOverride =
    isBundledAppletProject &&
    envDatabaseOverride &&
    envDatabaseOverride !== frontendDatabaseId
      ? envDatabaseOverride
      : null;

  const serverProjectId = (
    process.env.FIREBASE_PROJECT_ID ||
    frontendProjectId
  ).trim();
  const rawServerDbId = (process.env.FIREBASE_DATABASE_ID || '').trim();
  const serverDatabaseId =
    isBundledAppletProject && serverProjectId === bundledProjectId
      ? rawServerDbId && rawServerDbId !== '(default)'
        ? rawServerDbId
        : frontendDatabaseId
      : rawServerDbId || frontendDatabaseId;

  const mismatchReasons: string[] = [];
  if (serverProjectId !== frontendProjectId) {
    mismatchReasons.push(
      `Firebase projectId mismatch: server=${serverProjectId}, frontend=${frontendProjectId}`,
    );
  }
  if (serverDatabaseId !== frontendDatabaseId) {
    mismatchReasons.push(
      `Firestore databaseId mismatch: server=${serverDatabaseId}, frontend=${frontendDatabaseId}`,
    );
  }

  const adminEmail = (
    process.env.ADMIN_EMAIL ||
    process.env.VITE_ADMIN_EMAIL ||
    ''
  )
    .trim()
    .toLowerCase();

  return {
    projectId: frontendProjectId,
    databaseId: frontendDatabaseId,
    serverProjectId,
    serverDatabaseId,
    aligned: mismatchReasons.length === 0,
    mismatchReasons,
    ignoredDatabaseOverride,
    adminEmail: adminEmail || null,
  };
}

export function createApiApp(): Express {
  const app = express();

  app.get(['/api/health', '/health'], (_req, res) => {
    res.json({ ok: true, service: 'ssp-smart-campus-portal' });
  });

  // Non-secret runtime config & server-side diagnostic logging routes
  app.get(['/api/runtime-config', '/runtime-config'], (_req, res) => {
    res.json(resolveRuntimeFirebaseAlignment());
  });

  app.post(
    ['/api/auth/diagnostic', '/auth/diagnostic'],
    express.json({ limit: '16kb' }),
    (req, res) => {
      const alignment = resolveRuntimeFirebaseAlignment();
      const body = (req.body ?? {}) as Record<string, unknown>;
      const safePayload = {
        event: typeof body.event === 'string' ? body.event.slice(0, 64) : 'auth_profile_error',
        projectId: typeof body.projectId === 'string' ? body.projectId : alignment.projectId,
        databaseId: typeof body.databaseId === 'string' ? body.databaseId : alignment.databaseId,
        uid: typeof body.uid === 'string' ? body.uid : '(none)',
        email: typeof body.email === 'string' ? body.email.toLowerCase() : '(none)',
        code: typeof body.code === 'string' ? body.code : 'UNKNOWN',
        missingFields: Array.isArray(body.missingFields)
          ? body.missingFields.filter((f): f is string => typeof f === 'string').slice(0, 20)
          : [],
        reason: typeof body.reason === 'string' ? body.reason.slice(0, 400) : 'Unspecified error',
      };
      if (safePayload.code === 'ADMIN_PROFILE_REPAIRED') {
        console.warn('[SSP Auth Profile Repair]', JSON.stringify(safePayload));
      } else {
        console.error('[SSP Auth Profile Failure]', JSON.stringify(safePayload));
      }
      res.status(204).end();
    },
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  return app;
}

const app = createApiApp();
export default app;
