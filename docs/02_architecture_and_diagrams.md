# Architecture, Use Cases, DFDs, ER Diagram & Database Schema

## 1. System Architecture
SSP – Smart Campus Portal runs as a **zero-backend Single Page Application** on static hosting (Vite build / Vercel SPA) backed directly by **Firebase Client SDK** services:
1. **Presentation & Application Layer (React 19 + Vite + TypeScript Strict)**:
   - Public site (`/`, `/about`, `/contact`, `/clubs`, `/events`, `/events/:eventId`, `/verify`, `/login`) and role-scoped portal (`/portal/*`) styled with Tailwind CSS v4 and Radix primitives.
   - Browser-native tools: WebP image resizing & compression (`< 150 KB`), lazy Firestore media loader (`<MediaImage />`), `html5-qrcode` camera scanning, Geolocation API, Leaflet + OpenStreetMap venue pinning, `qrcode` canvas rendering, Recharts charts, and `jsPDF` certificate generation.
   - Client Service Layer (`src/services/clientRouter.ts`, `phase1.ts`, `phase2.ts`, `phase3.ts`, `helpers.ts`, `qrCrypto.ts`) validates inputs with Zod (`src/shared/validation.ts`), executes all 14 DSA modules from `src/dsa/`, and runs atomic Firestore batches/transactions.
2. **Identity Layer (`firebase/auth` + Secondary App Provisioning)**:
   - Primary `auth` manages signed-in Admin, Teacher, and Student sessions.
   - Secondary app instance (`ssp-provisioner` configured with `inMemoryPersistence`) in `src/lib/firebase.ts` creates new Teacher/Student Auth accounts and dispatches Firebase `sendPasswordResetEmail` without disrupting the Admin's session.
3. **Persistence & Authorization Layer (`firebase/firestore` + `firestore.rules`)**:
   - Cloud Firestore stores 25 rule-governed collections (22 core collections + `directoryProfiles`, `joinCodeLookup`, `attendanceQrSecrets`, and `clubGraphEdges`) protected by default-deny `firestore.rules` and composite indexes in `firestore.indexes.json`.
   - Every role (`users/{uid}.role`), disable cutoff (`users/{uid}.disabled == false`), and officer permission (`memberships/{clubId_uid}.permissions`) is verified directly inside `firestore.rules`.

## 2. Use Cases by Actor
- **SSP Head (Admin)**: Complete one-time bootstrap (`settings/bootstrap`), provision teachers/students (single + CSV via secondary app), disable/enable accounts, create/archive clubs, replace coordinators, regenerate/revoke join codes, toggle event approval policy, publish college events, final-approve club events & certificates, revoke certificates, view Graph DFS club clusters and Audit Logs.
- **Teacher (Faculty Coordinator)**: View assigned clubs only, review membership requests, approve/reject/return practice sessions, faculty-approve club event proposals, open/manage attendance windows, verify submitted event certificates, inspect scoped student activity profiles (`directoryProfiles`) and analytics.
- **Student**: Enter `SSP-XXX-XXXXXX` code (`joinCodeLookup`) to preview & request club membership, withdraw pending applications, register/cancel for events (individual or team), scan rotating QR + share GPS to check in, view personal activity profile, download issued PDFs, submit post-event feedback.
- **Club Officer (Student with Active Position)**: Switch into `Club Workspace` in the portal to review members (`manage_members`), propose events/practice sessions & submit participation (`manage_events`), run rotating QR attendance (`take_attendance`), post club announcements (`post_announcements`), or view club reports (`view_reports`). Officer actions are guarded both in the UI/service layer and in `firestore.rules`.
- **Public Visitor**: Browse public clubs, upcoming/past events, event galleries/feedback, institutional pages, and verify any certificate ID at `/verify`.

## 3. Data Flow Diagrams

### DFD Level 0 (Context Diagram)
```
[Public Visitor] --(Browse / Verify Cert ID)--> (                  ) --(Published Data / Cert Status)--> [Public Visitor]
[Student / Officer] --(Auth / QR+GPS / Forms)--> ( SSP Smart Campus ) --(Notifications / PDFs / Schedules)--> [Student / Officer]
[Faculty Coordinator] --(Reviews / Attendance / Verify)--> (      Portal      ) --(Scoped Queues / Reports)--> [Faculty Coordinator]
[SSP Admin] --(User CSV / Clubs / Policy / Approvals)--> (   (Client SPA)   ) --(Analytics / Audit Logs)--> [SSP Admin]
                                                           ^         |
                                                           |         v
                                        [Firebase Auth (Primary + Secondary) & Cloud Firestore + Rules]
```

