# SSP Smart Campus Portal – Security Specification (Client SDK + Strict Firestore Rules)

## 1. Architecture Model (Starter Tier / Client SDK Only)
Because SSP – Smart Campus Portal runs on the **Starter Tier** with zero Firebase Admin SDK or privileged backend server, all operations execute directly via the **Firebase Client SDK** (`firebase/auth` + `firebase/firestore`) governed by **Cloud Firestore Security Rules (`firestore.rules`)**:
1. **Deny by default**: Global catch-all `match /{document=**} { allow read, write: if false; }`.
2. **Role & Status Lookup from Firestore (`users/{uid}`)**: System roles (`admin`, `teacher`, `student`), `disabled`, and `mustChangePassword` flags are stored on `users/{uid}` and read inside rules (`hasUserDoc()`, `hasCompletedPasswordSetup()`, `isActiveUser()`, `userRole()`). Custom claims are not used.
3. **Self-Modification Prevention**: Users cannot change their own `role`, `disabled`, `uid`, `email`, or `studentId`. `users/{uid}` permits `admin` writes for account creation/updates, one-time initial Admin bootstrap when `settings/bootstrap` does not yet exist, or designated `ADMIN_EMAIL` repair.
4. **Admin Account Provisioning Without Session Loss**: Admin creates Student and Teacher accounts (single add & CSV import) through an isolated secondary Firebase App instance (`ssp-provisioner`, configured with `inMemoryPersistence`) using the default initial password `"admin123"` and setting `mustChangePassword: true`—without sending password-reset emails or dropping the Admin's active session.
5. **Forced First-Login Password Change Gate**: Accounts with `mustChangePassword == true` are locked onto the "Set New Password" screen (`ForcePasswordChangePage`), blocked from all portal API routes except `GET /api/me` and `POST /api/auth/complete-password-change`, and denied access to all non-self Firestore collections via `hasCompletedPasswordSetup()` in `isActiveUser()`. Once the user updates their Firebase Auth password (minimum 8 characters, not `"admin123"`), `users/{uid}.mustChangePassword` transitions strictly from `true` to `false`. Existing users without `mustChangePassword` and Admin accounts (`mustChangePassword: false`) remain unaffected.
6. **Club Officer Permissions Enforced in Rules**: Club officer permissions (`manage_members`, `manage_events`, `take_attendance`, `post_announcements`, `view_reports`) are evaluated inside `firestore.rules` via `hasClubPermission(clubId, perm)` against `memberships/{clubId_uid}` (`status == 'approved'`).
7. **PII & Secret Isolation**:
   - `users/{uid}` (containing `phone`, `email`, `studentId`) is readable only by the owning user or `isAdmin()`.
   - `directoryProfiles/{uid}` exposes non-phone fields (`uid`, `email`, `name`, `role`, `studentId`, `department`, `semester`, `disabled`) to Teachers and Admin for activity profile lookup, and to students on the team-registration directory.
   - `clubSecrets/{clubId}` (active join code) is readable by `isAdmin()`, `isClubCoordinator(clubId)`, or `hasClubPermission(clubId, 'manage_members')`, and writable only by `isAdmin()`.
   - `joinCodeLookup/{joinCode}` permits exact-document `get` for active users and denies `list` for non-admins.
   - `attendanceQrSecrets/{sessionId}` is readable/writable only by `isAdmin()`, the club's coordinator (`isClubCoordinator`), or an approved officer with `take_attendance`.

## 2. Which Features Are Less Secure Without a Backend Server (Honest Disclosure)
1. **First-Login Password Flag vs. Direct Client Calls**: The UI, client router, and Firestore rules lock out accounts with `mustChangePassword: true` until they set a new password and flip `mustChangePassword` to `false`. However, because there is no Admin SDK backend setting Auth passwords or verifying Auth credential age, a modified client calling the Firebase SDK directly could set `users/{uid}.mustChangePassword` to `false` without actually calling `updatePassword`. Admin-triggered password reset emails are intentionally hidden in Client-SDK mode.
2. **Disabling Accounts & Session Revocation**: Setting `users/{uid}.disabled = true` immediately blocks all Firestore reads and writes via `isActiveUser()`, but without the Admin SDK the app cannot disable the Firebase Auth user record or revoke existing Auth refresh tokens.
3. **GPS Geofence & Accuracy Enforcement**: Rules now enforce numeric bounds (`0 <= distanceMeters <= session.venue.radiusMeters` and `0 <= gpsAccuracyMeters <= session.maxGpsAccuracyMeters`) as well as session `type`/`targetId`/`clubId` matching and no student-officer self-manual attendance. However, Firestore rules do not compute Haversine trigonometry, so a modified client could still supply forged coordinates or distances within bounds.
4. **Rotating QR Code Generation & Seed Storage**: Because no server holds a private HMAC secret, `qrSeed` is stored in `attendanceQrSecrets/{sessionId}` (accessible to authorized attendance organizers) and the organizer's open browser console derives the rotating SHA-256 token hashes on `attendanceSessions/{sessionId}`. Rules require a non-null SHA-256 string (`size >= 32`) matching `activeTokenHash` or `previousTokenHash` on check-in, preventing `null == null` bypasses, though an organizer client holds the seed.
5. **Certificates Integrity**: Rules enforce valid active/completed event linkage, matching `clubId`, mandatory `pending_coordinator` start state for club events, null initial verification fields, no self-verification (`submittedBy != uid` and `uid != request.auth.uid`), and atomic `publicCertificates` creation/revocation via `existsAfter`/`getAfter`, while recipient roster snapshots are assembled client-side.
6. **Join-Code Rate Limiting & Audit Logs**: Failed join-code lookup throttling is tracked in browser memory, and `auditLogs` / `notifications` / `clubGraphEdges` accept constrained client writes tied to `request.auth.uid`.

## 3. Rule Verification Cases
1. Unauthenticated read of `/users/{uid}` -> `PERMISSION_DENIED`
2. Student updating own `/users/{uid}` to change `role`, `disabled`, or set `mustChangePassword: true` -> `PERMISSION_DENIED`
3. Pending first-login user (`users/{uid}.mustChangePassword == true`) reading `/clubs`, `/events`, `/attendance`, or `/certificates` -> `PERMISSION_DENIED`
4. Disabled user (`users/{uid}.disabled == true`) reading private club/event data -> `PERMISSION_DENIED`
5. Student attempting direct write to `/memberships/{clubId_uid}` with `status: 'approved'` without `manage_members` -> `PERMISSION_DENIED`
6. Non-admin listing `/clubSecrets` or `/joinCodeLookup` or `/auditLogs` -> `PERMISSION_DENIED`
7. Officer self-approving their own `events` proposal or `certificates` submission, or coordinator verifying their own certificate -> `PERMISSION_DENIED`
8. Student checking into `attendance/{sessionId_uid}` with `scannedTokenHash: null`, mismatched token hash, or out-of-bounds `distanceMeters` / `gpsAccuracyMeters` -> `PERMISSION_DENIED`
9. Student officer with `take_attendance` submitting `manual_correction` attendance for themselves -> `PERMISSION_DENIED`
10. Club officer submitting a club certificate directly as `pending_admin` or `issued` -> `PERMISSION_DENIED`
