import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, normalizeTimestamps, OperationType } from '../lib/firebase';
import { FIFOQueue } from '../dsa/Queue';
import { MinPriorityQueue } from '../dsa/PriorityQueue';
import { CustomHashMap } from '../dsa/HashMap';
import { mergeSort } from '../dsa/MergeSort';
import { haversineDistanceMeters } from '../dsa/Haversine';
import {
  findOverlappingIntervals,
  minutesToTimeString,
  suggestFreeSlots,
  timeStringToMinutes,
  type TimeInterval,
} from '../dsa/IntervalOverlap';
import {
  createEventSchema,
  eventTransitionSchema,
  manualAttendanceSchema,
  openAttendanceSchema,
  policySettingsSchema,
  practiceActionSchema,
  practiceSessionSchema,
  qrCheckInSchema,
  registerEventSchema,
  safeIdSchema,
} from '../shared/validation';
import type {
  AttendanceRecord,
  AttendanceSession,
  Club,
  EventRecord,
  EventRegistration,
  PracticeSession,
} from '../shared/types';
import {
  buildStudentSnapshot,
  checkEventEligibility,
  createNotification,
  generateConfirmationCode,
  getClubOfficerMembership,
  getCoordinatorClubIds,
  getOfficerPermittedClubIds,
  hasClubPermission,
  parsePageParams,
  ServiceError,
  writeAuditLog,
  type AuthenticatedActor,
} from './helpers';
import {
  deriveAttendanceQrToken,
  generateRandomHexSecret,
  parseAttendanceQrPayload,
  sha256Hex,
} from './qrCrypto';

async function getRequireAdminEventApproval(): Promise<boolean> {
  const snap = await getDoc(doc(db, 'settings', 'policy'));
  if (!snap.exists()) return true;
  const data = snap.data() as { requireAdminEventApproval?: boolean };
  return data.requireAdminEventApproval !== false;
}

async function fetchAccessibleEvents(actor: AuthenticatedActor): Promise<EventRecord[]> {
  if (actor.profile.role === 'admin') {
    const snap = await getDocs(query(collection(db, 'events'), limit(300)));
    return snap.docs.map((d) => normalizeTimestamps(d.data() as EventRecord));
  }

  const byId = new Map<string, EventRecord>();
  const addDocs = (docs: Array<{ data: () => unknown }>) => {
    for (const d of docs) {
      const ev = normalizeTimestamps(d.data() as EventRecord);
      byId.set(ev.id, ev);
    }
  };

  const publishedSnap = await getDocs(
    query(
      collection(db, 'events'),
      where('status', 'in', ['published', 'ongoing', 'completed']),
      limit(200),
    ),
  );
  addDocs(publishedSnap.docs);

  if (actor.profile.role === 'teacher') {
    const clubIds = await getCoordinatorClubIds(actor.uid);
    const clubSnaps = await Promise.all(
      clubIds.map((cid) =>
        getDocs(query(collection(db, 'events'), where('clubId', '==', cid), limit(100))),
      ),
    );
    for (const cs of clubSnaps) addDocs(cs.docs);
  } else {
    const [managedClubIds, ownSnap] = await Promise.all([
      getOfficerPermittedClubIds(actor.uid, ['manage_events', 'take_attendance']),
      getDocs(query(collection(db, 'events'), where('createdBy', '==', actor.uid), limit(100))),
    ]);
    addDocs(ownSnap.docs);
    const clubSnaps = await Promise.all(
      managedClubIds.map((cid) =>
        getDocs(query(collection(db, 'events'), where('clubId', '==', cid), limit(100))),
      ),
    );
    for (const cs of clubSnaps) addDocs(cs.docs);
  }

  return Array.from(byId.values());
}

export async function handlePhase2PublicRoutes(
  method: string,
  segments: string[],
  params: URLSearchParams,
): Promise<unknown | null> {
  if (method === 'GET' && segments[0] === 'public' && segments[1] === 'events') {
    if (segments.length === 3) {
      const idCheck = safeIdSchema.safeParse(segments[2]);
      if (!idCheck.success) throw new ServiceError('Invalid event ID', 400);
      let snap;
      try {
        snap = await getDoc(doc(db, 'events', idCheck.data));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `events/${idCheck.data}`);
      }
      if (!snap.exists()) throw new ServiceError('Event not found', 404);
      const event = normalizeTimestamps(snap.data() as EventRecord);
      if (
        event.visibility !== 'public' ||
        !['published', 'ongoing', 'completed'].includes(event.status)
      ) {
        throw new ServiceError('Event not found', 404);
      }
      const [feedbackSnap, gallerySnap] = await Promise.all([
        getDocs(query(collection(db, 'feedback'), where('eventId', '==', event.id), limit(100))),
        getDocs(
          query(
            collection(db, 'gallery'),
            where('eventId', '==', event.id),
            where('isPublic', '==', true),
            limit(10),
          ),
        ),
      ]);
      return {
        event,
        feedbacks: feedbackSnap.docs.map((d) => normalizeTimestamps(d.data())),
        gallery: gallerySnap.docs.map((d) => normalizeTimestamps(d.data())),
      };
    }

    let snap;
    try {
      snap = await getDocs(
        query(
          collection(db, 'events'),
          where('visibility', '==', 'public'),
          where('status', 'in', ['published', 'ongoing', 'completed']),
          limit(200),
        ),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'events');
    }

    const nowIso = new Date().toISOString();
    let events = snap.docs.map((d) => normalizeTimestamps(d.data() as EventRecord));

    const timeframe = params.get('timeframe') ?? 'all';
    const category = (params.get('category') ?? '').trim();
    const type = (params.get('type') ?? '').trim();
    const search = (params.get('search') ?? '').trim().toLowerCase();
    const sort = params.get('sort') ?? 'start_asc';

    if (timeframe === 'upcoming') {
      events = events.filter((e) => e.endAt >= nowIso && e.status !== 'completed');
    } else if (timeframe === 'past') {
      events = events.filter((e) => e.endAt < nowIso || e.status === 'completed');
    }
    if (category && category !== 'all') events = events.filter((e) => e.category === category);
    if (type && type !== 'all') events = events.filter((e) => e.type === type);
    if (search) {
      events = events.filter(
        (e) =>
          e.title.toLowerCase().includes(search) ||
          e.description.toLowerCase().includes(search) ||
          (e.clubName ?? '').toLowerCase().includes(search),
      );
    }

    if (sort === 'start_desc') {
      events.sort((a, b) => b.startAt.localeCompare(a.startAt));
    } else if (sort === 'popular') {
      events.sort((a, b) => b.registeredCount - a.registeredCount);
    } else {
      events.sort((a, b) => a.startAt.localeCompare(b.startAt));
    }

    const { page, pageSize } = parsePageParams(params);
    return {
      events: events.slice((page - 1) * pageSize, page * pageSize),
      total: events.length,
      page,
      pageSize,
    };
  }

  return null;
}

