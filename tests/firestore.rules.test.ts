import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesContent = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  firestore: Record<string, unknown>;
};

function getMatchBlock(collectionName: string): string {
  const marker = `match /${collectionName}/`;
  const start = rulesContent.indexOf(marker);
  expect(start).toBeGreaterThan(-1);
  const nextMatch = rulesContent.indexOf('\n    match /', start + marker.length);
  return nextMatch === -1 ? rulesContent.slice(start) : rulesContent.slice(start, nextMatch);
}

describe('Firestore Security Rules & Blueprint Invariants (Client-SDK Only)', () => {
  it('enforces a global default-deny catch-all rule', () => {
    expect(rulesContent).toContain('match /{document=**}');
    expect(rulesContent).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  });

  it('defines explicit match blocks for every collection in firebase-blueprint.json', () => {
    const collectionNames = Object.keys(blueprint.firestore).map((p) => p.split('/')[1]);
    for (const col of collectionNames) {
      expect(rulesContent).toContain(`match /${col}/`);
    }
  });

  it('reads role, disabled, and mustChangePassword status from users/{uid} rather than Firebase custom claims', () => {
    expect(rulesContent).not.toContain('request.auth.token.role');
    expect(rulesContent).toContain('get(/databases/$(database)/documents/users/$(request.auth.uid)).data');
    expect(rulesContent).toContain('userDoc().disabled == false');
    expect(rulesContent).toContain('hasCompletedPasswordSetup()');
    expect(rulesContent).toContain("!('mustChangePassword' in userDoc()) || userDoc().mustChangePassword == false");
    expect(rulesContent).toContain('userDoc().role');
    expect(rulesContent).toContain("userDoc().role == 'admin'");
    expect(rulesContent).toContain("userDoc().accountStatus == 'ACTIVE'");
    expect(rulesContent).toContain('userDoc().firstLoginCompleted == true');
  });

  it('prevents users from modifying their own role or disabled status, enforces first-login mustChangePassword completion, and restricts bootstrap self-repair to ADMIN_EMAIL', () => {
    expect(rulesContent).toContain("'mustChangePassword'");
    const usersBlock = getMatchBlock('users');
    expect(usersBlock).toContain('allow update: if isValidId(uid)');
    expect(usersBlock).toContain('isBootstrapPending()');
    expect(usersBlock).toContain('isDesignatedBootstrapAdminEmail()');
    expect(usersBlock).toContain('incoming().role == existing().role');
    expect(usersBlock).toContain('incoming().disabled == existing().disabled');
    expect(usersBlock).toContain("affectedKeys().hasOnly(['name', 'department', 'semester', 'phone', 'updatedAt'])");
    expect(usersBlock).toContain("userDoc().role != 'admin'");
    expect(usersBlock).toContain('!hasCompletedPasswordSetup()');
    expect(usersBlock).toContain('incoming().mustChangePassword == false');
    expect(usersBlock).toContain('incoming().firstLoginCompleted == true');
    expect(usersBlock).toContain("incoming().accountStatus == 'ACTIVE'");
    expect(usersBlock).toContain("affectedKeys().hasOnly(['mustChangePassword', 'firstLoginCompleted', 'accountStatus', 'updatedAt'])");
    expect(rulesContent).toContain('request.auth.token.email.lower() == bootstrapDoc().adminEmail.lower()');
  });

  it('enforces club officer permissions in rules via memberships/{clubId_uid}', () => {
    expect(rulesContent).toContain('function hasClubPermission(clubId, perm)');
    const membershipsBlock = getMatchBlock('memberships');
    const eventsBlock = getMatchBlock('events');
    const practiceBlock = getMatchBlock('practiceSessions');
    const attendanceSessionsBlock = getMatchBlock('attendanceSessions');
    const announcementsBlock = getMatchBlock('announcements');
    const certificatesBlock = getMatchBlock('certificates');

    expect(membershipsBlock).toContain("hasClubPermission(existing().clubId, 'manage_members')");
    expect(eventsBlock).toContain("hasClubPermission(incoming().clubId, 'manage_events')");
    expect(practiceBlock).toContain("hasClubPermission(incoming().clubId, 'manage_events')");
    expect(attendanceSessionsBlock).toContain("'take_attendance'");
    expect(announcementsBlock).toContain("hasClubPermission(incoming().clubId, 'post_announcements')");
    expect(certificatesBlock).toContain("hasClubPermission(existing().clubId, 'manage_events')");
  });

  it('isolates clubSecrets, joinCodeLookup listing, attendanceQrSecrets, and auditLogs', () => {
    const clubSecretsBlock = getMatchBlock('clubSecrets');
    expect(clubSecretsBlock).toContain('allow list: if isAdmin();');
    expect(clubSecretsBlock).toContain('allow create, update:');
    expect(clubSecretsBlock).toContain('isAdmin()');
    expect(clubSecretsBlock).toContain("hasClubPermission(clubId, 'manage_members')");

    const joinCodeLookupBlock = getMatchBlock('joinCodeLookup');
    expect(joinCodeLookupBlock).toContain('allow get: if isValidJoinCode(code) && isActiveUser();');
    expect(joinCodeLookupBlock).toContain('allow list: if isAdmin();');

    const qrSecretsBlock = getMatchBlock('attendanceQrSecrets');
    expect(qrSecretsBlock).toContain("'take_attendance'");
    expect(qrSecretsBlock).toContain('existsAfter(/databases/$(database)/documents/attendanceSessions/$(sessionId))');
    expect(qrSecretsBlock).not.toContain('allow list: if isActiveUser()');

    const auditLogsBlock = getMatchBlock('auditLogs');
    expect(auditLogsBlock).toContain('allow get, list: if isAdmin();');
    expect(auditLogsBlock).toContain('allow update, delete: if false;');
  });

  it('protects attendance sessions and check-ins against null token hash bypass, out-of-bounds GPS, target mismatch, and student-officer self-manual-correction', () => {
    const sessionsBlock = getMatchBlock('attendanceSessions');
    expect(sessionsBlock).toContain(".data.status in ['published', 'ongoing']");
    expect(sessionsBlock).toContain(".data.status == 'approved'");

    const attendanceBlock = getMatchBlock('attendance');
    expect(attendanceBlock).toContain('incoming().scannedTokenHash is string');
    expect(attendanceBlock).toContain('incoming().scannedTokenHash.size() >= 32');
    expect(attendanceBlock).toContain('.data.activeTokenHash is string');
    expect(attendanceBlock).toContain('.data.previousTokenHash is string');
    expect(attendanceBlock).toContain('incoming().scannedTokenHash ==');
    expect(attendanceBlock).toContain('.data.type == incoming().type');
    expect(attendanceBlock).toContain('.data.targetId == incoming().targetId');
    expect(attendanceBlock).toContain('incoming().gpsAccuracyMeters <= get(/databases/$(database)/documents/attendanceSessions/$(incoming().sessionId)).data.maxGpsAccuracyMeters');
    expect(attendanceBlock).toContain('incoming().distanceMeters <= get(/databases/$(database)/documents/attendanceSessions/$(incoming().sessionId)).data.venue.radiusMeters');
    expect(attendanceBlock).toContain('(isAdmin() || (hasStringClubId(incoming()) && isClubCoordinator(incoming().clubId)) || incoming().uid != request.auth.uid)');
  });

  it('protects certificates against unapproved events, workflow bypass, self-verification, and requires atomic publicCertificates sync', () => {
    const eventsBlock = getMatchBlock('events');
    expect(eventsBlock).toContain('existing().createdBy != request.auth.uid');

    const certificatesBlock = getMatchBlock('certificates');
    expect(certificatesBlock).toContain("events/$(incoming().eventId)).data.status in ['published', 'ongoing', 'completed']");
    expect(certificatesBlock).toContain("incoming().clubId is string && incoming().status == 'pending_coordinator'");
    expect(certificatesBlock).toContain("incoming().verifiedBy == null");
    expect(certificatesBlock).toContain("incoming().approvedBy == null");
    expect(certificatesBlock).toContain('existing().submittedBy != request.auth.uid');
    expect(certificatesBlock).toContain('existing().uid != request.auth.uid');
    expect(certificatesBlock).toContain('existsAfter(/databases/$(database)/documents/publicCertificates/$(existing().certificateNumber))');
    expect(certificatesBlock).toContain("getAfter(/databases/$(database)/documents/publicCertificates/$(existing().certificateNumber)).data.status == 'revoked'");

    const membershipsBlock = getMatchBlock('memberships');
    expect(membershipsBlock).toContain('existing().uid != request.auth.uid');

    const posAssignmentsBlock = getMatchBlock('positionAssignments');
    expect(posAssignmentsBlock).toContain('incoming().uid != request.auth.uid');
  });

  it('enforces permanent deletion rules (students/teachers only, never admin or self), deletedUsers isolation, waitlist promotion on delete, and keeps attendance/certificates undeletable', () => {
    const usersBlock = getMatchBlock('users');
    expect(usersBlock).toContain("allow delete: if isValidId(uid) && isAdmin() && uid != request.auth.uid && existing().role != 'admin';");

    const dirBlock = getMatchBlock('directoryProfiles');
    expect(dirBlock).toContain("allow delete: if isValidId(uid) && isAdmin() && uid != request.auth.uid && existing().role != 'admin';");

    const deletedUsersBlock = getMatchBlock('deletedUsers');
    expect(deletedUsersBlock).toContain('allow get, list: if isAdmin();');
    expect(deletedUsersBlock).toContain('isValidDeletedUser(incoming())');
    expect(rulesContent).toContain("d.role in ['student', 'teacher', 'staff']");
    expect(deletedUsersBlock).toContain('uid != request.auth.uid');

    expect(getMatchBlock('memberships')).toContain('allow delete: if isValidCompositeId(membershipId) && isAdmin();');
    expect(getMatchBlock('positionAssignments')).toContain('allow delete: if isValidId(assignmentId) && isAdmin();');
    expect(getMatchBlock('facultyAssignments')).toContain('allow delete: if isValidId(assignmentId) && isAdmin();');
    expect(getMatchBlock('notifications')).toContain('allow delete: if isValidId(notificationId) && isAdmin();');
    expect(getMatchBlock('registrations')).toContain('allow delete: if isValidCompositeId(registrationId) && isAdmin();');
    expect(getMatchBlock('eventWaitlist')).toContain('allow delete: if isValidCompositeId(waitlistId) && isAdmin();');

    // Preserved historical records remain undeletable
    expect(getMatchBlock('certificates')).toContain('allow delete: if false;');
    expect(getMatchBlock('publicCertificates')).toContain('allow delete: if false;');
    expect(getMatchBlock('attendance')).toContain('allow update, delete: if false;');
  });

  it('allows active users to get their own composite-ID docs even when resource == null without exposing others', () => {
    expect(rulesContent).toContain('function isOwnSuffixedId(id)');

    for (const col of ['memberships', 'registrations', 'attendance']) {
      const block = getMatchBlock(col);
      expect(block).toContain('(resource == null && isActiveUser() && isOwnSuffixedId(');
      expect(block).toContain('(resource != null && (');
    }

    const certBlock = getMatchBlock('certificates');
    expect(certBlock).toContain(
      "(resource == null && isActiveUser() && certificateId.matches('^[a-zA-Z0-9_\\\\-]+_' + request.auth.uid + '_(participation|volunteer|winner|runner-up|achievement|custom)$'))",
    );
    expect(certBlock).toContain('(resource != null && (');
  });

  it('guards clubId accesses with hasStringClubId and sameOptionalClubId so college events with missing or null clubId can be updated/cancelled safely', () => {
    expect(rulesContent).toContain('function hasStringClubId(d)');
    expect(rulesContent).toContain('function sameOptionalClubId(a, b)');

    for (const col of ['events', 'registrations', 'attendanceSessions', 'certificates']) {
      const block = getMatchBlock(col);
      expect(block).toContain('hasStringClubId(');
      expect(block).toContain('sameOptionalClubId(incoming(), existing())');
    }

    const attBlock = getMatchBlock('attendance');
    expect(attBlock).toContain('hasStringClubId(');
  });

  it('allows nullable instructions in isValidEvent and allows Admin finalization of coordinator-approved club events without bypassing pending_faculty anti-self-approval', () => {
    expect(rulesContent).toContain(
      "(!('instructions' in d) || d.instructions == null || (d.instructions is string && d.instructions.size() <= 2000))",
    );
    const eventsBlock = getMatchBlock('events');
    expect(eventsBlock).toContain('existing().createdBy != request.auth.uid');
    expect(eventsBlock).toContain("(isAdmin() && existing().type == 'club' && existing().status == 'pending_admin')");
  });

  it('verifies Action 5 atomic event count transitions without serverTimestamp getAfter equality trap, checks registration clubId matching, and allows nullable participationSubmitted', () => {
    expect(rulesContent).toContain(
      "(!('participationSubmitted' in d) || d.participationSubmitted == null || d.participationSubmitted is bool)",
    );

    const eventsBlock = getMatchBlock('events');
    expect(eventsBlock).not.toContain('.data.updatedAt == request.time');
    expect(eventsBlock).toContain(
      'existsAfter(/databases/$(database)/documents/registrations/$(eventId + \'_\' + request.auth.uid))',
    );
    expect(eventsBlock).toContain(
      'getAfter(/databases/$(database)/documents/registrations/$(eventId + \'_\' + request.auth.uid)).data.eventId == eventId',
    );
    expect(eventsBlock).toContain(
      'getAfter(/databases/$(database)/documents/registrations/$(eventId + \'_\' + request.auth.uid)).data.uid == request.auth.uid',
    );
    expect(eventsBlock).toContain('incoming().registeredCount == existing().registeredCount + 1');
    expect(eventsBlock).toContain('incoming().waitlistCount == existing().waitlistCount + 1');
    expect(eventsBlock).toContain("getAfter(/databases/$(database)/documents/registrations/$(eventId + '_' + request.auth.uid)).data.status == 'cancelled'");

    const registrationsBlock = getMatchBlock('registrations');
    expect(registrationsBlock).toContain(
      'sameOptionalClubId(incoming(), get(/databases/$(database)/documents/events/$(incoming().eventId)).data)',
    );
    expect(registrationsBlock).toContain(
      'sameOptionalClubId(incoming(), get(/databases/$(database)/documents/events/$(existing().eventId)).data)',
    );
  });

  it('enforces split Action 3a (Faculty Coordinator) vs Action 3b (Admin), strict Action 5 student & capacity bounds, info_requested re-apply, joinedAt timestamp tolerance, and firebase.json database alignment', () => {
    expect(rulesContent).toContain('function isEmptyClubId(d)');
    expect(rulesContent).toContain("d.clubId == ''");
    expect(rulesContent).toContain('d.joinedAt is timestamp');

    const clubsBlock = getMatchBlock('clubs');
    expect(clubsBlock).toContain("affectedKeys().hasOnly(['memberCount', 'presidentUid', 'presidentName', 'updatedAt'])");

    const membershipsBlock = getMatchBlock('memberships');
    expect(membershipsBlock).toContain("existing().status in ['rejected', 'withdrawn', 'former', 'info_requested']");

    const eventsBlock = getMatchBlock('events');
    expect(eventsBlock).toContain('get(/databases/$(database)/documents/settings/policy).data.requireAdminEventApproval == false');
    expect(eventsBlock).toContain("incoming().status in ['changes_requested', 'rejected']");
    expect(eventsBlock).toContain("!(existing().status in ['completed', 'cancelled', 'rejected'])");
    expect(eventsBlock).toContain('isStudent()');
    expect(eventsBlock).toContain('existing().registeredCount < existing().capacity');
    expect(eventsBlock).toContain('existing().registeredCount >= existing().capacity');

    const firebaseJsonPath = path.resolve(process.cwd(), 'firebase.json');
    const appletConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const firebaseJson = JSON.parse(fs.readFileSync(firebaseJsonPath, 'utf8')) as {
      firestore?: { database?: string; rules?: string; indexes?: string };
    };
    const appletConfig = JSON.parse(fs.readFileSync(appletConfigPath, 'utf8')) as {
      projectId: string;
      firestoreDatabaseId: string;
    };
    expect(appletConfig.projectId).toBe('dynamic-acolyte-3lhpf');
    expect(appletConfig.firestoreDatabaseId).toBe('ai-studio-f6f215be-1264-4ff3-a966-422434b7ece3');
    expect(firebaseJson.firestore?.database).toBe(appletConfig.firestoreDatabaseId);
    expect(firebaseJson.firestore?.rules).toBe('firestore.rules');
    expect(firebaseJson.firestore?.indexes).toBe('firestore.indexes.json');
  });
});


