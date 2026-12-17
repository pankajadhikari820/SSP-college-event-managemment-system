import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Award, CheckCircle2, Download, HandHeart, QrCode, Search } from 'lucide-react';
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
  StatusText,
} from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/authContext';
import { downloadCertificatePdf } from '../../lib/certificatePdf';
import { formatISTDateTime } from '../../shared/ist';
import type {
  AttendanceRecord,
  CertificateRecord,
  Club,
  ClubMembership,
  EventRegistration,
  PositionAssignment,
  UserProfile,
} from '../../shared/types';

interface ActivityProfileResponse {
  student: UserProfile;
  memberships: ClubMembership[];
  positionHistory: PositionAssignment[];
  registrations: EventRegistration[];
  attendance: AttendanceRecord[];
  certificates: CertificateRecord[];
  summary: {
    verifiedParticipationCount: number;
    practiceAttendancePercentage: number;
    volunteeringCount: number;
    issuedCertificatesCount: number;
  };
}

export function ActivityProfilePage() {
  const { me } = useAuth();
  const role = me?.profile.role ?? 'student';

  const [studentIdInput, setStudentIdInput] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [clubId, setClubId] = useState('all');
  const [status, setStatus] = useState('all');
  const [position, setPosition] = useState('');
  const [semester, setSemester] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Committed query state for lookup button
  const [submittedStudentId, setSubmittedStudentId] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');

  const clubsQuery = useQuery({
    queryKey: ['portal-activity-clubs'],
    queryFn: () => apiFetch<{ clubs: Club[] }>('/api/clubs?pageSize=50'),
  });

  const profileQuery = useQuery({
    queryKey: [
      'portal-activity-profile',
      submittedStudentId,
      submittedSearch,
      clubId,
      status,
      position,
      semester,
      fromDate,
      toDate,
    ],
    queryFn: () => {
      const params = new URLSearchParams();
      if (submittedStudentId) params.set('studentId', submittedStudentId);
      if (submittedSearch) params.set('search', submittedSearch);
      if (clubId !== 'all') params.set('clubId', clubId);
      if (status !== 'all') params.set('status', status);
      if (position) params.set('position', position);
      if (semester) params.set('semester', semester);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      return apiFetch<ActivityProfileResponse>(`/api/activity-profile?${params.toString()}`);
    },
  });

  const data = profileQuery.data;

  return (
    <PortalLayout
      title="Student Activity Profile"
      subtitle="Clubs, position history, verified participation, practice attendance, volunteering, and certificates."
    >
      {/* Search & Filters */}
      <Panel glass className="p-5 space-y-4 ssp-fade-up">
        {(role === 'admin' || role === 'teacher') && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSubmittedStudentId(studentIdInput.trim());
              setSubmittedSearch(searchInput.trim());
            }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-3 pb-4 border-b border-[#F1EFF6]"
          >
            <div className="lg:col-span-4">
              <FieldLabel>Exact Student ID (Binary Search)</FieldLabel>
              <Input
                value={studentIdInput}
                onChange={(e) => setStudentIdInput(e.target.value)}
                placeholder="e.g. SSP24001"
                className="font-mono"
              />
            </div>
            <div className="lg:col-span-6">
              <FieldLabel>Or Search by Name / Email</FieldLabel>
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Student name or campus email..."
              />
            </div>
            <div className="lg:col-span-2 flex items-end">
              <Button type="submit" className="w-full">
                <Search className="w-4 h-4 shrink-0" />
                Lookup
              </Button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3">
          <div>
            <FieldLabel>Club</FieldLabel>
            <SelectInput value={clubId} onChange={(e) => setClubId(e.target.value)}>
              <option value="all">All Clubs</option>
              {(clubsQuery.data?.clubs ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectInput>
          </div>
          <div>
            <FieldLabel>Membership Status</FieldLabel>
            <SelectInput value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
              <option value="former">Former</option>
              <option value="suspended">Suspended</option>
            </SelectInput>
          </div>
          <div>
            <FieldLabel>Position Filter</FieldLabel>
            <Input
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              placeholder="e.g. President"
            />
          </div>
          <div>
            <FieldLabel>Semester</FieldLabel>
            <SelectInput value={semester} onChange={(e) => setSemester(e.target.value)}>
              <option value="">All Semesters</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={String(s)}>
                  Semester {s}
                </option>
              ))}
            </SelectInput>
          </div>
          <div>
            <FieldLabel>From Date (IST)</FieldLabel>
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div>
            <FieldLabel>To Date (IST)</FieldLabel>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>
      </Panel>

      {profileQuery.isLoading ? (
        <LoadingRows count={4} />
      ) : profileQuery.isError ? (
        <ErrorBanner
          message={profileQuery.error.message}
          onRetry={() => void profileQuery.refetch()}
        />
      ) : data ? (
        <div className="space-y-6 ssp-fade-up">
          {/* Student Header */}
          <Panel glass className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-white/95 via-[#FAF8FF]/90 to-[#EEF2FF]/75">
            <div className="min-w-0">
              <p className="font-hand text-xl text-[#4F46E5] leading-none mb-1">Verified Portfolio</p>
              <h2 className="text-xl font-bold text-[#241F5D] break-words">{data.student.name}</h2>
              <p className="text-xs text-[#71717A] mt-1 break-all">
                <span className="font-mono font-semibold text-[#18181B]">
                  {data.student.studentId || 'No Student ID'}
                </span>
                {' · '}
                {data.student.email}
                {data.student.department ? ` · ${data.student.department}` : ''}
                {data.student.semester ? ` · Sem ${data.student.semester}` : ''}
              </p>
            </div>
            <StatusText status={data.student.disabled ? 'disabled' : 'active'} />
          </Panel>

          {/* Metrics Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Verified Event Participation"
              value={data.summary.verifiedParticipationCount}
              icon={<CheckCircle2 className="w-5 h-5 shrink-0" />}
              tone="emerald"
            />
            <StatCard
              label="Practice Attendance %"
              value={`${data.summary.practiceAttendancePercentage}%`}
              icon={<QrCode className="w-5 h-5 shrink-0" />}
              tone="indigo"
            />
            <StatCard
              label="Volunteering Records"
              value={data.summary.volunteeringCount}
              icon={<HandHeart className="w-5 h-5 shrink-0" />}
              tone="violet"
            />
            <StatCard
              label="Issued Certificates"
              value={data.summary.issuedCertificatesCount}
              icon={<Award className="w-5 h-5 shrink-0" />}
              tone="amber"
            />
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* Memberships */}
            <Panel className="p-5 sm:p-6 space-y-3">
              <h3 className="text-sm font-bold text-[#241F5D]">Club Memberships</h3>
              {data.memberships.length > 0 ? (
                <div className="divide-y divide-[#F1EFF6] text-xs">
                  {data.memberships.map((m) => (
                    <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#18181B]">{m.clubName ?? m.clubId}</p>
                        <p className="text-[#71717A]">{m.positionTitle || 'Member'}</p>
                      </div>
                      <StatusText status={m.status} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#71717A]">No club memberships match these filters.</p>
              )}
            </Panel>

            {/* Position History */}
            <Panel className="p-5 sm:p-6 space-y-3">
              <h3 className="text-sm font-bold text-[#241F5D]">Officer Position History</h3>
              {data.positionHistory.length > 0 ? (
                <div className="divide-y divide-[#F1EFF6] text-xs">
                  {data.positionHistory.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#18181B]">{p.positionTitle}</p>
                        <p className="text-[#71717A] tabular-nums">
                          {formatISTDateTime(p.startedAt)}
                          {p.endedAt ? ` to ${formatISTDateTime(p.endedAt)}` : ' (Current)'}
                        </p>
                      </div>
                      <StatusText status={p.active ? 'active' : 'former'} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#71717A]">No officer positions recorded.</p>
              )}
            </Panel>
          </div>

          {/* Registrations & Attendance */}
          <div className="grid lg:grid-cols-2 gap-6">
            <Panel className="p-5 sm:p-6 space-y-3">
              <h3 className="text-sm font-bold text-[#241F5D]">
                Event Registrations ({data.registrations.length})
              </h3>
              {data.registrations.length > 0 ? (
                <div className="divide-y divide-[#F1EFF6] text-xs">
                  {data.registrations.map((r) => (
                    <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#18181B] break-words">
                          {r.eventTitle ?? r.eventId}
                        </p>
                        <p className="text-[#71717A] font-mono break-all">
                          {r.confirmationId} · {formatISTDateTime(r.createdAt)}
                        </p>
                      </div>
                      <StatusText status={r.status} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#71717A]">No event registrations in this date range.</p>
              )}
            </Panel>

            <Panel className="p-5 sm:p-6 space-y-3">
              <h3 className="text-sm font-bold text-[#241F5D]">
                Verified Attendance Records ({data.attendance.length})
              </h3>
              {data.attendance.length > 0 ? (
                <div className="divide-y divide-[#F1EFF6] text-xs">
                  {data.attendance.map((a) => (
                    <div key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#18181B]">{a.targetTitle}</p>
                        <p className="text-[#71717A] tabular-nums">
                          {a.type} · {formatISTDateTime(a.checkedInAt)}
                        </p>
                      </div>
                      <span className="text-[#71717A] capitalize">{a.method.replace('_', ' ')}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#71717A]">No attendance check-ins in this range.</p>
              )}
            </Panel>
          </div>

          {/* Certificates */}
          <Panel className="p-5 sm:p-6 space-y-3">
            <h3 className="text-sm font-bold text-[#241F5D]">
              Certificates ({data.certificates.length})
            </h3>
            {data.certificates.length > 0 ? (
              <div className="divide-y divide-[#F1EFF6] text-xs">
                {data.certificates.map((c) => (
                  <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#241F5D] break-words">
                        {c.eventTitle} ({c.type === 'custom' && c.customTitle ? c.customTitle : c.type})
                      </p>
                      <p className="text-[#71717A] font-mono break-all">
                        {c.certificateNumber}
                        {c.issuedAt ? ` · Issued ${formatISTDateTime(c.issuedAt)}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusText status={c.status} />
                      {c.status === 'issued' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void downloadCertificatePdf(c)}
                        >
                          <Download className="w-4 h-4 shrink-0" />
                          PDF
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                title="No certificates found"
                description="Issued certificates appear here once verified by coordinator and approved by Admin."
              />
            )}
          </Panel>
        </div>
      ) : null}
    </PortalLayout>
  );
}
