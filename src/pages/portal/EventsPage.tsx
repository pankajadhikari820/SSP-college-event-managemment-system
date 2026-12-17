import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowRight,
  Award,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  MapPin,
  Plus,
  QrCode,
  Search,
  Star,
  Trash2,
  Undo2,
  Users,
} from 'lucide-react';
import { PortalLayout } from './PortalLayout';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingRows,
  Modal,
  PaginationBar,
  Panel,
  SelectInput,
  StatusText,
  Textarea,
} from '../../components/ui/primitives';
import { EventCoverBanner, getEventCardSurfaceClass } from '../../components/EventCardVisual';
import { VenueMap } from '../../components/VenueMap';
import { apiFetch } from '../../lib/api';
import { MediaImage } from '../../components/MediaImage';
import { useAuth } from '../../lib/authContext';
import { compressImageToWebp } from '../../lib/imageCompression';
import { downloadCsv } from '../../lib/csvExport';
import { UndoStack } from '../../dsa/Stack';
import { DoublyLinkedList } from '../../dsa/DoublyLinkedList';
import { SearchTrie } from '../../dsa/Trie';
import { formatISTDateTime } from '../../shared/ist';
import {
  EVENT_CATEGORIES,
  type CertificateType,
  type Club,
  type CustomQuestion,
  type EventRecord,
  type EventRegistration,
  type FeedbackItem,
  type GalleryPhoto,
} from '../../shared/types';

function toIstLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const istOffsetMs = 330 * 60_000;
  const shifted = new Date(date.getTime() + istOffsetMs);
  return shifted.toISOString().slice(0, 16);
}

function fromIstLocalInput(localStr: string): string {
  if (!localStr) return new Date().toISOString();
  return new Date(`${localStr}:00+05:30`).toISOString();
}

