# SSP – Smart Campus Portal: Project Overview

## 1. Abstract
**SSP – Smart Campus Portal** is a campus club, event, attendance, and certificate management platform built for a single institution (**SSP**). Designed to run **100% client-side on the Firebase Spark (free) plan** using **React + TypeScript + Vite**, **Firebase Authentication**, and **Cloud Firestore** with strict **Firestore Security Rules (`firestore.rules`)**—without any Firebase Admin SDK, Service Account keys, Cloud Functions, or Firebase Storage—the system unifies user provisioning (via a secondary Firebase App instance), invite-code club governance, multi-stage event approvals, transactional capacity and FIFO waitlist management, 30-second HMAC-SHA256 rotating QR + Haversine geofence attendance, and a three-stage verified certificate issuance pipeline with public QR verification. Alongside its production workflow, the application embeds **14 hand-written Data Structures and Algorithms (DSA)** in `src/dsa/` powering live features across the portal.

## 2. Problem Statement
Campus club and co-curricular administration at SSP traditionally relies on disconnected spreadsheets, paper sign-in sheets, ad-hoc messaging groups, and manual certificate drafting:
1. Students lack a single authenticated identity linking club memberships, officer tenures, event registrations, and verified participation.
2. Event proposals lack enforceable separation of duties (preventing self-approval) and structured faculty/admin oversight.
3. Paper or static QR attendance sheets are vulnerable to proxy attendance outside the venue or post-event screenshot sharing.
4. Overlapping club practice bookings cause venue conflicts on campus grounds.
5. Certificates lack an auditable approval trail and public tamper-verification.

## 3. Objectives
- Enforce **one account per person** using Firebase Authentication + Firestore role records (`users/{uid}` storing `admin`, `teacher`, `student` and `disabled`), with no public signup and secondary-app provisioning so Admins never lose their session.
- Enforce club workflows in `firestore.rules` using revocable `SSP-XXX-XXXXXX` join codes, position-based permissions (`manage_members`, `manage_events`, `take_attendance`, `post_announcements`, `view_reports`), and preserved coordinator/officer tenure history.
- Automate event approvals (`draft -> pending_faculty -> pending_admin -> published -> ongoing -> completed`), capacity enforcement, and FIFO waitlist promotion inside Firestore transactions.
- Deter proxy attendance via **30-second rotating HMAC-SHA256 QR codes** (with SHA-256 token hashes verified by `firestore.rules`) combined with browser geolocation checked against **Haversine geofences**.
- Issue downloadable PDF certificates (`jsPDF`) containing embedded verification QR codes backed by a privacy-safe public lookup collection (`publicCertificates`).
- Apply 14 core DSA implementations inside real features with documented time and space complexity.

## 4. Scope
- **In Scope**: Single-institution SSP governance; Admin, Teacher (Faculty Coordinator), Student, and Officer Club Workspace views; public club/event directory and certificate verifier; WebP `< 150 KB` browser-compressed media stored in Firestore `media` (loaded directly via `<MediaImage />` only when shown); CSV student batch import and report exports; Recharts analytics and Admin audit logs.
- **Out of Scope**: Multi-college tenancy, backend Service Account / Admin SDK servers, external SaaS image CDNs, Google Forms integration, paid Firebase Blaze services (Cloud Functions, Cloud Storage), video uploads, and standalone educational DSA playground pages.

## 5. Existing System vs. Proposed System
| Aspect | Existing Manual / Fragmented System | Proposed SSP – Smart Campus Portal |
| --- | --- | --- |
| Identity & Accounts | Multiple spreadsheets & personal forms | Single Firebase Auth account per user; role & status enforced by `firestore.rules` reading `users/{uid}` |
| Club Joining | Informal lists, shared open links | Random `SSP-XXX-XXXXXX` invite codes + `joinCodeLookup` + rate limiting + review workflow |
| Event Approvals | Verbal / email chains, weak tracking | State machine enforced by `firestore.rules` (`pending_faculty` -> `pending_admin` -> `published`), zero self-approval |
| Attendance | Paper roll calls / static Google Forms | 30s HMAC-SHA256 rotating QR (`activeTokenHash` enforced in rules) + GPS Haversine distance + audited overrides |
| Certificates | Manual Word/Canva templates, unverified | 3-step verified issuance (`eventId_uid_type`), `jsPDF` QR PDF, public valid/revoked check |
| Analytics | Manual end-of-semester counting | Live Firestore queries, Recharts trends, Graph DFS club clusters, CSV & print reports |

## 6. Functional Requirements
1. **Authentication & Account Provisioning**: First-Admin bootstrap (one-time via `/login` or CLI script using `settings/bootstrap`), Admin creates Teacher/Student accounts via a secondary Firebase App instance (`inMemoryPersistence`) individually or via CSV batch (`CustomHashSet` deduplication), triggers Firebase Auth reset emails, and toggles `disabled`.
2. **Clubs & Positions**: Admin creates/edits/archives clubs, assigns/replaces Faculty Coordinators (preserving `facultyAssignments` history and notifying both), regenerates/revokes join codes (`clubSecrets` + `joinCodeLookup`); officers/coordinators manage memberships and configurable positions.
3. **Events & Registration**: Support `club` and `college` events; custom registration questions with `UndoStack`; prefilled individual or team registration; atomic capacity checks and FIFO `FIFOQueue` waitlist promotion.
4. **Practice Sessions**: Officer requests checked against same-venue same-date schedules using `IntervalOverlap` + greedy free-slot suggestions; coordinator approve/reject/return; edits to approved sessions reset status to `pending_faculty`.
5. **QR + GPS Attendance**: Open/close `EVENT` or `PRACTICE` sessions; organizer derives 30s HMAC-SHA256 rotating QR tokens and syncs SHA-256 `activeTokenHash`; student camera/fallback scanner + geolocation check-in; `MergeSort` attendance reports; audited manual corrections.
6. **Student Activity Profile & Analytics**: Binary search by Student ID; BST date-range filtering; attendance %, volunteering counts, Recharts visualizations, Graph BFS recommendations, Graph DFS club clusters, Admin audit log viewer.
7. **Certificates, Announcements, Feedback & Gallery**: 3-step certificate pipeline + revocation with reason + `jsPDF` output + `/verify/:id`; college/club announcements; attendee feedback; up to 10 compressed WebP photos navigated via `DoublyLinkedList`.

## 7. Non-Functional Requirements
- **Security**: Default-deny `firestore.rules` reading `users/{uid}` roles and `memberships/{clubId_uid}` officer permissions; immutable roles/status for self-edits; strict schema validation on writes; no Service Account keys anywhere.
- **Performance & Spark Quota Discipline**: Paginated lists, zero unneeded real-time collection listeners, counter fields (`memberCount`, `registeredCount`, `waitlistCount`) updated in transactions, `< 150 KB` WebP image compression fetched lazily via `<MediaImage />`.
- **Usability & Accessibility**: Responsive sidebar + mobile navigation, IST (`Asia/Kolkata`) timestamps across UI and PDFs, loading/empty/error states, confirmation dialogs for destructive actions.
