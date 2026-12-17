import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Archive, ArrowRight, Building2, KeyRound, Plus, Search, Users } from 'lucide-react';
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
  Textarea,
} from '../../components/ui/primitives';
import { MediaImage } from '../../components/MediaImage';
import { apiFetch } from '../../lib/api';
import { compressImageToWebp } from '../../lib/imageCompression';
import { useAuth } from '../../lib/authContext';
import { createClubSchema } from '../../shared/validation';
import { CLUB_CATEGORIES, type Club, type ClubMembership, type UserProfile } from '../../shared/types';
import { z } from 'zod';

type CreateClubInput = z.input<typeof createClubSchema>;
type CreateClubOutput = z.output<typeof createClubSchema>;

export function ClubsPage() {
  const { me } = useAuth();
  const role = me?.profile.role ?? 'student';
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [archiveConfirm, setArchiveConfirm] = useState<Club | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Student Join-by-Code state
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinNoteInput, setJoinNoteInput] = useState('');
  const [lookedUpClub, setLookedUpClub] = useState<{
    club: Partial<Club> & { id: string; name: string; category: string; description: string; capacity: number; memberCount: number };
    existingMembership: ClubMembership | null;
  } | null>(null);

  const clubsQuery = useQuery({
    queryKey: ['portal-clubs', search, category, includeArchived, page],
    queryFn: () => {
      const params = new URLSearchParams({
        search,
        category,
        includeArchived: String(includeArchived),
        page: String(page),
        pageSize: '9',
      });
      return apiFetch<{ clubs: Club[]; total: number; page: number; pageSize: number }>(
        `/api/clubs?${params.toString()}`,
      );
    },
  });

  const teachersQuery = useQuery({
    queryKey: ['portal-teachers-list'],
    enabled: role === 'admin' && createOpen,
    queryFn: () => apiFetch<{ users: UserProfile[] }>('/api/users?role=teacher&status=active&pageSize=50'),
  });

  const studentsQuery = useQuery({
    queryKey: ['portal-students-list'],
    enabled: role === 'admin' && createOpen,
    queryFn: () => apiFetch<{ users: UserProfile[] }>('/api/users?role=student&status=active&pageSize=50'),
  });

  const form = useForm<CreateClubInput, unknown, CreateClubOutput>({
    resolver: zodResolver(createClubSchema),
    defaultValues: {
      name: '',
      category: 'Technical',
      description: '',
      rules: '',
      contactEmail: '',
      visibility: 'public',
      capacity: 60,
      logoMediaId: null,
      coverMediaId: null,
      facultyCoordinatorUid: null,
      presidentUid: null,
    },
  });

  const handleImageUpload = async (file: File, field: 'logoMediaId' | 'coverMediaId') => {
    setUploadingMedia(true);
    try {
      const compressed = await compressImageToWebp(file, field === 'logoMediaId' ? 512 : 1200);
      const uploaded = await apiFetch<{ mediaId: string; sizeBytes: number }>('/api/media', {
        method: 'POST',
        body: JSON.stringify({
          mimeType: 'image/webp',
          base64Data: compressed.base64Data,
          width: compressed.width,
          height: compressed.height,
          isPublic: true,
          purpose: field === 'logoMediaId' ? 'club_logo' : 'club_cover',
        }),
      });
      form.setValue(field, uploaded.mediaId);
      toast.success(`Compressed to ${Math.round(uploaded.sizeBytes / 1024)} KB WebP`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploadingMedia(false);
    }
  };

  const createClubMutation = useMutation({
    mutationFn: (values: CreateClubOutput) =>
      apiFetch<{ club: Club; joinCode: string }>('/api/clubs', {
        method: 'POST',
        body: JSON.stringify({
          ...values,
          facultyCoordinatorUid: values.facultyCoordinatorUid || null,
          presidentUid: values.presidentUid || null,
        }),
      }),
    onSuccess: (data) => {
      toast.success(`Club created! Join code: ${data.joinCode}`);
      setCreateOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['portal-clubs'] });
    },
    onError: (err) => toast.error(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (club: Club) =>
      apiFetch(`/api/clubs/${club.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ archived: !club.archived }),
      }),
    onSuccess: () => {
      toast.success('Club archive status updated');
      setArchiveConfirm(null);
      void queryClient.invalidateQueries({ queryKey: ['portal-clubs'] });
    },
    onError: (err) => toast.error(err.message),
  });

  const lookupCodeMutation = useMutation({
    mutationFn: (joinCode: string) =>
      apiFetch<{
        club: Partial<Club> & { id: string; name: string; category: string; description: string; capacity: number; memberCount: number };
        existingMembership: ClubMembership | null;
      }>('/api/clubs/lookup-by-code', {
        method: 'POST',
        body: JSON.stringify({ joinCode }),
      }),
    onSuccess: (data) => {
      setLookedUpClub(data);
    },
    onError: (err) => {
      setLookedUpClub(null);
      toast.error(err.message);
    },
  });

  const joinRequestMutation = useMutation({
    mutationFn: (params: { clubId: string; joinCode: string; joinNote: string }) =>
      apiFetch(`/api/clubs/${params.clubId}/join-requests`, {
        method: 'POST',
        body: JSON.stringify({ joinCode: params.joinCode, joinNote: params.joinNote }),
      }),
    onSuccess: () => {
      toast.success('Membership request sent for approval');
      setLookedUpClub(null);
      setJoinCodeInput('');
      setJoinNoteInput('');
      void queryClient.invalidateQueries({ queryKey: ['portal-my-memberships'] });
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <PortalLayout
      title="Clubs & Memberships"
      subtitle={
        role === 'admin'
          ? 'Create, curate, and govern student clubs and faculty coordinators.'
          : role === 'teacher'
            ? 'Clubs assigned to you as Faculty Coordinator.'
            : 'Browse campus societies or apply using an official invite code.'
      }
      actions={
        role === 'admin' ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4 shrink-0" />
            Create Club
          </Button>
        ) : undefined
      }
    >
      {/* Student Join Code Box */}
      {role === 'student' && (
        <Panel glass className="p-5 sm:p-6 space-y-4 ssp-fade-up">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] border border-[#DCE2FF] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5 text-[#4F46E5]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#241F5D]">Join a Club via Invite Code</h2>
              <p className="text-xs text-[#71717A] mt-0.5 leading-relaxed">
                Enter the code (<span className="font-mono font-medium text-[#18181B]">SSP-XXX-XXXXXX</span>) shared by a club officer or coordinator. Submitting sends a membership request for review.
              </p>
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookupCodeMutation.mutate(joinCodeInput);
            }}
            className="flex flex-col sm:flex-row gap-3 max-w-xl"
          >
            <Input
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              placeholder="SSP-XXX-XXXXXX"
              className="font-mono uppercase"
              aria-label="Club join code"
            />
            <Button type="submit" disabled={lookupCodeMutation.isPending || !joinCodeInput.trim()}>
              {lookupCodeMutation.isPending ? 'Checking...' : 'Preview Club'}
            </Button>
          </form>

          {lookedUpClub && (
            <div className="rounded-xl border border-[#E6E3EE] bg-white/90 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#241F5D]">{lookedUpClub.club.name}</h3>
                  <p className="text-xs text-[#71717A] tabular-nums mt-0.5">
                    {lookedUpClub.club.category} · {lookedUpClub.club.memberCount}/{lookedUpClub.club.capacity} members
                  </p>
                </div>
                {lookedUpClub.existingMembership && (
                  <span className="inline-flex items-center rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-medium text-amber-800 capitalize">
                    Current status: {lookedUpClub.existingMembership.status.replace('_', ' ')}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#52525B] leading-relaxed">{lookedUpClub.club.description}</p>
              <div className="space-y-2.5">
                <Textarea
                  rows={2}
                  value={joinNoteInput}
                  onChange={(e) => setJoinNoteInput(e.target.value)}
                  placeholder="Optional note about your skills or interest..."
                />
                <Button
                  size="sm"
                  disabled={joinRequestMutation.isPending}
                  onClick={() =>
                    joinRequestMutation.mutate({
                      clubId: lookedUpClub.club.id,
                      joinCode: joinCodeInput,
                      joinNote: joinNoteInput,
                    })
                  }
                >
                  {joinRequestMutation.isPending ? 'Submitting...' : 'Send Join Request'}
                </Button>
              </div>
            </div>
          )}
        </Panel>
      )}

      {/* Search & Filters */}
      <Panel className="p-4 sm:p-5">
        <div className="grid sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6 relative">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-3.5 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search clubs..."
              className="pl-10"
              aria-label="Search clubs"
            />
          </div>
          <div className="sm:col-span-3">
            <SelectInput
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by category"
            >
              <option value="all">All Categories</option>
              {CLUB_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </SelectInput>
          </div>
          {role === 'admin' && (
            <div className="sm:col-span-3 flex items-center">
              <label className="min-h-[44px] inline-flex items-center gap-2.5 text-sm text-[#27272A] cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 rounded border-[#E2DFEB] text-[#4F46E5]"
                  checked={includeArchived}
                  onChange={(e) => {
                    setIncludeArchived(e.target.checked);
                    setPage(1);
                  }}
                />
                Show archived clubs
              </label>
            </div>
          )}
        </div>
      </Panel>

      {clubsQuery.isLoading ? (
        <LoadingRows count={4} />
      ) : clubsQuery.isError ? (
        <ErrorBanner message={clubsQuery.error.message} onRetry={() => void clubsQuery.refetch()} />
      ) : clubsQuery.data && clubsQuery.data.clubs.length > 0 ? (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 ssp-fade-up">
            {clubsQuery.data.clubs.map((club) => (
              <Panel
                key={club.id}
                className="group overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:border-[#CFC9E2] hover:shadow-[0_12px_32px_rgba(49,46,129,0.08)]"
              >
                <div>
                  {/* Cover Strip or Visual Header */}
                  <div className="relative h-24 bg-gradient-to-br from-[#241F5D] via-[#4338CA] to-[#6D28D9] overflow-hidden">
                    {club.coverMediaId && (
                      <MediaImage
                        mediaId={club.coverMediaId}
                        alt={club.name}
                        className="w-full h-full object-cover opacity-85 transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    )}
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-[#18181B]/65 via-transparent to-transparent"
                      aria-hidden="true"
                    />
                    <div className="absolute bottom-2.5 left-4 right-4 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-white/95">
                        {club.category}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-white/92 px-2 py-0.5 text-[11px] font-semibold text-[#241F5D] tabular-nums">
                        <Users className="w-3 h-3 text-[#4F46E5]" />
                        {club.memberCount}/{club.capacity}
                      </span>
                    </div>
                  </div>

                  <div className="p-5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-bold text-[#241F5D] leading-snug">
                        {club.name}
                      </h2>
                      {club.archived && (
                        <span className="inline-flex items-center rounded-lg bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-medium text-rose-700 shrink-0">
                          Archived
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                      {club.description}
                    </p>
                    <p className="text-xs text-[#71717A] pt-1">
                      Coordinator:{' '}
                      <span className="font-medium text-[#18181B]">
                        {club.facultyCoordinatorName || 'Unassigned'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-[#FAF8F5]/70 border-t border-[#F1EFF6]">
                  <Link to={`/portal/clubs/${club.id}`}>
                    <Button size="sm" variant="outline">
                      Open Club
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </Button>
                  </Link>
                  {role === 'admin' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setArchiveConfirm(club)}
                    >
                      <Archive className="w-4 h-4 shrink-0" />
                      {club.archived ? 'Restore' : 'Archive'}
                    </Button>
                  )}
                </div>
              </Panel>
            ))}
          </div>
          <PaginationBar
            page={clubsQuery.data.page}
            pageSize={clubsQuery.data.pageSize}
            total={clubsQuery.data.total}
            onPageChange={setPage}
          />
        </>
      ) : (
        <EmptyState
          icon={<Building2 className="w-5 h-5" />}
          title="No clubs available"
          description={
            role === 'admin'
              ? 'Create your first student club using the button above.'
              : 'No clubs match your current filter.'
          }
        />
      )}

      {/* Create Club Modal */}
      <Modal
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Create Campus Club"
        description="Server automatically generates a unique SSP-XXX-XXXXXX join code."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={form.handleSubmit((v) => createClubMutation.mutate(v))} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel required>Club Name</FieldLabel>
              <Input {...form.register('name')} placeholder="SSP Coding & Systems Club" />
            </div>
            <div>
              <FieldLabel required>Category</FieldLabel>
              <SelectInput {...form.register('category')}>
                {CLUB_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>

          <div>
            <FieldLabel required>Description</FieldLabel>
            <Textarea {...form.register('description')} rows={3} />
          </div>

          <div>
            <FieldLabel>Club Rules &amp; Expectations</FieldLabel>
            <Textarea {...form.register('rules')} rows={2} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel required>Contact Email</FieldLabel>
              <Input {...form.register('contactEmail')} type="email" />
            </div>
            <div>
              <FieldLabel required>Visibility</FieldLabel>
              <SelectInput {...form.register('visibility')}>
                <option value="public">Public Site &amp; Campus</option>
                <option value="campus_only">Campus Portal Only</option>
              </SelectInput>
            </div>
            <div>
              <FieldLabel required>Member Capacity</FieldLabel>
              <Input {...form.register('capacity')} type="number" min={5} max={5000} />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel>Faculty Coordinator (Teacher)</FieldLabel>
              <SelectInput
                {...form.register('facultyCoordinatorUid', {
                  setValueAs: (v: string) => (v === '' ? null : v),
                })}
              >
                <option value="">Assign later</option>
                {teachersQuery.data?.users.map((t) => (
                  <option key={t.uid} value={t.uid}>
                    {t.name} ({t.department || t.email})
                  </option>
                ))}
              </SelectInput>
            </div>
            <div>
              <FieldLabel>Founding President (Student)</FieldLabel>
              <SelectInput
                {...form.register('presidentUid', {
                  setValueAs: (v: string) => (v === '' ? null : v),
                })}
              >
                <option value="">Assign later</option>
                {studentsQuery.data?.users.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.name} ({s.studentId || s.email})
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 pt-3 border-t border-[#F1EFF6]">
            <div>
              <FieldLabel>Club Logo (auto-compressed WebP &lt;150KB)</FieldLabel>
              <Input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadingMedia}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleImageUpload(file, 'logoMediaId');
                }}
              />
            </div>
            <div>
              <FieldLabel>Club Cover (auto-compressed WebP &lt;150KB)</FieldLabel>
              <Input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadingMedia}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleImageUpload(file, 'coverMediaId');
                }}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#F1EFF6]">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createClubMutation.isPending || uploadingMedia}>
              {createClubMutation.isPending ? 'Creating...' : 'Create Club'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveConfirm)}
        onOpenChange={(open) => !open && setArchiveConfirm(null)}
        title={archiveConfirm?.archived ? 'Restore Club?' : 'Archive Club?'}
        description={
          archiveConfirm?.archived
            ? `Restore ${archiveConfirm.name} to active campus status?`
            : `Archiving ${archiveConfirm?.name} preserves all records while hiding it from public directories.`
        }
        confirmLabel={archiveConfirm?.archived ? 'Restore' : 'Archive'}
        destructive={!archiveConfirm?.archived}
        loading={archiveMutation.isPending}
        onConfirm={() => {
          if (archiveConfirm) archiveMutation.mutate(archiveConfirm);
        }}
      />
    </PortalLayout>
  );
}
