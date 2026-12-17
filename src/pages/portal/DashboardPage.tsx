import React from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowRight,
  Award,
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCircle2,
  CheckSquare,
  MapPin,
  Plus,
  ScanLine,
  Users,
} from 'lucide-react';
import { PortalLayout } from './PortalLayout';
import { CampusAnnouncementBanner } from '../../components/CampusAnnouncementBanner';
import { EventCoverBanner, getEventCardSurfaceClass } from '../../components/EventCardVisual';
import {
  Button,
  EmptyState,
  LoadingRows,
  Panel,
  StatCard,
  StatusText,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/authContext';
import { apiFetch } from '../../lib/api';
import { formatISTDateTime } from '../../shared/ist';
import type {
  AttendanceRecord,
  CertificateRecord,
  Club,
  ClubMembership,
  EventRecord,
  EventRegistration,
} from '../../shared/types';

export function DashboardPage() {
  const { me, activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const role = me?.profile.role ?? 'student';

  const clubsQuery = useQuery({
    queryKey: ['portal-dashboard-clubs'],
    queryFn: () => apiFetch<{ clubs: Club[]; total: number }>('/api/clubs?pageSize=6'),
  });

  const eventsQuery = useQuery({
    queryKey: ['portal-dashboard-events'],
    queryFn: () => apiFetch<{ events: EventRecord[]; total: number }>('/api/events?pageSize=6'),
  });

  const approvalsQuery = useQuery({
    queryKey: ['portal-pending-approvals'],
    enabled: role === 'admin' || role === 'teacher',
    queryFn: () =>
      apiFetch<{
        approvals: Array<{
          kind: 'event' | 'certificate';
          id: string;
          title: string;
          subtitle: string;
          urgencyAt: string;
          status: string;
          link: string;
        }>;
      }>('/api/approvals/pending'),
  });

  const policyQuery = useQuery({
    queryKey: ['portal-policy-settings'],
    enabled: role === 'admin',
    queryFn: () => apiFetch<{ requireAdminEventApproval: boolean }>('/api/settings/policy'),
  });

  const policyMutation = useMutation({
    mutationFn: (requireAdminEventApproval: boolean) =>
      apiFetch('/api/settings/policy', {
        method: 'PATCH',
        body: JSON.stringify({ requireAdminEventApproval }),
      }),
    onSuccess: () => {
      toast.success('Event approval policy updated');
      void queryClient.invalidateQueries({ queryKey: ['portal-policy-settings'] });
    },
    onError: (err) => toast.error(err.message),
  });

  const myMembershipsQuery = useQuery({
    queryKey: ['portal-my-memberships'],
    enabled: role === 'student',
    queryFn: () => apiFetch<{ memberships: ClubMembership[] }>('/api/my-memberships'),
  });

  const myRegsQuery = useQuery({
    queryKey: ['portal-my-registrations'],
    enabled: role === 'student',
    queryFn: () => apiFetch<{ registrations: EventRegistration[] }>('/api/my-registrations'),
  });

  const myAttendanceQuery = useQuery({
    queryKey: ['portal-my-attendance'],
    enabled: role === 'student',
    queryFn: () => apiFetch<{ records: AttendanceRecord[] }>('/api/attendance/my'),
  });

  const myCertsQuery = useQuery({
    queryKey: ['portal-certificates'],
    enabled: role === 'student',
    queryFn: () => apiFetch<{ certificates: CertificateRecord[] }>('/api/certificates'),
  });

  const recommendationsQuery = useQuery({
    queryKey: ['portal-club-recommendations'],
    enabled: role === 'student',
    queryFn: () =>
      apiFetch<{
        recommendations: Array<{
          clubId: string;
          hopDistance: number;
          connectionStrength: number;
          club: { id: string; name: string; category: string; memberCount: number; capacity: number };
        }>;
      }>('/api/recommendations/clubs'),
  });

  const featuredEvents = (eventsQuery.data?.events ?? [])
    .filter((ev) => ['ongoing', 'published', 'completed'].includes(ev.status))
    .slice(0, 3);

  const firstName = (me?.profile.name ?? 'Member').split(/\s+/)[0];
  const activeRegistrations = (myRegsQuery.data?.registrations ?? []).filter(
    (r) => r.status !== 'cancelled',
  );
  const recentCheckIns = (myAttendanceQuery.data?.records ?? []).slice(0, 4);
  const issuedCertificatesCount = (myCertsQuery.data?.certificates ?? []).filter(
    (c) => c.status === 'issued',
  ).length;

  return (
    <PortalLayout
      title="Campus Dashboard"
      subtitle={`${role.toUpperCase()} Overview${activeWorkspace ? ` · Workspace: ${activeWorkspace.clubName}` : ''}`}
    >
      {/* Prominent Campus-Wide Announcement & Alert Banner */}
      <CampusAnnouncementBanner />

      {/* Editorial Personalized Glass Welcome Banner */}
      <Panel glass className="ssp-fade-up p-6 sm:p-8 overflow-hidden relative">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <span className="font-script text-2xl sm:text-[28px] text-[#6D28D9] block leading-none">
              Welcome back, {firstName}
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#18181B] tracking-tight leading-tight">
              Your SSP{' '}
              <span className="font-editorial italic font-semibold text-[#4F46E5]">
                {role === 'admin'
                  ? 'Governance Command'
                  : role === 'teacher'
                    ? 'Coordinator Studio'
                    : role === 'staff'
                      ? 'Staff Workspace'
                      : activeWorkspace
                        ? activeWorkspace.clubName
                        : 'Campus Hub'}
              </span>
            </h2>
            <p className="text-sm text-[#52525B] leading-relaxed">
              {role === 'student'
                ? 'Track club memberships, manage event registrations, complete rotating QR attendance check-ins, and download verified participation certificates.'
                : role === 'staff'
                  ? 'Browse campus clubs, stay updated on upcoming institutional events, review official notices, and manage your campus schedule.'
                  : 'Review prioritized approvals, coordinate club schedules, oversee live geofenced attendance, and monitor campus engagement analytics.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link to="/portal/events">
              <Button size="md">
                {role === 'student' || role === 'staff' ? (
                  <>
                    <CalendarDays className="w-4 h-4 shrink-0" />
                    Browse Events
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 shrink-0" />
                    Manage Events
                  </>
                )}
              </Button>
            </Link>
            <Link to="/portal/attendance">
              <Button variant="outline" size="md">
                <ScanLine className="w-4 h-4 shrink-0 text-[#4F46E5]" />
                {role === 'student' ? 'QR Check-In' : 'Attendance Console'}
              </Button>
            </Link>
            {role === 'student' && (
              <Link to="/portal/certificates">
                <Button variant="ghost" size="md">
                  <Award className="w-4 h-4 shrink-0 text-[#6D28D9]" />
                  Certificates
                </Button>
              </Link>
            )}
          </div>
        </div>
      </Panel>

      {/* Top Metrics Cards */}
      <div
        className={`grid gap-4 sm:gap-5 ${
          role === 'student' ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4' : 'grid-cols-1 sm:grid-cols-3'
        }`}
      >
        <StatCard
          label="Accessible Clubs"
          value={clubsQuery.data?.total ?? '—'}
          icon={<Building2 className="w-5 h-5" />}
          tone="indigo"
          action={
            <Link
              to="/portal/clubs"
              className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#241F5D] inline-flex items-center gap-1.5 transition-colors"
            >
              Manage or join clubs <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
          }
        />

        {role === 'student' ? (
          <>
            <StatCard
              label="My Club Memberships"
              value={
                myMembershipsQuery.data?.memberships.filter((m) => m.status === 'approved').length ??
                '—'
              }
              icon={<Users className="w-5 h-5" />}
              tone="violet"
              action={
                <Link
                  to="/portal/activity-profile"
                  className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#241F5D] inline-flex items-center gap-1.5 transition-colors"
                >
                  View activity profile <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              }
            />
            <StatCard
              label="Event Registrations"
              value={activeRegistrations.length || (myRegsQuery.isLoading ? '—' : 0)}
              icon={<CalendarDays className="w-5 h-5" />}
              tone="emerald"
              action={
                <Link
                  to="/portal/attendance"
                  className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#241F5D] inline-flex items-center gap-1.5 transition-colors"
                >
                  QR attendance check-in <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              }
            />
            <StatCard
              label="Issued Certificates"
              value={myCertsQuery.isLoading ? '—' : issuedCertificatesCount}
              icon={<Award className="w-5 h-5" />}
              tone="amber"
              action={
                <Link
                  to="/portal/certificates"
                  className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#241F5D] inline-flex items-center gap-1.5 transition-colors"
                >
                  Download credentials <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              }
            />
          </>
        ) : role === 'staff' ? (
          <>
            <StatCard
              label="Campus Events"
              value={eventsQuery.data?.total ?? '—'}
              hint="Published & ongoing"
              icon={<CalendarDays className="w-5 h-5" />}
              tone="emerald"
              action={
                <Link
                  to="/portal/events"
                  className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#241F5D] inline-flex items-center gap-1.5 transition-colors"
                >
                  Browse campus events <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              }
            />
            <StatCard
              label="Campus Notices"
              value="Announcements"
              hint="Official campus updates"
              icon={<CheckCircle2 className="w-5 h-5" />}
              tone="violet"
              action={
                <Link
                  to="/portal/announcements"
                  className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#241F5D] inline-flex items-center gap-1.5 transition-colors"
                >
                  View announcements <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              }
            />
          </>
        ) : (
          <>
            <StatCard
              label="Pending Approvals"
              value={approvalsQuery.data?.approvals.length ?? '—'}
              hint="Ordered by schedule urgency"
              icon={<CheckSquare className="w-5 h-5" />}
              tone="amber"
              action={
                <Link
                  to="/portal/events"
                  className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#241F5D] inline-flex items-center gap-1.5 transition-colors"
                >
                  Open event approvals <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              }
            />
            <StatCard
              label="Campus Reports"
              value="Analytics"
              hint="Attendance & Activity"
              icon={<ChartNoAxesCombined className="w-5 h-5" />}
              tone="violet"
              action={
                <Link
                  to="/portal/analytics"
                  className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#241F5D] inline-flex items-center gap-1.5 transition-colors"
                >
                  Open analytics <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              }
            />
          </>
        )}
      </div>

      {/* Live & Upcoming Campus Events Preview */}
      <div className="space-y-4 ssp-fade-up">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="font-script text-xl text-[#6D28D9] block leading-none">
              On Campus Soon
            </span>
            <h2 className="text-lg sm:text-xl font-bold text-[#241F5D] mt-0.5">
              Recent &amp; Upcoming Events
            </h2>
            <p className="text-xs text-[#71717A] mt-0.5">
              Live, published, and recently concluded campus activities (IST).
            </p>
          </div>
          <Link
            to="/portal/events"
            className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#241F5D] inline-flex items-center gap-1 transition-colors"
          >
            All events <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {eventsQuery.isLoading ? (
          <LoadingRows count={2} />
        ) : featuredEvents.length > 0 ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featuredEvents.map((ev) => {
              const fillPct = Math.min(
                100,
                Math.round((ev.registeredCount / Math.max(1, ev.capacity)) * 100),
              );
              return (
                <Link
                  key={ev.id}
                  to={`/portal/events?eventId=${ev.id}`}
                  className="group block"
                >
                  <div
                    className={`h-full rounded-2xl overflow-hidden flex flex-col transition-all duration-200 ${getEventCardSurfaceClass(
                      ev.status,
                    )}`}
                  >
                    <EventCoverBanner
                      posterMediaId={ev.posterMediaId}
                      category={ev.category}
                      title={ev.title}
                      status={ev.status}
                      startAt={ev.startAt}
                      heightClass="h-40"
                    />
                    <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#4F46E5] truncate">
                            {ev.type === 'college' ? 'College Event' : ev.clubName ?? 'Club Event'}
                          </span>
                          <StatusText status={ev.status} />
                        </div>
                        <h3 className="text-base font-bold text-[#18181B] group-hover:text-[#4F46E5] transition-colors line-clamp-1">
                          {ev.title}
                        </h3>
                        <p className="text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                          {ev.description}
                        </p>
                      </div>
                      <div className="space-y-2 pt-2.5 border-t border-[#F0EEF6]">
                        <div className="text-xs text-[#52525B] flex items-center justify-between gap-2 tabular-nums">
                          <span className="inline-flex items-center gap-1.5 truncate">
                            <MapPin className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                            <span className="truncate">{ev.venue.name}</span>
                          </span>
                          <span className="font-semibold text-[#241F5D] shrink-0">
                            {ev.registeredCount}/{ev.capacity}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#F1EFF6] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] transition-all duration-300"
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={<CalendarDays className="w-5 h-5" />}
            title="No active campus events yet"
            description="Published, ongoing, and completed events will appear here."
          />
        )}
      </div>

      {/* Admin / Teacher Priority Queue Approvals */}
      {(role === 'admin' || role === 'teacher') && (
        <div className="grid lg:grid-cols-12 gap-6 ssp-fade-up">
          <Panel className="lg:col-span-8 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#241F5D]">
                  Pending Approvals Queue (Ordered by Urgency)
                </h2>
                <p className="text-xs text-[#71717A]">
                  Earliest event schedules and oldest certificate submissions appear first.
                </p>
              </div>
            </div>
            {approvalsQuery.isLoading ? (
              <LoadingRows count={3} />
            ) : approvalsQuery.data && approvalsQuery.data.approvals.length > 0 ? (
              <div className="divide-y divide-[#F0EEF6]">
                {approvalsQuery.data.approvals.map((item) => (
                  <Link
                    key={`${item.kind}-${item.id}`}
                    to={item.link}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAF8FC] px-2.5 rounded-xl transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#18181B]">{item.title}</p>
                      <p className="text-xs text-[#71717A] tabular-nums">
                        {item.subtitle} · {formatISTDateTime(item.urgencyAt)}
                      </p>
                    </div>
                    <StatusText status={item.status} />
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState
                title="Approval queue is clear"
                description="No pending events or certificates require your review right now."
              />
            )}
          </Panel>

          {role === 'admin' ? (
            <Panel className="lg:col-span-4 p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-[#241F5D]">Governance Policy</h2>
              <p className="text-xs text-[#52525B] leading-relaxed">
                Control whether club events approved by a Faculty Coordinator also require final SSP
                Admin sign-off before publishing.
              </p>
              <div className="pt-3 border-t border-[#F0EEF6] flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-[#18181B]">
                  Require Admin Event Approval
                </span>
                <Button
                  size="sm"
                  variant={policyQuery.data?.requireAdminEventApproval ? 'primary' : 'outline'}
                  disabled={policyMutation.isPending}
                  onClick={() =>
                    policyMutation.mutate(!policyQuery.data?.requireAdminEventApproval)
                  }
                >
                  {policyQuery.data?.requireAdminEventApproval ? 'Required' : 'Faculty Final'}
                </Button>
              </div>
              <div className="pt-3 border-t border-[#F0EEF6] flex flex-wrap gap-2">
                <Link to="/portal/users">
                  <Button size="sm" variant="outline">
                    Manage Users
                  </Button>
                </Link>
                <Link to="/portal/audit-logs">
                  <Button size="sm" variant="ghost">
                    Audit Logs
                  </Button>
                </Link>
              </div>
            </Panel>
          ) : (
            <Panel className="lg:col-span-4 p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-[#241F5D]">Coordinator Quick Links</h2>
              <p className="text-xs text-[#52525B] leading-relaxed">
                Verify club practice sessions, manage live attendance sessions, and review student activity transcripts.
              </p>
              <div className="space-y-2 pt-2 border-t border-[#F0EEF6]">
                <Link to="/portal/clubs" className="block">
                  <Button size="sm" variant="outline" className="w-full justify-between">
                    Assigned Clubs <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
                <Link to="/portal/certificates" className="block">
                  <Button size="sm" variant="outline" className="w-full justify-between">
                    Verify Certificates <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
                <Link to="/portal/activity-profile" className="block">
                  <Button size="sm" variant="ghost" className="w-full justify-between">
                    Lookup Student Activity <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* Student Dashboard Details: Registrations & Attendance + Memberships & Recommendations */}
      {role === 'student' && (
        <div className="space-y-6 ssp-fade-up">
          <div className="grid lg:grid-cols-12 gap-6">
            <Panel className="lg:col-span-6 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#241F5D]">My Event Registrations</h2>
                  <p className="text-xs text-[#71717A]">
                    Confirmed seats and FIFO waitlist positions.
                  </p>
                </div>
                <Link
                  to="/portal/events"
                  className="text-xs font-semibold text-[#4F46E5] hover:underline"
                >
                  Events
                </Link>
              </div>
              {myRegsQuery.isLoading ? (
                <LoadingRows count={2} />
              ) : activeRegistrations.length > 0 ? (
                <div className="divide-y divide-[#F0EEF6]">
                  {activeRegistrations.slice(0, 4).map((reg) => (
                    <Link
                      key={reg.id}
                      to={`/portal/events?eventId=${reg.eventId}`}
                      className="py-3 flex items-center justify-between gap-3 hover:bg-[#FAF8FC] px-2 rounded-xl transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#18181B] truncate">
                          {reg.eventTitle ?? reg.eventId}
                        </p>
                        <p className="text-xs text-[#71717A] font-mono tabular-nums truncate">
                          {reg.confirmationId}
                          {reg.waitlistPosition ? ` · Waitlist #${reg.waitlistPosition}` : ''}
                        </p>
                      </div>
                      <StatusText status={reg.status} />
                    </Link>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No active registrations"
                  description="Register for an upcoming workshop or campus symposium from Events."
                />
              )}
            </Panel>

            <Panel className="lg:col-span-6 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#241F5D]">Recent Attendance Check-Ins</h2>
                  <p className="text-xs text-[#71717A]">
                    Verified QR + GPS attendance logs.
                  </p>
                </div>
                <Link
                  to="/portal/attendance"
                  className="text-xs font-semibold text-[#4F46E5] hover:underline"
                >
                  Check-In
                </Link>
              </div>
              {myAttendanceQuery.isLoading ? (
                <LoadingRows count={2} />
              ) : recentCheckIns.length > 0 ? (
                <div className="divide-y divide-[#F0EEF6]">
                  {recentCheckIns.map((rec) => (
                    <div key={rec.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#18181B] truncate">
                            {rec.targetTitle}
                          </p>
                          <p className="text-xs text-[#71717A] tabular-nums">
                            {formatISTDateTime(rec.checkedInAt)}
                            {rec.distanceMeters !== null && rec.distanceMeters !== undefined
                              ? ` · ${rec.distanceMeters}m`
                              : ' · Manual'}
                          </p>
                        </div>
                      </div>
                      <StatusText status="approved" />
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No attendance records yet"
                  description="Scan an organizer's 10-second rotating QR at your next event or practice."
                />
              )}
            </Panel>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <Panel className="lg:col-span-7 p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-[#241F5D]">My Club Memberships</h2>
              {myMembershipsQuery.isLoading ? (
                <LoadingRows count={3} />
              ) : myMembershipsQuery.data && myMembershipsQuery.data.memberships.length > 0 ? (
                <div className="divide-y divide-[#F0EEF6]">
                  {myMembershipsQuery.data.memberships.map((m) => (
                    <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <Link
                          to={`/portal/clubs/${m.clubId}`}
                          className="text-sm font-semibold text-[#18181B] hover:text-[#4F46E5] hover:underline"
                        >
                          {m.clubName ?? m.clubId}
                        </Link>
                        <p className="text-xs text-[#71717A]">
                          {m.positionTitle ? `Position: ${m.positionTitle}` : 'Member'}
                        </p>
                      </div>
                      <StatusText status={m.status} />
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="No club memberships yet"
                  description="Use an official SSP-XXX-XXXXXX join code on the Clubs page to request membership."
                  action={
                    <Link to="/portal/clubs">
                      <Button size="sm">Enter Join Code</Button>
                    </Link>
                  }
                />
              )}
            </Panel>

            <Panel className="lg:col-span-5 p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#241F5D]">Recommended Clubs</h2>
                <p className="text-xs text-[#71717A]">
                  Suggested from shared club participation without exposing private student records.
                </p>
              </div>
              {recommendationsQuery.isLoading ? (
                <LoadingRows count={2} />
              ) : recommendationsQuery.data && recommendationsQuery.data.recommendations.length > 0 ? (
                <div className="divide-y divide-[#F0EEF6]">
                  {recommendationsQuery.data.recommendations.map((rec) => (
                    <div key={rec.clubId} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#18181B]">{rec.club.name}</p>
                        <p className="text-xs text-[#71717A] tabular-nums">
                          {rec.club.category} · {rec.club.memberCount}/{rec.club.capacity} members
                        </p>
                      </div>
                      <Link to="/clubs">
                        <Button size="sm" variant="outline">
                          View
                        </Button>
                      </Link>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#71717A]">
                  Join a club to unlock graph-based recommendations for related organizations.
                </p>
              )}
            </Panel>
          </div>
        </div>
      )}
    </PortalLayout>
  );
}
