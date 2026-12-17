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

  it('reads role and disabled status from users/{uid} rather than Firebase custom claims', () => {
    expect(rulesContent).not.toContain('request.auth.token.role');
    expect(rulesContent).toContain('get(/databases/$(database)/documents/users/$(request.auth.uid)).data');
    expect(rulesContent).toContain('userDoc().disabled == false');
    expect(rulesContent).toContain('userDoc().role');
  });

  it('prevents users from modifying their own role or disabled status and restricts bootstrap self-repair to ADMIN_EMAIL', () => {
    const usersBlock = getMatchBlock('users');
    expect(usersBlock).toContain('allow update: if isValidId(uid)');
    expect(usersBlock).toContain('isBootstrapPending()');
    expect(usersBlock).toContain('isDesignatedBootstrapAdminEmail()');
    expect(usersBlock).toContain('incoming().role == existing().role');
    expect(usersBlock).toContain('incoming().disabled == existing().disabled');
    expect(usersBlock).toContain("affectedKeys().hasOnly(['name', 'department', 'semester', 'phone', 'updatedAt'])");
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
    expect(qrSecretsBlock).not.toContain('allow list: if isActiveUser()');

    const auditLogsBlock = getMatchBlock('auditLogs');
    expect(auditLogsBlock).toContain('allow get, list: if isAdmin();');
    expect(auditLogsBlock).toContain('allow update, delete: if false;');
  });

  it('blocks self-approval on events, certificates, memberships, and position assignments, and verifies QR token hash on check-in', () => {
    const eventsBlock = getMatchBlock('events');
    expect(eventsBlock).toContain('existing().createdBy != request.auth.uid');

    const certificatesBlock = getMatchBlock('certificates');
    expect(certificatesBlock).toContain('existing().submittedBy != request.auth.uid');

    const membershipsBlock = getMatchBlock('memberships');
    expect(membershipsBlock).toContain('existing().uid != request.auth.uid');

    const posAssignmentsBlock = getMatchBlock('positionAssignments');
    expect(posAssignmentsBlock).toContain('incoming().uid != request.auth.uid');

    const attendanceBlock = getMatchBlock('attendance');
    expect(attendanceBlock).toContain('incoming().scannedTokenHash ==');
    expect(attendanceBlock).toContain('.data.activeTokenHash');
    expect(attendanceBlock).toContain('.data.previousTokenHash');
  });
});
