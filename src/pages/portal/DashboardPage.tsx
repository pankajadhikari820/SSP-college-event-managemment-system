import React from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowRight, BarChart3, Building2, CheckSquare, QrCode, Users } from 'lucide-react';
import { PortalLayout } from './PortalLayout';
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
import type { Club, ClubMembership, EventRegistration } from '../../shared/types';

export function DashboardPage() {
  const { me, activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const role = me?.profile.role ?? 'student';

  const clubsQuery = useQuery({
    queryKey: ['portal-dashboard-clubs'],
    queryFn: () => apiFetch<{ clubs: Club[]; total: number }>('/api/clubs?pageSize=6'),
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

  return (
    <PortalLayout
      title={`Welcome, ${me?.profile.name ?? ''}`}
      subtitle={`${role.toUpperCase()} Dashboard${activeWorkspace ? ` · Workspace: ${activeWorkspace.clubName}` : ''}`}
    >
      {/* Top Quick Links */}
      <div className="grid sm:grid-cols-3 gap-4">
        <StatCard
          label="Accessible Clubs"
          value={clubsQuery.data?.total ?? '—'}
          icon={<Building2 className="w-4 h-4" />}
          action={
            <Link
              to="/portal/clubs"
              className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#312E81] inline-flex items-center gap-1.5"
            >
              Manage or join clubs <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
          }
        />

        {role === 'student' ? (
          <>
            <StatCard
              label="My Club Memberships"
              value={myMembershipsQuery.data?.memberships.filter((m) => m.status === 'approved').length ?? '—'}
              icon={<Users className="w-4 h-4" />}
              action={
                <Link
                  to="/portal/activity-profile"
                  className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#312E81] inline-flex items-center gap-1.5"
                >
                  View activity profile <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              }
            />
            <StatCard
              label="Event Registrations"
              value={myRegsQuery.data?.registrations.filter((r) => r.status !== 'cancelled').length ?? '—'}
              icon={<QrCode className="w-4 h-4" />}
              action={
                <Link
                  to="/portal/attendance"
                  className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#312E81] inline-flex items-center gap-1.5"
                >
                  QR attendance check-in <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              }
            />
          </>
        ) : (
          <>
            <StatCard
              label="Pending Approvals (Priority Queue)"
              value={approvalsQuery.data?.approvals.length ?? '—'}
              icon={<CheckSquare className="w-4 h-4" />}
              action={
                <Link
                  to="/portal/events"
                  className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#312E81] inline-flex items-center gap-1.5"
                >
                  Open event approvals <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              }
            />
            <StatCard
              label="Campus Reports"
              value="Analytics"
              hint="Attendance & Activity"
              icon={<BarChart3 className="w-4 h-4" />}
              action={
                <Link
                  to="/portal/analytics"
                  className="min-h-[44px] text-xs font-semibold text-[#4F46E5] hover:text-[#312E81] inline-flex items-center gap-1.5"
                >
                  Open analytics <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              }
            />
          </>
        )}
      </div>

      {/* Admin / Teacher Priority Queue Approvals */}
      {(role === 'admin' || role === 'teacher') && (
        <div className="grid lg:grid-cols-12 gap-6">
          <Panel className="lg:col-span-8 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#312E81]">
                  Pending Approvals Queue (Ordered by Urgency)
                </h2>
                <p className="text-xs text-[#64748B]">
                  Earliest event schedules and oldest certificate submissions appear first.
                </p>
              </div>
            </div>
            {approvalsQuery.isLoading ? (
              <LoadingRows count={3} />
            ) : approvalsQuery.data && approvalsQuery.data.approvals.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {approvalsQuery.data.approvals.map((item) => (
                  <Link
                    key={`${item.kind}-${item.id}`}
                    to={item.link}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F8FAFC] px-2 rounded-lg"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">{item.title}</p>
                      <p className="text-xs text-[#64748B]">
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

          {role === 'admin' && (
            <Panel className="lg:col-span-4 p-5 space-y-4">
              <h2 className="text-base font-semibold text-[#312E81]">Governance Policy</h2>
              <p className="text-xs text-[#64748B] leading-relaxed">
                Control whether club events approved by a Faculty Coordinator also require final SSP
                Admin sign-off before publishing.
              </p>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-[#0F172A]">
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
            </Panel>
          )}
        </div>
      )}

      {/* Student Dashboard Details + Graph BFS Club Recommendations */}
      {role === 'student' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <Panel className="lg:col-span-7 p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#312E81]">My Club Memberships</h2>
            {myMembershipsQuery.isLoading ? (
              <LoadingRows count={3} />
            ) : myMembershipsQuery.data && myMembershipsQuery.data.memberships.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {myMembershipsQuery.data.memberships.map((m) => (
                  <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <Link
                        to={`/portal/clubs/${m.clubId}`}
                        className="text-sm font-semibold text-[#0F172A] hover:text-[#4F46E5] hover:underline"
                      >
                        {m.clubName ?? m.clubId}
                      </Link>
                      <p className="text-xs text-[#64748B]">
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

          <Panel className="lg:col-span-5 p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#312E81]">Recommended Clubs</h2>
              <p className="text-xs text-[#64748B]">
                Suggested from shared club participation without exposing private student records.
              </p>
            </div>
            {recommendationsQuery.isLoading ? (
              <LoadingRows count={2} />
            ) : recommendationsQuery.data && recommendationsQuery.data.recommendations.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {recommendationsQuery.data.recommendations.map((rec) => (
                  <div key={rec.clubId} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">{rec.club.name}</p>
                      <p className="text-xs text-[#64748B]">
                        {rec.club.category} · {rec.club.memberCount}/{rec.club.capacity} members
                      </p>
                    </div>
                    <Link to="/clubs">
                      <Button size="sm" variant="outline">View</Button>
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">
                Join a club to unlock graph-based recommendations for related organizations.
              </p>
            )}
          </Panel>
        </div>
      )}
    </PortalLayout>
  );
}
