# Application Modules & DSA Complexity Analysis

## 1. Application Modules Implemented
- **Identity & Admin Module (`UsersPage`, `src/lib/firebase.ts`, `src/services/phase1.ts`)**: First-Admin bootstrap (`LoginPage` / CLI), single-account creation and RFC-4180 CSV batch onboarding via secondary Firebase App instance (`inMemoryPersistence`) + Firebase password-reset email dispatch, enable/disable account status toggle.
- **Club Governance Module (`ClubsPage`, `ClubDetailPage`, `src/services/phase1.ts`)**: Club lifecycle, randomly generated `SSP-XXX-XXXXXX` invite codes (`clubSecrets` + `joinCodeLookup`), client join-code rate limiting, membership status workflow, configurable positions with rules-enforced permissions, coordinator replacement preserving `facultyAssignments` history.
- **Event & Registration Module (`EventsPage`, `PublicEventsPage`, `EventDetailsPage`, `src/services/phase2.ts`)**: Club/College events, faculty & admin review workflow enforced by `firestore.rules`, Leaflet map venue geofence picker, dynamic custom questions, team & individual registration, atomic waitlist & promotion, CSV roster export.
- **Practice & Venue Calendar Module (`ClubDetailPage`, `src/services/phase2.ts`)**: Practice request submission, same-date/venue conflict blocking, re-approval requirement on edited approved sessions.
- **Attendance Module (`AttendancePage`, `QrScanner`, `src/services/qrCrypto.ts`, `src/services/phase2.ts`)**: Client Web Crypto HMAC-SHA256 30s rotating QR generator & token hash sync (`activeTokenHash` / `previousTokenHash`), browser camera scanner + fallback, geolocation + Haversine check, sorted reports, audited manual overrides.
- **Records, Certificates & Analytics Module (`ActivityProfilePage`, `CertificatesPage`, `VerifyCertificatePage`, `AnnouncementsPage`, `AnalyticsPage`, `AuditLogsPage`, `src/services/phase3.ts`)**: Filtered student profile, 3-step certificate pipeline + `jsPDF` output + revocation, announcements, attendee feedback, 10-photo WebP galleries (`<MediaImage />`), Recharts analytics, audit logs.

## 2. Hand-Written Data Structures & Algorithms (`src/dsa/`)
Every data structure listed below is implemented from scratch in `src/dsa/`, imported directly by live application features, and covered by automated unit tests in `tests/dsa.test.ts`:

| # | Structure / Algorithm | File | Real Feature Used In | Time Complexity | Space Complexity |
| --- | --- | --- | --- | --- | --- |
| 1 | **Trie** (`SearchTrie`) | `src/dsa/Trie.ts` | Live prefix/word search suggestions on Public Clubs, Public Events, and Portal Events | Insert: `O(L)`, Prefix search: `O(P + K)` (`L` = title chars, `P` = prefix, `K` = subtree matches) | `O(T)` where `T` = total indexed characters |
| 2 | **HashMap** (`CustomHashMap`) | `src/dsa/HashMap.ts` | Joining attendance/registration/workspace records with student & club metadata by UID/ID | `O(1)` average lookup/insert/delete; `O(n)` worst-case / rehash | `O(n + B)` (`B` bucket capacity) |
| 3 | **HashSet** (`CustomHashSet`) | `src/dsa/HashSet.ts` | Detecting duplicate emails & Student IDs inside CSV student import batches | `O(1)` average `add`/`has` | `O(n)` unique keys |
| 4 | **Queue** (`FIFOQueue`) | `src/dsa/Queue.ts` | Automatic FIFO promotion order when a registered student cancels from a full event | `O(1)` `enqueue`, `O(1)` `dequeue` via singly-linked list | `O(n)` queued waitlisters |
| 5 | **Priority Queue (Min-Heap)** (`MinPriorityQueue`) | `src/dsa/PriorityQueue.ts` | Ordering Admin & Coordinator pending event/certificate approvals by earliest urgency | `O(log n)` `push`/`pop`, `O(1)` `peek`, `O(n log n)` `toSortedArray` | `O(n)` heap array |
| 6 | **Stack** (`UndoStack`) | `src/dsa/Stack.ts` | Undoing unsaved edits while building custom event registration questions | `O(1)` `push`/`pop`/`peek` (bounded capacity 30) | `O(m * k)` (`m` snapshots, `k` questions) |
| 7 | **Doubly Linked List** (`DoublyLinkedList`) | `src/dsa/DoublyLinkedList.ts` | Previous & Next navigation through an event's photo gallery (both Public & Portal) | `O(1)` `append`, `prev()`, `next()`; `O(n)` `moveToIndex` | `O(n)` gallery items (`n <= 10`) |
| 8 | **Binary Search Tree** (`DateRangeBST`) | `src/dsa/BinarySearchTree.ts` | Date-range (`from`..`to`) filtering over a student's loaded registrations & attendance | `O(h)` insert, `O(h + k)` range search (`O(log n)` avg, **`O(n)` worst-case**) | `O(n)` nodes + `O(h)` recursion stack (`O(n)` worst-case) |
| 9 | **Merge Sort** (`mergeSort`) | `src/dsa/MergeSort.ts` | Stable sorting of attendance reports & activity profile timelines | `O(n log n)` best, average, and worst case | `O(n)` auxiliary merge arrays |
| 10 | **Binary Search** (`binarySearchStudentById`) | `src/dsa/BinarySearch.ts` | Lookup by exact Student ID over sorted student directory in Activity Profile & Users | `O(log n)` comparisons | `O(1)` iterative auxiliary space |
| 11 | **Graph BFS** (`recommendClubsBFS`) | `src/dsa/GraphBFS.ts` | Privacy-safe club recommendations from shared-member co-participation graph (`clubGraphEdges`) | `O(V + E)` (`V` clubs, `E` shared-member edges) | `O(V)` visited & queue |
| 12 | **Graph DFS** (`findConnectedClubGroupsDFS`) | `src/dsa/GraphDFS.ts` | Discovering connected components (clusters) of related clubs in Admin Analytics | `O(V + E)` | `O(V)` visited set & recursion stack |
| 13 | **Interval Overlap (Greedy)** | `src/dsa/IntervalOverlap.ts` | Practice session venue clash blocking & greedy free-slot recommendations | Clash scan: `O(n)`; Free-slot greedy scan: `O(n log n)` | `O(n)` sorted intervals |
| 14 | **Haversine Formula** | `src/dsa/Haversine.ts` | Great-circle GPS geofence check during attendance check-in | `O(1)` | `O(1)` |

### Note on Unbalanced `DateRangeBST` Worst Case
`DateRangeBST` (`src/dsa/BinarySearchTree.ts`) is intentionally implemented as a standard **non-self-balancing** Binary Search Tree. When participation timestamps are inserted in strictly chronological (sorted) order, the tree degenerates into a right-skewed chain of height `h = n`. Under that worst case, `insert` degrades to `O(n)` and `rangeSearch` degrades to `O(n)` time and `O(n)` recursion stack space.
