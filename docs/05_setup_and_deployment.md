# Setup & Deployment Guide (Firebase + Local + Vercel)

## 1. Prerequisites
- Node.js 20+ (tested on Node 22)
- Firebase CLI (`npm install -g firebase-tools`) for local Emulator testing or CLI deploys
- A Firebase project on the **Spark (free) plan** (`dynamic-acolyte-3lhpf` is pre-configured in `/firebase-applet-config.json`)
- Static hosting (e.g., Vercel Hobby/free tier or Firebase Hosting)

**No Service Account Key or `firebase-admin` SDK is required.**

## 2. Firebase Console Setup (Manual Steps)
1. Open **Firebase Console** -> select your project (`dynamic-acolyte-3lhpf`).
2. **Enable Email/Password Auth**:
   - Go to **Build -> Authentication -> Sign-in method**.
   - Enable **Email/Password** (public self-signup is blocked in app UI and `firestore.rules`; the first Admin bootstraps via `settings/bootstrap`, and subsequent users are provisioned by Admin via a secondary Firebase App instance).
3. **Authorized Domains (for Production Hosting)**:
   - Under **Authentication -> Settings -> Authorized domains**, add your deployed domain (e.g., `your-portal.vercel.app`) so sign-in and password-reset emails work seamlessly.
4. **Verify Firestore Database & Rules**:
   - Database ID used by this applet: `ai-studio-f6f215be-1264-4ff3-a966-422434b7ece3` (configured in `firebase-applet-config.json`).
   - `/firestore.rules` is validated cleanly via `npm run lint:rules`. Composite indexes are defined in `/firestore.indexes.json` (`firebase deploy --only firestore` when deploying to another Firebase project).

## 3. Environment Variables (Optional Overrides)
For default deployment against `/firebase-applet-config.json`, **no secret environment variables are needed**.
If pointing at a custom Firebase project, copy `.env.example` to `.env` (or Vercel Project Settings) and set:
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_FIRESTORE_DATABASE_ID`

## 4. Create the First Admin (SSP Head)
Two zero-Admin-SDK options are available:
1. **In-Browser One-Time Bootstrap**: Visit `/login` before any Admin exists. When `settings/bootstrap` is absent, click **Initialize First SSP Head (Admin) Account** to create the first Admin and lock bootstrap.
2. **Via CLI Script (Client SDK)**:
   ```bash
   ADMIN_EMAIL="head@ssp.edu.in" \
   ADMIN_PASSWORD="StrongPassword123!" \
   ADMIN_NAME="SSP Head" \
   npx tsx scripts/create-first-admin.ts
   ```

## 5. Optional Demo Dataset (Clearly Marked as Demo)
Once the Admin account exists, populate sample teacher, students, club, join code, positions, and co-membership graph records:
```bash
ADMIN_EMAIL="head@ssp.edu.in" \
ADMIN_PASSWORD="StrongPassword123!" \
npx tsx scripts/seed-demo.ts
```

## 6. Local Development, Testing & Emulator Suite
- **Install dependencies**: `npm install`
- **Start local dev server (port 3000)**: `npm run dev`
- **Run unit & workflow tests**: `npm test`
- **Lint Firestore security rules**: `npm run lint:rules`
- **Type-check & build**: `npm run lint && npm run build`

## 7. Deploying to Vercel
1. Push the repository to GitHub/GitLab/Bitbucket (with `package.json` at the repository root) and import it into Vercel.
2. Vercel detects `vercel.json`:
   - Build Command: `vite build`
   - Output Directory: `dist`
   - `/api` and `/api/(.*)` rewrite to the single Express serverless function at `api/index.ts` (no `app.listen`).
   - All other routes rewrite cleanly to `/index.html`.
3. In Vercel **Project Settings -> Environment Variables**, add `ADMIN_EMAIL` / `VITE_ADMIN_EMAIL` (and optional `VITE_FIREBASE_*` overrides if targeting another Firebase project).
4. Add your Vercel domain to **Firebase Authentication -> Settings -> Authorized domains** and sign in at `/login`.
