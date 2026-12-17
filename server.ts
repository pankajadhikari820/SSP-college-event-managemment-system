import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApiApp, resolveRuntimeFirebaseAlignment } from './api/index';

export { resolveRuntimeFirebaseAlignment };

async function startServer() {
  const app = createApiApp();
  const PORT = 3000;

  const alignment = resolveRuntimeFirebaseAlignment();
  console.log(
    `[SSP Server] Firebase Project ID: ${alignment.projectId} | Firestore Database ID: ${alignment.databaseId} | ADMIN_EMAIL: ${alignment.adminEmail ?? '(not set)'}`,
  );
  if (alignment.ignoredDatabaseOverride) {
    console.warn(
      `[SSP Server] Ignored mismatched env VITE_FIREBASE_FIRESTORE_DATABASE_ID="${alignment.ignoredDatabaseOverride}" for bundled project "${alignment.projectId}"; using "${alignment.databaseId}" from firebase-applet-config.json.`,
    );
  }
  if (!alignment.aligned) {
    console.error('[SSP Server CONFIG MISMATCH]', alignment.mismatchReasons.join(' ; '));
  }

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SSP – Smart Campus Portal running on http://localhost:${PORT}`);
  });
}

if (!process.env.VITEST) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
