import { z } from 'zod';
import { ALL_CLUB_PERMISSIONS, CLUB_CATEGORIES, EVENT_CATEGORIES } from './types';

export const safeIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid identifier format');

export const joinCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^SSP-[A-Z0-9]{3}-[A-Z0-9]{6}$/, 'Join code must match SSP-XXX-XXXXXX');

export const createUserSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(180),
  name: z.string().trim().min(2, 'Full name is required').max(120),
  role: z.enum(['student', 'teacher', 'staff', 'admin']),
  studentId: z
    .string()
    .trim()
    .max(40)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Student ID may only contain letters, numbers, - and _')
    .optional()
    .or(z.literal('')),
  department: z.string().trim().max(100).optional().or(z.literal('')),
  semester: z.coerce.number().int().min(1).max(12).optional().nullable(),
  phone: z.string().trim().max(24).optional().or(z.literal('')),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  department: z.string().trim().max(100).optional().nullable(),
  semester: z.coerce.number().int().min(1).max(12).optional().nullable(),
  phone: z.string().trim().max(24).optional().nullable(),
  disabled: z.boolean().optional(),
});

export const csvStudentRowSchema = z.object({
  email: z.string().trim().email('Invalid email').max(180),
  name: z.string().trim().min(2, 'Name is required').max(120),
  studentId: z
    .string()
    .trim()
    .min(2, 'Student ID is required')
    .max(40)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid Student ID'),
  department: z.string().trim().max(100).optional().default(''),
  semester: z.coerce.number().int().min(1).max(12).optional().nullable(),
  password: z.string().trim().min(6, 'Password must be at least 6 characters').max(128).optional(),
  phone: z.string().trim().max(24).optional().default(''),
});

export const createClubSchema = z.object({
  name: z.string().trim().min(2, 'Club name is required').max(100),
  category: z.enum(CLUB_CATEGORIES),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(2000),
  rules: z.string().trim().max(2000).optional().default(''),
  contactEmail: z.string().trim().email('Valid contact email is required').max(180),
  visibility: z.enum(['public', 'campus_only']),
  capacity: z.coerce.number().int().min(5).max(5000),
  logoMediaId: safeIdSchema.optional().nullable(),
  coverMediaId: safeIdSchema.optional().nullable(),
  facultyCoordinatorUid: safeIdSchema.optional().nullable(),
  presidentUid: safeIdSchema.optional().nullable(),
});

export const updateClubSchema = createClubSchema.partial().extend({
  archived: z.boolean().optional(),
});

export const assignCoordinatorSchema = z.object({
  facultyCoordinatorUid: safeIdSchema,
});

export const joinRequestSchema = z.object({
  joinCode: joinCodeSchema,
  joinNote: z.string().trim().max(500).optional().default(''),
});

export const membershipActionSchema = z.object({
  status: z.enum(['approved', 'rejected', 'info_requested', 'suspended', 'former']),
  reviewNote: z.string().trim().max(500).optional().default(''),
});

export const createPositionSchema = z.object({
  title: z.string().trim().min(2, 'Position title is required').max(80),
  permissions: z
    .array(z.enum(ALL_CLUB_PERMISSIONS))
    .min(1, 'Select at least one permission')
    .max(5),
});

export const assignPositionSchema = z.object({
  uid: safeIdSchema,
  positionId: safeIdSchema,
});

export const mediaUploadSchema = z.object({
  mimeType: z.literal('image/webp'),
  base64Data: z.string().min(10).max(220000),
  width: z.number().int().min(1).max(2400),
  height: z.number().int().min(1).max(2400),
  isPublic: z.boolean().default(true),
  purpose: z.enum(['club_logo', 'club_cover', 'event_poster', 'gallery_photo']),
});

export const venueLocationSchema = z.object({
  name: z.string().trim().min(2, 'Venue name is required').max(150),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusMeters: z.coerce.number().int().min(20).max(2000).default(100),
});

