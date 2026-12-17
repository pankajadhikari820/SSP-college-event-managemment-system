# SSP Smart Campus Portal – Security Specification (Client SDK + Strict Firestore Rules)

## 1. Architecture Model (Zero Backend Server / Zero Admin SDK)
Because no Service Account key or backend server is used, SSP – Smart Campus Portal executes all operations directly via the **Firebase Client SDK** (`firebase/auth` + `firebase/firestore`) governed by **Cloud Firestore Security Rules (`firestore.rules`)**:
1. **Deny by default**: Global catch-all `match /{document=**} { allow read, write: if false; }`.
2. **Role & Status Lookup from Firestore (`users/{uid}`)**: System roles (`admin`, `teacher`, `student`) and `disabled` flags are stored on `users/{uid}` and read inside rules (`hasUserDoc()`, `isActiveUser()`, `userRole()`). Custom claims are not used.
3. **Self-Modification Prevention**: Users cannot change their own `role`, `disabled`, `uid`, `email`, or `studentId` (`users/{uid}` allows `admin` writes only for creation/updates, except one-time initial Admin creation when `settings/bootstrap` does not yet exist).
4. **Admin Account Provisioning Without Session Loss**: Admin creates Teacher and Student accounts (single & CSV import) through a secondary Firebase App instance (`ssp-provisioner`, configured with `inMemoryPersistence`) and dispatches a Firebase Authentication password-reset email (`sendPasswordResetEmail`), keeping the Admin signed in on the primary app.
5. **Club Officer Permissions Enforced in Rules**: Club officer permissions (`manage_members`, `manage_events`, `take_attendance`, `post_announcements`, `view_reports`) are evaluated inside `firestore.rules` via `hasClubPermission(clubId, perm)` against `memberships/{clubId_uid}` (`status == 'approved'`).
6. **PII & Secret Isolation**:
   - `users/{uid}` (containing `phone`, `email`, `studentId`) is readable only by the owning user or `isAdmin()`.
   - `directoryProfiles/{uid}` exposes non-phone fields (`uid`, `email`, `name`, `role`, `studentId`, `department`, `semester`, `disabled`) to Teachers and Admin for activity profile lookup, and to students on the team-registration directory.
   - `clubSecrets/{clubId}` (active join code) is readable/writable only by `isAdmin()`.
   - `joinCodeLookup/{joinCode}` permits exact-document `get` for active users (once they guess/know a 14-char `SSP-XXX-XXXXXX` code) and denies `list` for non-admins.
   - `attendanceQrSecrets/{sessionId}` is readable/writable only by `isAdmin()`, the club's coordinator (`isClubCoordinator`), or an approved officer with `take_attendance`.

## 2. Which Features Are Less Secure Without a Backend Server (Honest Disclosure)
1. **Disabling Accounts & Session Revocation**: Setting `users/{uid}.disabled = true` immediately blocks all Firestore reads and writes via `isActiveUser()`, but without the Admin SDK the app cannot disable the Firebase Auth user record or revoke existing Auth refresh tokens.
2. **GPS Geofence & Accuracy Enforcement**: Firestore rules do not support floating-point trigonometric math (Haversine). Distance (`distanceMeters`) and GPS accuracy tolerances are validated client-side before writing `attendance/{sessionId_uid}`, so a modified client could forge coordinates or distance values.
3. **Rotating QR Code Generation & Storage of Seed**: Because no server holds a secret key (`QR_HMAC_SECRET`), `qrSeed` is stored in `attendanceQrSecrets/{sessionId}` (accessible to authorized attendance organizers) and the organizer's open browser console derives the HMAC-SHA256 token and updates `activeTokenHash` / `previousTokenHash` on `attendanceSessions/{sessionId}`. Rules enforce that check-ins match the active/previous SHA-256 token hash, so check-in fails if the organizer closes the console, though an organizer client holds the seed and a tampered student client checks time/slot client-side.
4. **Join-Code Rate Limiting**: Failed join-code lookup attempts are throttled in browser memory (`src/services/helpers.ts`), which resets on page reload or custom API callers (mitigated by `allow list: if isAdmin()` on `joinCodeLookup` and `32^9` code entropy).
5. **Audit Logs, Notifications & Club Graph Edges**: Because active authenticated users trigger actions directly from the browser, `auditLogs` (creation requires `actorUid == request.auth.uid`), `notifications` (creation requires `createdBy == request.auth.uid`), and `clubGraphEdges` allow constrained client writes; a modified client could suppress writing an audit log entry during a direct SDK write.
6. **Exact Time-Window Boundaries on Events**: Firestore rules verify event publication status (`published`/`ongoing`), registration ownership, and capacity/waitlist counters, while exact `registrationOpenAt`/`registrationCloseAt` timestamps are validated in the client workflow service.
7. **Email Dispatch Verification**: `sendPasswordResetEmail` triggers Firebase Authentication's built-in email delivery directly rather than returning raw admin-generated reset links inside the UI.

## 3. Rule Verification Cases
1. Unauthenticated read of `/users/{uid}` -> `PERMISSION_DENIED`
2. Student updating own `/users/{uid}` to change `role` or `disabled` -> `PERMISSION_DENIED`
3. Disabled user (`users/{uid}.disabled == true`) reading private club/event data -> `PERMISSION_DENIED`
4. Student attempting direct write to `/memberships/{clubId_uid}` with `status: 'approved'` without `manage_members` -> `PERMISSION_DENIED`
5. Non-admin listing `/clubSecrets` or `/joinCodeLookup` or `/auditLogs` -> `PERMISSION_DENIED`
6. Officer self-approving their own `events` proposal or `certificates` submission -> `PERMISSION_DENIED`
7. Organizer assigning `positionAssignments` or `positionId` to themselves -> `PERMISSION_DENIED`
8. Student checking into `attendance/{sessionId_uid}` with a mismatched `scannedTokenHash` -> `PERMISSION_DENIED`
