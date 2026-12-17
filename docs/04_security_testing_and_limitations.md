# Security Model, Test Cases, Limitations & Future Scope

## 1. Security Safeguards Implemented (Client SDK + Strict Firestore Rules)
- **Firestore-Driven Role & Status Lookup (`users/{uid}`)**: Without Firebase Admin SDK or custom claims, `firestore.rules` reads the caller's role (`admin`, `teacher`, `student`) and `disabled` flag directly from `users/{uid}` (`isActiveUser()`, `userRole()`). Users cannot modify their own `role` or `disabled` status (`isAdmin()` required; initial bootstrap uses a one-time `settings/bootstrap` sentinel).
- **Club Officer Permissions Enforced in Rules**: Officer privileges (`manage_members`, `manage_events`, `take_attendance`, `post_announcements`, `view_reports`) are verified in `firestore.rules` via `hasClubPermission(clubId, perm)` reading `memberships/{clubId_uid}` (`status == 'approved'`).
- **Secondary App Account Provisioning**: Admin provisions Teacher and Student accounts using an isolated secondary Firebase App instance (`ssp-provisioner` with `inMemoryPersistence`), creating the Auth user, triggering `sendPasswordResetEmail`, and immediately signing out the secondary session so the Admin stays authenticated.
- **No Self-Approval & No Self-Assignment**: Both client workflows and `firestore.rules` block self-approval of events (`createdBy != request.auth.uid`), self-approval of certificates (`submittedBy != request.auth.uid`), self-approval of membership requests, and assigning club positions to oneself.
- **Default-Deny Firestore Rules (`firestore.rules`)**: Global catch-all denies everything by default; PII (`users/{uid}` phone) is private to owner/admin; `clubSecrets` is admin-only; `joinCodeLookup` disables collection listing for non-admins; `attendance` creation verifies `scannedTokenHash` equals the session's `activeTokenHash` or `previousTokenHash`.
- **Atomic Transactions & Deterministic IDs**: `clubId_uid`, `eventId_uid`, `sessionId_uid`, and `eventId_uid_type` document IDs plus Firestore `runTransaction` prevent duplicate memberships, over-capacity registrations, double check-ins, and duplicate certificates.

## 2. Which Features Are Less Secure Without a Backend Server (Explicit Trade-offs)
Moving from a trusted server (`firebase-admin`) to pure Firebase Client SDK introduces the following unavoidable security boundaries:
1. **Disabled Account Session Revocation**: `users/{uid}.disabled = true` immediately blocks all Firestore reads and writes via `firestore.rules`, **but a client-only app cannot disable the underlying Firebase Auth user or revoke active Auth refresh tokens**.
2. **GPS Geofence & Accuracy Checks**: Firestore security rules do not support floating-point trigonometric math (Haversine). Therefore `distanceMeters` and `gpsAccuracyMeters` checks run in the browser (`src/services/phase2.ts`); a tampered client could submit forged coordinates directly via the Firestore SDK.
3. **Rotating QR Code Seed & Active Window Updates**: Without a server holding a hidden `QR_HMAC_SECRET`, the session seed lives in `attendanceQrSecrets/{sessionId}` (readable by authorized attendance organizers) and the organizer's open browser console derives tokens and updates `activeTokenHash` / `previousTokenHash` on `attendanceSessions/{sessionId}`. Rules reject invalid `scannedTokenHash` submissions, but rotation pauses if the organizer closes the live QR modal, and slot-window checks run in the browser.
4. **Join-Code Rate Limiting**: Failed join-code lookup throttling is enforced in browser memory (`src/services/helpers.ts`), which resets on reload or raw SDK calls (mitigated by `allow list: if isAdmin()` on `joinCodeLookup` and `32^9` code keyspace).
5. **Audit Logs, Notifications & Co-Membership Graph (`clubGraphEdges`)**: Active authenticated users write `auditLogs` (`actorUid == request.auth.uid`), `notifications` (`createdBy == request.auth.uid`), and `clubGraphEdges` directly from the client; a modified client could omit emitting an audit log or send spurious notifications.
6. **Exact Registration Time-Window Boundaries**: Rules validate event status (`published`/`ongoing`), capacity, and duplicate prevention, while `registrationOpenAt`/`registrationCloseAt` comparisons run in client code.

## 3. Automated Test Suite Summary
Tests run via **Vitest** (`npm test`) and **ESLint Firestore Security Rules** (`npm run lint:rules`):
- `tests/dsa.test.ts`: Unit tests covering all 14 hand-written modules in `src/dsa/`.
- `tests/workflows.test.ts`: End-to-end client-SDK service tests exercising `handleClientApiRequest`, `bootstrapFirstAdmin`, and `qrCrypto`:
  - First-Admin bootstrap + duplicate bootstrap rejection (`409`)
  - Secondary-app user creation + CSV import (`CustomHashSet`) keeping Admin logged in
  - Unauthenticated (`401`), disabled user (`403`), non-admin club creation (`403`)
  - Expired/tampered rotating QR token rejection
  - Join code -> duplicate join (`409`) -> suspended member block (`403`)
  - Coordinator replacement history (`facultyAssignments`)
  - Self-approval & self-position-assignment blocks (`403`)
  - Full-capacity waitlist assignment & automatic FIFO promotion on cancellation
  - Cancelled event registration block (`400`)
  - Outside-geofence check-in block (`403`), valid QR+GPS check-in, duplicate check-in block (`409`)
  - 3-step certificate pipeline -> revocation requiring reason -> public verification (`valid` / `revoked`)
- `tests/firestore.rules.test.ts`: Structural verification of `firestore.rules` (roles from `users/{uid}`, self role/disabled protection, officer permission enforcement, secret/QR hash locking, and `firebase-blueprint.json` coverage) + `eslint firestore.rules`.

## 4. Other Limitations & Future Scope
- **Browser GPS Spoofing**: Even with client geofencing, OS/browser location APIs can be mocked; rotating QR + geofence reduces casual proxy attendance rather than eliminating determined spoofing.
- **Manual Event State Progression**: Without server cron jobs on Spark, organizers/admins advance `published -> ongoing -> completed` explicitly.
- **Future Scope**: Adding Firebase App Check, optional Cloud Functions / Cloud Run verification backend when upgrading past Spark, and CI-automated Firebase Emulator Suite test runs.

## 5. Conclusion
SSP – Smart Campus Portal demonstrates how strict `firestore.rules` authorization, deterministic Firestore schemas, secondary-app account provisioning, and 14 live DSA implementations can deliver a full campus club, event, attendance, and certificate platform cleanly on Firebase Client SDKs alone—while transparently documenting the security trade-offs of a serverless client-only architecture.