export const customQuestionSchema = z.object({
  id: safeIdSchema,
  label: z.string().trim().min(2).max(200),
  required: z.boolean(),
  type: z.enum(['text', 'select']),
  options: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
});

export const createEventSchema = z.object({
  type: z.enum(['club', 'college']),
  clubId: safeIdSchema.optional().nullable(),
  title: z.string().trim().min(3, 'Event title is required').max(140),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(4000),
  category: z.enum(EVENT_CATEGORIES),
  posterMediaId: safeIdSchema.optional().nullable(),
  venue: venueLocationSchema,
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  registrationOpenAt: z.string().datetime(),
  registrationCloseAt: z.string().datetime(),
  capacity: z.coerce.number().int().min(1).max(10000),
  eligibility: z.string().trim().min(2).max(300),
  instructions: z.string().trim().max(2000).optional().default(''),
  participationMode: z.enum(['individual', 'team']),
  minTeamSize: z.coerce.number().int().min(1).max(20).default(1),
  maxTeamSize: z.coerce.number().int().min(1).max(20).default(1),
  customQuestions: z.array(customQuestionSchema).max(15).default([]),
  visibility: z.enum(['public', 'campus_only']).default('public'),
});

export const eventTransitionSchema = z.object({
  action: z.enum([
    'submit',
    'faculty_approve',
    'admin_approve',
    'request_changes',
    'reject',
    'mark_ongoing',
    'mark_completed',
    'cancel',
  ]),
  note: z.string().trim().max(500).optional().default(''),
});

export const registerEventSchema = z.object({
  answers: z.record(z.string(), z.string().max(1000)).default({}),
  teamName: z.string().trim().max(100).optional().nullable(),
  teamMembers: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(120),
        studentId: z.string().trim().max(40).optional().default(''),
        email: z.string().trim().email().max(180).optional().or(z.literal('')),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});

export const practiceSessionSchema = z.object({
  clubId: safeIdSchema,
  purpose: z.string().trim().min(4).max(300),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Start time must be HH:mm'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'End time must be HH:mm'),
  venue: venueLocationSchema,
  expectedParticipants: z.coerce.number().int().min(1).max(2000),
  equipment: z.string().trim().max(500).optional().default(''),
});

export const practiceActionSchema = z.object({
  action: z.enum(['approve', 'reject', 'return', 'cancel']),
  note: z.string().trim().max(500).optional().default(''),
});

export const openAttendanceSchema = z.object({
  type: z.enum(['EVENT', 'PRACTICE']),
  targetId: safeIdSchema,
  radiusMeters: z.coerce.number().int().min(20).max(2000).optional(),
  maxGpsAccuracyMeters: z.coerce.number().int().min(10).max(500).default(150),
});

export const qrCheckInSchema = z.object({
  qrPayload: z.string().min(10).max(500),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(5000),
});

export const manualAttendanceSchema = z.object({
  uid: safeIdSchema,
  reason: z.string().trim().min(5, 'Audit reason is required (min 5 chars)').max(400),
});

export const submitCertificateSchema = z.object({
  eventId: safeIdSchema,
  entries: z
    .array(
      z.object({
        uid: safeIdSchema,
        type: z.enum(['participation', 'volunteer', 'winner', 'runner-up', 'achievement', 'custom']),
        customTitle: z.string().trim().max(100).optional().nullable(),
      }),
    )
    .min(1)
    .max(200),
});

export const certificateActionSchema = z.object({
  action: z.enum(['coordinator_verify', 'admin_approve', 'reject', 'revoke']),
  reason: z.string().trim().max(400).optional().default(''),
});

export const announcementSchema = z.object({
  scope: z.enum(['college', 'club']),
  clubId: safeIdSchema.optional().nullable(),
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(5).max(4000),
  pinned: z.boolean().default(false),
});

export const feedbackSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(3).max(1500),
});

export const galleryAddSchema = z.object({
  mediaId: safeIdSchema,
  caption: z.string().trim().max(300).optional().default(''),
});

export const policySettingsSchema = z.object({
  requireAdminEventApproval: z.boolean(),
});
