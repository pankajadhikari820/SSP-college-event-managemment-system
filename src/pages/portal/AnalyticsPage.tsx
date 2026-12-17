import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, Building2, Calendar, CheckCircle2, Download, Printer, QrCode, Users } from 'lucide-react';
import { PortalLayout } from './PortalLayout';
import {
  Button,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingRows,
  Panel,
  SelectInput,
  StatCard,
} from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/authContext';
import { downloadCsv } from '../../lib/csvExport';
import type { Club } from '../../shared/types';

interface AnalyticsResponse {
  totals: {
    clubs: number;
    members: number;
    events: number;
    registrations: number;
    attendanceCheckIns: number;
    issuedCertificates: number;
  };
  attendanceTrend: Array<{ month: string; checkIns: number }>;
  participationBySemester: Array<{ semester: string; count: number }>;
  mostActiveClubs: Array<{ id: string; name: string; members: number; events: number }>;
  connectedGroups: Array<Array<{ id: string; name: string }>>;
}

export function AnalyticsPage() {
  const { me } = useAuth();
  const role = me?.profile.role ?? 'student';
  const [clubId, setClubId] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const clubsQuery = useQuery({
    queryKey: ['portal-analytics-clubs'],
    queryFn: () => apiFetch<{ clubs: Club[] }>('/api/clubs?pageSize=50'),
  });

  const analyticsQuery = useQuery({
    queryKey: ['portal-analytics', clubId, fromDate, toDate],
    queryFn: () => {
      const params = new URLSearchParams();
      if (clubId !== 'all') params.set('clubId', clubId);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      return apiFetch<AnalyticsResponse>(`/api/analytics?${params.toString()}`);
    },
  });

  const data = analyticsQuery.data;

  return (
    <PortalLayout
      title="Campus Analytics & Reports"
      subtitle="Live Firestore metrics across memberships, events, attendance trends, and club networks."
      actions={
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button
            size="sm"
            variant="outline"
            disabled={!data}
            onClick={() =>
              data &&
              downloadCsv(
                'ssp_campus_analytics.csv',
                ['Club', 'Members', 'Events Hosted'],
                data.mostActiveClubs.map((c) => [c.name, c.members, c.events]),
              )
            }
          >
            <Download className="w-4 h-4 shrink-0" />
            Export CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="w-4 h-4 shrink-0" />
            Print Report
          </Button>
        </div>
      }
    >
      {/* Filters */}
      <Panel className="p-4 print:hidden">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div>
            <FieldLabel>Club Scope</FieldLabel>
            <SelectInput value={clubId} onChange={(e) => setClubId(e.target.value)}>
              <option value="all">All Active Clubs</option>
              {(clubsQuery.data?.clubs ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectInput>
          </div>
          <div>
            <FieldLabel>From Date</FieldLabel>
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div>
            <FieldLabel>To Date</FieldLabel>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>
      </Panel>

      {analyticsQuery.isLoading ? (
        <LoadingRows count={4} />
      ) : analyticsQuery.isError ? (
        <ErrorBanner
          message={analyticsQuery.error.message}
          onRetry={() => void analyticsQuery.refetch()}
        />
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            <StatCard label="Active Clubs" value={data.totals.clubs} icon={<Building2 className="w-4 h-4" />} />
            <StatCard label="Approved Members" value={data.totals.members} icon={<Users className="w-4 h-4" />} />
            <StatCard label="Total Events" value={data.totals.events} icon={<Calendar className="w-4 h-4" />} />
            <StatCard label="Confirmed Regs" value={data.totals.registrations} icon={<CheckCircle2 className="w-4 h-4" />} />
            <StatCard label="Check-Ins" value={data.totals.attendanceCheckIns} icon={<QrCode className="w-4 h-4" />} />
            <StatCard label="Certificates" value={data.totals.issuedCertificates} icon={<Award className="w-4 h-4" />} />
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <Panel className="p-5 space-y-4 min-w-0 overflow-hidden">
              <h2 className="text-sm font-bold text-[#312E81]">Monthly Attendance Trend</h2>
              {data.attendanceTrend.length > 0 ? (
                <div className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <LineChart data={data.attendanceTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                      <Tooltip />
                      <Line
                        type="monotone"
                        dataKey="checkIns"
                        stroke="#4F46E5"
                        strokeWidth={2.5}
                        dot={{ fill: '#D4A017', stroke: '#312E81', r: 4 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  title="No attendance trend data"
                  description="Verified check-ins will populate this monthly trend chart."
                />
              )}
            </Panel>

            <Panel className="p-5 space-y-4 min-w-0 overflow-hidden">
              <h2 className="text-sm font-bold text-[#312E81]">Participation by Semester</h2>
              {data.participationBySemester.length > 0 ? (
                <div className="h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={data.participationBySemester}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="semester" tick={{ fontSize: 12, fill: '#64748B' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#312E81" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState
                  title="No semester breakdown yet"
                  description="Student check-ins grouped by semester appear here."
                />
              )}
            </Panel>
          </div>

          <Panel className="p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#312E81]">Most Active Clubs</h2>
            {data.mostActiveClubs.length > 0 ? (
              <>
                <div className="md:hidden space-y-2.5">
                  {data.mostActiveClubs.map((c) => (
                    <div key={c.id} className="rounded-xl border border-slate-200 p-3.5 text-xs flex items-center justify-between gap-3">
                      <span className="font-semibold text-[#0F172A]">{c.name}</span>
                      <span className="text-[#64748B] tabular-nums shrink-0">
                        {c.members} members · {c.events} events
                      </span>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs text-[#64748B]">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Club Name</th>
                        <th className="py-2.5 px-3 font-semibold">Approved Members</th>
                        <th className="py-2.5 px-3 font-semibold">Events</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.mostActiveClubs.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2.5 px-3 font-medium text-[#312E81]">{c.name}</td>
                          <td className="py-2.5 px-3 tabular-nums text-[#0F172A]">{c.members}</td>
                          <td className="py-2.5 px-3 tabular-nums text-[#0F172A]">{c.events}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="text-xs text-[#64748B]">No active clubs recorded.</p>
            )}
          </Panel>

          {/* Admin-only Connected Club Groups (Graph DFS) */}
          {role === 'admin' && (
            <Panel className="p-5 space-y-3">
              <div>
                <h2 className="text-sm font-bold text-[#312E81]">
                  Connected Club Networks (Graph DFS Components)
                </h2>
                <p className="text-xs text-[#64748B]">
                  Club clusters sharing approved student participation, computed without exposing
                  individual student records.
                </p>
              </div>
              {data.connectedGroups.length > 0 ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {data.connectedGroups.map((group, idx) => (
                    <div key={idx} className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5">
                      <p className="text-xs font-semibold text-[#312E81] mb-1">
                        Cluster #{idx + 1} ({group.length} club{group.length > 1 ? 's' : ''})
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {group.map((c) => c.name).join(' · ')}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">No club graph components found yet.</p>
              )}
            </Panel>
          )}
        </div>
      ) : null}
    </PortalLayout>
  );
}
