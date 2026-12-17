export type SystemRole = 'admin' | 'teacher' | 'staff' | 'student';

export type AccountStatus = 'FIRST_LOGIN_PENDING' | 'ACTIVE';

export type MembershipStatus =
  | 'pending'
  | 'info_requested'
  | 'approved'
  | 'rejected'
  | 'withdrawn'
  | 'suspended'
  | 'former';

export type ClubPermission =
  | 'manage_members'
  | 'manage_events'
  | 'take_attendance'
  | 'post_announcements'
  | 'view_reports';

export const ALL_CLUB_PERMISSIONS: readonly ClubPermission[] = [
  'manage_members',
  'manage_events',
  'take_attendance',
  'post_announcements',
  'view_reports',
] as const;

export const CLUB_CATEGORIES = [
  'Technical',
  'Cultural',
  'Sports',
  'Literary',
  'Social Service',
  'Entrepreneurship',
  'Arts & Media',
] as const;

export const EVENT_CATEGORIES = [
  'Workshop',
  'Hackathon',
  'Seminar',
  'Cultural Fest',
  'Sports Tournament',
  'Community Drive',
  'Orientation',
  'Competition',
] as const;

export type ClubVisibility = 'public' | 'campus_only';

export type EventType = 'club' | 'college';

export type EventStatus =
  | 'draft'
  | 'pending_faculty'
  | 'pending_admin'
  | 'changes_requested'
  | 'rejected'
  | 'published'
  | 'ongoing'
  | 'completed'
  | 'cancelled';

export type ParticipationMode = 'individual' | 'team';

export interface CustomQuestion {
  id: string;
  label: string;
  required: boolean;
  type: 'text' | 'select';
  options?: string[];
}

export interface VenueLocation {
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
}

