import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Award,
  Calendar,
  Copy,
  KeyRound,
  Mail,
  MapPin,
  Plus,
  QrCode,
  RefreshCw,
  ShieldOff,
  UserCheck,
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
} from '../../components/ui/primitives';
import { VenueMap } from '../../components/VenueMap';
import { useAuth } from '../../lib/authContext';
import { apiFetch, ApiError } from '../../lib/api';
import { formatISTDateTime } from '../../shared/ist';
import {
  ALL_CLUB_PERMISSIONS,
  type Club,
  type ClubMembership,
  type ClubPermission,
  type ClubPosition,
  type ClubSecretInfo,
  type FacultyAssignment,
  type PositionAssignment,
  type PracticeSession,
  type UserProfile,
} from '../../shared/types';

export function ClubDetailPage() {
  const { clubId } = useParams<{ clubId: string }>();
  const navigate = useNavigate();
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const role = me?.profile.role ?? 'student';
  const myUid = me?.profile.uid ?? '';

  const [tab, setTab] = useState<'members' | 'positions' | 'practice'>('members');
  const [memberStatusFilter, setMemberStatusFilter] = useState('all');
  const [memberSearch, setMemberSearch] = useState('');
  const [memberPage, setMemberPage] = useState(1);

  const [coordModalOpen, setCoordModalOpen] = useState(false);
  const [selectedCoordUid, setSelectedCoordUid] = useState('');
  const [revokeConfirmOpen, setRevokeConfirmOpen] = useState(false);

  // Position creation & assignment
  const [posTitle, setPosTitle] = useState('');
  const [posPerms, setPosPerms] = useState<ClubPermission[]>(['manage_events']);
  const [assignMemberUid, setAssignMemberUid] = useState('');
  const [assignPosId, setAssignPosId] = useState('');

  // Practice request form
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [editingPractice, setEditingPractice] = useState<PracticeSession | null>(null);
  const [pPurpose, setPPurpose] = useState('');
  const [pDate, setPDate] = useState(new Date().toISOString().slice(0, 10));
  const [pStart, setPStart] = useState('16:00');
  const [pEnd, setPEnd] = useState('18:00');
  const [pVenueName, setPVenueName] = useState('SSP Main Auditorium');
  const [pLat, setPLat] = useState<number | null>(null);
  const [pLng, setPLng] = useState<number | null>(null);
  const [pParticipants, setPParticipants] = useState(25);
  const [pEquipment, setPEquipment] = useState('');
  const [clashSuggestions, setClashSuggestions] = useState<Array<{ startTime: string; endTime: string }>>([]);

  const clubQuery = useQuery({
    queryKey: ['portal-club-detail', clubId],
    enabled: Boolean(clubId),
    queryFn: () =>
      apiFetch<{ club: Club; myMembership: ClubMembership | null }>(`/api/clubs/${clubId}`),
  });

  const club = clubQuery.data?.club;
  const myMembership = clubQuery.data?.myMembership;
  const isCoord = Boolean(club && role === 'teacher' && club.facultyCoordinatorUid === myUid);
  const myPerms = myMembership?.status === 'approved' ? myMembership.permissions : [];
  const canManageMembers = role === 'admin' || isCoord || myPerms.includes('manage_members');
  const canReadMembers = canManageMembers || myPerms.includes('view_reports');
  const canTakeAttendance = role === 'admin' || isCoord || myPerms.includes('take_attendance');
  const canRequestPractice =
    role === 'admin' || isCoord || myPerms.includes('manage_events') || myPerms.includes('take_attendance');

  const secretQuery = useQuery({
    queryKey: ['portal-club-secret', clubId],
    enabled: Boolean(clubId && canManageMembers),
    queryFn: () => apiFetch<{ secret: ClubSecretInfo | null }>(`/api/clubs/${clubId}/secret`),
  });

  const membersQuery = useQuery({
    queryKey: ['portal-club-members', clubId, memberStatusFilter, memberSearch, memberPage],
    enabled: Boolean(clubId && canReadMembers),
    queryFn: () => {
      const params = new URLSearchParams({
        status: memberStatusFilter,
        search: memberSearch,
        page: String(memberPage),
        pageSize: '12',
      });
      return apiFetch<{ memberships: ClubMembership[]; total: number; page: number; pageSize: number }>(
        `/api/clubs/${clubId}/memberships?${params.toString()}`,
      );
    },
  });

  const positionsQuery = useQuery({
    queryKey: ['portal-club-positions', clubId],
    enabled: Boolean(clubId && (role === 'admin' || isCoord || myMembership?.status === 'approved')),
    queryFn: () =>
      apiFetch<{
        positions: ClubPosition[];
        positionHistory: PositionAssignment[];
        coordinatorHistory: FacultyAssignment[];
      }>(`/api/clubs/${clubId}/positions`),
  });

  const practiceQuery = useQuery({
    queryKey: ['portal-club-practice', clubId],
    enabled: Boolean(clubId),
    queryFn: () => apiFetch<{ sessions: PracticeSession[] }>(`/api/practice-sessions?clubId=${clubId}`),
  });

  const teachersQuery = useQuery({
    queryKey: ['portal-teachers-replace'],
    enabled: role === 'admin' && coordModalOpen,
    queryFn: () => apiFetch<{ users: UserProfile[] }>('/api/users?role=teacher&status=active&pageSize=50'),
  });

  const regenSecretMutation = useMutation({
    mutationFn: () => apiFetch<{ secret: ClubSecretInfo }>(`/api/clubs/${clubId}/secret/regenerate`, { method: 'POST' }),
    onSuccess: (data) => {
      toast.success(`New join code generated: ${data.secret.joinCode}`);
      void queryClient.invalidateQueries({ queryKey: ['portal-club-secret', clubId] });
    },
    onError: (err) => toast.error(err.message),
  });

  const revokeSecretMutation = useMutation({
    mutationFn: () => apiFetch(`/api/clubs/${clubId}/secret/revoke`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Join code revoked');
      setRevokeConfirmOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['portal-club-secret', clubId] });
    },
    onError: (err) => toast.error(err.message),
  });

  const replaceCoordMutation = useMutation({
    mutationFn: (facultyCoordinatorUid: string) =>
      apiFetch(`/api/clubs/${clubId}/coordinator`, {
        method: 'POST',
        body: JSON.stringify({ facultyCoordinatorUid }),
      }),
    onSuccess: () => {
      toast.success('Faculty coordinator updated and both teachers notified');
      setCoordModalOpen(false);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-club-detail', clubId] }),
        queryClient.invalidateQueries({ queryKey: ['portal-club-positions', clubId] }),
      ]);
    },
    onError: (err) => toast.error(err.message),
  });

  const memberActionMutation = useMutation({
    mutationFn: (params: { uid: string; status: string; reviewNote?: string }) =>
      apiFetch(`/api/clubs/${clubId}/memberships/${params.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: params.status, reviewNote: params.reviewNote ?? '' }),
      }),
    onSuccess: () => {
      toast.success('Membership status updated');
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-club-members', clubId] }),
        queryClient.invalidateQueries({ queryKey: ['portal-club-detail', clubId] }),
      ]);
    },
    onError: (err) => toast.error(err.message),
  });

  const withdrawMutation = useMutation({
    mutationFn: () => apiFetch(`/api/clubs/${clubId}/withdraw`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Membership application withdrawn');
      void queryClient.invalidateQueries({ queryKey: ['portal-club-detail', clubId] });
    },
    onError: (err) => toast.error(err.message),
  });

  const createPositionMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/clubs/${clubId}/positions`, {
        method: 'POST',
        body: JSON.stringify({ title: posTitle, permissions: posPerms }),
      }),
    onSuccess: () => {
      toast.success('Position created');
      setPosTitle('');
      void queryClient.invalidateQueries({ queryKey: ['portal-club-positions', clubId] });
    },
    onError: (err) => toast.error(err.message),
  });

  const assignPositionMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/clubs/${clubId}/positions/assign`, {
        method: 'POST',
        body: JSON.stringify({ uid: assignMemberUid, positionId: assignPosId }),
      }),
    onSuccess: () => {
      toast.success('Position assigned and history updated');
      setAssignMemberUid('');
      setAssignPosId('');
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-club-positions', clubId] }),
        queryClient.invalidateQueries({ queryKey: ['portal-club-members', clubId] }),
      ]);
    },
    onError: (err) => toast.error(err.message),
  });

  const submitPracticeMutation = useMutation({
    mutationFn: async () => {
      if (pLat === null || pLng === null) {
        throw new Error('Select the practice venue location on the map or enter coordinates manually.');
      }
      const payload = {
        clubId,
        purpose: pPurpose,
        date: pDate,
        startTime: pStart,
        endTime: pEnd,
        venue: { name: pVenueName, lat: pLat, lng: pLng, radiusMeters: 100 },
        expectedParticipants: pParticipants,
        equipment: pEquipment,
      };
      if (editingPractice) {
        return apiFetch(`/api/practice-sessions/${editingPractice.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/practice-sessions', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      toast.success(
        editingPractice
          ? 'Practice session updated (approved sessions return to faculty review)'
          : 'Practice session requested',
      );
      setPracticeOpen(false);
      setEditingPractice(null);
      setClashSuggestions([]);
      void queryClient.invalidateQueries({ queryKey: ['portal-club-practice', clubId] });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409 && err.data && typeof err.data === 'object') {
        const d = err.data as { suggestedFreeSlots?: Array<{ startTime: string; endTime: string }> };
        setClashSuggestions(d.suggestedFreeSlots ?? []);
      }
      toast.error(err.message);
    },
  });

  const practiceActionMutation = useMutation({
    mutationFn: (params: { id: string; action: 'approve' | 'reject' | 'return' | 'cancel' }) =>
      apiFetch(`/api/practice-sessions/${params.id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action: params.action }),
      }),
    onSuccess: () => {
      toast.success('Practice session updated');
      void queryClient.invalidateQueries({ queryKey: ['portal-club-practice', clubId] });
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <PortalLayout
      title={club?.name ?? 'Club Details'}
      subtitle={club ? `${club.category} · ${club.memberCount}/${club.capacity} members` : ''}
    >
      {clubQuery.isLoading ? (
        <LoadingRows count={4} />
      ) : clubQuery.isError ? (
        <ErrorBanner message={clubQuery.error.message} onRetry={() => void clubQuery.refetch()} />
      ) : club ? (
        <>
          <Panel glass className="p-6 bg-gradient-to-br from-white/95 via-white/90 to-[#EEF2FF]/70 space-y-5 ssp-fade-up">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-2.5 max-w-2xl">
                <p className="font-hand text-xl text-[#4F46E5] leading-none">Campus Society</p>
                <p className="text-sm text-[#52525B] leading-relaxed">{club.description}</p>
                <div className="text-xs text-[#71717A] flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[#4F46E5]" />
                    Faculty Coordinator:{' '}
                    <strong className="font-semibold text-[#18181B]">
                      {club.facultyCoordinatorName || 'Unassigned'}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-[#6D28D9]" />
                    President:{' '}
                    <strong className="font-semibold text-[#18181B]">
                      {club.presidentName || 'Unassigned'}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 break-all">
                    <Mail className="w-3.5 h-3.5 text-[#71717A]" />
                    {club.contactEmail}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {role === 'admin' && (
                  <Button size="sm" variant="outline" onClick={() => setCoordModalOpen(true)}>
                    Replace Coordinator
                  </Button>
                )}
                {myMembership &&
                  (myMembership.status === 'pending' || myMembership.status === 'info_requested') && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={withdrawMutation.isPending}
                      onClick={() => withdrawMutation.mutate()}
                    >
                      Withdraw Request
                    </Button>
                  )}
              </div>
            </div>

            {/* Join Code Management */}
            {canManageMembers && (
              <div className="rounded-xl border border-[#E6E3EE] bg-[#FAF8F5] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#EEF2FF] border border-[#DCE2FF] flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4 text-[#4F46E5]" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[#71717A] block text-[11px] uppercase tracking-wider font-semibold">
                      Club Join Code
                    </span>
                    {secretQuery.data?.secret ? (
                      <span className="font-mono font-bold text-sm text-[#241F5D] break-all">
                        {secretQuery.data.secret.joinCode}{' '}
                        {secretQuery.data.secret.revoked && (
                          <span className="text-rose-600 font-sans text-xs">(Revoked)</span>
                        )}
                      </span>
                    ) : (
                      <span className="text-[#71717A]">Loading...</span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {secretQuery.data?.secret && !secretQuery.data.secret.revoked && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard.writeText(secretQuery.data!.secret!.joinCode);
                        toast.success('Copied join code');
                      }}
                    >
                      <Copy className="w-4 h-4 shrink-0" />
                      Copy
                    </Button>
                  )}
                  {role === 'admin' && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={regenSecretMutation.isPending}
                        onClick={() => regenSecretMutation.mutate()}
                      >
                        <RefreshCw className="w-4 h-4 shrink-0" />
                        Regenerate
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setRevokeConfirmOpen(true)}
                      >
                        <ShieldOff className="w-4 h-4 shrink-0" />
                        Revoke
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )}
          </Panel>

          {/* Segmented Tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1EFF6] border border-[#E6E3EE] rounded-2xl w-full sm:w-fit ssp-fade-up">
            <button
              type="button"
              onClick={() => setTab('members')}
              className={`min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl cursor-pointer inline-flex items-center gap-1.5 transition-all ${
                tab === 'members'
                  ? 'bg-white text-[#241F5D] shadow-xs font-semibold'
                  : 'text-[#52525B] hover:text-[#241F5D]'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              Memberships
            </button>
            <button
              type="button"
              onClick={() => setTab('positions')}
              className={`min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl cursor-pointer inline-flex items-center gap-1.5 transition-all ${
                tab === 'positions'
                  ? 'bg-white text-[#241F5D] shadow-xs font-semibold'
                  : 'text-[#52525B] hover:text-[#241F5D]'
              }`}
            >
              <Award className="w-4 h-4 shrink-0" />
              Positions &amp; History
            </button>
            <button
              type="button"
              onClick={() => setTab('practice')}
              className={`min-h-[44px] px-4 py-2 text-sm font-medium rounded-xl cursor-pointer inline-flex items-center gap-1.5 transition-all ${
                tab === 'practice'
                  ? 'bg-white text-[#241F5D] shadow-xs font-semibold'
                  : 'text-[#52525B] hover:text-[#241F5D]'
              }`}
            >
              <Calendar className="w-4 h-4 shrink-0" />
              Practice Sessions &amp; Calendar
            </button>
          </div>

          {/* Memberships Tab */}
          {tab === 'members' && (
            <div className="space-y-4">
              {!canReadMembers ? (
                <Panel className="p-6 text-sm text-[#52525B]">
                  {myMembership ? (
                    <div className="flex items-center justify-between">
                      <span>Your membership status:</span>
                      <StatusText status={myMembership.status} />
                    </div>
                  ) : (
                    'Member roster is visible to club officers with Manage Members / View Reports permission and the Faculty Coordinator.'
                  )}
                </Panel>
              ) : (
                <>
                  <Panel className="p-4 flex flex-wrap gap-3">
                    <Input
                      value={memberSearch}
                      onChange={(e) => {
                        setMemberSearch(e.target.value);
                        setMemberPage(1);
                      }}
                      placeholder="Search member name, email, or Student ID..."
                      className="w-full sm:max-w-xs"
                      aria-label="Search club members"
                    />
                    <SelectInput
                      value={memberStatusFilter}
                      onChange={(e) => {
                        setMemberStatusFilter(e.target.value);
                        setMemberPage(1);
                      }}
                      className="w-full sm:max-w-[220px]"
                      aria-label="Filter membership status"
                    >
                      <option value="all">All Statuses</option>
                      <option value="pending">Pending</option>
                      <option value="info_requested">Info Requested</option>
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                      <option value="withdrawn">Withdrawn</option>
                      <option value="suspended">Suspended</option>
                      <option value="former">Former</option>
                    </SelectInput>
                  </Panel>

                  {membersQuery.isLoading ? (
                    <LoadingRows count={4} />
                  ) : membersQuery.data && membersQuery.data.memberships.length > 0 ? (
                    <Panel className="overflow-hidden">
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-[#FAF8F5] border-b border-[#E7E5EC] text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                            <tr>
                              <th className="py-3.5 px-4">Student</th>
                              <th className="py-3.5 px-4">Student ID</th>
                              <th className="py-3.5 px-4">Status</th>
                              <th className="py-3.5 px-4">Position</th>
                              <th className="py-3.5 px-4 text-right">Review</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F1EFF6]">
                            {membersQuery.data.memberships.map((m) => (
                              <tr key={m.id} className="hover:bg-[#FAF8FC] transition-colors">
                                <td className="py-3.5 px-4">
                                  <p className="font-semibold text-[#18181B]">{m.student?.name ?? m.uid}</p>
                                  <p className="text-xs text-[#71717A]">{m.student?.email ?? ''}</p>
                                  {m.joinNote && (
                                    <p className="text-xs text-[#52525B] italic mt-0.5">&ldquo;{m.joinNote}&rdquo;</p>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#27272A]">
                                  {m.student?.studentId || '—'}
                                </td>
                                <td className="py-3.5 px-4">
                                  <StatusText status={m.status} />
                                </td>
                                <td className="py-3.5 px-4 text-xs text-[#52525B]">
                                  {m.positionTitle || 'Member'}
                                </td>
                                <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                                  {canManageMembers && m.uid !== myUid && (
                                    <>
                                      {m.status !== 'approved' && (
                                        <Button
                                          size="sm"
                                          onClick={() =>
                                            memberActionMutation.mutate({ uid: m.uid, status: 'approved' })
                                          }
                                        >
                                          Approve
                                        </Button>
                                      )}
                                      {m.status === 'pending' && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() =>
                                            memberActionMutation.mutate({
                                              uid: m.uid,
                                              status: 'info_requested',
                                              reviewNote: 'Please clarify your interest or availability.',
                                            })
                                          }
                                        >
                                          Request Info
                                        </Button>
                                      )}
                                      {(m.status === 'pending' || m.status === 'info_requested') && (
                                        <Button
                                          size="sm"
                                          variant="danger"
                                          onClick={() =>
                                            memberActionMutation.mutate({ uid: m.uid, status: 'rejected' })
                                          }
                                        >
                                          Reject
                                        </Button>
                                      )}
                                      {m.status === 'approved' && (
                                        <>
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() =>
                                              memberActionMutation.mutate({ uid: m.uid, status: 'former' })
                                            }
                                          >
                                            Mark Former
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="danger"
                                            onClick={() =>
                                              memberActionMutation.mutate({ uid: m.uid, status: 'suspended' })
                                            }
                                          >
                                            Suspend
                                          </Button>
                                        </>
                                      )}
                                    </>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="md:hidden divide-y divide-[#F1EFF6]">
                        {membersQuery.data.memberships.map((m) => (
                          <div key={m.id} className="p-4 space-y-3 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-[#18181B] text-sm">
                                  {m.student?.name ?? m.uid}
                                </p>
                                <p className="text-[#71717A] mt-0.5">
                                  {m.student?.studentId || '—'} · {m.positionTitle || 'Member'}
                                </p>
                              </div>
                              <StatusText status={m.status} />
                            </div>
                            {m.joinNote && (
                              <p className="text-[#52525B] italic">&ldquo;{m.joinNote}&rdquo;</p>
                            )}
                            {canManageMembers && m.uid !== myUid && (
                              <div className="flex flex-wrap gap-2">
                                {m.status !== 'approved' && (
                                  <Button
                                    size="sm"
                                    onClick={() =>
                                      memberActionMutation.mutate({ uid: m.uid, status: 'approved' })
                                    }
                                  >
                                    Approve
                                  </Button>
                                )}
                                {m.status === 'pending' && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      memberActionMutation.mutate({
                                        uid: m.uid,
                                        status: 'info_requested',
                                        reviewNote: 'Please clarify your interest or availability.',
                                      })
                                    }
                                  >
                                    Request Info
                                  </Button>
                                )}
                                {(m.status === 'pending' || m.status === 'info_requested') && (
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    onClick={() =>
                                      memberActionMutation.mutate({ uid: m.uid, status: 'rejected' })
                                    }
                                  >
                                    Reject
                                  </Button>
                                )}
                                {m.status === 'approved' && (
                                  <>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        memberActionMutation.mutate({ uid: m.uid, status: 'former' })
                                      }
                                    >
                                      Mark Former
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="danger"
                                      onClick={() =>
                                        memberActionMutation.mutate({ uid: m.uid, status: 'suspended' })
                                      }
                                    >
                                      Suspend
                                    </Button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      <div className="px-4 pb-4">
                        <PaginationBar
                          page={membersQuery.data.page}
                          pageSize={membersQuery.data.pageSize}
                          total={membersQuery.data.total}
                          onPageChange={setMemberPage}
                        />
                      </div>
                    </Panel>
                  ) : (
                    <EmptyState
                      icon={<Users className="w-5 h-5" />}
                      title="No membership records"
                      description="Students who request to join with this club's code will appear here."
                    />
                  )}
                </>
              )}
            </div>
          )}

          {/* Positions & History Tab */}
          {tab === 'positions' && (
            <div className="space-y-6">
              {canManageMembers && (
                <div className="grid lg:grid-cols-2 gap-6">
                  <Panel className="p-5 sm:p-6 space-y-4">
                    <h2 className="text-base font-bold text-[#241F5D]">Create Club Position</h2>
                    <div>
                      <FieldLabel required>Position Title</FieldLabel>
                      <Input
                        value={posTitle}
                        onChange={(e) => setPosTitle(e.target.value)}
                        placeholder="Event Coordinator"
                      />
                    </div>
                    <div>
                      <FieldLabel required>Scoped Permissions</FieldLabel>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 text-sm">
                        {ALL_CLUB_PERMISSIONS.map((perm) => (
                          <label
                            key={perm}
                            className="min-h-[44px] inline-flex items-center gap-2.5 cursor-pointer text-[#27272A]"
                          >
                            <input
                              type="checkbox"
                              className="w-4 h-4 rounded border-[#E2DFEB] text-[#4F46E5]"
                              checked={posPerms.includes(perm)}
                              onChange={(e) => {
                                if (e.target.checked) setPosPerms([...posPerms, perm]);
                                else setPosPerms(posPerms.filter((p) => p !== perm));
                              }}
                            />
                            <span className="capitalize">{perm.replace('_', ' ')}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      disabled={createPositionMutation.isPending || !posTitle.trim() || posPerms.length === 0}
                      onClick={() => createPositionMutation.mutate()}
                    >
                      Save Position
                    </Button>
                  </Panel>

                  <Panel className="p-5 sm:p-6 space-y-4">
                    <div>
                      <h2 className="text-base font-bold text-[#241F5D]">Assign Position to Member</h2>
                      <p className="text-xs text-[#71717A] mt-1">
                        Nobody can assign a position to themselves. Previous assignments stay in history.
                      </p>
                    </div>
                    <div>
                      <FieldLabel required>Approved Member</FieldLabel>
                      <SelectInput
                        value={assignMemberUid}
                        onChange={(e) => setAssignMemberUid(e.target.value)}
                      >
                        <option value="">Select member...</option>
                        {membersQuery.data?.memberships
                          .filter((m) => m.status === 'approved' && m.uid !== myUid)
                          .map((m) => (
                            <option key={m.uid} value={m.uid}>
                              {m.student?.name ?? m.uid} ({m.student?.studentId || m.uid})
                            </option>
                          ))}
                      </SelectInput>
                    </div>
                    <div>
                      <FieldLabel required>Position</FieldLabel>
                      <SelectInput
                        value={assignPosId}
                        onChange={(e) => setAssignPosId(e.target.value)}
                      >
                        <option value="">Select position...</option>
                        {positionsQuery.data?.positions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title} ({p.permissions.join(', ')})
                          </option>
                        ))}
                      </SelectInput>
                    </div>
                    <Button
                      size="sm"
                      disabled={assignPositionMutation.isPending || !assignMemberUid || !assignPosId}
                      onClick={() => assignPositionMutation.mutate()}
                    >
                      Assign Position
                    </Button>
                  </Panel>
                </div>
              )}

              <div className="grid lg:grid-cols-2 gap-6">
                <Panel className="p-5 sm:p-6 space-y-3">
                  <h2 className="text-base font-bold text-[#241F5D]">Officer Position History</h2>
                  {positionsQuery.data && positionsQuery.data.positionHistory.length > 0 ? (
                    <div className="divide-y divide-[#F1EFF6] text-xs">
                      {positionsQuery.data.positionHistory.map((h) => (
                        <div key={h.id} className="py-3 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#18181B]">
                              {h.memberName} — {h.positionTitle}
                            </p>
                            <p className="text-[#71717A] tabular-nums mt-0.5">
                              {formatISTDateTime(h.startedAt)}
                              {h.endedAt ? ` to ${formatISTDateTime(h.endedAt)}` : ' (Current)'}
                            </p>
                          </div>
                          <StatusText status={h.active ? 'active' : 'former'} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#71717A]">No position assignments recorded yet.</p>
                  )}
                </Panel>

                <Panel className="p-5 sm:p-6 space-y-3">
                  <h2 className="text-base font-bold text-[#241F5D]">Faculty Coordinator History</h2>
                  {positionsQuery.data && positionsQuery.data.coordinatorHistory.length > 0 ? (
                    <div className="divide-y divide-[#F1EFF6] text-xs">
                      {positionsQuery.data.coordinatorHistory.map((fa) => (
                        <div key={fa.id} className="py-3 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#18181B]">{fa.coordinatorName}</p>
                            <p className="text-[#71717A] tabular-nums mt-0.5">
                              {formatISTDateTime(fa.startedAt)}
                              {fa.endedAt ? ` to ${formatISTDateTime(fa.endedAt)}` : ' (Current)'}
                            </p>
                          </div>
                          <StatusText status={fa.active ? 'active' : 'former'} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#71717A]">No coordinator assignments recorded yet.</p>
                  )}
                </Panel>
              </div>
            </div>
          )}

          {/* Practice Sessions & Club Calendar Tab */}
          {tab === 'practice' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#241F5D]">
                    Practice Sessions &amp; Venue Calendar
                  </h2>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    Overlapping bookings on the same venue are blocked; editing an approved session requires coordinator re-approval.
                  </p>
                </div>
                {canRequestPractice && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setEditingPractice(null);
                      setPPurpose('');
                      setPLat(null);
                      setPLng(null);
                      setClashSuggestions([]);
                      setPracticeOpen(true);
                    }}
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    Request Practice Session
                  </Button>
                )}
              </div>

              {practiceQuery.isLoading ? (
                <LoadingRows count={3} />
              ) : practiceQuery.data && practiceQuery.data.sessions.length > 0 ? (
                <Panel className="divide-y divide-[#F1EFF6]">
                  {practiceQuery.data.sessions.map((ps) => (
                    <div
                      key={ps.id}
                      className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-[#FAF8FC] transition-colors"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="text-sm font-bold text-[#241F5D] break-words">{ps.purpose}</span>
                          <StatusText status={ps.status} />
                        </div>
                        <p className="text-xs text-[#52525B] tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-[#4F46E5]" />
                            {ps.date} · {ps.startTime}–{ps.endTime} IST
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-[#7C3AED]" />
                            {ps.venue.name}
                          </span>
                          <span>· {ps.expectedParticipants} expected</span>
                        </p>
                        {ps.equipment && (
                          <p className="text-xs text-[#71717A] break-words">Equipment: {ps.equipment}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {canTakeAttendance && ps.status === 'approved' && (
                          <Button
                            size="sm"
                            onClick={() =>
                              navigate(
                                `/portal/attendance?take=PRACTICE&targetId=${encodeURIComponent(ps.id)}`,
                              )
                            }
                          >
                            <QrCode className="w-4 h-4 shrink-0" />
                            Take Attendance
                          </Button>
                        )}
                        {canRequestPractice && ps.status !== 'cancelled' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingPractice(ps);
                              setPPurpose(ps.purpose);
                              setPDate(ps.date);
                              setPStart(ps.startTime);
                              setPEnd(ps.endTime);
                              setPVenueName(ps.venue.name);
                              setPLat(ps.venue.lat);
                              setPLng(ps.venue.lng);
                              setPParticipants(ps.expectedParticipants);
                              setPEquipment(ps.equipment);
                              setClashSuggestions([]);
                              setPracticeOpen(true);
                            }}
                          >
                            Edit
                          </Button>
                        )}
                        {(isCoord || role === 'admin') && ps.status === 'pending_faculty' && (
                          <>
                            <Button
                              size="sm"
                              onClick={() =>
                                practiceActionMutation.mutate({ id: ps.id, action: 'approve' })
                              }
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                practiceActionMutation.mutate({ id: ps.id, action: 'return' })
                              }
                            >
                              Return
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                practiceActionMutation.mutate({ id: ps.id, action: 'reject' })
                              }
                            >
                              Reject
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </Panel>
              ) : (
                <EmptyState
                  icon={<Calendar className="w-5 h-5" />}
                  title="No practice sessions scheduled"
                  description="Approved practice sessions appear on the club calendar here."
                />
              )}
            </div>
          )}
        </>
      ) : null}

      {/* Replace Coordinator Modal */}
      <Modal
        open={coordModalOpen}
        onOpenChange={setCoordModalOpen}
        title="Replace Faculty Coordinator"
        description="Preserves previous assignment history and notifies both the outgoing and incoming coordinators."
      >
        <div className="space-y-4">
          <SelectInput
            value={selectedCoordUid}
            onChange={(e) => setSelectedCoordUid(e.target.value)}
          >
            <option value="">Select teacher...</option>
            {teachersQuery.data?.users.map((t) => (
              <option key={t.uid} value={t.uid}>
                {t.name} ({t.email})
              </option>
            ))}
          </SelectInput>
          <div className="flex justify-end gap-2.5 pt-2 border-t border-[#F1EFF6]">
            <Button variant="outline" onClick={() => setCoordModalOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!selectedCoordUid || replaceCoordMutation.isPending}
              onClick={() => replaceCoordMutation.mutate(selectedCoordUid)}
            >
              Confirm Replacement
            </Button>
          </div>
        </div>
      </Modal>

      {/* Practice Session Request / Edit Modal */}
      <Modal
        open={practiceOpen}
        onOpenChange={setPracticeOpen}
        title={editingPractice ? 'Edit Practice Session' : 'Request Practice Session'}
        description="Interval overlap checks block venue double-bookings and suggest free time slots."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div>
            <FieldLabel required>Purpose / Activity</FieldLabel>
            <Input
              value={pPurpose}
              onChange={(e) => setPPurpose(e.target.value)}
              placeholder="Autonomous Line Follower Calibration"
            />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel required>Date</FieldLabel>
              <Input type="date" value={pDate} onChange={(e) => setPDate(e.target.value)} />
            </div>
            <div>
              <FieldLabel required>Start Time (IST)</FieldLabel>
              <Input type="time" value={pStart} onChange={(e) => setPStart(e.target.value)} />
            </div>
            <div>
              <FieldLabel required>End Time (IST)</FieldLabel>
              <Input type="time" value={pEnd} onChange={(e) => setPEnd(e.target.value)} />
            </div>
          </div>

          {clashSuggestions.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 text-xs space-y-2">
              <p className="font-semibold text-amber-900">
                Venue clash detected! Suggested free slots on {pDate}:
              </p>
              <div className="flex flex-wrap gap-2">
                {clashSuggestions.map((slot, i) => (
                  <Button
                    key={i}
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setPStart(slot.startTime);
                      setPEnd(slot.endTime);
                    }}
                  >
                    {slot.startTime} – {slot.endTime}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel required>Venue Name</FieldLabel>
              <Input value={pVenueName} onChange={(e) => setPVenueName(e.target.value)} />
            </div>
            <div>
              <FieldLabel required>Expected Participants</FieldLabel>
              <Input
                type="number"
                min={1}
                value={pParticipants}
                onChange={(e) => setPParticipants(Number(e.target.value))}
              />
            </div>
          </div>

          <div>
            <FieldLabel>Equipment Required</FieldLabel>
            <Input
              value={pEquipment}
              onChange={(e) => setPEquipment(e.target.value)}
              placeholder="Projector, extension boards, mats"
            />
          </div>

          <div>
            <FieldLabel required>Venue Geofence Pin (Click or drag pin to choose point)</FieldLabel>
            <VenueMap
              lat={pLat}
              lng={pLng}
              radiusMeters={100}
              venueLabel={pVenueName || 'Practice Venue'}
              interactive
              onChange={(lat, lng) => {
                setPLat(lat);
                setPLng(lng);
              }}
              heightClass="h-52"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 pt-3 border-t border-[#F1EFF6]">
            <Button variant="outline" onClick={() => setPracticeOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={submitPracticeMutation.isPending || !pPurpose.trim()}
              onClick={() => submitPracticeMutation.mutate()}
            >
              {submitPracticeMutation.isPending ? 'Saving...' : 'Submit Request'}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={revokeConfirmOpen}
        onOpenChange={setRevokeConfirmOpen}
        title="Revoke Join Code?"
        description="Students will no longer be able to submit new membership requests with this code until you regenerate a new one."
        confirmLabel="Revoke Code"
        destructive
        loading={revokeSecretMutation.isPending}
        onConfirm={() => revokeSecretMutation.mutate()}
      />
    </PortalLayout>
  );
}
