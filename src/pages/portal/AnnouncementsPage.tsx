import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Megaphone, Pin, Plus } from 'lucide-react';
import { PortalLayout } from './PortalLayout';
import {
  Button,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingRows,
  Modal,
  Panel,
  SelectInput,
  Textarea,
} from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/authContext';
import { formatISTDateTime } from '../../shared/ist';
import type { AnnouncementItem, Club } from '../../shared/types';

export function AnnouncementsPage() {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const role = me?.profile.role ?? 'student';
  const myUid = me?.profile.uid ?? '';

  const [createOpen, setCreateOpen] = useState(false);
  const [scope, setScope] = useState<'college' | 'club'>(role === 'admin' ? 'college' : 'club');
  const [clubId, setClubId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);

  const announcementsQuery = useQuery({
    queryKey: ['portal-announcements'],
    queryFn: () => apiFetch<{ announcements: AnnouncementItem[] }>('/api/announcements'),
  });

  const clubsQuery = useQuery({
    queryKey: ['portal-announcements-clubs'],
    queryFn: () => apiFetch<{ clubs: Club[] }>('/api/clubs?pageSize=50'),
  });

  const allowedClubs = useMemo(() => {
    const clubs = clubsQuery.data?.clubs ?? [];
    if (role === 'admin') return clubs;
    if (role === 'teacher') return clubs.filter((c) => c.facultyCoordinatorUid === myUid);
    const officerClubIds = new Set(
      (me?.workspaces ?? [])
        .filter((w) => w.permissions.includes('post_announcements'))
        .map((w) => w.clubId),
    );
    return clubs.filter((c) => officerClubIds.has(c.id));
  }, [clubsQuery.data, role, myUid, me?.workspaces]);

  const canPost = role === 'admin' || allowedClubs.length > 0;

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ announcement: AnnouncementItem }>('/api/announcements', {
        method: 'POST',
        body: JSON.stringify({
          scope,
          clubId: scope === 'club' ? clubId : null,
          title,
          body,
          pinned,
        }),
      }),
    onSuccess: () => {
      toast.success('Announcement published and club members notified');
      setCreateOpen(false);
      setTitle('');
      setBody('');
      setPinned(false);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-announcements'] }),
        queryClient.invalidateQueries({ queryKey: ['public-home-announcements'] }),
      ]);
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <PortalLayout
      title="Campus & Club Announcements"
      subtitle="College-wide bulletins and club notices with server-delivered notifications."
      actions={
        canPost ? (
          <Button
            size="sm"
            onClick={() => {
              setScope(role === 'admin' ? 'college' : 'club');
              setClubId(allowedClubs[0]?.id ?? '');
              setCreateOpen(true);
            }}
          >
            <Plus className="w-4 h-4 shrink-0" />
            Post Announcement
          </Button>
        ) : undefined
      }
    >
      {announcementsQuery.isLoading ? (
        <LoadingRows count={3} />
      ) : announcementsQuery.isError ? (
        <ErrorBanner
          message={announcementsQuery.error.message}
          onRetry={() => void announcementsQuery.refetch()}
        />
      ) : announcementsQuery.data && announcementsQuery.data.announcements.length > 0 ? (
        <div className="space-y-4 ssp-fade-up">
          {announcementsQuery.data.announcements.map((item) => (
            <Panel
              key={item.id}
              className={`p-5 sm:p-6 space-y-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#CFC9E2] hover:shadow-[0_10px_28px_-14px_rgba(36,31,93,0.16)] ${
                item.pinned ? 'bg-gradient-to-br from-white via-[#FFFDF8] to-amber-50/45 border-amber-200/80' : ''
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#71717A]">
                <span className="font-semibold text-[#241F5D] inline-flex flex-wrap items-center gap-1.5">
                  <Megaphone className="w-4 h-4 text-[#4F46E5] shrink-0" />
                  {item.scope === 'college' ? 'SSP College Notice' : item.clubName ?? 'Club Notice'}
                  {item.pinned && (
                    <span className="inline-flex items-center gap-1 text-[#B45309] font-semibold ml-1.5">
                      <Pin className="w-3.5 h-3.5 text-[#D4A017] shrink-0" />
                      Pinned
                    </span>
                  )}
                </span>
                <span className="tabular-nums">
                  {item.authorName} · {formatISTDateTime(item.createdAt)}
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-[#241F5D]">{item.title}</h2>
              <p className="text-sm text-[#52525B] whitespace-pre-line leading-relaxed">{item.body}</p>
            </Panel>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Megaphone className="w-5 h-5" />}
          title="No announcements published"
          description="Official college announcements and notices from clubs you belong to appear here."
        />
      )}

      <Modal
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Publish Announcement"
        description="Club announcements notify all approved club members automatically."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div>
              <FieldLabel required>Scope</FieldLabel>
              <SelectInput
                value={scope}
                disabled={role !== 'admin'}
                onChange={(e) => setScope(e.target.value as 'college' | 'club')}
              >
                {role === 'admin' && <option value="college">College-Wide (Public &amp; Portal)</option>}
                <option value="club">Club Members</option>
              </SelectInput>
            </div>
            {scope === 'club' && (
              <div>
                <FieldLabel required>Club</FieldLabel>
                <SelectInput value={clubId} onChange={(e) => setClubId(e.target.value)}>
                  <option value="">Select club...</option>
                  {allowedClubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </SelectInput>
              </div>
            )}
          </div>
          <div>
            <FieldLabel required>Title</FieldLabel>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <FieldLabel required>Message</FieldLabel>
            <Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <label className="min-h-[44px] inline-flex items-center gap-2.5 text-sm text-[#18181B] cursor-pointer">
            <input
              type="checkbox"
              className="w-4 h-4 rounded border-[#D8D4E6] text-[#4F46E5]"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
            />
            Pin notice to top &amp; highlight on Dashboard banner
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={
                createMutation.isPending ||
                title.trim().length < 3 ||
                body.trim().length < 5 ||
                (scope === 'club' && !clubId)
              }
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? 'Publishing...' : 'Publish Notice'}
            </Button>
          </div>
        </div>
      </Modal>
    </PortalLayout>
  );
}