export async function handlePhase2Routes(
  actor: AuthenticatedActor,
  method: string,
  segments: string[],
  params: URLSearchParams,
  body: unknown,
): Promise<unknown | null> {
  // Policy Settings
  if (segments[0] === 'settings' && segments[1] === 'policy') {
    if (method === 'GET') {
      const requireAdminEventApproval = await getRequireAdminEventApproval();
      return { requireAdminEventApproval };
    }
    if (method === 'PATCH') {
      if (actor.profile.role !== 'admin') {
        throw new ServiceError('Only Admin can change policy settings.', 403);
      }
      const parsed = policySettingsSchema.safeParse(body);
      if (!parsed.success) throw new ServiceError('Invalid policy payload', 400);
      await setDoc(doc(db, 'settings', 'policy'), {
        id: 'policy',
        requireAdminEventApproval: parsed.data.requireAdminEventApproval,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });
      await writeAuditLog(actor.uid, 'update_policy', 'settings', 'policy', parsed.data);
      return parsed.data;
    }
  }

  // Priority Queue Pending Approvals for Admin / Coordinator
  if (method === 'GET' && segments[0] === 'approvals' && segments[1] === 'pending') {
    const pq = new MinPriorityQueue<{
      kind: 'event' | 'certificate';
      id: string;
      title: string;
      subtitle: string;
      urgencyAt: string;
      status: string;
      link: string;
    }>();

    if (actor.profile.role === 'admin') {
      const [eventSnap, certSnap] = await Promise.all([
        getDocs(query(collection(db, 'events'), where('status', '==', 'pending_admin'), limit(200))),
        getDocs(query(collection(db, 'certificates'), where('status', '==', 'pending_admin'), limit(200))),
      ]);
      for (const d of eventSnap.docs) {
        const ev = normalizeTimestamps(d.data() as EventRecord);
        pq.push(
          {
            kind: 'event',
            id: ev.id,
            title: ev.title,
            subtitle: ev.clubName ?? 'College Event',
            urgencyAt: ev.startAt,
            status: ev.status,
            link: `/portal/events?eventId=${ev.id}`,
          },
          new Date(ev.startAt).getTime() || Date.now(),
        );
      }
      for (const d of certSnap.docs) {
        const cert = normalizeTimestamps(
          d.data() as { id: string; eventTitle: string; recipientName: string; status: string; createdAt: string },
        );
        pq.push(
          {
            kind: 'certificate',
            id: cert.id,
            title: `${cert.recipientName} — ${cert.eventTitle}`,
            subtitle: 'Certificate Approval',
            urgencyAt: cert.createdAt,
            status: cert.status,
            link: '/portal/certificates',
          },
          new Date(cert.createdAt).getTime() || Date.now(),
        );
      }
    } else if (actor.profile.role === 'teacher') {
      const clubIds = await getCoordinatorClubIds(actor.uid);
      for (const cid of clubIds) {
        const [evSnap, certSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'events'),
              where('clubId', '==', cid),
              where('status', '==', 'pending_faculty'),
              limit(100),
            ),
          ),
          getDocs(
            query(
              collection(db, 'certificates'),
              where('clubId', '==', cid),
              where('status', '==', 'pending_coordinator'),
              limit(100),
            ),
          ),
        ]);
        for (const d of evSnap.docs) {
          const ev = normalizeTimestamps(d.data() as EventRecord);
          pq.push(
            {
              kind: 'event',
              id: ev.id,
              title: ev.title,
              subtitle: ev.clubName ?? 'Club Event',
              urgencyAt: ev.startAt,
              status: ev.status,
              link: `/portal/events?eventId=${ev.id}`,
            },
            new Date(ev.startAt).getTime() || Date.now(),
          );
        }
        for (const d of certSnap.docs) {
          const cert = normalizeTimestamps(
            d.data() as { id: string; eventTitle: string; recipientName: string; status: string; createdAt: string },
          );
          pq.push(
            {
              kind: 'certificate',
              id: cert.id,
              title: `${cert.recipientName} — ${cert.eventTitle}`,
              subtitle: 'Certificate Approval',
              urgencyAt: cert.createdAt,
              status: cert.status,
              link: '/portal/certificates',
            },
            new Date(cert.createdAt).getTime() || Date.now(),
          );
        }
      }
    }

    return { approvals: pq.toSortedArray() };
  }

  // My Registrations
  if (method === 'GET' && segments.length === 1 && segments[0] === 'my-registrations') {
    let snap;
    try {
      snap = await getDocs(
        query(collection(db, 'registrations'), where('uid', '==', actor.uid), limit(100)),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'registrations');
    }
    const registrations = snap.docs
      .map((d) => normalizeTimestamps(d.data() as EventRegistration))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { registrations };
  }

  // EVENTS ROUTES
  if (segments[0] === 'events') {
    if (method === 'GET' && segments.length === 1) {
      let events = await fetchAccessibleEvents(actor);

      const status = (params.get('status') ?? '').trim();
      const clubId = (params.get('clubId') ?? '').trim();
      const type = (params.get('type') ?? '').trim();
      const search = (params.get('search') ?? '').trim().toLowerCase();

      if (status && status !== 'all') events = events.filter((e) => e.status === status);
      if (clubId && clubId !== 'all') events = events.filter((e) => e.clubId === clubId);
      if (type && type !== 'all') events = events.filter((e) => e.type === type);
      if (search) {
        events = events.filter(
          (e) =>
            e.title.toLowerCase().includes(search) ||
            (e.clubName ?? '').toLowerCase().includes(search) ||
            e.category.toLowerCase().includes(search),
        );
      }

      events.sort((a, b) => b.startAt.localeCompare(a.startAt));
      const { page, pageSize } = parsePageParams(params);
      return {
        events: events.slice((page - 1) * pageSize, page * pageSize),
        total: events.length,
        page,
        pageSize,
      };
    }

    if (method === 'POST' && segments.length === 1) {
      const parsed = createEventSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid event data', 400);
      }
      const data = parsed.data;
      if (data.endAt <= data.startAt) {
        throw new ServiceError('Event end time must be after start time.', 400);
      }
      if (data.registrationCloseAt <= data.registrationOpenAt) {
        throw new ServiceError('Registration close time must be after open time.', 400);
      }
      if (data.participationMode === 'team' && data.maxTeamSize < data.minTeamSize) {
        throw new ServiceError('Max team size cannot be smaller than min team size.', 400);
      }

      let club: Club | null = null;
      if (data.type === 'college') {
        if (actor.profile.role !== 'admin') {
          throw new ServiceError('Only Admin can create College events.', 403);
        }
      } else {
        if (!data.clubId) throw new ServiceError('Club events require a clubId.', 400);
        const clubSnap = await getDoc(doc(db, 'clubs', data.clubId));
        if (!clubSnap.exists()) throw new ServiceError('Club not found.', 404);
        club = normalizeTimestamps(clubSnap.data() as Club);
        if (club.archived) {
          throw new ServiceError('Cannot create events for an archived club.', 400);
        }
        const isCoord =
          actor.profile.role === 'teacher' && club.facultyCoordinatorUid === actor.uid;
        const officerMem =
          actor.profile.role === 'student'
            ? await getClubOfficerMembership(club.id, actor.uid)
            : null;
        if (
          actor.profile.role !== 'admin' &&
          !isCoord &&
          !hasClubPermission(officerMem, 'manage_events')
        ) {
          throw new ServiceError('Not authorized to propose events for this club.', 403);
        }
      }

      const ref = doc(collection(db, 'events'));
      const nowIso = new Date().toISOString();
      const event: EventRecord = {
        id: ref.id,
        type: data.type,
        clubId: club?.id ?? null,
        clubName: club?.name ?? null,
        title: data.title,
        description: data.description,
        category: data.category,
        posterMediaId: data.posterMediaId ?? null,
        venue: data.venue,
        startAt: data.startAt,
        endAt: data.endAt,
        registrationOpenAt: data.registrationOpenAt,
        registrationCloseAt: data.registrationCloseAt,
        capacity: data.capacity,
        registeredCount: 0,
        waitlistCount: 0,
        eligibility: data.eligibility,
        instructions: data.instructions ?? '',
        participationMode: data.participationMode,
        minTeamSize: data.participationMode === 'team' ? data.minTeamSize : 1,
        maxTeamSize: data.participationMode === 'team' ? data.maxTeamSize : 1,
        customQuestions: data.customQuestions,
        organizers: [actor.uid],
        organizerNames: [actor.profile.name],
        visibility: data.visibility,
        status: 'draft',
        reviewNote: null,
        participationSubmitted: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: actor.uid,
      };
      await setDoc(ref, {
        ...event,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(actor.uid, 'create_event', 'event', event.id, {
        type: event.type,
        title: event.title,
      });
      return { event };
    }

    // Event-specific routes: /api/events/:eventId/...
    const eventIdCheck = safeIdSchema.safeParse(segments[1]);
    if (!eventIdCheck.success) throw new ServiceError('Invalid event ID', 400);
    const eventId = eventIdCheck.data;
    const eventRef = doc(db, 'events', eventId);
    let eventSnap;
    try {
      eventSnap = await getDoc(eventRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `events/${eventId}`);
    }
    if (!eventSnap.exists()) throw new ServiceError('Event not found', 404);
    const event = normalizeTimestamps(eventSnap.data() as EventRecord);

    let club: Club | null = null;
    if (event.clubId) {
      const cSnap = await getDoc(doc(db, 'clubs', event.clubId)).catch(() => null);
      if (cSnap && cSnap.exists()) club = normalizeTimestamps(cSnap.data() as Club);
    }
    const isCoord = Boolean(
      club && actor.profile.role === 'teacher' && club.facultyCoordinatorUid === actor.uid,
    );
    const officerMem =
      event.clubId && actor.profile.role === 'student'
        ? await getClubOfficerMembership(event.clubId, actor.uid)
        : null;
    const canManageEvent =
      actor.profile.role === 'admin' || isCoord || hasClubPermission(officerMem, 'manage_events');

    if (method === 'GET' && segments.length === 2) {
      const myRegPath = `registrations/${eventId}_${actor.uid}`;
      let myRegSnap;
      try {
        myRegSnap = await getDoc(doc(db, 'registrations', `${eventId}_${actor.uid}`));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, myRegPath);
      }
      return {
        event,
        myRegistration: myRegSnap.exists() ? normalizeTimestamps(myRegSnap.data()) : null,
      };
    }

    if (method === 'PATCH' && segments.length === 2) {
      if (!canManageEvent) throw new ServiceError('Not authorized to edit this event.', 403);
      if (event.status === 'cancelled' || event.status === 'completed' || event.status === 'rejected') {
        throw new ServiceError(`Cannot edit a ${event.status} event.`, 400);
      }
      const parsed = createEventSchema.partial().safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid update payload', 400);
      }
      if (parsed.data.type !== undefined && parsed.data.type !== event.type) {
        throw new ServiceError('Event type cannot be changed after creation.', 400);
      }
      if (
        parsed.data.clubId !== undefined &&
        (parsed.data.clubId ?? null) !== (event.clubId ?? null)
      ) {
        throw new ServiceError('Host club cannot be changed after creation.', 400);
      }

      const nextStartAt = parsed.data.startAt ?? event.startAt;
      const nextEndAt = parsed.data.endAt ?? event.endAt;
      const nextRegOpenAt = parsed.data.registrationOpenAt ?? event.registrationOpenAt;
      const nextRegCloseAt = parsed.data.registrationCloseAt ?? event.registrationCloseAt;
      const nextCapacity = parsed.data.capacity ?? event.capacity;
      const nextMode = parsed.data.participationMode ?? event.participationMode;
      const nextMinTeam =
        nextMode === 'team' ? (parsed.data.minTeamSize ?? event.minTeamSize) : 1;
      const nextMaxTeam =
        nextMode === 'team' ? (parsed.data.maxTeamSize ?? event.maxTeamSize) : 1;

      if (nextEndAt <= nextStartAt) {
        throw new ServiceError('Event end time must be after start time.', 400);
      }
      if (nextRegCloseAt <= nextRegOpenAt) {
        throw new ServiceError('Registration close time must be after open time.', 400);
      }
      if (nextCapacity < event.registeredCount) {
        throw new ServiceError(
          `Capacity (${nextCapacity}) cannot be lower than current registered count (${event.registeredCount}).`,
          400,
        );
      }
      if (nextMode === 'team' && nextMaxTeam < nextMinTeam) {
        throw new ServiceError('Max team size cannot be smaller than min team size.', 400);
      }

      const venueChanged =
        parsed.data.venue &&
        (parsed.data.venue.name !== event.venue.name ||
          parsed.data.venue.lat !== event.venue.lat ||
          parsed.data.venue.lng !== event.venue.lng);

      const updates: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(parsed.data)) {
        if (v !== undefined && k !== 'type' && k !== 'clubId') {
          updates[k] = v;
        }
      }
      if (parsed.data.participationMode !== undefined) {
        updates.minTeamSize = nextMinTeam;
        updates.maxTeamSize = nextMaxTeam;
      }

      try {
        await updateDoc(eventRef, {
          ...updates,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `events/${eventId}`);
      }

      if (venueChanged && ['published', 'ongoing'].includes(event.status)) {
        try {
          const regQ = event.clubId
            ? query(
                collection(db, 'registrations'),
                where('clubId', '==', event.clubId),
                where('eventId', '==', eventId),
                limit(300),
              )
            : query(
                collection(db, 'registrations'),
                where('eventId', '==', eventId),
                where('status', '==', 'registered'),
                limit(300),
              );
          const regsSnap = await getDocs(regQ);
          await Promise.allSettled(
            regsSnap.docs
              .map((d) => d.data() as EventRegistration)
              .filter((r) => r.status === 'registered')
              .map((r) =>
                createNotification(
                  actor.uid,
                  r.uid,
                  'Event Venue Updated',
                  `Venue for "${event.title}" changed to ${parsed.data.venue!.name}.`,
                  `/events/${eventId}`,
                ),
              ),
          );
        } catch (err) {
          console.warn('Non-fatal venue notification error:', err);
        }
      }

      return { event: { ...event, ...updates, updatedAt: new Date().toISOString() } };
    }

    if (method === 'POST' && segments.length === 3 && segments[2] === 'transition') {
      const parsed = eventTransitionSchema.safeParse(body);
      if (!parsed.success) throw new ServiceError('Invalid transition action', 400);
      const { action, note } = parsed.data;
      let nextStatus = event.status;

      if (action === 'submit') {
        if (!canManageEvent) throw new ServiceError('Not authorized to submit this event.', 403);
        if (event.status !== 'draft' && event.status !== 'changes_requested') {
          throw new ServiceError('Only draft or changes-requested events can be submitted.', 400);
        }
        nextStatus = event.type === 'college' ? 'published' : 'pending_faculty';
      } else if (action === 'faculty_approve') {
        if (event.type !== 'club' || !isCoord) {
          throw new ServiceError('Only the assigned Faculty Coordinator can approve.', 403);
        }
        if (event.createdBy === actor.uid) {
          throw new ServiceError('Nobody can approve their own event proposal.', 403);
        }
        if (event.status !== 'pending_faculty') {
          throw new ServiceError('Event is not awaiting faculty approval.', 400);
        }
        const requireAdmin = await getRequireAdminEventApproval();
        nextStatus = requireAdmin ? 'pending_admin' : 'published';
      } else if (action === 'admin_approve') {
        if (actor.profile.role !== 'admin') {
          throw new ServiceError('Only Admin can perform final event approval.', 403);
        }
        if (event.status !== 'pending_admin') {
          if (event.status === 'pending_faculty') {
            throw new ServiceError('Event must be approved by the Faculty Coordinator first.', 403);
          }
          throw new ServiceError('Event is not in a pending approval state.', 400);
        }
        const canFinalizeClubProposal =
          event.type === 'club' && event.status === 'pending_admin';
        if (event.createdBy === actor.uid && !canFinalizeClubProposal) {
          throw new ServiceError('Nobody can approve their own event proposal.', 403);
        }
        nextStatus = 'published';
      } else if (action === 'request_changes' || action === 'reject') {
        if (!isCoord && actor.profile.role !== 'admin') {
          throw new ServiceError('Only Faculty Coordinator or Admin can review proposals.', 403);
        }
        if (event.status !== 'pending_faculty' && event.status !== 'pending_admin') {
          throw new ServiceError('Event is not awaiting approval.', 400);
        }
        if (event.status === 'pending_admin' && actor.profile.role !== 'admin') {
          throw new ServiceError('Only SSP Admin can review proposals awaiting final Admin approval.', 403);
        }
        const canAdminReviewVerifiedClubProposal =
          actor.profile.role === 'admin' &&
          event.type === 'club' &&
          event.status === 'pending_admin';
        if (event.createdBy === actor.uid && !canAdminReviewVerifiedClubProposal) {
          throw new ServiceError('Cannot review your own proposal.', 403);
        }
        nextStatus = action === 'request_changes' ? 'changes_requested' : 'rejected';
      } else if (action === 'mark_ongoing') {
        if (!canManageEvent) throw new ServiceError('Not authorized to start this event.', 403);
        if (event.status !== 'published') {
          throw new ServiceError('Only published events can move to ongoing.', 400);
        }
        nextStatus = 'ongoing';
      } else if (action === 'mark_completed') {
        if (!canManageEvent) throw new ServiceError('Not authorized to complete this event.', 403);
        if (event.status !== 'published' && event.status !== 'ongoing') {
          throw new ServiceError('Only published or ongoing events can be completed.', 400);
        }
        nextStatus = 'completed';
      } else if (action === 'cancel') {
        if (!canManageEvent) throw new ServiceError('Not authorized to cancel this event.', 403);
        if (event.status === 'completed' || event.status === 'cancelled' || event.status === 'rejected') {
          throw new ServiceError(`Event is already ${event.status}.`, 400);
        }
        nextStatus = 'cancelled';
      }

      const nextReviewNote = note || event.reviewNote || null;
      try {
        await updateDoc(eventRef, {
          status: nextStatus,
          reviewNote: nextReviewNote,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `events/${eventId}`);
      }

      try {
        if (action === 'submit' && event.type === 'club' && club?.facultyCoordinatorUid) {
          await createNotification(
            actor.uid,
            club.facultyCoordinatorUid,
            'Club Event Proposal Submitted',
            `"${event.title}" (${club.name}) awaits your faculty review.`,
            '/portal/events',
          );
        } else if (action === 'faculty_approve') {
          await createNotification(
            actor.uid,
            event.createdBy,
            nextStatus === 'published' ? 'Event Published' : 'Faculty Approved Event',
            nextStatus === 'published'
              ? `"${event.title}" has been approved and published.`
              : `"${event.title}" passed faculty review and is pending SSP Admin approval.`,
            '/portal/events',
          );
        } else if (action === 'admin_approve') {
          await createNotification(
            actor.uid,
            event.createdBy,
            'Event Approved & Published',
            `"${event.title}" has been approved by SSP Admin and is now live.`,
            `/events/${eventId}`,
          );
        } else if (action === 'request_changes' || action === 'reject') {
          await createNotification(
            actor.uid,
            event.createdBy,
            action === 'request_changes' ? 'Event Changes Requested' : 'Event Proposal Rejected',
            `"${event.title}" status updated to ${nextStatus.replace('_', ' ')}.${note ? ` Note: ${note}` : ''}`,
            '/portal/events',
          );
        } else if (action === 'cancel') {
          const regQ = event.clubId
            ? query(
                collection(db, 'registrations'),
                where('clubId', '==', event.clubId),
                where('eventId', '==', eventId),
                limit(300),
              )
            : query(collection(db, 'registrations'), where('eventId', '==', eventId), limit(300));
          const regsSnap = await getDocs(regQ);
          await Promise.allSettled(
            regsSnap.docs
              .map((d) => d.data() as EventRegistration)
              .filter((r) => r.status !== 'cancelled')
              .map((r) =>
                createNotification(
                  actor.uid,
                  r.uid,
                  'Event Cancelled',
                  `"${event.title}" has been cancelled.${note ? ` Reason: ${note}` : ''}`,
                  `/events/${eventId}`,
                ),
              ),
          );
        }
      } catch (notifErr) {
        console.warn('Non-fatal event transition notification error:', notifErr);
      }

      try {
        await writeAuditLog(actor.uid, `event_${action}`, 'event', eventId, {
          from: event.status,
          to: nextStatus,
          note: note ?? null,
        });
      } catch (auditErr) {
        console.warn('Non-fatal event transition audit log error:', auditErr);
      }

      return {
        event: {
          ...event,
          status: nextStatus,
          reviewNote: nextReviewNote,
          updatedAt: new Date().toISOString(),
        },
      };
    }

    if (method === 'GET' && segments.length === 3 && segments[2] === 'registrations') {
      const canViewRegs =
        actor.profile.role === 'admin' ||
        isCoord ||
        hasClubPermission(officerMem, 'manage_events') ||
        hasClubPermission(officerMem, 'take_attendance') ||
        hasClubPermission(officerMem, 'view_reports');
      if (!canViewRegs) {
        throw new ServiceError('Not authorized to view event registrations.', 403);
      }

      const regQ = event.clubId
        ? query(
            collection(db, 'registrations'),
            where('clubId', '==', event.clubId),
            where('eventId', '==', eventId),
            limit(500),
          )
        : query(collection(db, 'registrations'), where('eventId', '==', eventId), limit(500));
      let snap;
      try {
        snap = await getDocs(regQ);
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.LIST,
          event.clubId
            ? `registrations (clubId=${event.clubId}, eventId=${eventId})`
            : `registrations (eventId=${eventId})`,
        );
      }
      let regs = snap.docs.map((d) => normalizeTimestamps(d.data() as EventRegistration));

      // Fallback enrichment for Admin/Teacher via CustomHashMap over directoryProfiles
      if (actor.profile.role === 'admin' || actor.profile.role === 'teacher') {
        const missingUids = Array.from(new Set(regs.filter((r) => !r.student).map((r) => r.uid)));
        if (missingUids.length > 0) {
          const userMap = new CustomHashMap<{
            uid: string;
            name: string;
            email: string;
            studentId?: string | null;
            department?: string | null;
            semester?: number | null;
          }>(Math.max(16, missingUids.length * 2));
          for (let i = 0; i < missingUids.length; i += 25) {
            const snaps = await Promise.all(
              missingUids.slice(i, i + 25).map((uid) => getDoc(doc(db, 'directoryProfiles', uid)).catch(() => null)),
            );
            for (const s of snaps) {
              if (s && s.exists()) {
                const u = s.data() as {
                  uid: string;
                  name: string;
                  email: string;
                  studentId?: string | null;
                  department?: string | null;
                  semester?: number | null;
                };
                userMap.set(u.uid, u);
              }
            }
          }
          regs = regs.map((r) => {
            if (r.student) return r;
            const u = userMap.get(r.uid);
            return u ? { ...r, student: buildStudentSnapshot(u) } : r;
          });
        }
      }

      regs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return { registrations: regs };
    }

    if (method === 'POST' && segments.length === 3 && segments[2] === 'register') {
      if (actor.profile.role !== 'student') {
        throw new ServiceError('Only student accounts can register for events.', 403);
      }
      if (club?.archived) {
        throw new ServiceError('Cannot register for an event hosted by an archived club.', 400);
      }
      const parsed = registerEventSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid registration form', 400);
      }
      if (event.status !== 'published') {
        throw new ServiceError(`Registration unavailable because event is ${event.status}.`, 400);
      }
      const nowIso = new Date().toISOString();
      if (nowIso < event.registrationOpenAt || nowIso > event.registrationCloseAt) {
        throw new ServiceError('Registration window is closed.', 400);
      }
      for (const q of event.customQuestions) {
        if (q.required && !(parsed.data.answers[q.id] ?? '').trim()) {
          throw new ServiceError(`Please answer required question: ${q.label}`, 400);
        }
      }
      if (event.participationMode === 'team') {
        if (!parsed.data.teamName?.trim()) {
          throw new ServiceError('Team name is required for team events.', 400);
        }
        const teamCount = 1 + parsed.data.teamMembers.length;
        if (teamCount < event.minTeamSize || teamCount > event.maxTeamSize) {
          throw new ServiceError(
            `Team size (including leader) must be between ${event.minTeamSize} and ${event.maxTeamSize}.`,
            400,
          );
        }
      }

      const regId = `${eventId}_${actor.uid}`;
      const regRef = doc(db, 'registrations', regId);
      const waitlistRef = doc(db, 'eventWaitlist', regId);
      const studentSnapshot = buildStudentSnapshot(actor.profile);

      let result: EventRegistration;
      const touchedPaths = new Set<string>([`registrations/${regId}`, `events/${eventId}`]);
      try {
        result = await runTransaction(db, async (tx) => {
          const [regSnap, freshEventSnap, waitSnap] = await Promise.all([
            tx.get(regRef).catch((err) => {
              handleFirestoreError(err, OperationType.GET, `registrations/${regId}`);
            }),
            tx.get(eventRef).catch((err) => {
              handleFirestoreError(err, OperationType.GET, `events/${eventId}`);
            }),
            tx.get(waitlistRef).catch((err) => {
              handleFirestoreError(err, OperationType.GET, `eventWaitlist/${regId}`);
            }),
          ]);
          if (!freshEventSnap.exists()) throw new ServiceError('Event not found', 404);
          const ev = normalizeTimestamps(freshEventSnap.data() as EventRecord);
          if (ev.status !== 'published') {
            throw new ServiceError('Event is no longer open for registration.', 400);
          }
          const txNowIso = new Date().toISOString();
          if (txNowIso < ev.registrationOpenAt || txNowIso > ev.registrationCloseAt) {
            throw new ServiceError('Registration window is closed.', 400);
          }

          const wasCancelled = regSnap.exists();
          if (regSnap.exists()) {
            const existing = normalizeTimestamps(regSnap.data() as EventRegistration);
            if (existing.status !== 'cancelled') {
              throw new ServiceError('You are already registered or waitlisted for this event.', 409);
            }
          }

          const currentRegistered = Number(ev.registeredCount) || 0;
          const currentWaitlist = Number(ev.waitlistCount) || 0;
          const hasSeat = currentRegistered < ev.capacity;
          const status = hasSeat ? ('registered' as const) : ('waitlisted' as const);
          const nextRegCount = hasSeat ? currentRegistered + 1 : currentRegistered;
          const nextWaitCount = hasSeat ? currentWaitlist : currentWaitlist + 1;
          const normalizedClubId =
            typeof ev.clubId === 'string' && ev.clubId.trim().length > 0 ? ev.clubId.trim() : null;
          const normalizedTeamName =
            ev.participationMode === 'team' ? parsed.data.teamName?.trim() || null : null;

          let teamId: string | null = null;
          if (ev.participationMode === 'team') {
            const teamRef = doc(collection(db, 'teams'));
            teamId = teamRef.id;
            touchedPaths.add(`teams/${teamId}`);
            tx.set(teamRef, {
              id: teamId,
              eventId,
              leaderUid: actor.uid,
              teamName: normalizedTeamName,
              members: parsed.data.teamMembers,
              createdAt: serverTimestamp(),
            });
          }

          const record: EventRegistration = {
            id: regId,
            eventId,
            eventTitle: ev.title,
            clubId: normalizedClubId,
            uid: actor.uid,
            confirmationId: generateConfirmationCode('REG'),
            status,
            teamId,
            teamName: normalizedTeamName,
            teamMembers: parsed.data.teamMembers,
            answers: parsed.data.answers,
            waitlistPosition: hasSeat ? null : nextWaitCount,
            verifiedParticipation: false,
            student: studentSnapshot,
            createdAt: txNowIso,
            updatedAt: txNowIso,
            createdBy: actor.uid,
          };

          if (wasCancelled) {
            tx.update(regRef, {
              confirmationId: record.confirmationId,
              status: record.status,
              teamId: record.teamId,
              teamName: record.teamName,
              teamMembers: record.teamMembers,
              answers: record.answers,
              waitlistPosition: record.waitlistPosition,
              verifiedParticipation: false,
              student: studentSnapshot,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(regRef, {
              ...record,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          if (!hasSeat) {
            touchedPaths.add(`eventWaitlist/${regId}`);
            if (waitSnap.exists()) {
              tx.update(waitlistRef, {
                status: 'waiting',
                updatedAt: serverTimestamp(),
              });
            } else {
              tx.set(waitlistRef, {
                id: regId,
                eventId,
                uid: actor.uid,
                status: 'waiting',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          } else if (waitSnap.exists() && (waitSnap.data() as { status: string }).status === 'waiting') {
            touchedPaths.add(`eventWaitlist/${regId}`);
            tx.update(waitlistRef, {
              status: 'cancelled',
              updatedAt: serverTimestamp(),
            });
          }

          tx.update(eventRef, {
            registeredCount: nextRegCount,
            waitlistCount: nextWaitCount,
            updatedAt: serverTimestamp(),
          });

          return record;
        });
      } catch (err) {
        if (err instanceof ServiceError) throw err;
        const raw = err instanceof Error ? err.message : '';
        if (raw.startsWith('{') && raw.includes('"operationType"')) throw err;
        handleFirestoreError(err, OperationType.WRITE, Array.from(touchedPaths).join(', '));
      }

      try {
        await createNotification(
          actor.uid,
          actor.uid,
          result.status === 'registered' ? 'Event Registration Confirmed' : 'Added to Event Waitlist',
          result.status === 'registered'
            ? `Confirmed for "${event.title}" (ID: ${result.confirmationId}).`
            : `Event capacity is full; you are #${result.waitlistPosition} on the waitlist for "${event.title}".`,
          `/events/${eventId}`,
        );
      } catch (notifErr) {
        console.warn('Non-fatal registration notification error:', notifErr);
      }
      return { registration: result };
    }

    if (method === 'POST' && segments.length === 3 && segments[2] === 'cancel-registration') {
      const regId = `${eventId}_${actor.uid}`;
      const regRef = doc(db, 'registrations', regId);
      const myWaitRef = doc(db, 'eventWaitlist', regId);

      // Query PII-free eventWaitlist queue & order via FIFOQueue (src/dsa/Queue.ts)
      let waitSnap;
      try {
        waitSnap = await getDocs(
          query(
            collection(db, 'eventWaitlist'),
            where('eventId', '==', eventId),
            where('status', '==', 'waiting'),
            limit(200),
          ),
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'eventWaitlist');
      }
      const waitlistedSorted = waitSnap.docs
        .map((d) => normalizeTimestamps(d.data() as { id: string; eventId: string; uid: string; createdAt: string }))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

      const waitlistQueue = new FIFOQueue<{ id: string; eventId: string; uid: string; createdAt: string }>();
      for (const item of waitlistedSorted) waitlistQueue.enqueue(item);
      const candidate = waitlistQueue.dequeue();

      let promotedUid: string | null;
      const cancelTouchedPaths = new Set<string>([`registrations/${regId}`, `events/${eventId}`]);
      try {
        promotedUid = await runTransaction(db, async (tx) => {
          const reads: Array<Promise<unknown>> = [
            tx.get(regRef).catch((err) => {
              handleFirestoreError(err, OperationType.GET, `registrations/${regId}`);
            }),
            tx.get(eventRef).catch((err) => {
              handleFirestoreError(err, OperationType.GET, `events/${eventId}`);
            }),
            tx.get(myWaitRef).catch((err) => {
              handleFirestoreError(err, OperationType.GET, `eventWaitlist/${regId}`);
            }),
          ];
          const candidateRegRef = candidate ? doc(db, 'registrations', candidate.id) : null;
          const candidateWaitRef = candidate ? doc(db, 'eventWaitlist', candidate.id) : null;
          if (candidateRegRef && candidateWaitRef) {
            reads.push(
              tx.get(candidateRegRef).catch((err) => {
                handleFirestoreError(err, OperationType.GET, `registrations/${candidate!.id}`);
              }),
              tx.get(candidateWaitRef).catch((err) => {
                handleFirestoreError(err, OperationType.GET, `eventWaitlist/${candidate!.id}`);
              }),
            );
          }

          const results = await Promise.all(reads);
          const regSnap = results[0] as Awaited<ReturnType<typeof getDoc>>;
          const evSnap = results[1] as Awaited<ReturnType<typeof getDoc>>;
          const myWaitSnap = results[2] as Awaited<ReturnType<typeof getDoc>>;
          const candRegSnap = candidateRegRef ? (results[3] as Awaited<ReturnType<typeof getDoc>>) : null;
          const candWaitSnap = candidateWaitRef ? (results[4] as Awaited<ReturnType<typeof getDoc>>) : null;

          if (!regSnap.exists() || !evSnap.exists()) throw new ServiceError('Registration not found.', 404);
          const current = normalizeTimestamps(regSnap.data() as EventRegistration);
          const ev = normalizeTimestamps(evSnap.data() as EventRecord);
          if (current.status === 'cancelled') {
            throw new ServiceError('Registration is already cancelled.', 400);
          }

          tx.update(regRef, {
            status: 'cancelled',
            waitlistPosition: null,
            updatedAt: serverTimestamp(),
          });
          if (myWaitSnap.exists() && (myWaitSnap.data() as { status: string }).status === 'waiting') {
            cancelTouchedPaths.add(`eventWaitlist/${regId}`);
            tx.update(myWaitRef, {
              status: 'cancelled',
              updatedAt: serverTimestamp(),
            });
          }

          let nextRegCount = Number(ev.registeredCount) || 0;
          let nextWaitCount = Number(ev.waitlistCount) || 0;
          let promoted: string | null = null;

          if (current.status === 'registered') {
            if (
              candidate &&
              candidateRegRef &&
              candidateWaitRef &&
              candRegSnap?.exists() &&
              candWaitSnap?.exists() &&
              (candRegSnap.data() as EventRegistration).status === 'waitlisted' &&
              (candWaitSnap.data() as { status: string }).status === 'waiting'
            ) {
              cancelTouchedPaths.add(`registrations/${candidate.id}`);
              cancelTouchedPaths.add(`eventWaitlist/${candidate.id}`);
              tx.update(candidateRegRef, {
                status: 'registered',
                waitlistPosition: null,
                updatedAt: serverTimestamp(),
              });
              tx.update(candidateWaitRef, {
                status: 'promoted',
                updatedAt: serverTimestamp(),
              });
              nextWaitCount = Math.max(0, nextWaitCount - 1);
              promoted = candidate.uid;
            } else {
              nextRegCount = Math.max(0, nextRegCount - 1);
            }
          } else if (current.status === 'waitlisted') {
            nextWaitCount = Math.max(0, nextWaitCount - 1);
          }

          tx.update(eventRef, {
            registeredCount: nextRegCount,
            waitlistCount: nextWaitCount,
            updatedAt: serverTimestamp(),
          });

          return promoted;
        });
      } catch (err) {
        if (err instanceof ServiceError) throw err;
        const raw = err instanceof Error ? err.message : '';
        if (raw.startsWith('{') && raw.includes('"operationType"')) throw err;
        handleFirestoreError(err, OperationType.WRITE, Array.from(cancelTouchedPaths).join(', '));
      }

      if (promotedUid) {
        try {
          await createNotification(
            actor.uid,
            promotedUid,
            'Promoted from Waitlist',
            `A seat opened up! Your registration for "${event.title}" is now confirmed.`,
            `/events/${eventId}`,
          );
        } catch (notifErr) {
          console.warn('Non-fatal waitlist promotion notification error:', notifErr);
        }
      }

      return { cancelled: true, promotedUid };
    }
  }

  // PRACTICE SESSIONS
  if (segments[0] === 'practice-sessions') {
    if (method === 'GET' && segments.length === 1) {
      const clubId = (params.get('clubId') ?? '').trim();
      const status = (params.get('status') ?? '').trim();
      const snap = await getDocs(query(collection(db, 'practiceSessions'), limit(300)));
      let sessions = snap.docs.map((d) => normalizeTimestamps(d.data() as PracticeSession));

      if (clubId && clubId !== 'all') sessions = sessions.filter((s) => s.clubId === clubId);
      if (status && status !== 'all') sessions = sessions.filter((s) => s.status === status);
      sessions.sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
      return { sessions };
    }

    if (method === 'POST' && segments.length === 1) {
      const parsed = practiceSessionSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid practice request', 400);
      }
      const data = parsed.data;
      const startMin = timeStringToMinutes(data.startTime);
      const endMin = timeStringToMinutes(data.endTime);
      if (endMin <= startMin) throw new ServiceError('End time must be after start time.', 400);

      const clubSnap = await getDoc(doc(db, 'clubs', data.clubId));
      if (!clubSnap.exists()) throw new ServiceError('Club not found.', 404);
      const club = normalizeTimestamps(clubSnap.data() as Club);
      const officerMem = await getClubOfficerMembership(club.id, actor.uid);
      const isCoord = actor.profile.role === 'teacher' && club.facultyCoordinatorUid === actor.uid;
      if (
        actor.profile.role !== 'admin' &&
        !isCoord &&
        !hasClubPermission(officerMem, 'manage_events') &&
        !hasClubPermission(officerMem, 'take_attendance')
      ) {
        throw new ServiceError('Not authorized to request practice sessions for this club.', 403);
      }

      const sameDateSnap = await getDocs(
        query(collection(db, 'practiceSessions'), where('date', '==', data.date)),
      );
      const venueBookings: TimeInterval[] = sameDateSnap.docs
        .map((d) => d.data() as PracticeSession)
        .filter(
          (s) =>
            ['pending_faculty', 'approved'].includes(s.status) &&
            s.venue.name.trim().toLowerCase() === data.venue.name.trim().toLowerCase(),
        )
        .map((s) => ({
          id: s.id,
          startMinutes: timeStringToMinutes(s.startTime),
          endMinutes: timeStringToMinutes(s.endTime),
          label: `${s.clubName} (${s.startTime}-${s.endTime})`,
        }));

      const clashes = findOverlappingIntervals({ startMinutes: startMin, endMinutes: endMin }, venueBookings);
      if (clashes.length > 0) {
        const suggestedFreeSlots = suggestFreeSlots(venueBookings, endMin - startMin).map((slot) => ({
          startTime: minutesToTimeString(slot.startMinutes),
          endTime: minutesToTimeString(slot.endMinutes),
        }));
        throw new ServiceError(
          `Venue "${data.venue.name}" already has an overlapping booking on ${data.date}.`,
          409,
          'VENUE_CLASH',
          { clashes, suggestedFreeSlots },
        );
      }

      const ref = doc(collection(db, 'practiceSessions'));
      const nowIso = new Date().toISOString();
      const session: PracticeSession = {
        id: ref.id,
        clubId: club.id,
        clubName: club.name,
        purpose: data.purpose,
        date: data.date,
        startTime: data.startTime,
        endTime: data.endTime,
        venue: data.venue,
        expectedParticipants: data.expectedParticipants,
        equipment: data.equipment ?? '',
        status: 'pending_faculty',
        reviewNote: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: actor.uid,
      };
      await setDoc(ref, {
        ...session,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (club.facultyCoordinatorUid) {
        await createNotification(
          actor.uid,
          club.facultyCoordinatorUid,
          'Practice Session Requested',
          `${club.name} requested ${data.venue.name} on ${data.date} (${data.startTime}–${data.endTime}).`,
          `/portal/clubs/${club.id}`,
        );
      }

      return { session };
    }

    const sessionIdCheck = safeIdSchema.safeParse(segments[1]);
    if (!sessionIdCheck.success) throw new ServiceError('Invalid practice session ID', 400);
    const sessionRef = doc(db, 'practiceSessions', sessionIdCheck.data);
    const sessionSnap = await getDoc(sessionRef);
    if (!sessionSnap.exists()) throw new ServiceError('Practice session not found', 404);
    const session = normalizeTimestamps(sessionSnap.data() as PracticeSession);

    const clubSnap = await getDoc(doc(db, 'clubs', session.clubId)).catch(() => null);
    const club = clubSnap && clubSnap.exists() ? normalizeTimestamps(clubSnap.data() as Club) : null;
    const isCoord = Boolean(
      club && actor.profile.role === 'teacher' && club.facultyCoordinatorUid === actor.uid,
    );

    if (method === 'PATCH' && segments.length === 2) {
      const officerMem = await getClubOfficerMembership(session.clubId, actor.uid);
      if (
        actor.profile.role !== 'admin' &&
        !isCoord &&
        !hasClubPermission(officerMem, 'manage_events') &&
        !hasClubPermission(officerMem, 'take_attendance')
      ) {
        throw new ServiceError('Not authorized to edit this practice session.', 403);
      }
      const parsed = practiceSessionSchema.partial().safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid update', 400);
      }

      const nextDate = parsed.data.date ?? session.date;
      const nextStart = parsed.data.startTime ?? session.startTime;
      const nextEnd = parsed.data.endTime ?? session.endTime;
      const nextVenue = parsed.data.venue ?? session.venue;
      const startMin = timeStringToMinutes(nextStart);
      const endMin = timeStringToMinutes(nextEnd);
      if (endMin <= startMin) throw new ServiceError('End time must be after start time.', 400);

      const sameDateSnap = await getDocs(
        query(collection(db, 'practiceSessions'), where('date', '==', nextDate)),
      );
      const venueBookings: TimeInterval[] = sameDateSnap.docs
        .map((d) => d.data() as PracticeSession)
        .filter(
          (s) =>
            s.id !== session.id &&
            ['pending_faculty', 'approved'].includes(s.status) &&
            s.venue.name.trim().toLowerCase() === nextVenue.name.trim().toLowerCase(),
        )
        .map((s) => ({
          id: s.id,
          startMinutes: timeStringToMinutes(s.startTime),
          endMinutes: timeStringToMinutes(s.endTime),
        }));

      const clashes = findOverlappingIntervals(
        { id: session.id, startMinutes: startMin, endMinutes: endMin },
        venueBookings,
      );
      if (clashes.length > 0) {
        throw new ServiceError(
          `Venue "${nextVenue.name}" has an overlapping booking on ${nextDate}.`,
          409,
          'VENUE_CLASH',
          {
            clashes,
            suggestedFreeSlots: suggestFreeSlots(venueBookings, endMin - startMin).map((s) => ({
              startTime: minutesToTimeString(s.startMinutes),
              endTime: minutesToTimeString(s.endMinutes),
            })),
          },
        );
      }

      const nextStatus = session.status === 'approved' ? 'pending_faculty' : session.status;
      const updates: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(parsed.data)) {
        if (v !== undefined) updates[k] = v;
      }
      await updateDoc(sessionRef, {
        ...updates,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      if (session.status === 'approved' && club?.facultyCoordinatorUid) {
        await createNotification(
          actor.uid,
          club.facultyCoordinatorUid,
          'Edited Practice Session Needs Re-Approval',
          `${club.name} edited an approved practice session (${nextDate} ${nextStart}-${nextEnd}).`,
          `/portal/clubs/${club.id}`,
        );
      }
      return {
        session: { ...session, ...updates, status: nextStatus, updatedAt: new Date().toISOString() },
      };
    }

    if (method === 'POST' && segments.length === 3 && segments[2] === 'action') {
      const parsed = practiceActionSchema.safeParse(body);
      if (!parsed.success) throw new ServiceError('Invalid practice action', 400);
      if (parsed.data.action !== 'cancel' && !isCoord && actor.profile.role !== 'admin') {
        throw new ServiceError(
          'Only the Faculty Coordinator or Admin can review practice requests.',
          403,
        );
      }
      const statusMap = {
        approve: 'approved',
        reject: 'rejected',
        return: 'changes_requested',
        cancel: 'cancelled',
      } as const;
      const nextStatus = statusMap[parsed.data.action];
      await updateDoc(sessionRef, {
        status: nextStatus,
        reviewNote: parsed.data.note || null,
        updatedAt: serverTimestamp(),
      });
      await createNotification(
        actor.uid,
        session.createdBy,
        `Practice Session ${nextStatus.replace('_', ' ')}`,
        `Practice request "${session.purpose}" (${session.date}) is now ${nextStatus.replace('_', ' ')}.`,
        `/portal/clubs/${session.clubId}`,
      );
      return {
        session: {
          ...session,
          status: nextStatus,
          reviewNote: parsed.data.note || null,
          updatedAt: new Date().toISOString(),
        },
      };
    }
  }

  // QR + GPS ATTENDANCE
  if (segments[0] === 'attendance') {
    if (method === 'GET' && segments[1] === 'my' && segments.length === 2) {
      const snap = await getDocs(
        query(collection(db, 'attendance'), where('uid', '==', actor.uid), limit(200)),
      );
      const records = snap.docs
        .map((d) => normalizeTimestamps(d.data() as AttendanceRecord))
        .sort((a, b) => b.checkedInAt.localeCompare(a.checkedInAt));
      return { records };
    }

    if (method === 'GET' && segments[1] === 'sessions' && segments.length === 2) {
      const byId = new Map<string, AttendanceSession>();
      if (actor.profile.role === 'admin') {
        const snap = await getDocs(query(collection(db, 'attendanceSessions'), limit(200)));
        for (const d of snap.docs) {
          const s = normalizeTimestamps(d.data() as AttendanceSession);
          byId.set(s.id, s);
        }
      } else {
        const activeSnap = await getDocs(
          query(collection(db, 'attendanceSessions'), where('active', '==', true), limit(100)),
        );
        for (const d of activeSnap.docs) {
          const s = normalizeTimestamps(d.data() as AttendanceSession);
          byId.set(s.id, s);
        }
        const clubIds =
          actor.profile.role === 'teacher'
            ? await getCoordinatorClubIds(actor.uid)
            : await getOfficerPermittedClubIds(actor.uid, ['take_attendance', 'view_reports']);
        const clubSnaps = await Promise.all(
          clubIds.map((cid) =>
            getDocs(
              query(collection(db, 'attendanceSessions'), where('clubId', '==', cid), limit(100)),
            ),
          ),
        );
        for (const cs of clubSnaps) {
          for (const d of cs.docs) {
            const s = normalizeTimestamps(d.data() as AttendanceSession);
            byId.set(s.id, s);
          }
        }
      }
      const sessions = Array.from(byId.values()).sort((a, b) => b.openedAt.localeCompare(a.openedAt));
      return { sessions };
    }

    if (method === 'POST' && segments[1] === 'sessions' && segments.length === 2) {
      const parsed = openAttendanceSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(
          parsed.error.issues[0]?.message ?? 'Invalid attendance session input',
          400,
        );
      }
      const { type, targetId, radiusMeters, maxGpsAccuracyMeters } = parsed.data;

      let targetTitle = '';
      let clubId: string | null = null;
      let venue = { name: '', lat: 0, lng: 0, radiusMeters: 100 };

      if (type === 'EVENT') {
        const evSnap = await getDoc(doc(db, 'events', targetId));
        if (!evSnap.exists()) throw new ServiceError('Event not found.', 404);
        const ev = normalizeTimestamps(evSnap.data() as EventRecord);
        if (!['published', 'ongoing'].includes(ev.status)) {
          throw new ServiceError(`Cannot open attendance for ${ev.status} event.`, 400);
        }
        targetTitle = ev.title;
        clubId = ev.clubId ?? null;
        venue = { ...ev.venue, radiusMeters: radiusMeters ?? ev.venue.radiusMeters ?? 100 };
      } else {
        const psSnap = await getDoc(doc(db, 'practiceSessions', targetId));
        if (!psSnap.exists()) throw new ServiceError('Practice session not found.', 404);
        const ps = normalizeTimestamps(psSnap.data() as PracticeSession);
        if (ps.status !== 'approved') {
          throw new ServiceError('Practice session must be approved before taking attendance.', 400);
        }
        targetTitle = `${ps.clubName} — ${ps.purpose}`;
        clubId = ps.clubId;
        venue = { ...ps.venue, radiusMeters: radiusMeters ?? ps.venue.radiusMeters ?? 100 };
      }

      let allowed = actor.profile.role === 'admin';
      if (!allowed && clubId) {
        const clubSnap = await getDoc(doc(db, 'clubs', clubId));
        const club = clubSnap.exists() ? (clubSnap.data() as Club) : undefined;
        const isCoord = Boolean(
          club && actor.profile.role === 'teacher' && club.facultyCoordinatorUid === actor.uid,
        );
        const officerMem = await getClubOfficerMembership(clubId, actor.uid);
        allowed = isCoord || hasClubPermission(officerMem, 'take_attendance');
      }
      if (!allowed) throw new ServiceError('Not authorized to open attendance window.', 403);

      const ref = doc(collection(db, 'attendanceSessions'));
      const nowIso = new Date().toISOString();
      const qrSeed = generateRandomHexSecret(24);
      const initialToken = await deriveAttendanceQrToken(ref.id, qrSeed);

      const session: AttendanceSession = {
        id: ref.id,
        type,
        targetId,
        targetTitle,
        clubId,
        venue,
        active: true,
        openedAt: nowIso,
        closedAt: null,
        maxGpsAccuracyMeters,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: actor.uid,
      };

      const batch = writeBatch(db);
      batch.set(ref, {
        ...session,
        activeSlot: initialToken.slot,
        activeTokenHash: initialToken.tokenHash,
        previousSlot: null,
        previousTokenHash: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'attendanceQrSecrets', ref.id), {
        sessionId: ref.id,
        clubId,
        qrSeed,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      return { session };
    }

    if (method === 'POST' && segments[1] === 'check-in' && segments.length === 2) {
      if (actor.profile.role !== 'student') {
        throw new ServiceError('Only student accounts can check in.', 403);
      }
      const parsed = qrCheckInSchema.safeParse(body);
      if (!parsed.success) {
        throw new ServiceError(parsed.error.issues[0]?.message ?? 'Invalid check-in payload', 400);
      }

      const qrCheck = parseAttendanceQrPayload(parsed.data.qrPayload);
      if (!qrCheck.valid) throw new ServiceError(qrCheck.reason, 400);

      const sessionSnap = await getDoc(doc(db, 'attendanceSessions', qrCheck.sessionId));
      if (!sessionSnap.exists()) throw new ServiceError('Attendance session not found.', 404);
      const rawSession = sessionSnap.data() as AttendanceSession & {
        activeSlot?: number | null;
        activeTokenHash?: string | null;
        previousTokenHash?: string | null;
      };
      const session = normalizeTimestamps(rawSession);
      if (!session.active) {
        throw new ServiceError('This attendance window has been closed.', 400);
      }

      const scannedTokenHash = await sha256Hex(parsed.data.qrPayload.trim());
      if (
        scannedTokenHash !== rawSession.activeTokenHash &&
        scannedTokenHash !== rawSession.previousTokenHash
      ) {
        throw new ServiceError('Invalid or expired QR token signature.', 400);
      }

      if (parsed.data.accuracyMeters > session.maxGpsAccuracyMeters) {
        throw new ServiceError(
          `GPS accuracy (${Math.round(parsed.data.accuracyMeters)}m) is too low. Move near an open area (max ${session.maxGpsAccuracyMeters}m).`,
          400,
        );
      }

      const distanceMeters = haversineDistanceMeters(
        session.venue.lat,
        session.venue.lng,
        parsed.data.lat,
        parsed.data.lng,
      );
      if (distanceMeters > session.venue.radiusMeters) {
        throw new ServiceError(
          `Outside venue geofence (${Math.round(distanceMeters)}m away; allowed radius is ${session.venue.radiusMeters}m).`,
          403,
          'OUTSIDE_GEOFENCE',
          { distanceMeters: Math.round(distanceMeters) },
        );
      }

      const eligible = await checkEventEligibility(session, actor.uid);
      if (!eligible.ok) throw new ServiceError(eligible.reason, 403);

      const attendanceId = `${session.id}_${actor.uid}`;
      const attendanceRef = doc(db, 'attendance', attendanceId);
      const studentSnap = buildStudentSnapshot(actor.profile);
      const nowIso = new Date().toISOString();

      let record: AttendanceRecord;
      try {
        record = await runTransaction(db, async (tx) => {
          const existing = await tx.get(attendanceRef);
          if (existing.exists()) {
            throw new ServiceError('Attendance already marked for this session.', 409);
          }
        const docData: AttendanceRecord = {
          id: attendanceId,
          sessionId: session.id,
          type: session.type,
          targetId: session.targetId,
          targetTitle: session.targetTitle,
          clubId: session.clubId ?? null,
          uid: actor.uid,
          method: 'qr_gps',
          distanceMeters: Math.round(distanceMeters),
          gpsAccuracyMeters: Math.round(parsed.data.accuracyMeters),
          manualReason: null,
          markedBy: actor.uid,
          student: studentSnap,
          checkedInAt: nowIso,
          createdAt: nowIso,
        };
        tx.set(attendanceRef, {
          ...docData,
          scannedTokenHash,
          createdAt: serverTimestamp(),
        });
        return docData;
        });
      } catch (err) {
        if (err instanceof ServiceError) throw err;
        handleFirestoreError(err, OperationType.CREATE, `attendance/${attendanceId}`);
      }

      await createNotification(
        actor.uid,
        actor.uid,
        'Attendance Recorded',
        `Check-in verified for "${session.targetTitle}" (${Math.round(distanceMeters)}m from venue).`,
        '/portal/attendance',
      );
      return { attendance: record };
    }

    // /api/attendance/sessions/:sessionId/...
    if (segments[1] === 'sessions' && segments.length >= 3) {
      const sidCheck = safeIdSchema.safeParse(segments[2]);
      if (!sidCheck.success) throw new ServiceError('Invalid attendance session ID', 400);
      const sessionId = sidCheck.data;
      const sessionRef = doc(db, 'attendanceSessions', sessionId);
      const sessionSnap = await getDoc(sessionRef);
      if (!sessionSnap.exists()) throw new ServiceError('Attendance session not found', 404);
      const rawSession = sessionSnap.data() as AttendanceSession & {
        activeSlot?: number | null;
        activeTokenHash?: string | null;
        previousSlot?: number | null;
        previousTokenHash?: string | null;
      };
      const session = normalizeTimestamps(rawSession);

      let canTakeAttendance = actor.profile.role === 'admin';
      let canViewReports = actor.profile.role === 'admin';
      if (session.clubId) {
        const clubSnap = await getDoc(doc(db, 'clubs', session.clubId)).catch(() => null);
        const club = clubSnap && clubSnap.exists() ? (clubSnap.data() as Club) : undefined;
        const isCoord = Boolean(
          club && actor.profile.role === 'teacher' && club.facultyCoordinatorUid === actor.uid,
        );
        const officerMem = await getClubOfficerMembership(session.clubId, actor.uid);
        canTakeAttendance = canTakeAttendance || isCoord || hasClubPermission(officerMem, 'take_attendance');
        canViewReports = canTakeAttendance || hasClubPermission(officerMem, 'view_reports');
      }

      if (method === 'GET' && segments[3] === 'qr') {
        if (!canTakeAttendance) {
          throw new ServiceError('Not authorized to display attendance QR.', 403);
        }
        if (!session.active) throw new ServiceError('Attendance session is closed.', 400);
        const secretSnap = await getDoc(doc(db, 'attendanceQrSecrets', sessionId));
        if (!secretSnap.exists()) {
          throw new ServiceError('QR seed not found for this attendance session.', 404);
        }
        const { qrSeed } = secretSnap.data() as { qrSeed: string };
        const signed = await deriveAttendanceQrToken(sessionId, qrSeed);
        if (rawSession.activeSlot !== signed.slot) {
          await updateDoc(sessionRef, {
            previousSlot: rawSession.activeSlot ?? null,
            previousTokenHash: rawSession.activeTokenHash ?? null,
            activeSlot: signed.slot,
            activeTokenHash: signed.tokenHash,
            updatedAt: serverTimestamp(),
          });
        }
        return {
          payload: signed.payload,
          slot: signed.slot,
          expiresAtMs: signed.expiresAtMs,
          sessionId,
          active: session.active,
        };
      }

      if (method === 'POST' && segments[3] === 'close') {
        if (!canTakeAttendance) {
          throw new ServiceError('Not authorized to close attendance window.', 403);
        }
        await updateDoc(sessionRef, {
          active: false,
          closedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
        return { active: false };
      }

      if (method === 'POST' && segments[3] === 'manual') {
        if (!canTakeAttendance) {
          throw new ServiceError('Not authorized for manual attendance correction.', 403);
        }
        const parsed = manualAttendanceSchema.safeParse(body);
        if (!parsed.success) {
          throw new ServiceError(parsed.error.issues[0]?.message ?? 'Reason is required', 400);
        }

        const targetUid = parsed.data.uid;
        const eligible = await checkEventEligibility(session, targetUid);
        if (!eligible.ok) throw new ServiceError(eligible.reason, 400);

        // Fetch student snapshot from registration or membership without requiring users/{uid}
        let studentSnapshot: AttendanceRecord['student'] = undefined;
        if (session.type === 'EVENT') {
          const rSnap = await getDoc(doc(db, 'registrations', `${session.targetId}_${targetUid}`)).catch(() => null);
          if (rSnap && rSnap.exists()) studentSnapshot = (rSnap.data() as EventRegistration).student;
        } else if (session.clubId) {
          const mSnap = await getDoc(doc(db, 'memberships', `${session.clubId}_${targetUid}`)).catch(() => null);
          if (mSnap && mSnap.exists()) {
            const ms = (mSnap.data() as { student?: AttendanceRecord['student'] }).student;
            if (ms) studentSnapshot = ms;
          }
        }

        const attendanceId = `${sessionId}_${targetUid}`;
        const attendanceRef = doc(db, 'attendance', attendanceId);
        const nowIso = new Date().toISOString();
        const record: AttendanceRecord = {
          id: attendanceId,
          sessionId,
          type: session.type,
          targetId: session.targetId,
          targetTitle: session.targetTitle,
          clubId: session.clubId ?? null,
          uid: targetUid,
          method: 'manual_correction',
          distanceMeters: null,
          gpsAccuracyMeters: null,
          manualReason: parsed.data.reason,
          markedBy: actor.uid,
          student: studentSnapshot,
          checkedInAt: nowIso,
          createdAt: nowIso,
        };
        await setDoc(attendanceRef, {
          ...record,
          scannedTokenHash: null,
          createdAt: serverTimestamp(),
        });
        await writeAuditLog(actor.uid, 'manual_attendance_correction', 'attendance', attendanceId, {
          reason: parsed.data.reason,
          sessionId,
          targetUid,
        });
        await createNotification(
          actor.uid,
          targetUid,
          'Attendance Marked (Manual Correction)',
          `Your attendance for "${session.targetTitle}" was recorded by an organizer. Reason: ${parsed.data.reason}`,
          '/portal/attendance',
        );
        return { attendance: record };
      }

      if (method === 'GET' && segments[3] === 'records') {
        if (!canViewReports) {
          throw new ServiceError('Not authorized to view attendance records.', 403);
        }
        const attQ = session.clubId
          ? query(
              collection(db, 'attendance'),
              where('clubId', '==', session.clubId),
              where('sessionId', '==', sessionId),
              limit(500),
            )
          : query(collection(db, 'attendance'), where('sessionId', '==', sessionId), limit(500));
        const snap = await getDocs(attQ);
        let records = snap.docs.map((d) => normalizeTimestamps(d.data() as AttendanceRecord));

        // Gather eligible student snapshots for CustomHashMap join & manual correction dropdown
        const studentMap = new CustomHashMap<{
          uid: string;
          name: string;
          email: string;
          studentId?: string | null;
          department?: string | null;
          semester?: number | null;
        }>(Math.max(16, records.length * 2));

        const eligibleUids = new Set<string>();
        if (session.type === 'EVENT') {
          const regQ = session.clubId
            ? query(
                collection(db, 'registrations'),
                where('clubId', '==', session.clubId),
                where('eventId', '==', session.targetId),
                limit(300),
              )
            : query(
                collection(db, 'registrations'),
                where('eventId', '==', session.targetId),
                where('status', '==', 'registered'),
                limit(300),
              );
          const regSnap = await getDocs(regQ);
          for (const d of regSnap.docs) {
            const reg = d.data() as EventRegistration;
            if (reg.status === 'registered') {
              eligibleUids.add(reg.uid);
              if (reg.student) studentMap.set(reg.uid, reg.student);
            }
          }
        } else if (session.clubId) {
          const memSnap = await getDocs(
            query(
              collection(db, 'memberships'),
              where('clubId', '==', session.clubId),
              where('status', '==', 'approved'),
              limit(300),
            ),
          );
          for (const d of memSnap.docs) {
            const m = d.data() as { uid: string; student?: AttendanceRecord['student'] };
            eligibleUids.add(m.uid);
            if (m.student) studentMap.set(m.uid, m.student);
          }
        }

        if (actor.profile.role === 'admin' || actor.profile.role === 'teacher') {
          const missingUids = Array.from(
            new Set([...records.map((r) => r.uid), ...Array.from(eligibleUids)]),
          ).filter((uid) => !studentMap.get(uid));
          for (let i = 0; i < missingUids.length; i += 25) {
            const snaps = await Promise.all(
              missingUids.slice(i, i + 25).map((uid) => getDoc(doc(db, 'directoryProfiles', uid)).catch(() => null)),
            );
            for (const s of snaps) {
              if (s && s.exists()) {
                const u = s.data() as NonNullable<AttendanceRecord['student']>;
                studentMap.set(u.uid, u);
              }
            }
          }
        }

        records = records.map((r) => {
          const joined = r.student ?? studentMap.get(r.uid);
          return { ...r, student: joined };
        });

        const sortBy = params.get('sort') ?? 'checkedInAt_desc';
        const sorted = mergeSort(records, (a, b) => {
          if (sortBy === 'name_asc') return (a.student?.name ?? '').localeCompare(b.student?.name ?? '');
          if (sortBy === 'studentId_asc') {
            return (a.student?.studentId ?? '').localeCompare(b.student?.studentId ?? '');
          }
          return b.checkedInAt.localeCompare(a.checkedInAt);
        });

        const eligibleStudents = Array.from(eligibleUids)
          .map((uid) => studentMap.get(uid) ?? { uid, name: uid, email: '', studentId: null })
          .map((u) => ({
            uid: u.uid,
            name: u.name,
            email: u.email,
            studentId: u.studentId ?? null,
          }))
          .sort((a, b) => a.name.localeCompare(b.name));

        return { records: sorted, session, eligibleStudents };
      }
    }
  }

  return null;
}