export function EventsPage() {
  const { me } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const role = me?.profile.role ?? 'student';
  const myUid = me?.profile.uid ?? '';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [page, setPage] = useState(1);

  // Create / Edit event modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventRecord | null>(null);
  const [evType, setEvType] = useState<'club' | 'college'>(role === 'admin' ? 'college' : 'club');
  const [evClubId, setEvClubId] = useState('');
  const [evTitle, setEvTitle] = useState('');
  const [evCategory, setEvCategory] = useState<string>(EVENT_CATEGORIES[0]);
  const [evDescription, setEvDescription] = useState('');
  const [evEligibility, setEvEligibility] = useState('All SSP Students');
  const [evInstructions, setEvInstructions] = useState('');
  const [evVisibility, setEvVisibility] = useState<'public' | 'campus_only'>('public');
  const [evCapacity, setEvCapacity] = useState(80);
  const [evMode, setEvMode] = useState<'individual' | 'team'>('individual');
  const [evMinTeam, setEvMinTeam] = useState(2);
  const [evMaxTeam, setEvMaxTeam] = useState(4);
  const [evPosterId, setEvPosterId] = useState<string | null>(null);
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [evVenueName, setEvVenueName] = useState('SSP Main Auditorium');
  const [evLat, setEvLat] = useState<number | null>(null);
  const [evLng, setEvLng] = useState<number | null>(null);
  const [evRadius, setEvRadius] = useState(100);
  const [evStart, setEvStart] = useState(() =>
    toIstLocalInput(new Date(Date.now() + 86_400_000 * 3).toISOString()),
  );
  const [evEnd, setEvEnd] = useState(() =>
    toIstLocalInput(new Date(Date.now() + 86_400_000 * 3 + 7_200_000).toISOString()),
  );
  const [evRegOpen, setEvRegOpen] = useState(() => toIstLocalInput(new Date().toISOString()));
  const [evRegClose, setEvRegClose] = useState(() =>
    toIstLocalInput(new Date(Date.now() + 86_400_000 * 2).toISOString()),
  );

  // Custom registration questions with UndoStack (src/dsa/Stack.ts)
  const [customQuestions, setCustomQuestions] = useState<CustomQuestion[]>([]);
  const undoStackRef = useRef<UndoStack<CustomQuestion[]>>(new UndoStack(30));
  const [undoDepth, setUndoDepth] = useState(0);

  // Selected Event Inspector (registration / organizer management / feedback / gallery)
  const [selectedEvent, setSelectedEvent] = useState<EventRecord | null>(null);
  const [drawerTab, setDrawerTab] = useState<'register' | 'registrations' | 'feedback' | 'gallery'>(
    'register',
  );
  const [reviewNoteInput, setReviewNoteInput] = useState('');
  const [cancelConfirmEvent, setCancelConfirmEvent] = useState<EventRecord | null>(null);
  const [cancelRegConfirm, setCancelRegConfirm] = useState(false);

  // Student Registration Form state
  const [regAnswers, setRegAnswers] = useState<Record<string, string>>({});
  const [teamName, setTeamName] = useState('');
  const [teamMembers, setTeamMembers] = useState<
    Array<{ name: string; studentId: string; email: string }>
  >([]);

  // Certificate batch submission state
  const [certType, setCertType] = useState<CertificateType>('participation');
  const [certCustomTitle, setCertCustomTitle] = useState('');
  const [selectedCertUids, setSelectedCertUids] = useState<string[]>([]);

  // Feedback & Gallery state
  const [fbRating, setFbRating] = useState(5);
  const [fbComment, setFbComment] = useState('');
  const [galleryCaption, setGalleryCaption] = useState('');
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [uploadingGallery, setUploadingGallery] = useState(false);

  const eventsQuery = useQuery({
    queryKey: ['portal-events', search, statusFilter, typeFilter, page],
    queryFn: () => {
      const params = new URLSearchParams({
        search,
        status: statusFilter,
        type: typeFilter,
        page: String(page),
        pageSize: '8',
      });
      return apiFetch<{ events: EventRecord[]; total: number; page: number; pageSize: number }>(
        `/api/events?${params.toString()}`,
      );
    },
  });

  const clubsQuery = useQuery({
    queryKey: ['portal-events-clubs'],
    queryFn: () => apiFetch<{ clubs: Club[] }>('/api/clubs?pageSize=50'),
  });

  const manageableClubs = useMemo(() => {
    const clubs = clubsQuery.data?.clubs ?? [];
    if (role === 'admin') return clubs;
    if (role === 'teacher') return clubs.filter((c) => c.facultyCoordinatorUid === myUid);
    const officerClubIds = new Set(
      (me?.workspaces ?? [])
        .filter((w) => w.permissions.includes('manage_events'))
        .map((w) => w.clubId),
    );
    return clubs.filter((c) => officerClubIds.has(c.id));
  }, [clubsQuery.data, role, myUid, me?.workspaces]);

  const canCreateAnyEvent = role === 'admin' || manageableClubs.length > 0;

  // Trie search suggestions for portal events
  const trieSuggestions = useMemo(() => {
    const list = eventsQuery.data?.events ?? [];
    if (!search.trim() || list.length === 0) return [];
    const trie = new SearchTrie<EventRecord>();
    for (const ev of list) trie.insert(ev.title, ev, ev.id);
    return trie.searchPrefix(search, 4);
  }, [eventsQuery.data, search]);

  // Deep link support (?eventId=...)
  const deepEventId = searchParams.get('eventId');
  const deepEventQuery = useQuery({
    queryKey: ['portal-event-detail', selectedEvent?.id ?? deepEventId],
    enabled: Boolean(selectedEvent?.id || deepEventId),
    queryFn: () =>
      apiFetch<{ event: EventRecord; myRegistration: EventRegistration | null }>(
        `/api/events/${selectedEvent?.id ?? deepEventId}`,
      ),
  });

  useEffect(() => {
    if (deepEventId && deepEventQuery.data?.event && !selectedEvent) {
      setSelectedEvent(deepEventQuery.data.event);
    }
  }, [deepEventId, deepEventQuery.data, selectedEvent]);

  const activeEvent = deepEventQuery.data?.event ?? selectedEvent;
  const myRegistration = deepEventQuery.data?.myRegistration ?? null;

  useEffect(() => {
    setRegAnswers({});
    setTeamName('');
    setTeamMembers([]);
    setSelectedCertUids([]);
    setFbComment('');
    setGalleryIndex(0);
    setReviewNoteInput('');
    setCancelRegConfirm(false);
    registerMutation.reset();
  }, [activeEvent?.id]);

  const isFacultyCoordForSelected = useMemo(() => {
    if (!activeEvent?.clubId || role !== 'teacher') return false;
    const club = (clubsQuery.data?.clubs ?? []).find((c) => c.id === activeEvent.clubId);
    return club?.facultyCoordinatorUid === myUid;
  }, [activeEvent, role, clubsQuery.data, myUid]);

  const canManageSelected = useMemo(() => {
    if (!activeEvent) return false;
    if (role === 'admin' || isFacultyCoordForSelected) return true;
    return Boolean(
      activeEvent.clubId &&
        (me?.workspaces ?? []).some(
          (w) => w.clubId === activeEvent.clubId && w.permissions.includes('manage_events'),
        ),
    );
  }, [activeEvent, role, isFacultyCoordForSelected, me?.workspaces]);

  const canTakeAttendanceSelected = useMemo(() => {
    if (!activeEvent) return false;
    if (role === 'admin' || isFacultyCoordForSelected) return true;
    return Boolean(
      activeEvent.clubId &&
        (me?.workspaces ?? []).some(
          (w) => w.clubId === activeEvent.clubId && w.permissions.includes('take_attendance'),
        ),
    );
  }, [activeEvent, role, isFacultyCoordForSelected, me?.workspaces]);

  const canViewRosterSelected = useMemo(() => {
    if (!activeEvent) return false;
    if (canManageSelected || canTakeAttendanceSelected) return true;
    return Boolean(
      activeEvent.clubId &&
        (me?.workspaces ?? []).some(
          (w) => w.clubId === activeEvent.clubId && w.permissions.includes('view_reports'),
        ),
    );
  }, [activeEvent, canManageSelected, canTakeAttendanceSelected, me?.workspaces]);

  const regsQuery = useQuery({
    queryKey: ['portal-event-regs', activeEvent?.id],
    enabled: Boolean(activeEvent && canViewRosterSelected && drawerTab === 'registrations'),
    queryFn: () =>
      apiFetch<{ registrations: EventRegistration[] }>(`/api/events/${activeEvent!.id}/registrations`),
  });

  const feedbackQuery = useQuery({
    queryKey: ['portal-event-feedback', activeEvent?.id],
    enabled: Boolean(activeEvent && drawerTab === 'feedback'),
    queryFn: () => apiFetch<{ feedback: FeedbackItem[] }>(`/api/events/${activeEvent!.id}/feedback`),
  });

  const galleryQuery = useQuery({
    queryKey: ['portal-event-gallery', activeEvent?.id],
    enabled: Boolean(activeEvent && drawerTab === 'gallery'),
    queryFn: () => apiFetch<{ photos: GalleryPhoto[] }>(`/api/events/${activeEvent!.id}/gallery`),
  });

  // DoublyLinkedList (src/dsa/DoublyLinkedList.ts) for gallery navigation
  const galleryNav = useMemo(() => {
    const photos = galleryQuery.data?.photos ?? [];
    const dll = new DoublyLinkedList<GalleryPhoto>();
    for (const p of photos) dll.append(p);
    if (photos.length > 0) {
      dll.moveToIndex(Math.min(galleryIndex, photos.length - 1));
    }
    return {
      total: dll.size,
      current: dll.current(),
      hasPrev: dll.hasPrev(),
      hasNext: dll.hasNext(),
    };
  }, [galleryQuery.data?.photos, galleryIndex]);

  const updateQuestionsWithUndo = (next: CustomQuestion[]) => {
    undoStackRef.current.push(
      customQuestions.map((q) => ({ ...q, options: q.options ? [...q.options] : undefined })),
    );
    setUndoDepth(undoStackRef.current.size);
    setCustomQuestions(next);
  };

  const handleUndoQuestionChange = () => {
    const prev = undoStackRef.current.pop();
    if (prev) {
      setCustomQuestions(prev);
      setUndoDepth(undoStackRef.current.size);
      toast.info('Reverted last custom question change');
    }
  };

  const openCreateModal = () => {
    setEditingEvent(null);
    setEvType(role === 'admin' ? 'college' : 'club');
    setEvClubId(manageableClubs[0]?.id ?? '');
    setEvTitle('');
    setEvCategory(EVENT_CATEGORIES[0]);
    setEvDescription('');
    setEvEligibility('All SSP Students');
    setEvInstructions('');
    setEvVisibility('public');
    setEvCapacity(80);
    setEvMode('individual');
    setEvMinTeam(2);
    setEvMaxTeam(4);
    setEvPosterId(null);
    setEvVenueName('SSP Main Auditorium');
    setEvLat(null);
    setEvLng(null);
    setEvRadius(100);
    setCustomQuestions([]);
    undoStackRef.current.clear();
    setUndoDepth(0);
    setFormOpen(true);
  };

  const openEditModal = (ev: EventRecord) => {
    setEditingEvent(ev);
    setEvType(ev.type);
    setEvClubId(ev.clubId ?? '');
    setEvTitle(ev.title);
    setEvCategory(ev.category);
    setEvDescription(ev.description);
    setEvEligibility(ev.eligibility);
    setEvInstructions(ev.instructions ?? '');
    setEvVisibility(ev.visibility);
    setEvCapacity(ev.capacity);
    setEvMode(ev.participationMode);
    setEvMinTeam(ev.minTeamSize);
    setEvMaxTeam(ev.maxTeamSize);
    setEvPosterId(ev.posterMediaId ?? null);
    setEvVenueName(ev.venue.name);
    setEvLat(ev.venue.lat);
    setEvLng(ev.venue.lng);
    setEvRadius(ev.venue.radiusMeters);
    setEvStart(toIstLocalInput(ev.startAt));
    setEvEnd(toIstLocalInput(ev.endAt));
    setEvRegOpen(toIstLocalInput(ev.registrationOpenAt));
    setEvRegClose(toIstLocalInput(ev.registrationCloseAt));
    setCustomQuestions(ev.customQuestions ?? []);
    undoStackRef.current.clear();
    setUndoDepth(0);
    setFormOpen(true);
  };

  const uploadPosterFile = async (file: File) => {
    setUploadingPoster(true);
    try {
      const compressed = await compressImageToWebp(file, 1200);
      const uploaded = await apiFetch<{ mediaId: string; sizeBytes: number }>('/api/media', {
        method: 'POST',
        body: JSON.stringify({
          mimeType: 'image/webp',
          base64Data: compressed.base64Data,
          width: compressed.width,
          height: compressed.height,
          isPublic: evVisibility === 'public',
          purpose: 'event_poster',
        }),
      });
      setEvPosterId(uploaded.mediaId);
      toast.success(`Poster compressed to ${Math.round(uploaded.sizeBytes / 1024)} KB WebP`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Poster upload failed');
    } finally {
      setUploadingPoster(false);
    }
  };

  const saveEventMutation = useMutation({
    mutationFn: async () => {
      if (evLat === null || evLng === null) {
        throw new Error('Select the event venue location on the map or enter coordinates manually.');
      }
      const payload = {
        type: evType,
        clubId: evType === 'club' ? evClubId || null : null,
        title: evTitle,
        description: evDescription,
        category: evCategory,
        posterMediaId: evPosterId,
        venue: { name: evVenueName, lat: evLat, lng: evLng, radiusMeters: evRadius },
        startAt: fromIstLocalInput(evStart),
        endAt: fromIstLocalInput(evEnd),
        registrationOpenAt: fromIstLocalInput(evRegOpen),
        registrationCloseAt: fromIstLocalInput(evRegClose),
        capacity: Number(evCapacity),
        eligibility: evEligibility,
        instructions: evInstructions,
        participationMode: evMode,
        minTeamSize: evMode === 'team' ? Number(evMinTeam) : 1,
        maxTeamSize: evMode === 'team' ? Number(evMaxTeam) : 1,
        customQuestions,
        visibility: evVisibility,
      };
      if (editingEvent) {
        return apiFetch<{ event: EventRecord }>(`/api/events/${editingEvent.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<{ event: EventRecord }>('/api/events', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (data) => {
      toast.success(editingEvent ? 'Event updated' : 'Event draft created');
      setFormOpen(false);
      setSelectedEvent(data.event);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-events'] }),
        queryClient.invalidateQueries({ queryKey: ['portal-event-detail', data.event.id] }),
      ]);
    },
    onError: (err) => toast.error(err.message),
  });

  const transitionMutation = useMutation({
    mutationFn: (params: {
      eventId: string;
      action:
        | 'submit'
        | 'faculty_approve'
        | 'admin_approve'
        | 'request_changes'
        | 'reject'
        | 'mark_ongoing'
        | 'mark_completed'
        | 'cancel';
      note?: string;
    }) =>
      apiFetch<{ event: EventRecord }>(`/api/events/${params.eventId}/transition`, {
        method: 'POST',
        body: JSON.stringify({ action: params.action, note: params.note ?? '' }),
      }),
    onSuccess: (data) => {
      toast.success(`Event status: ${data.event.status.replace(/_/g, ' ')}`);
      setSelectedEvent(data.event);
      setCancelConfirmEvent(null);
      setReviewNoteInput('');
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-events'] }),
        queryClient.invalidateQueries({ queryKey: ['portal-event-detail', data.event.id] }),
        queryClient.invalidateQueries({ queryKey: ['portal-pending-approvals'] }),
      ]);
    },
    onError: (err) => toast.error(err.message),
  });

  const registerMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ registration: EventRegistration }>(`/api/events/${activeEvent!.id}/register`, {
        method: 'POST',
        body: JSON.stringify({
          answers: regAnswers,
          teamName: activeEvent?.participationMode === 'team' ? teamName : null,
          teamMembers: activeEvent?.participationMode === 'team' ? teamMembers : [],
        }),
      }),
    onSuccess: (data) => {
      toast.success(
        data.registration.status === 'registered'
          ? `Registered! Confirmation ID: ${data.registration.confirmationId}`
          : `Added to waitlist (#${data.registration.waitlistPosition})`,
      );
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-event-detail', activeEvent!.id] }),
        queryClient.invalidateQueries({ queryKey: ['portal-events'] }),
        queryClient.invalidateQueries({ queryKey: ['portal-dashboard-events'] }),
        queryClient.invalidateQueries({ queryKey: ['portal-event-regs', activeEvent!.id] }),
        queryClient.invalidateQueries({ queryKey: ['portal-my-registrations'] }),
      ]);
    },
    onError: (err) => toast.error(err.message),
  });

  const cancelRegMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ cancelled: boolean; promotedUid: string | null }>(
        `/api/events/${activeEvent!.id}/cancel-registration`,
        { method: 'POST' },
      ),
    onSuccess: (data) => {
      toast.success(
        data.promotedUid
          ? 'Registration cancelled. Next waitlisted student was promoted automatically.'
          : 'Registration cancelled.',
      );
      setCancelRegConfirm(false);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-event-detail', activeEvent!.id] }),
        queryClient.invalidateQueries({ queryKey: ['portal-events'] }),
        queryClient.invalidateQueries({ queryKey: ['portal-dashboard-events'] }),
        queryClient.invalidateQueries({ queryKey: ['portal-event-regs', activeEvent!.id] }),
        queryClient.invalidateQueries({ queryKey: ['portal-my-registrations'] }),
      ]);
    },
    onError: (err) => toast.error(err.message),
  });

  const submitCertificatesMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ created: Array<{ id: string }>; skipped: Array<{ uid: string; reason: string }> }>(
        '/api/certificates/submit',
        {
          method: 'POST',
          body: JSON.stringify({
            eventId: activeEvent!.id,
            entries: selectedCertUids.map((uid) => ({
              uid,
              type: certType,
              customTitle: certType === 'custom' ? certCustomTitle : null,
            })),
          }),
        },
      ),
    onSuccess: (data) => {
      toast.success(
        `Submitted ${data.created.length} certificate(s) for verification${
          data.skipped.length ? ` (${data.skipped.length} skipped)` : ''
        }`,
      );
      setSelectedCertUids([]);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-event-detail', activeEvent!.id] }),
        queryClient.invalidateQueries({ queryKey: ['portal-certificates'] }),
      ]);
    },
    onError: (err) => toast.error(err.message),
  });

  const feedbackMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/events/${activeEvent!.id}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ rating: fbRating, comment: fbComment }),
      }),
    onSuccess: () => {
      toast.success('Feedback submitted');
      setFbComment('');
      void queryClient.invalidateQueries({ queryKey: ['portal-event-feedback', activeEvent!.id] });
    },
    onError: (err) => toast.error(err.message),
  });

  const uploadGalleryPhoto = async (file: File) => {
    if (!activeEvent) return;
    setUploadingGallery(true);
    try {
      const compressed = await compressImageToWebp(file, 1280);
      const uploaded = await apiFetch<{ mediaId: string }>('/api/media', {
        method: 'POST',
        body: JSON.stringify({
          mimeType: 'image/webp',
          base64Data: compressed.base64Data,
          width: compressed.width,
          height: compressed.height,
          isPublic: activeEvent.visibility === 'public',
          purpose: 'gallery_photo',
        }),
      });
      await apiFetch(`/api/events/${activeEvent.id}/gallery`, {
        method: 'POST',
        body: JSON.stringify({ mediaId: uploaded.mediaId, caption: galleryCaption }),
      });
      toast.success('Photo added to event gallery');
      setGalleryCaption('');
      void queryClient.invalidateQueries({ queryKey: ['portal-event-gallery', activeEvent.id] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gallery upload failed');
    } finally {
      setUploadingGallery(false);
    }
  };

  const deleteGalleryPhotoMutation = useMutation({
    mutationFn: (photoId: string) =>
      apiFetch(`/api/events/${activeEvent!.id}/gallery/${photoId}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Photo removed');
      setGalleryIndex(0);
      void queryClient.invalidateQueries({ queryKey: ['portal-event-gallery', activeEvent!.id] });
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <PortalLayout
      title="Campus & Club Events"
      subtitle="Proposals, approvals, team registration, waitlist promotion, and post-event media."
      actions={
        canCreateAnyEvent ? (
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="w-4 h-4 shrink-0" />
            Propose / Create Event
          </Button>
        ) : undefined
      }
    >
      {/* Filters */}
      <Panel glass className="p-4 sm:p-5 ssp-fade-up">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-3.5 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search events or clubs..."
              className="pl-10"
              aria-label="Search events or clubs"
            />
            {trieSuggestions.length > 0 && (
              <div className="ssp-popover-enter absolute z-20 left-0 right-0 mt-1.5 bg-white border border-[#E6E3EE] rounded-xl shadow-[0_12px_32px_rgba(24,24,27,0.12)] divide-y divide-[#F0EEF6] overflow-hidden">
                {trieSuggestions.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      setSelectedEvent(ev);
                      setSearch(ev.title);
                    }}
                    className="w-full min-h-[44px] text-left px-3.5 py-2.5 text-sm hover:bg-[#FAF8FC] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <span className="font-medium text-[#18181B] truncate">{ev.title}</span>
                    <StatusText status={ev.status} />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="lg:col-span-4">
            <SelectInput
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter events by status"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="pending_faculty">Pending Faculty</option>
              <option value="pending_admin">Pending Admin</option>
              <option value="changes_requested">Changes Requested</option>
              <option value="published">Published</option>
              <option value="ongoing">Ongoing</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
              <option value="rejected">Rejected</option>
            </SelectInput>
          </div>
          <div className="lg:col-span-3">
            <SelectInput
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter events by type"
            >
              <option value="all">All Event Types</option>
              <option value="club">Club Event</option>
              <option value="college">College Event</option>
            </SelectInput>
          </div>
        </div>
      </Panel>

      {/* Events List */}
      {eventsQuery.isLoading ? (
        <LoadingRows count={4} />
      ) : eventsQuery.isError ? (
        <ErrorBanner message={eventsQuery.error.message} onRetry={() => void eventsQuery.refetch()} />
      ) : eventsQuery.data && eventsQuery.data.events.length > 0 ? (
        <>
          <div className="grid md:grid-cols-2 gap-5 ssp-fade-up">
            {eventsQuery.data.events.map((ev) => {
              const fillPct = Math.min(
                100,
                Math.round((ev.registeredCount / Math.max(1, ev.capacity)) * 100),
              );
              return (
                <div
                  key={ev.id}
                  className={`group rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-200 ${getEventCardSurfaceClass(ev.status)}`}
                >
                  <div>
                    <EventCoverBanner
                      posterMediaId={ev.posterMediaId}
                      category={ev.category}
                      title={ev.title}
                      status={ev.status}
                      startAt={ev.startAt}
                      heightClass="h-44"
                    />

                    <div className="p-5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#4F46E5] tracking-wide">
                          {ev.type === 'college' ? 'College Event' : ev.clubName ?? 'Club Event'}
                        </span>
                        <StatusText status={ev.status} />
                      </div>
                      <h2 className="text-base sm:text-lg font-bold text-[#241F5D] group-hover:text-[#4F46E5] transition-colors leading-snug">
                        {ev.title}
                      </h2>
                      <p className="text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                        {ev.description}
                      </p>
                      <div className="text-xs text-[#71717A] space-y-1.5 tabular-nums pt-1">
                        <p className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#4F46E5] shrink-0" />
                          <span>{formatISTDateTime(ev.startAt)}</span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#6D28D9] shrink-0" />
                          <span className="truncate">{ev.venue.name}</span>
                        </p>
                        <div className="space-y-1.5 pt-1">
                          <p className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                              <span>
                                {ev.registeredCount}/{ev.capacity} registered
                                {ev.waitlistCount > 0 ? ` · ${ev.waitlistCount} waitlisted` : ''}
                              </span>
                            </span>
                            <span className="capitalize font-medium text-[#241F5D]">
                              {ev.participationMode}
                            </span>
                          </p>
                          <div className="h-1.5 w-full rounded-full bg-[#F1EFF6] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] transition-all duration-300"
                              style={{ width: `${fillPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-[#FAF8F5]/75 border-t border-[#F0EEF6]">
                    <span className="text-[11px] font-medium text-[#71717A] truncate">
                      {ev.eligibility}
                    </span>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        setSelectedEvent(ev);
                        setDrawerTab(role === 'student' ? 'register' : 'registrations');
                        setSearchParams({ eventId: ev.id });
                      }}
                    >
                      Open Event Workspace
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <PaginationBar
            page={eventsQuery.data.page}
            pageSize={eventsQuery.data.pageSize}
            total={eventsQuery.data.total}
            onPageChange={setPage}
          />
        </>
      ) : (
        <EmptyState
          icon={<Calendar className="w-5 h-5" />}
          title="No events found"
          description="Published events and proposals you have access to will appear here."
        />
      )}

      {/* Event Details / Workflow / Registration Modal */}
      <Modal
        open={Boolean(activeEvent)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedEvent(null);
            setSearchParams({});
          }
        }}
        title={activeEvent?.title ?? 'Event'}
        description={
          activeEvent
            ? `${activeEvent.type === 'college' ? 'College Event' : activeEvent.clubName} · ${formatISTDateTime(activeEvent.startAt)}`
            : ''
        }
        maxWidth="max-w-4xl"
      >
        {activeEvent && (
          <div className="space-y-5">
            {/* Status & Workflow Bar */}
            <div className="rounded-xl border border-[#E7E5EC] bg-[#FAF8F5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs">
                  <StatusText status={activeEvent.status} />
                  <span className="text-[#71717A]">·</span>
                  <span className="text-[#27272A]">
                    Venue: <strong className="font-semibold">{activeEvent.venue.name}</strong>
                  </span>
                  <span className="text-[#71717A]">·</span>
                  <span className="tabular-nums text-[#27272A]">
                    {activeEvent.registeredCount}/{activeEvent.capacity} seats
                  </span>
                </div>

                {canManageSelected &&
                  !['completed', 'cancelled', 'rejected'].includes(activeEvent.status) && (
                    <Button size="sm" variant="outline" onClick={() => openEditModal(activeEvent)}>
                      Edit Details
                    </Button>
                  )}
              </div>

              {activeEvent.reviewNote && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                  Reviewer Note: {activeEvent.reviewNote}
                </p>
              )}

              {/* Server-Enforced Transition Controls */}
              {(canManageSelected ||
                canTakeAttendanceSelected ||
                isFacultyCoordForSelected ||
                role === 'admin') && (
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E7E5EC]">
                  {canManageSelected &&
                    (activeEvent.status === 'draft' ||
                      activeEvent.status === 'changes_requested') && (
                      <Button
                        size="sm"
                        disabled={transitionMutation.isPending}
                        onClick={() =>
                          transitionMutation.mutate({ eventId: activeEvent.id, action: 'submit' })
                        }
                      >
                        {activeEvent.type === 'college' ? 'Publish Event' : 'Submit for Faculty Review'}
                      </Button>
                    )}

                  {isFacultyCoordForSelected &&
                    activeEvent.type === 'club' &&
                    activeEvent.status === 'pending_faculty' &&
                    activeEvent.createdBy !== myUid && (
                      <Button
                        size="sm"
                        disabled={transitionMutation.isPending}
                        onClick={() =>
                          transitionMutation.mutate({
                            eventId: activeEvent.id,
                            action: 'faculty_approve',
                            note: reviewNoteInput,
                          })
                        }
                      >
                        Faculty Approve
                      </Button>
                    )}

                  {role === 'admin' &&
                    activeEvent.status === 'pending_admin' &&
                    (activeEvent.createdBy !== myUid || activeEvent.type === 'club') && (
                      <Button
                        size="sm"
                        disabled={transitionMutation.isPending}
                        onClick={() =>
                          transitionMutation.mutate({
                            eventId: activeEvent.id,
                            action: 'admin_approve',
                            note: reviewNoteInput,
                          })
                        }
                      >
                        Admin Approve &amp; Publish
                      </Button>
                    )}

                  {((isFacultyCoordForSelected &&
                    activeEvent.type === 'club' &&
                    activeEvent.status === 'pending_faculty' &&
                    activeEvent.createdBy !== myUid) ||
                    (role === 'admin' &&
                      ((activeEvent.status === 'pending_faculty' &&
                        activeEvent.createdBy !== myUid) ||
                        (activeEvent.status === 'pending_admin' &&
                          (activeEvent.createdBy !== myUid ||
                            activeEvent.type === 'club'))))) && (
                      <>
                        <Input
                          value={reviewNoteInput}
                          onChange={(e) => setReviewNoteInput(e.target.value)}
                          placeholder="Optional review note..."
                          className="w-full sm:max-w-xs"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={transitionMutation.isPending}
                          onClick={() =>
                            transitionMutation.mutate({
                              eventId: activeEvent.id,
                              action: 'request_changes',
                              note: reviewNoteInput,
                            })
                          }
                        >
                          Request Changes
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={transitionMutation.isPending}
                          onClick={() =>
                            transitionMutation.mutate({
                              eventId: activeEvent.id,
                              action: 'reject',
                              note: reviewNoteInput,
                            })
                          }
                        >
                          Reject
                        </Button>
                      </>
                    )}

                  {['pending_faculty', 'pending_admin'].includes(activeEvent.status) &&
                    activeEvent.createdBy === myUid &&
                    !(
                      role === 'admin' &&
                      activeEvent.type === 'club' &&
                      activeEvent.status === 'pending_admin'
                    ) && (
                      <span className="text-xs text-[#71717A] italic">
                        You proposed this event; another authorized reviewer must approve it.
                      </span>
                    )}

                  {canTakeAttendanceSelected && activeEvent.status === 'ongoing' && (
                    <Button
                      size="sm"
                      onClick={() =>
                        navigate(
                          `/portal/attendance?take=EVENT&targetId=${encodeURIComponent(activeEvent.id)}`,
                        )
                      }
                    >
                      <QrCode className="w-4 h-4 shrink-0" />
                      Take Attendance
                    </Button>
                  )}

                  {canManageSelected && activeEvent.status === 'published' && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={transitionMutation.isPending}
                      onClick={() =>
                        transitionMutation.mutate({ eventId: activeEvent.id, action: 'mark_ongoing' })
                      }
                    >
                      Mark Ongoing
                    </Button>
                  )}

                  {canManageSelected &&
                    (activeEvent.status === 'published' || activeEvent.status === 'ongoing') && (
                      <Button
                        size="sm"
                        disabled={transitionMutation.isPending}
                        onClick={() =>
                          transitionMutation.mutate({
                            eventId: activeEvent.id,
                            action: 'mark_completed',
                          })
                        }
                      >
                        Mark Completed
                      </Button>
                    )}

                  {canManageSelected &&
                    !['completed', 'cancelled', 'rejected'].includes(activeEvent.status) && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setCancelConfirmEvent(activeEvent)}
                      >
                        Cancel Event
                      </Button>
                    )}
                </div>
              )}
            </div>

            {/* Inner Workspace Tabs */}
            <div className="flex flex-wrap gap-1 p-1 bg-[#F1EFF6] border border-[#E7E5EC] rounded-2xl w-full sm:w-fit">
              <button
                type="button"
                onClick={() => setDrawerTab('register')}
                className={`min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl cursor-pointer inline-flex items-center transition-all ${
                  drawerTab === 'register'
                    ? 'bg-white text-[#241F5D] shadow-xs font-semibold'
                    : 'text-[#52525B] hover:text-[#241F5D]'
                }`}
              >
                Overview &amp; Registration
              </button>
              {canViewRosterSelected && (
                <button
                  type="button"
                  onClick={() => setDrawerTab('registrations')}
                  className={`min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl cursor-pointer inline-flex items-center gap-1.5 transition-all ${
                    drawerTab === 'registrations'
                      ? 'bg-white text-[#241F5D] shadow-xs font-semibold'
                      : 'text-[#52525B] hover:text-[#241F5D]'
                  }`}
                >
                  <Users className="w-4 h-4 shrink-0" />
                  Roster &amp; Certificates
                </button>
              )}
              <button
                type="button"
                onClick={() => setDrawerTab('feedback')}
                className={`min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl cursor-pointer inline-flex items-center gap-1.5 transition-all ${
                  drawerTab === 'feedback'
                    ? 'bg-white text-[#241F5D] shadow-xs font-semibold'
                    : 'text-[#52525B] hover:text-[#241F5D]'
                }`}
              >
                <Star className="w-4 h-4 shrink-0" />
                Feedback
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('gallery')}
                className={`min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl cursor-pointer inline-flex items-center gap-1.5 transition-all ${
                  drawerTab === 'gallery'
                    ? 'bg-white text-[#241F5D] shadow-xs font-semibold'
                    : 'text-[#52525B] hover:text-[#241F5D]'
                }`}
              >
                <Camera className="w-4 h-4 shrink-0" />
                Gallery (Max 10)
              </button>
            </div>

            {/* Tab 1: Overview & Student Registration */}
            {drawerTab === 'register' && (
              <div className="space-y-5">
                {activeEvent.posterMediaId && (
                  <MediaImage
                    mediaId={activeEvent.posterMediaId}
                    alt={`${activeEvent.title} poster`}
                    className="w-full max-h-60 object-cover rounded-xl border border-[#E7E5EC]"
                  />
                )}
                <p className="text-sm text-[#52525B] whitespace-pre-line leading-relaxed">
                  {activeEvent.description}
                </p>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 text-xs border-y border-[#F1EFF6] py-3.5">
                  <div>
                    <span className="text-[#71717A]">Registration Window</span>
                    <p className="font-medium text-[#18181B] tabular-nums mt-0.5">
                      {formatISTDateTime(activeEvent.registrationOpenAt)} to{' '}
                      {formatISTDateTime(activeEvent.registrationCloseAt)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#71717A]">Eligibility</span>
                    <p className="font-medium text-[#18181B] mt-0.5">{activeEvent.eligibility}</p>
                  </div>
                  <div>
                    <span className="text-[#71717A]">Format</span>
                    <p className="font-medium text-[#18181B] capitalize mt-0.5">
                      {activeEvent.participationMode}
                      {activeEvent.participationMode === 'team'
                        ? ` (${activeEvent.minTeamSize}–${activeEvent.maxTeamSize} members)`
                        : ''}
                    </p>
                  </div>
                </div>

                <div>
                  <FieldLabel>Event Venue ({activeEvent.venue.name})</FieldLabel>
                  <VenueMap
                    lat={activeEvent.venue.lat}
                    lng={activeEvent.venue.lng}
                    venueLabel={activeEvent.venue.name}
                    interactive={false}
                    showUserLocation={false}
                    showGeofence={false}
                    autoLocateOnMount={false}
                    heightClass="h-44"
                  />
                </div>

                {role === 'student' && (
                  <div className="rounded-2xl border border-[#E7E5EC] p-5 space-y-4 bg-white">
                    <h3 className="text-sm font-bold text-[#241F5D]">Event Registration</h3>
                    {deepEventQuery.isError ? (
                      <ErrorBanner
                        message={deepEventQuery.error.message}
                        onRetry={() => void deepEventQuery.refetch()}
                      />
                    ) : myRegistration && myRegistration.status !== 'cancelled' ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <div>
                            <p className="font-semibold text-[#241F5D]">
                              Confirmation ID:{' '}
                              <span className="font-mono">{myRegistration.confirmationId}</span>
                            </p>
                            {myRegistration.waitlistPosition && (
                              <p className="text-xs text-amber-700 mt-0.5">
                                Waitlist position #{myRegistration.waitlistPosition} (FIFO automatic promotion enabled)
                              </p>
                            )}
                          </div>
                          <StatusText status={myRegistration.status} />
                        </div>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => setCancelRegConfirm(true)}
                        >
                          Cancel My Registration
                        </Button>
                      </div>
                    ) : activeEvent.status === 'published' ? (
                      (() => {
                        const nowIso = new Date().toISOString();
                        if (nowIso < activeEvent.registrationOpenAt) {
                          return (
                            <p className="text-xs text-[#71717A]">
                              Registration opens on{' '}
                              <span className="font-medium text-[#18181B]">
                                {formatISTDateTime(activeEvent.registrationOpenAt)}
                              </span>
                              .
                            </p>
                          );
                        }
                        if (nowIso > activeEvent.registrationCloseAt) {
                          return (
                            <p className="text-xs text-[#71717A]">
                              Registration closed on{' '}
                              <span className="font-medium text-[#18181B]">
                                {formatISTDateTime(activeEvent.registrationCloseAt)}
                              </span>
                              .
                            </p>
                          );
                        }
                        return (
                          <div className="space-y-4">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs bg-[#FAF8F5] p-3.5 rounded-xl border border-[#E7E5EC]">
                              <div>
                                <span className="text-[#71717A]">Student Name (Prefilled)</span>
                                <p className="font-semibold text-[#18181B] mt-0.5">{me?.profile.name}</p>
                              </div>
                              <div>
                                <span className="text-[#71717A]">Student ID &amp; Dept</span>
                                <p className="font-semibold text-[#18181B] font-mono break-all mt-0.5">
                                  {me?.profile.studentId || '—'} · {me?.profile.department || 'SSP'}
                                </p>
                              </div>
                            </div>

                            {activeEvent.participationMode === 'team' && (
                              <div className="space-y-3 border border-[#E7E5EC] rounded-xl p-3.5 bg-[#FAF8F5]/60">
                                <div>
                                  <FieldLabel required>Team Name</FieldLabel>
                                  <Input
                                    value={teamName}
                                    onChange={(e) => setTeamName(e.target.value)}
                                    placeholder="Binary Falcons"
                                  />
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-xs font-medium text-[#27272A]">
                                    Additional Team Members (Leader + {teamMembers.length} ={' '}
                                    {1 + teamMembers.length}; allowed {activeEvent.minTeamSize}–
                                    {activeEvent.maxTeamSize})
                                  </span>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={1 + teamMembers.length >= activeEvent.maxTeamSize}
                                    onClick={() =>
                                      setTeamMembers([
                                        ...teamMembers,
                                        { name: '', studentId: '', email: '' },
                                      ])
                                    }
                                  >
                                    <Plus className="w-4 h-4 shrink-0" />
                                    Add Member
                                  </Button>
                                </div>
                                {teamMembers.map((tm, idx) => (
                                  <div key={idx} className="grid grid-cols-1 lg:grid-cols-3 gap-2">
                                    <Input
                                      placeholder="Member full name"
                                      value={tm.name}
                                      onChange={(e) => {
                                        const copy = [...teamMembers];
                                        copy[idx].name = e.target.value;
                                        setTeamMembers(copy);
                                      }}
                                    />
                                    <Input
                                      placeholder="Student ID"
                                      value={tm.studentId}
                                      onChange={(e) => {
                                        const copy = [...teamMembers];
                                        copy[idx].studentId = e.target.value;
                                        setTeamMembers(copy);
                                      }}
                                    />
                                    <div className="flex gap-1.5">
                                      <Input
                                        placeholder="Email"
                                        value={tm.email}
                                        onChange={(e) => {
                                          const copy = [...teamMembers];
                                          copy[idx].email = e.target.value;
                                          setTeamMembers(copy);
                                        }}
                                      />
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        aria-label="Remove team member"
                                        title="Remove team member"
                                        onClick={() =>
                                          setTeamMembers(teamMembers.filter((_, i) => i !== idx))
                                        }
                                      >
                                        <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />
                                      </Button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {activeEvent.customQuestions.map((q) => (
                              <div key={q.id}>
                                <FieldLabel required={q.required}>{q.label}</FieldLabel>
                                {q.type === 'select' && q.options && q.options.length > 0 ? (
                                  <SelectInput
                                    value={regAnswers[q.id] ?? ''}
                                    onChange={(e) =>
                                      setRegAnswers({ ...regAnswers, [q.id]: e.target.value })
                                    }
                                  >
                                    <option value="">Select an option...</option>
                                    {q.options.map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </SelectInput>
                                ) : (
                                  <Input
                                    value={regAnswers[q.id] ?? ''}
                                    onChange={(e) =>
                                      setRegAnswers({ ...regAnswers, [q.id]: e.target.value })
                                    }
                                  />
                                )}
                              </div>
                            ))}

                            {registerMutation.isError && (
                              <ErrorBanner message={registerMutation.error.message} />
                            )}

                            <Button
                              disabled={registerMutation.isPending}
                              onClick={() => registerMutation.mutate()}
                            >
                              {registerMutation.isPending
                                ? 'Submitting...'
                                : activeEvent.registeredCount >= activeEvent.capacity
                                  ? 'Join Waitlist'
                                  : 'Confirm Registration'}
                            </Button>
                          </div>
                        );
                      })()
                    ) : (
                      <p className="text-xs text-[#71717A]">
                        Registration is unavailable while event status is{' '}
                        <span className="font-medium capitalize text-[#18181B]">
                          {activeEvent.status.replace(/_/g, ' ')}
                        </span>
                        .
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Registrations & Participation Submission (Organizer/Coordinator/Admin) */}
            {drawerTab === 'registrations' && canViewRosterSelected && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#52525B] tabular-nums">
                    Registered: <strong className="text-[#18181B]">{activeEvent.registeredCount}</strong> · Waitlisted:{' '}
                    <strong className="text-[#18181B]">{activeEvent.waitlistCount}</strong>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!regsQuery.data?.registrations.length}
                    onClick={() =>
                      downloadCsv(
                        `${activeEvent.title.replace(/\s+/g, '_')}_registrations.csv`,
                        ['Confirmation ID', 'Name', 'Student ID', 'Email', 'Department', 'Status', 'Team'],
                        (regsQuery.data?.registrations ?? []).map((r) => [
                          r.confirmationId,
                          r.student?.name ?? r.uid,
                          r.student?.studentId ?? '',
                          r.student?.email ?? '',
                          r.student?.department ?? '',
                          r.status,
                          r.teamName ?? '',
                        ]),
                      )
                    }
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    Export CSV
                  </Button>
                </div>

                {regsQuery.isLoading ? (
                  <LoadingRows count={3} />
                ) : regsQuery.isError ? (
                  <ErrorBanner
                    message={regsQuery.error.message}
                    onRetry={() => void regsQuery.refetch()}
                  />
                ) : regsQuery.data && regsQuery.data.registrations.length > 0 ? (
                  <>
                    <div className="hidden md:block overflow-x-auto border border-[#E7E5EC] rounded-xl">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#FAF8F5] border-b border-[#E7E5EC] uppercase tracking-wider text-[#71717A]">
                          <tr>
                            <th className="py-2.5 px-3 font-semibold">Select</th>
                            <th className="py-2.5 px-3 font-semibold">Student</th>
                            <th className="py-2.5 px-3 font-semibold">Student ID</th>
                            <th className="py-2.5 px-3 font-semibold">Confirmation</th>
                            <th className="py-2.5 px-3 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1EFF6] bg-white">
                          {regsQuery.data.registrations.map((r) => (
                            <tr key={r.id} className="hover:bg-[#FAF8FC] transition-colors">
                              <td className="py-2.5 px-3">
                                <input
                                  type="checkbox"
                                  className="w-4 h-4 rounded border-[#E2DFEB] text-[#4F46E5]"
                                  disabled={r.status !== 'registered'}
                                  checked={selectedCertUids.includes(r.uid)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedCertUids([...selectedCertUids, r.uid]);
                                    } else {
                                      setSelectedCertUids(selectedCertUids.filter((u) => u !== r.uid));
                                    }
                                  }}
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <p className="font-semibold text-[#18181B]">{r.student?.name ?? r.uid}</p>
                                {r.teamName && (
                                  <p className="text-[11px] text-[#71717A]">Team: {r.teamName}</p>
                                )}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[#27272A]">
                                {r.student?.studentId || '—'}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[#27272A]">{r.confirmationId}</td>
                              <td className="py-2.5 px-3">
                                <StatusText status={r.status} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="md:hidden divide-y divide-[#F1EFF6] border border-[#E7E5EC] rounded-xl bg-white">
                      {regsQuery.data.registrations.map((r) => (
                        <div key={r.id} className="p-3 text-xs space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <label className="min-h-[44px] inline-flex items-start gap-2.5 cursor-pointer min-w-0">
                              <input
                                type="checkbox"
                                className="mt-0.5 w-4 h-4 shrink-0 rounded border-[#E2DFEB] text-[#4F46E5]"
                                disabled={r.status !== 'registered'}
                                checked={selectedCertUids.includes(r.uid)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedCertUids([...selectedCertUids, r.uid]);
                                  } else {
                                    setSelectedCertUids(selectedCertUids.filter((u) => u !== r.uid));
                                  }
                                }}
                              />
                              <span className="min-w-0">
                                <span className="font-semibold text-[#18181B] block break-words">
                                  {r.student?.name ?? r.uid}
                                </span>
                                <span className="font-mono text-[#71717A] break-all">
                                  {r.student?.studentId || '—'} · {r.confirmationId}
                                </span>
                              </span>
                            </label>
                            <StatusText status={r.status} />
                          </div>
                          {r.teamName && <p className="text-[#71717A]">Team: {r.teamName}</p>}
                        </div>
                      ))}
                    </div>

                    <div className="rounded-xl border border-[#E7E5EC] bg-[#FAF8F5] p-4 space-y-3">
                      <div className="flex items-center gap-2">
                        <Award className="w-4 h-4 text-[#4F46E5] shrink-0" />
                        <h4 className="text-xs font-bold text-[#241F5D]">
                          Submit Verified Participation for Certificates
                        </h4>
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                        <SelectInput
                          value={certType}
                          onChange={(e) => setCertType(e.target.value as CertificateType)}
                        >
                          <option value="participation">Participation</option>
                          <option value="volunteer">Volunteer</option>
                          <option value="winner">Winner</option>
                          <option value="runner-up">Runner-Up</option>
                          <option value="achievement">Achievement</option>
                          <option value="custom">Custom</option>
                        </SelectInput>
                        {certType === 'custom' && (
                          <Input
                            value={certCustomTitle}
                            onChange={(e) => setCertCustomTitle(e.target.value)}
                            placeholder="Custom Award Title"
                          />
                        )}
                        <Button
                          size="sm"
                          disabled={
                            selectedCertUids.length === 0 || submitCertificatesMutation.isPending
                          }
                          onClick={() => submitCertificatesMutation.mutate()}
                        >
                          {submitCertificatesMutation.isPending
                            ? 'Submitting...'
                            : `Submit (${selectedCertUids.length}) for Verification`}
                        </Button>
                      </div>
                    </div>
                  </>
                ) : (
                  <EmptyState
                    icon={<Users className="w-5 h-5" />}
                    title="No registrations yet"
                    description="Students who register or join the waitlist will appear here."
                  />
                )}
              </div>
            )}

            {/* Tab 3: Feedback */}
            {drawerTab === 'feedback' && (
              <div className="space-y-4">
                {activeEvent.status === 'completed' && role === 'student' && (
                  <div className="rounded-xl border border-[#E7E5EC] p-4 space-y-3 bg-[#FAF8F5]">
                    <h4 className="text-xs font-bold text-[#241F5D]">
                      Submit Post-Event Rating (Verified Attendees Only)
                    </h4>
                    <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
                      <SelectInput
                        value={String(fbRating)}
                        onChange={(e) => setFbRating(Number(e.target.value))}
                      >
                        <option value="5">5 Stars — Excellent</option>
                        <option value="4">4 Stars — Very Good</option>
                        <option value="3">3 Stars — Good</option>
                        <option value="2">2 Stars — Fair</option>
                        <option value="1">1 Star — Needs Improvement</option>
                      </SelectInput>
                      <div className="lg:col-span-3 flex flex-col sm:flex-row gap-2">
                        <Input
                          value={fbComment}
                          onChange={(e) => setFbComment(e.target.value)}
                          placeholder="Share your experience..."
                        />
                        <Button
                          size="sm"
                          disabled={feedbackMutation.isPending || fbComment.trim().length < 3}
                          onClick={() => feedbackMutation.mutate()}
                        >
                          Post
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
                {feedbackQuery.isLoading ? (
                  <LoadingRows count={2} />
                ) : feedbackQuery.data && feedbackQuery.data.feedback.length > 0 ? (
                  <div className="divide-y divide-[#F1EFF6] border border-[#E7E5EC] rounded-xl bg-white">
                    {feedbackQuery.data.feedback.map((fb) => (
                      <div key={fb.id} className="p-4 space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-semibold text-[#241F5D]">{fb.authorName}</span>
                          <span className="font-semibold text-[#B45309] shrink-0 tabular-nums">
                            {fb.rating} / 5
                          </span>
                        </div>
                        <p className="text-xs text-[#52525B] leading-relaxed">{fb.comment}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={<Star className="w-5 h-5" />}
                    title="No attendee feedback yet"
                    description="Feedback opens after an event is marked completed for checked-in attendees."
                  />
                )}
              </div>
            )}

            {/* Tab 4: Event Photo Gallery (Doubly Linked List + WebP <150KB max 10) */}
            {drawerTab === 'gallery' && (
              <div className="space-y-4">
                {canManageSelected && (
                  <div className="rounded-xl border border-[#E7E5EC] bg-[#FAF8F5] p-4 space-y-3">
                    <h4 className="text-xs font-bold text-[#241F5D]">
                      Upload Gallery Photo ({galleryNav.total}/10 used, auto-compressed WebP &lt;150 KB)
                    </h4>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <Input
                        value={galleryCaption}
                        onChange={(e) => setGalleryCaption(e.target.value)}
                        placeholder="Photo caption (optional)"
                      />
                      <Input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploadingGallery || galleryNav.total >= 10}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void uploadGalleryPhoto(f);
                        }}
                      />
                    </div>
                  </div>
                )}

                {galleryQuery.isLoading ? (
                  <LoadingRows count={2} />
                ) : galleryNav.total > 0 && galleryNav.current ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#52525B] tabular-nums">
                        Photo {galleryIndex + 1} of {galleryNav.total}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!galleryNav.hasPrev}
                          onClick={() => setGalleryIndex((i) => Math.max(0, i - 1))}
                        >
                          <ChevronLeft className="w-4 h-4 shrink-0" />
                          Previous
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!galleryNav.hasNext}
                          onClick={() =>
                            setGalleryIndex((i) => Math.min(galleryNav.total - 1, i + 1))
                          }
                        >
                          Next
                          <ChevronRight className="w-4 h-4 shrink-0" />
                        </Button>
                        {role === 'admin' && (
                          <Button
                            size="sm"
                            variant="danger"
                            aria-label="Delete gallery photo"
                            title="Delete gallery photo"
                            onClick={() =>
                              deleteGalleryPhotoMutation.mutate(galleryNav.current!.id)
                            }
                          >
                            <Trash2 className="w-4 h-4 shrink-0" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#E7E5EC] overflow-hidden bg-[#FAF8F5]">
                      <MediaImage
                        mediaId={galleryNav.current.mediaId}
                        alt={galleryNav.current.caption || 'Event gallery'}
                        className="w-full max-h-80 object-contain mx-auto"
                      />
                      {galleryNav.current.caption && (
                        <p className="px-4 py-2.5 text-xs text-[#52525B] bg-white border-t border-[#E7E5EC]">
                          {galleryNav.current.caption}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <EmptyState
                    icon={<Camera className="w-5 h-5" />}
                    title="No gallery photos yet"
                    description="Organizers can upload up to 10 compressed WebP photos per event."
                  />
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Create / Edit Event Modal */}
      <Modal
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editingEvent ? 'Edit Event' : 'Propose / Create Event'}
        description="Dates are interpreted in IST (Asia/Kolkata). Custom questions support Stack Undo."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel required>Event Type</FieldLabel>
              <SelectInput
                value={evType}
                disabled={Boolean(editingEvent) || role !== 'admin'}
                onChange={(e) => setEvType(e.target.value as 'club' | 'college')}
              >
                {role === 'admin' && <option value="college">College Event (Admin)</option>}
                <option value="club">Club Event</option>
              </SelectInput>
            </div>
            {evType === 'club' && (
              <div>
                <FieldLabel required>Host Club</FieldLabel>
                <SelectInput
                  value={evClubId}
                  disabled={Boolean(editingEvent)}
                  onChange={(e) => setEvClubId(e.target.value)}
                >
                  <option value="">Select club...</option>
                  {manageableClubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </SelectInput>
              </div>
            )}
            <div>
              <FieldLabel required>Category</FieldLabel>
              <SelectInput value={evCategory} onChange={(e) => setEvCategory(e.target.value)}>
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>

          <div>
            <FieldLabel required>Event Title</FieldLabel>
            <Input
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              placeholder="Annual Robotics & AI Hackathon"
            />
          </div>

          <div>
            <FieldLabel required>Description</FieldLabel>
            <Textarea
              rows={3}
              value={evDescription}
              onChange={(e) => setEvDescription(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel required>Start Date &amp; Time (IST)</FieldLabel>
              <Input
                type="datetime-local"
                value={evStart}
                onChange={(e) => setEvStart(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel required>End Date &amp; Time (IST)</FieldLabel>
              <Input type="datetime-local" value={evEnd} onChange={(e) => setEvEnd(e.target.value)} />
            </div>
            <div>
              <FieldLabel required>Registration Opens (IST)</FieldLabel>
              <Input
                type="datetime-local"
                value={evRegOpen}
                onChange={(e) => setEvRegOpen(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel required>Registration Closes (IST)</FieldLabel>
              <Input
                type="datetime-local"
                value={evRegClose}
                onChange={(e) => setEvRegClose(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel required>Capacity</FieldLabel>
              <Input
                type="number"
                min={1}
                value={evCapacity}
                onChange={(e) => setEvCapacity(Number(e.target.value))}
              />
            </div>
            <div>
              <FieldLabel required>Mode</FieldLabel>
              <SelectInput
                value={evMode}
                onChange={(e) => setEvMode(e.target.value as 'individual' | 'team')}
              >
                <option value="individual">Individual</option>
                <option value="team">Team</option>
              </SelectInput>
            </div>
            {evMode === 'team' && (
              <>
                <div>
                  <FieldLabel>Min Team Size</FieldLabel>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={evMinTeam}
                    onChange={(e) => setEvMinTeam(Number(e.target.value))}
                  />
                </div>
                <div>
                  <FieldLabel>Max Team Size</FieldLabel>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={evMaxTeam}
                    onChange={(e) => setEvMaxTeam(Number(e.target.value))}
                  />
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel required>Eligibility</FieldLabel>
              <Input value={evEligibility} onChange={(e) => setEvEligibility(e.target.value)} />
            </div>
            <div>
              <FieldLabel required>Visibility</FieldLabel>
              <SelectInput
                value={evVisibility}
                onChange={(e) => setEvVisibility(e.target.value as 'public' | 'campus_only')}
              >
                <option value="public">Public Site &amp; Campus</option>
                <option value="campus_only">Campus Portal Only</option>
              </SelectInput>
            </div>
          </div>

          <div>
            <FieldLabel>Participant Instructions</FieldLabel>
            <Textarea
              rows={2}
              value={evInstructions}
              onChange={(e) => setEvInstructions(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel required>Venue Name</FieldLabel>
              <Input value={evVenueName} onChange={(e) => setEvVenueName(e.target.value)} />
            </div>
            <div>
              <FieldLabel required>Geofence Radius (meters)</FieldLabel>
              <Input
                type="number"
                min={20}
                max={2000}
                value={evRadius}
                onChange={(e) => setEvRadius(Number(e.target.value))}
              />
            </div>
          </div>

          <div>
            <FieldLabel required>Event Venue Map Pin (Click or drag pin to choose point)</FieldLabel>
            <VenueMap
              lat={evLat}
              lng={evLng}
              radiusMeters={evRadius}
              venueLabel={evVenueName || 'Event Venue'}
              interactive
              onChange={(lat, lng) => {
                setEvLat(lat);
                setEvLng(lng);
              }}
              heightClass="h-52"
            />
          </div>

          <div>
            <FieldLabel>Event Poster (auto-compressed WebP &lt;150 KB)</FieldLabel>
            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploadingPoster}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadPosterFile(f);
              }}
            />
          </div>

          {/* Custom Registration Questions with UndoStack */}
          <div className="rounded-xl border border-[#E7E5EC] p-4 space-y-3 bg-[#FAF8F5]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-[#241F5D]">
                Custom Registration Questions ({customQuestions.length}/15)
              </h4>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={undoDepth === 0}
                  onClick={handleUndoQuestionChange}
                >
                  <Undo2 className="w-4 h-4 shrink-0" />
                  Undo Change ({undoDepth})
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={customQuestions.length >= 15}
                  onClick={() =>
                    updateQuestionsWithUndo([
                      ...customQuestions,
                      {
                        id: `q_${Date.now().toString(36)}`,
                        label: '',
                        required: true,
                        type: 'text',
                      },
                    ])
                  }
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  Add Question
                </Button>
              </div>
            </div>

            {customQuestions.map((q, idx) => (
              <div
                key={q.id}
                className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center bg-white p-3 rounded-xl border border-[#E7E5EC]"
              >
                <div className="lg:col-span-6">
                  <Input
                    value={q.label}
                    placeholder="Question prompt (e.g. GitHub profile link)"
                    onChange={(e) => {
                      const next = customQuestions.map((item, i) =>
                        i === idx ? { ...item, label: e.target.value } : item,
                      );
                      updateQuestionsWithUndo(next);
                    }}
                  />
                </div>
                <div className="lg:col-span-3">
                  <SelectInput
                    value={q.type}
                    onChange={(e) => {
                      const next = customQuestions.map((item, i) =>
                        i === idx
                          ? {
                              ...item,
                              type: e.target.value as 'text' | 'select',
                              options:
                                e.target.value === 'select' ? ['Option A', 'Option B'] : undefined,
                            }
                          : item,
                      );
                      updateQuestionsWithUndo(next);
                    }}
                  >
                    <option value="text">Text</option>
                    <option value="select">Select</option>
                  </SelectInput>
                </div>
                <div className="lg:col-span-2">
                  <label className="min-h-[44px] inline-flex items-center gap-2 text-sm text-[#27272A] cursor-pointer">
                    <input
                      type="checkbox"
                      className="w-4 h-4 rounded border-[#E2DFEB] text-[#4F46E5]"
                      checked={q.required}
                      onChange={(e) => {
                        const next = customQuestions.map((item, i) =>
                          i === idx ? { ...item, required: e.target.checked } : item,
                        );
                        updateQuestionsWithUndo(next);
                      }}
                    />
                    Required
                  </label>
                </div>
                <div className="lg:col-span-1 flex justify-end">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Remove custom question"
                    title="Remove custom question"
                    onClick={() =>
                      updateQuestionsWithUndo(customQuestions.filter((_, i) => i !== idx))
                    }
                  >
                    <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 pt-3 border-t border-[#F1EFF6]">
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={saveEventMutation.isPending || uploadingPoster || !evTitle.trim()}
              onClick={() => saveEventMutation.mutate()}
            >
              {saveEventMutation.isPending ? 'Saving...' : editingEvent ? 'Save Changes' : 'Save Draft'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirm Event Cancellation */}
      <ConfirmDialog
        open={Boolean(cancelConfirmEvent)}
        onOpenChange={(open) => !open && setCancelConfirmEvent(null)}
        title="Cancel Event?"
        description={`Cancelling "${cancelConfirmEvent?.title}" notifies all registered participants and blocks future check-ins.`}
        confirmLabel="Cancel Event"
        destructive
        loading={transitionMutation.isPending}
        onConfirm={() => {
          if (cancelConfirmEvent) {
            transitionMutation.mutate({ eventId: cancelConfirmEvent.id, action: 'cancel' });
          }
        }}
      />

      {/* Confirm Student Registration Cancellation */}
      <ConfirmDialog
        open={cancelRegConfirm}
        onOpenChange={setCancelRegConfirm}
        title="Cancel Registration?"
        description="Cancelling your seat immediately promotes the next waitlisted student in FIFO order."
        confirmLabel="Yes, Cancel Registration"
        destructive
        loading={cancelRegMutation.isPending}
        onConfirm={() => cancelRegMutation.mutate()}
      />
    </PortalLayout>
  );
}
