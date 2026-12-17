import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Calendar, Copy, Plus, RefreshCw, ShieldOff, Users } from 'lucide-react';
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
          <Panel className="p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <p className="text-sm text-slate-700">{club.description}</p>
                <div className="text-xs text-slate-500 flex flex-wrap gap-3 pt-2">
                  <span>
                    Faculty Coordinator: <strong>{club.facultyCoordinatorName || 'Unassigned'}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    President: <strong>{club.presidentName || 'Unassigned'}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="break-all">Contact: {club.contactEmail}</span>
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
              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs min-w-0">
                  <span className="text-slate-500">Club Join Code: </span>
                  {secretQuery.data?.secret ? (
                    <span className="font-mono font-bold text-[#312E81] break-all">
                      {secretQuery.data.secret.joinCode}{' '}
                      {secretQuery.data.secret.revoked && (
                        <span className="text-red-600">(Revoked)</span>
                      )}
                    </span>
                  ) : (
                    <span>Loading...</span>
                  )}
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

          {/* Tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setTab('members')}
              className={`min-h-[44px] px-3.5 py-2 text-sm font-medium rounded-md cursor-pointer inline-flex items-center gap-1.5 ${
                tab === 'members' ? 'bg-white text-[#312E81] shadow-sm' : 'text-slate-600'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              Memberships
            </button>
            <button
              type="button"
              onClick={() => setTab('positions')}
              className={`min-h-[44px] px-3.5 py-2 text-sm font-medium rounded-md cursor-pointer inline-flex items-center ${
                tab === 'positions' ? 'bg-white text-[#312E81] shadow-sm' : 'text-slate-600'
              }`}
            >
              Positions &amp; History
            </button>
            <button
              type="button"
              onClick={() => setTab('practice')}
              className={`min-h-[44px] px-3.5 py-2 text-sm font-medium rounded-md cursor-pointer inline-flex items-center gap-1.5 ${
                tab === 'practice' ? 'bg-white text-[#312E81] shadow-sm' : 'text-slate-600'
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
                <Panel className="p-6 text-sm text-slate-600">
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
                    />
                    <SelectInput
                      value={memberStatusFilter}
                      onChange={(e) => {
                        setMemberStatusFilter(e.target.value);
                        setMemberPage(1);
                      }}
                      className="w-full sm:max-w-[220px]"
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
                          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-[#64748B]">
                            <tr>
                              <th className="py-3 px-4 font-semibold">Student</th>
                              <th className="py-3 px-4 font-semibold">Student ID</th>
                              <th className="py-3 px-4 font-semibold">Status</th>
                              <th className="py-3 px-4 font-semibold">Position</th>
                              <th className="py-3 px-4 font-semibold text-right">Review</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {membersQuery.data.memberships.map((m) => (
                              <tr key={m.id}>
                                <td className="py-3 px-4">
                                  <p className="font-medium text-[#0F172A]">{m.student?.name ?? m.uid}</p>
                                  <p className="text-xs text-[#64748B]">{m.student?.email ?? ''}</p>
                                  {m.joinNote && (
                                    <p className="text-xs text-[#64748B] italic mt-0.5">&ldquo;{m.joinNote}&rdquo;</p>
                                  )}
                                </td>
                                <td className="py-3 px-4 font-mono text-xs tabular-nums">
                                  {m.student?.studentId || '—'}
                                </td>
                                <td className="py-3 px-4">
                                  <StatusText status={m.status} />
                                </td>
                                <td className="py-3 px-4 text-xs text-slate-700">
                                  {m.positionTitle || 'Member'}
                                </td>
                                <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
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
                                        <>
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
                                          <Button
                                            size="sm"
                                            variant="danger"
                                            onClick={() =>
                                              memberActionMutation.mutate({ uid: m.uid, status: 'rejected' })
                                            }
                                          >
                                            Reject
                                          </Button>
                                        </>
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

                      <div className="md:hidden divide-y divide-slate-100">
                        {membersQuery.data.memberships.map((m) => (
                          <div key={m.id} className="p-4 space-y-3 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-[#0F172A] text-sm">
                                  {m.student?.name ?? m.uid}
                                </p>
                                <p className="text-[#64748B]">
                                  {m.student?.studentId || '—'} · {m.positionTitle || 'Member'}
                                </p>
                              </div>
                              <StatusText status={m.status} />
                            </div>
                            {m.joinNote && (
                              <p className="text-[#64748B] italic">&ldquo;{m.joinNote}&rdquo;</p>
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
                                  <>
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
                                    <Button
                                      size="sm"
                                      variant="danger"
                                      onClick={() =>
                                        memberActionMutation.mutate({ uid: m.uid, status: 'rejected' })
                                      }
                                    >
                                      Reject
                                    </Button>
                                  </>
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
                  <Panel className="p-5 space-y-4">
                    <h2 className="text-base font-semibold text-[#312E81]">Create Club Position</h2>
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
                          <label key={perm} className="min-h-[44px] inline-flex items-center gap-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              className="w-4 h-4 rounded border-slate-300 text-[#4F46E5]"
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

                  <Panel className="p-5 space-y-4">
                    <h2 className="text-base font-semibold text-[#312E81]">Assign Position to Member</h2>
                    <p className="text-xs text-slate-500">
                      Nobody can assign a position to themselves. Previous assignments stay in history.
                    </p>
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
                <Panel className="p-5 space-y-3">
                  <h2 className="text-base font-semibold text-[#312E81]">Officer Position History</h2>
                  {positionsQuery.data && positionsQuery.data.positionHistory.length > 0 ? (
                    <div className="divide-y divide-slate-100 text-xs">
                      {positionsQuery.data.positionHistory.map((h) => (
                        <div key={h.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">
                              {h.memberName} — {h.positionTitle}
                            </p>
                            <p className="text-slate-500 tabular-nums">
                              {formatISTDateTime(h.startedAt)}
                              {h.endedAt ? ` to ${formatISTDateTime(h.endedAt)}` : ' (Current)'}
                            </p>
                          </div>
                          <StatusText status={h.active ? 'active' : 'former'} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">No position assignments recorded yet.</p>
                  )}
                </Panel>

                <Panel className="p-5 space-y-3">
                  <h2 className="text-base font-semibold text-[#312E81]">Faculty Coordinator History</h2>
                  {positionsQuery.data && positionsQuery.data.coordinatorHistory.length > 0 ? (
                    <div className="divide-y divide-slate-100 text-xs">
                      {positionsQuery.data.coordinatorHistory.map((fa) => (
                        <div key={fa.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">{fa.coordinatorName}</p>
                            <p className="text-slate-500 tabular-nums">
                              {formatISTDateTime(fa.startedAt)}
                              {fa.endedAt ? ` to ${formatISTDateTime(fa.endedAt)}` : ' (Current)'}
                            </p>
                          </div>
                          <StatusText status={fa.active ? 'active' : 'former'} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">No coordinator assignments recorded yet.</p>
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
                  <h2 className="text-base font-semibold text-[#312E81]">
                    Practice Sessions &amp; Venue Calendar
                  </h2>
                  <p className="text-xs text-slate-500">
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
                <Panel className="divide-y divide-slate-100">
                  {practiceQuery.data.sessions.map((ps) => (
                    <div key={ps.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#312E81] break-words">{ps.purpose}</span>
                          <StatusText status={ps.status} />
                        </div>
                        <p className="text-xs text-slate-600 tabular-nums">
                          {ps.date} · {ps.startTime}–{ps.endTime} IST · {ps.venue.name} ·{' '}
                          {ps.expectedParticipants} expected
                        </p>
                        {ps.equipment && (
                          <p className="text-xs text-slate-500 break-words">Equipment: {ps.equipment}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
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
          <div className="flex justify-end gap-2">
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
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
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
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs space-y-2">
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

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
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

          <div className="flex flex-wrap justify-end gap-2 pt-2">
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