export interface EventRecord {
  id: string;
  type: EventType;
  clubId?: string | null;
  clubName?: string | null;
  title: string;
  description: string;
  category: string;
  posterMediaId?: string | null;
  venue: VenueLocation;
  startAt: string;
  endAt: string;
  registrationOpenAt: string;
  registrationCloseAt: string;
  capacity: number;
  registeredCount: number;
  waitlistCount: number;
  eligibility: string;
  instructions: string;
  participationMode: ParticipationMode;
  minTeamSize: number;
  maxTeamSize: number;
  customQuestions: CustomQuestion[];
  organizers: string[]; // UIDs of organizing club officers or admin
  organizerNames: string[];
  visibility: ClubVisibility;
  status: EventStatus;
  reviewNote?: string | null;
  participationSubmitted?: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type RegistrationStatus = 'registered' | 'waitlisted' | 'cancelled';

export interface EventRegistration {
  id: string; // `${eventId}_${uid}`
  eventId: string;
  eventTitle?: string;
  clubId?: string | null;
  uid: string;
  confirmationId: string;
  status: RegistrationStatus;
  teamId?: string | null;
  teamName?: string | null;
  teamMembers?: Array<{ uid?: string; name: string; studentId?: string; email?: string }>;
  answers: Record<string, string>;
  waitlistPosition?: number | null;
  verifiedParticipation?: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  student?: {
    uid: string;
    name: string;
    email: string;
    studentId?: string | null;
    department?: string | null;
    semester?: number | null;
  };
}

export type PracticeSessionStatus =
  | 'pending_faculty'
  | 'changes_requested'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export interface PracticeSession {
  id: string;
  clubId: string;
  clubName: string;
  purpose: string;
  date: string; // YYYY-MM-DD in IST
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  venue: VenueLocation;
  expectedParticipants: number;
  equipment: string;
  status: PracticeSessionStatus;
  reviewNote?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type AttendanceType = 'EVENT' | 'PRACTICE';

export interface AttendanceSession {
  id: string;
  type: AttendanceType;
  targetId: string; // eventId or practiceSessionId
  targetTitle: string;
  clubId?: string | null;
  venue: VenueLocation;
  active: boolean;
  openedAt: string;
  closedAt?: string | null;
  maxGpsAccuracyMeters: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface AttendanceRecord {
  id: string; // `${sessionId}_${uid}`
  sessionId: string;
  type: AttendanceType;
  targetId: string;
  targetTitle: string;
  clubId?: string | null;
  uid: string;
  method: 'qr_gps' | 'manual_correction';
  distanceMeters?: number | null;
  gpsAccuracyMeters?: number | null;
  manualReason?: string | null;
  markedBy: string;
  checkedInAt: string;
  createdAt: string;
  student?: {
    uid: string;
    name: string;
    email: string;
    studentId?: string | null;
    department?: string | null;
    semester?: number | null;
  };
}

export type CertificateType =
  | 'participation'
  | 'volunteer'
  | 'winner'
  | 'runner-up'
  | 'achievement'
  | 'custom';

export type CertificateStatus =
  | 'pending_coordinator'
  | 'pending_admin'
  | 'issued'
  | 'rejected'
  | 'revoked';

export interface CertificateRecord {
  id: string; // `${eventId}_${uid}_${type}`
  certificateNumber: string; // e.g. SSP-CERT-2026-XXXXXX
  eventId: string;
  eventTitle: string;
  eventDate: string;
  clubId?: string | null;
  clubName?: string | null;
  uid: string;
  recipientName: string;
  recipientStudentId?: string | null;
  type: CertificateType;
  customTitle?: string | null;
  signatoryName: string;
  signatoryTitle: string;
  status: CertificateStatus;
  revokeReason?: string | null;
  submittedBy: string;
  verifiedBy?: string | null;
  approvedBy?: string | null;
  issuedAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCertificateView {
  certificateNumber: string;
  status: 'valid' | 'revoked';
  recipientName: string;
  recipientStudentId?: string | null;
  eventTitle: string;
  eventDate: string;
  clubName?: string | null;
  type: CertificateType;
  customTitle?: string | null;
  signatoryName: string;
  signatoryTitle: string;
  issuedAt: string;
  revokedAt?: string | null;
  revokeReason?: string | null;
}

export interface AnnouncementItem {
  id: string;
  scope: 'college' | 'club';
  clubId?: string | null;
  clubName?: string | null;
  title: string;
  body: string;
  pinned: boolean;
  published: boolean;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface FeedbackItem {
  id: string; // `${eventId}_${uid}`
  eventId: string;
  uid: string;
  authorName: string;
  rating: number; // 1..5
  comment: string;
  createdAt: string;
}

export interface GalleryPhoto {
  id: string;
  eventId: string;
  mediaId: string;
  caption: string;
  isPublic: boolean;
  createdAt: string;
  createdBy: string;
}

export interface AuditLogItem {
  id: string;
  actorUid: string;
  actorName?: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  name: string;
  role: SystemRole;
  studentId?: string | null;
  department?: string | null;
  semester?: number | null;
  phone?: string | null;
  disabled: boolean;
  mustChangePassword?: boolean;
  firstLoginCompleted?: boolean;
  accountStatus?: AccountStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface Club {
  id: string;
  name: string;
  category: string;
  description: string;
  rules: string;
  contactEmail: string;
  visibility: ClubVisibility;
  capacity: number;
  memberCount: number;
  logoMediaId?: string | null;
  coverMediaId?: string | null;
  facultyCoordinatorUid?: string | null;
  facultyCoordinatorName?: string | null;
  presidentUid?: string | null;
  presidentName?: string | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface ClubMembership {
  id: string; // `${clubId}_${uid}`
  clubId: string;
  clubName?: string;
  uid: string;
  status: MembershipStatus;
  joinNote?: string | null;
  reviewNote?: string | null;
  positionId?: string | null;
  positionTitle?: string | null;
  permissions: ClubPermission[];
  joinedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  student?: {
    uid: string;
    name: string;
    email: string;
    studentId?: string | null;
    department?: string | null;
    semester?: number | null;
    disabled: boolean;
  };
}

export interface ClubPosition {
  id: string;
  clubId: string;
  title: string;
  permissions: ClubPermission[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface PositionAssignment {
  id: string;
  clubId: string;
  uid: string;
  memberName: string;
  positionId: string;
  positionTitle: string;
  permissions: ClubPermission[];
  active: boolean;
  assignedBy: string;
  startedAt: string;
  endedAt?: string | null;
}

export interface FacultyAssignment {
  id: string;
  clubId: string;
  uid: string;
  coordinatorName: string;
  coordinatorEmail: string;
  active: boolean;
  assignedBy: string;
  startedAt: string;
  endedAt?: string | null;
}

export interface ClubSecretInfo {
  clubId: string;
  joinCode: string;
  revoked: boolean;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  uid: string;
  title: string;
  body: string;
  link?: string | null;
  read: boolean;
  createdAt: string;
}

export interface ClubWorkspaceSummary {
  clubId: string;
  clubName: string;
  positionId: string;
  positionTitle: string;
  permissions: ClubPermission[];
}

export interface MeResponse {
  profile: UserProfile;
  workspaces: ClubWorkspaceSummary[];
  unreadNotifications: number;
}

export interface DeletedUserRecord {
  uid: string;
  email: string;
  name: string;
  role: 'student' | 'teacher';
  studentId?: string | null;
  deletedAt: string;
  deletedBy: string;
}

export interface DeleteUserStepFailure {
  step: string;
  label: string;
  reason: string;
}

export interface DeleteUserResult {
  deleted: boolean;
  uid: string;
  email: string;
  name: string;
  completedSteps: string[];
  failedSteps: DeleteUserStepFailure[];
  counts: {
    memberships: number;
    positionAssignments: number;
    facultyAssignments: number;
    registrations: number;
    waitlistPromoted: number;
    notifications: number;
  };
  consoleGuidance: string;
}