### DFD Level 1 (Core Processes)
1. **1.0 Auth & Account Provisioning**: First Admin creates `users/{uid}` + `directoryProfiles/{uid}` + `settings/bootstrap` -> Subsequent Admin user/CSV adds run `CustomHashSet` dedup -> Secondary app creates Auth user + sends Firebase reset email -> Admin commits `users` + `directoryProfiles` + `auditLogs`.
2. **2.0 Club & Membership Engine**: Admin creates `clubs` + `clubSecrets` + `joinCodeLookup` -> Student enters join code -> reads `joinCodeLookup/{code}` -> creates `memberships/{clubId_uid}` with student snapshot -> Officer (`manage_members`) or Coordinator approves inside a transaction updating `memberCount` & `clubGraphEdges`.
3. **3.0 Events, Practice & Registration**: Officer (`manage_events`) creates `events` or `practiceSessions` (`IntervalOverlap` check) -> Rules-enforced multi-stage approvals -> Student submits registration -> Transaction assigns `registered` or `waitlisted`; cancellation runs `FIFOQueue` promotion.
4. **4.0 Attendance Verification**: Organizer (`take_attendance` / coordinator / admin) creates `attendanceSessions` + `attendanceQrSecrets/{sessionId}` -> Organizer's open console derives 30s HMAC-SHA256 `SSPQR:sessionId:slot:hmac` via Web Crypto and updates `activeTokenHash` (`SHA-256`) on `attendanceSessions` -> Student scans QR + acquires GPS -> client checks slot & `haversineDistanceMeters` -> Firestore Rules validate `scannedTokenHash` against `activeTokenHash` / `previousTokenHash` and write `attendance/{sessionId_uid}`.
5. **5.0 Certificates & Analytics**: Organizer submits attendees -> `certificates/{eventId_uid_type}` -> Coordinator verifies -> Admin issues + writes `publicCertificates/{certNo}` -> Public `/verify` reads safe projection; Analytics runs `GraphBFS`, `GraphDFS`, `DateRangeBST`, and `MergeSort`.

## 4. Entity-Relationship Summary
- `users (1)` --- `directoryProfiles (1)` & `<memberships (clubId_uid)>` --- `(1) clubs`
- `clubs (1)` --- `(1) clubSecrets`, `(N) joinCodeLookup`, `(1) clubGraphEdges`, `(N) positions`, `(N) positionAssignments`, `(N) facultyAssignments`, `(N) practiceSessions`
- `clubs (0..1)` --- `(N) events (type: club | college)`
- `events (1)` --- `(N) registrations (eventId_uid)`, `(N) teams`, `(N) feedback (eventId_uid)`, `(N) gallery`
- `events / practiceSessions (1)` --- `(N) attendanceSessions` --- `(1) attendanceQrSecrets` & `(N) attendance (sessionId_uid)`
- `events (1)` & `users (1)` --- `(N) certificates (eventId_uid_type)` --- `(1) publicCertificates (certificateNumber)`
- `users (1)` --- `(N) notifications`, `(N) media`, `(N) auditLogs`

## 5. Database Schema (Firestore Collections)
Fixed deterministic keys eliminate race-condition duplicates:
- `users/{uid}`: `{ uid, email, name, role, studentId, department, semester, phone, disabled, createdAt, updatedAt, createdBy }`
- `directoryProfiles/{uid}`: `{ uid, email, name, role, studentId, department, semester, disabled, updatedAt }` (no phone PII; readable by teachers/admin/students for directory & activity profiles)
- `clubs/{clubId}`: `{ id, name, category, description, rules, contactEmail, visibility, capacity, memberCount, logoMediaId, coverMediaId, facultyCoordinatorUid, presidentUid, archived, ... }`
- `clubSecrets/{clubId}`: `{ clubId, joinCode, revoked, updatedAt }` (admin-only)
- `joinCodeLookup/{joinCode}`: `{ joinCode, clubId, active, updatedAt }` (`get` by active user, `list` admin-only)
- `clubGraphEdges/{clubId}`: `{ clubId, clubName, category, memberUids, updatedAt }` (privacy-safe co-membership projection for Graph BFS/DFS)
- `media/{mediaId}`: `{ id, mimeType: 'image/webp', base64Data, sizeBytes, width, height, isPublic, purpose, createdAt, createdBy }`
- `memberships/{clubId_uid}`: `{ id, clubId, clubName, uid, status, joinNote, reviewNote, positionId, positionTitle, permissions, student, joinedAt, ... }`
- `positions/{positionId}`, `positionAssignments/{assignmentId}`, `facultyAssignments/{assignmentId}`
- `events/{eventId}`: `{ id, type, clubId, title, description, category, posterMediaId, venue: { name, lat, lng, radiusMeters }, startAt, endAt, registrationOpenAt, registrationCloseAt, capacity, registeredCount, waitlistCount, eligibility, instructions, participationMode, minTeamSize, maxTeamSize, customQuestions, organizers, visibility, status, reviewNote, participationSubmitted, ... }`
- `registrations/{eventId_uid}`: `{ id, eventId, clubId, uid, confirmationId, status, teamId, teamName, teamMembers, answers, waitlistPosition, student, ... }`
- `teams/{teamId}`, `practiceSessions/{sessionId}`
- `attendanceSessions/{sessionId}` & `attendanceQrSecrets/{sessionId}` (`{ sessionId, clubId, type, qrSeed, createdAt, createdBy }`)
- `attendance/{sessionId_uid}`: `{ id, sessionId, type, targetId, clubId, uid, method, scannedTokenHash, distanceMeters, gpsAccuracyMeters, manualReason, markedBy, student, checkedInAt, createdAt }`
- `certificates/{eventId_uid_type}` & `publicCertificates/{certificateNumber}`
- `announcements/{id}`, `feedback/{eventId_uid}`, `gallery/{photoId}`, `notifications/{id}`, `auditLogs/{id}`, `settings/policy`, `settings/bootstrap`
