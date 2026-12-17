import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  MapPin,
  QrCode,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';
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
  StatusText,
} from '../../components/ui/primitives';
import { QrScanner } from '../../components/QrScanner';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/authContext';
import { downloadCsv } from '../../lib/csvExport';
import { mergeSort } from '../../dsa/MergeSort';
import { formatISTDateTime } from '../../shared/ist';
import type {
  AttendanceRecord,
  AttendanceSession,
  Club,
  EventRecord,
  PracticeSession,
} from '../../shared/types';

export function AttendancePage() {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const role = me?.profile.role ?? 'student';
  const myUid = me?.profile.uid ?? '';
  const canTakeAttendance =
    role === 'admin' ||
    role === 'teacher' ||
    (me?.workspaces ?? []).some((w) => w.permissions.includes('take_attendance'));
  const canViewReports =
    canTakeAttendance ||
    (me?.workspaces ?? []).some((w) => w.permissions.includes('view_reports'));
  const canManage = canViewReports;

  const deepTakeParam = searchParams.get('take');
  const deepTakeType =
    deepTakeParam === 'EVENT' || deepTakeParam === 'PRACTICE' ? deepTakeParam : null;
  const deepTargetId = searchParams.get('targetId');
  const deepHandledRef = useRef<string | null>(null);

  // Organizer: two-step "Take Attendance" modal
  const [openWindowModal, setOpenWindowModal] = useState(false);
  const [winStep, setWinStep] = useState<1 | 2>(1);
  const [winType, setWinType] = useState<'EVENT' | 'PRACTICE'>('EVENT');
  const [winTargetId, setWinTargetId] = useState('');
  const [winRadius, setWinRadius] = useState(100);
  const [winMaxAccuracy, setWinMaxAccuracy] = useState(150);

  // Active QR / Report Viewer state
  const [selectedSession, setSelectedSession] = useState<AttendanceSession | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrPayload, setQrPayload] = useState<string>('');
  const [qrSecondsLeft, setQrSecondsLeft] = useState<number>(10);
  const [sortBy, setSortBy] = useState<'checkedInAt_desc' | 'name_asc' | 'studentId_asc'>(
    'checkedInAt_desc',
  );

  // Manual correction state
  const [manualUid, setManualUid] = useState('');
  const [manualReason, setManualReason] = useState('');

  // Student check-in state
  const [gpsCoords, setGpsCoords] = useState<{
    lat: number;
    lng: number;
    accuracyMeters: number;
  } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const sessionsQuery = useQuery({
    queryKey: ['portal-attendance-sessions'],
    queryFn: () => apiFetch<{ sessions: AttendanceSession[] }>('/api/attendance/sessions'),
  });

  const myAttendanceQuery = useQuery({
    queryKey: ['portal-my-attendance'],
    enabled: role === 'student',
    queryFn: () => apiFetch<{ records: AttendanceRecord[] }>('/api/attendance/my'),
  });

  const clubsQuery = useQuery({
    queryKey: ['portal-attendance-clubs'],
    enabled: canManage,
    queryFn: () => apiFetch<{ clubs: Club[] }>('/api/clubs?pageSize=50'),
  });

  const eventsQuery = useQuery({
    queryKey: ['portal-attendance-events'],
    enabled:
      canTakeAttendance &&
      ((openWindowModal && winStep === 2 && winType === 'EVENT') || deepTakeType === 'EVENT'),
    queryFn: () => apiFetch<{ events: EventRecord[] }>('/api/events?status=ongoing&pageSize=50'),
  });

  const practiceQuery = useQuery({
    queryKey: ['portal-attendance-practice'],
    enabled:
      canTakeAttendance &&
      ((openWindowModal && winStep === 2 && winType === 'PRACTICE') ||
        deepTakeType === 'PRACTICE'),
    queryFn: () =>
      apiFetch<{ sessions: PracticeSession[] }>('/api/practice-sessions?status=approved'),
  });

  const managedClubIds = useMemo(() => {
    const clubs = clubsQuery.data?.clubs ?? [];
    if (role === 'teacher') {
      return new Set(clubs.filter((c) => c.facultyCoordinatorUid === myUid).map((c) => c.id));
    }
    if (role === 'student') {
      return new Set(
        (me?.workspaces ?? [])
          .filter((w) => w.permissions.includes('take_attendance'))
          .map((w) => w.clubId),
      );
    }
    return new Set(clubs.map((c) => c.id));
  }, [clubsQuery.data?.clubs, role, myUid, me?.workspaces]);

  const managedOngoingEvents = useMemo(() => {
    const list = eventsQuery.data?.events ?? [];
    return list.filter(
      (ev) =>
        ev.status === 'ongoing' &&
        (role === 'admin' || (ev.clubId ? managedClubIds.has(ev.clubId) : false)),
    );
  }, [eventsQuery.data?.events, role, managedClubIds]);

  const managedPracticeSessions = useMemo(() => {
    const list = practiceQuery.data?.sessions ?? [];
    return list.filter(
      (ps) => ps.status === 'approved' && (role === 'admin' || managedClubIds.has(ps.clubId)),
    );
  }, [practiceQuery.data?.sessions, role, managedClubIds]);

  const canOperateSelectedSession = useMemo(() => {
    if (!selectedSession || !canTakeAttendance) return false;
    if (role === 'admin') return true;
    if (!selectedSession.clubId) return false;
    return managedClubIds.has(selectedSession.clubId);
  }, [selectedSession, canTakeAttendance, role, managedClubIds]);

  const recordsQuery = useQuery({
    queryKey: ['portal-attendance-records', selectedSession?.id, sortBy],
    enabled: Boolean(selectedSession && canManage),
    refetchInterval: selectedSession?.active && canManage ? 3000 : false,
    queryFn: () =>
      apiFetch<{
        records: AttendanceRecord[];
        session: AttendanceSession;
        eligibleStudents?: Array<{ uid: string; name: string; email: string; studentId: string | null }>;
      }>(`/api/attendance/sessions/${selectedSession!.id}/records?sort=${sortBy}`),
  });

  // Client-side MergeSort confirmation so sorting works instantaneously even before refetch
  const sortedRecords = useMemo(() => {
    const raw = recordsQuery.data?.records ?? [];
    return mergeSort(raw, (a, b) => {
      if (sortBy === 'name_asc') return (a.student?.name ?? '').localeCompare(b.student?.name ?? '');
      if (sortBy === 'studentId_asc') {
        return (a.student?.studentId ?? '').localeCompare(b.student?.studentId ?? '');
      }
      return b.checkedInAt.localeCompare(a.checkedInAt);
    });
  }, [recordsQuery.data?.records, sortBy]);

  // 10-second rotating HMAC QR poller
  useEffect(() => {
    if (!selectedSession || !selectedSession.active || !canOperateSelectedSession) {
      setQrDataUrl(null);
      setQrPayload('');
      return;
    }

    let cancelled = false;
    let inFlight = false;
    let expiresAtMs = Date.now() + 10_000;

    const fetchQr = async () => {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        const res = await apiFetch<{ payload: string; expiresAtMs: number }>(
          `/api/attendance/sessions/${selectedSession.id}/qr`,
        );
        if (cancelled) return;
        expiresAtMs = res.expiresAtMs;
        setQrSecondsLeft(Math.max(0, Math.ceil((res.expiresAtMs - Date.now()) / 1000)));
        setQrPayload(res.payload);
        const url = await QRCode.toDataURL(res.payload, {
          width: 260,
          margin: 1,
          color: { dark: '#241F5D', light: '#FFFFFF' },
        });
        if (!cancelled) setQrDataUrl(url);
      } catch {
        // Session may have been closed
      } finally {
        inFlight = false;
      }
    };

    void fetchQr();
    const tick = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000));
      setQrSecondsLeft(remaining);
      if (Date.now() >= expiresAtMs - 300) {
        void fetchQr();
      }
    }, 500);

    return () => {
      cancelled = true;
      window.clearInterval(tick);
    };
  }, [selectedSession, canOperateSelectedSession]);

  const requestLocation = () => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
        });
        setLocating(false);
        toast.success(`GPS locked (±${Math.round(pos.coords.accuracy)}m accuracy)`);
      },
      (err) => {
        setLocating(false);
        if (err.code === 1) {
          setGpsError(
            'Location permission was denied. Enable browser location access and click Retry, or ask an organizer for audited manual check-in.',
          );
        } else if (err.code === 2) {
          setGpsError(
            'Current position is unavailable from device GPS/network. Move near an open area and click Retry.',
          );
        } else if (err.code === 3) {
          setGpsError(
            'High-accuracy GPS lookup timed out. Click Retry to acquire a fresh location fix.',
          );
        } else {
          setGpsError(`Unable to acquire GPS fix: ${err.message}`);
        }
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  };

  const openSessionMutation = useMutation({
    mutationFn: (override?: {
      type: 'EVENT' | 'PRACTICE';
      targetId: string;
      radiusMeters: number;
      maxGpsAccuracyMeters: number;
    }) =>
      apiFetch<{ session: AttendanceSession }>('/api/attendance/sessions', {
        method: 'POST',
        body: JSON.stringify(
          override ?? {
            type: winType,
            targetId: winTargetId,
            radiusMeters: winRadius,
            maxGpsAccuracyMeters: winMaxAccuracy,
          },
        ),
      }),
    onSuccess: (data) => {
      toast.success('Attendance window opened');
      setOpenWindowModal(false);
      setSelectedSession(data.session);
      void queryClient.invalidateQueries({ queryKey: ['portal-attendance-sessions'] });
    },
    onError: (err) => toast.error(err.message),
  });

  useEffect(() => {
    if (!deepTakeType || !deepTargetId || !canTakeAttendance) return;
    const key = `${deepTakeType}:${deepTargetId}`;
    if (deepHandledRef.current === key) return;
    if (sessionsQuery.isLoading || clubsQuery.isLoading) return;

    const existingActive = (sessionsQuery.data?.sessions ?? []).find(
      (s) => s.active && s.type === deepTakeType && s.targetId === deepTargetId,
    );
    if (existingActive) {
      deepHandledRef.current = key;
      setSelectedSession(existingActive);
      setSearchParams({}, { replace: true });
      return;
    }

    if (deepTakeType === 'EVENT') {
      if (eventsQuery.isLoading || !eventsQuery.data) return;
      const ev = managedOngoingEvents.find((e) => e.id === deepTargetId);
      deepHandledRef.current = key;
      setSearchParams({}, { replace: true });
      if (!ev) {
        toast.error('Ongoing event not found or not managed by you.');
        return;
      }
      openSessionMutation.mutate({
        type: 'EVENT',
        targetId: ev.id,
        radiusMeters: ev.venue.radiusMeters || 100,
        maxGpsAccuracyMeters: 150,
      });
    } else {
      if (practiceQuery.isLoading || !practiceQuery.data) return;
      const ps = managedPracticeSessions.find((p) => p.id === deepTargetId);
      deepHandledRef.current = key;
      setSearchParams({}, { replace: true });
      if (!ps) {
        toast.error('Approved practice session not found or not managed by you.');
        return;
      }
      openSessionMutation.mutate({
        type: 'PRACTICE',
        targetId: ps.id,
        radiusMeters: ps.venue.radiusMeters || 100,
        maxGpsAccuracyMeters: 150,
      });
    }
  }, [
    deepTakeType,
    deepTargetId,
    canTakeAttendance,
    sessionsQuery.isLoading,
    sessionsQuery.data,
    clubsQuery.isLoading,
    eventsQuery.isLoading,
    eventsQuery.data,
    practiceQuery.isLoading,
    practiceQuery.data,
    managedOngoingEvents,
    managedPracticeSessions,
    setSearchParams,
    openSessionMutation,
  ]);

  const closeSessionMutation = useMutation({
    mutationFn: (sessionId: string) =>
      apiFetch(`/api/attendance/sessions/${sessionId}/close`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Attendance window closed');
      setSelectedSession((prev) => (prev ? { ...prev, active: false } : null));
      void queryClient.invalidateQueries({ queryKey: ['portal-attendance-sessions'] });
    },
    onError: (err) => toast.error(err.message),
  });

  const checkInMutation = useMutation({
    mutationFn: (qrPayloadStr: string) => {
      if (!gpsCoords) {
        throw new Error('Acquire your GPS location before scanning or submitting the QR.');
      }
      return apiFetch<{ attendance: AttendanceRecord }>('/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          qrPayload: qrPayloadStr,
          lat: gpsCoords.lat,
          lng: gpsCoords.lng,
          accuracyMeters: gpsCoords.accuracyMeters,
        }),
      });
    },
    onSuccess: (data) => {
      toast.success(`Attendance verified for "${data.attendance.targetTitle}"!`);
      void queryClient.invalidateQueries({ queryKey: ['portal-my-attendance'] });
    },
    onError: (err) => toast.error(err.message),
  });

  const manualCorrectionMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/attendance/sessions/${selectedSession!.id}/manual`, {
        method: 'POST',
        body: JSON.stringify({ uid: manualUid, reason: manualReason }),
      }),
    onSuccess: () => {
      toast.success('Manual attendance recorded and logged to Audit Logs');
      setManualUid('');
      setManualReason('');
      void queryClient.invalidateQueries({
        queryKey: ['portal-attendance-records', selectedSession?.id],
      });
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <PortalLayout
      title="QR & GPS Attendance"
      subtitle="10-second HMAC rotating QR tokens with Haversine geofence verification."
      actions={
        canTakeAttendance ? (
          <Button
            size="sm"
            onClick={() => {
              setWinStep(1);
              setWinTargetId('');
              setOpenWindowModal(true);
            }}
          >
            <QrCode className="w-4 h-4" />
            Take Attendance
          </Button>
        ) : undefined
      }
    >
      {/* Student Check-In Panel */}
      {role === 'student' && (
        <div className="grid lg:grid-cols-12 gap-6 ssp-fade-up">
          <Panel glass className="lg:col-span-7 p-6 space-y-5">
            <div>
              <p className="font-hand text-xl text-[#4F46E5] leading-none mb-1">Venue Check-In</p>
              <h2 className="text-base font-bold text-[#241F5D]">Check In to Active Session</h2>
              <p className="text-xs text-[#71717A] mt-1">
                Step 1: Verify your GPS location near the venue. Step 2: Scan the organizer&apos;s
                10-second QR code.
              </p>
            </div>

            <div className="rounded-2xl border border-[#E6E3EE] bg-[#FAF8F5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <p className="font-semibold text-[#241F5D]">Step 1: Venue Location Check</p>
                  {gpsCoords ? (
                    <p className="font-mono text-emerald-700 mt-0.5 tabular-nums">
                      Locked: {gpsCoords.lat.toFixed(5)}, {gpsCoords.lng.toFixed(5)} (±
                      {Math.round(gpsCoords.accuracyMeters)}m)
                    </p>
                  ) : (
                    <p className="text-[#71717A] mt-0.5">GPS coordinates not acquired yet.</p>
                  )}
                </div>
                <Button size="sm" variant="outline" disabled={locating} onClick={requestLocation}>
                  <MapPin className="w-4 h-4 text-[#4F46E5]" />
                  {locating ? 'Locating...' : gpsCoords ? 'Refresh GPS' : 'Share Location'}
                </Button>
              </div>
              {gpsError && (
                <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{gpsError}</span>
                  </div>
                  <Button size="sm" variant="outline" disabled={locating} onClick={requestLocation}>
                    Retry
                  </Button>
                </div>
              )}
            </div>

            <QrScanner
              disabled={!gpsCoords || checkInMutation.isPending}
              onScan={(payload) => checkInMutation.mutate(payload)}
            />
          </Panel>

          <Panel className="lg:col-span-5 p-6 space-y-4">
            <h2 className="text-base font-bold text-[#241F5D]">My Attendance History</h2>
            {myAttendanceQuery.isLoading ? (
              <LoadingRows count={3} />
            ) : myAttendanceQuery.data && myAttendanceQuery.data.records.length > 0 ? (
              <div className="divide-y divide-[#F1EFF6]">
                {myAttendanceQuery.data.records.map((rec) => (
                  <div key={rec.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-[#18181B]">{rec.targetTitle}</span>
                      <StatusText status="approved" />
                    </div>
                    <p className="text-xs text-[#71717A] tabular-nums">
                      {rec.type} · {formatISTDateTime(rec.checkedInAt)}
                      {rec.distanceMeters !== null && rec.distanceMeters !== undefined
                        ? ` · ${rec.distanceMeters}m from venue`
                        : ' · Manual correction'}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                title="No attendance check-ins yet"
                description="Your verified event and practice check-ins will appear here."
              />
            )}
          </Panel>
        </div>
      )}

      {/* Attendance Sessions & Organizer Console */}
      <div className="space-y-4 ssp-fade-up">
        <h2 className="text-base font-bold text-[#241F5D]">
          {canManage ? 'Attendance Sessions & Live QR Console' : 'Recent Attendance Windows'}
        </h2>
        {sessionsQuery.isLoading ? (
          <LoadingRows count={3} />
        ) : sessionsQuery.isError ? (
          <ErrorBanner
            message={sessionsQuery.error.message}
            onRetry={() => void sessionsQuery.refetch()}
          />
        ) : sessionsQuery.data && sessionsQuery.data.sessions.length > 0 ? (
          <Panel className="divide-y divide-[#F1EFF6] overflow-hidden">
            {sessionsQuery.data.sessions.map((s) => (
              <div key={s.id} className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-[#FAF8FC] transition-colors">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#18181B]">{s.targetTitle}</span>
                    <StatusText status={s.active ? 'active' : 'completed'} />
                  </div>
                  <p className="text-xs text-[#71717A] tabular-nums">
                    {s.type} · {s.venue.name} ({s.venue.radiusMeters}m geofence) · Opened{' '}
                    {formatISTDateTime(s.openedAt)}
                  </p>
                </div>
                {canManage && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={() => setSelectedSession(s)}>
                      {s.active && canTakeAttendance ? 'Open Live QR & Roster' : 'View Attendance Report'}
                    </Button>
                    {s.active &&
                      (role === 'admin' || (s.clubId && managedClubIds.has(s.clubId))) &&
                      canTakeAttendance && (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={closeSessionMutation.isPending}
                          onClick={() => closeSessionMutation.mutate(s.id)}
                        >
                          <XCircle className="w-4 h-4 shrink-0" />
                          Close
                        </Button>
                      )}
                  </div>
                )}
              </div>
            ))}
          </Panel>
        ) : (
          <EmptyState
            title="No attendance windows yet"
            description="Organizers can open a QR + GPS attendance window for ongoing events or approved practice sessions."
          />
        )}
      </div>

      {/* Live Rotating QR + Attendance Report Modal */}
      <Modal
        open={Boolean(selectedSession && canManage)}
        onOpenChange={(open) => !open && setSelectedSession(null)}
        title={selectedSession?.targetTitle ?? 'Attendance Console'}
        description={
          selectedSession
            ? `${selectedSession.type} · Geofence ${selectedSession.venue.radiusMeters}m`
            : ''
        }
        maxWidth="max-w-4xl"
      >
        {selectedSession && (
          <div className="space-y-6">
            {selectedSession.active && canOperateSelectedSession && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center rounded-2xl border border-[#E7E5EC] bg-[#FAF8F5] p-4 sm:p-5">
                <div className="lg:col-span-5 flex flex-col items-center">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="10-second rotating attendance QR"
                      className="w-52 max-w-full aspect-square rounded-2xl border border-[#E7E5EC] bg-white p-2.5 shadow-sm"
                    />
                  ) : (
                    <div className="w-52 max-w-full aspect-square rounded-2xl border border-[#E7E5EC] bg-white flex flex-col items-center justify-center text-xs font-medium text-[#71717A] gap-2">
                      <QrCode className="w-6 h-6 text-[#4F46E5]" />
                      <span>Generating 10s QR...</span>
                    </div>
                  )}
                </div>
                <div className="lg:col-span-7 space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#241F5D]">Live Rotating QR Token</span>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums">
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1">
                        <Users className="w-3.5 h-3.5" />
                        {sortedRecords.length} checked in
                      </span>
                      <span className="font-mono text-[#B45309]">
                        Rotates in {qrSecondsLeft}s
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-[#52525B] leading-relaxed">
                    Derived with HMAC-SHA256 from the session seed for the active 10-second time
                    slot, with the active SHA-256 token hash validated by Firestore rules. Keep this
                    console open while check-ins run; expired screenshots are rejected.
                  </p>
                  {qrPayload && (
                    <div className="flex items-center gap-2">
                      <Input
                        readOnly
                        value={qrPayload}
                        aria-label="Active rotating QR token payload"
                        className="font-mono bg-white"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label="Copy active QR token"
                        title="Copy active QR token"
                        onClick={() => {
                          void navigator.clipboard.writeText(qrPayload);
                          toast.success('Copied active QR token');
                        }}
                      >
                        <Copy className="w-4 h-4 shrink-0" />
                      </Button>
                    </div>
                  )}
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => closeSessionMutation.mutate(selectedSession.id)}
                  >
                    Close Attendance Window
                  </Button>
                </div>
              </div>
            )}

            {/* Attendance Records (MergeSort + CSV export) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#241F5D]">
                  Verified Attendance Records ({sortedRecords.length})
                </h3>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <SelectInput
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(
                        e.target.value as 'checkedInAt_desc' | 'name_asc' | 'studentId_asc',
                      )
                    }
                    className="w-full sm:w-52"
                    aria-label="Sort attendance records"
                  >
                    <option value="checkedInAt_desc">Latest Check-In</option>
                    <option value="name_asc">Student Name (A–Z)</option>
                    <option value="studentId_asc">Student ID (A–Z)</option>
                  </SelectInput>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={sortedRecords.length === 0}
                    onClick={() =>
                      downloadCsv(
                        `attendance_${selectedSession.id}.csv`,
                        ['Name', 'Student ID', 'Email', 'Method', 'Distance (m)', 'Reason', 'Checked In (IST)'],
                        sortedRecords.map((r) => [
                          r.student?.name ?? r.uid,
                          r.student?.studentId ?? '',
                          r.student?.email ?? '',
                          r.method,
                          r.distanceMeters ?? '',
                          r.manualReason ?? '',
                          formatISTDateTime(r.checkedInAt),
                        ]),
                      )
                    }
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    Export CSV
                  </Button>
                </div>
              </div>

              {recordsQuery.isLoading ? (
                <LoadingRows count={3} />
              ) : sortedRecords.length > 0 ? (
                <>
                  <div className="md:hidden space-y-2.5">
                    {sortedRecords.map((r) => (
                      <div key={r.id} className="rounded-2xl border border-[#E7E5EC] bg-white p-3.5 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#18181B]">{r.student?.name ?? r.uid}</span>
                          <span className="font-mono text-[#4F46E5]">{r.student?.studentId || '—'}</span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[#71717A]">
                          <span className="capitalize">
                            {r.method.replace('_', ' ')}
                            {r.manualReason ? ` (${r.manualReason})` : ''}
                          </span>
                          <span className="tabular-nums">
                            {r.distanceMeters !== null && r.distanceMeters !== undefined
                              ? `${r.distanceMeters}m`
                              : '—'}
                          </span>
                        </div>
                        <p className="text-xs text-[#71717A] tabular-nums">
                          {formatISTDateTime(r.checkedInAt)}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="hidden md:block overflow-x-auto border border-[#E7E5EC] rounded-2xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAF8F5] border-b border-[#E7E5EC] text-[#71717A]">
                        <tr>
                          <th className="py-3 px-3.5 font-semibold">Student</th>
                          <th className="py-3 px-3.5 font-semibold">Student ID</th>
                          <th className="py-3 px-3.5 font-semibold">Method</th>
                          <th className="py-3 px-3.5 font-semibold">Distance</th>
                          <th className="py-3 px-3.5 font-semibold">Timestamp (IST)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1EFF6] bg-white">
                        {sortedRecords.map((r) => (
                          <tr key={r.id} className="hover:bg-[#FAF8FC] transition-colors">
                            <td className="py-3 px-3.5 font-medium text-[#18181B]">
                              {r.student?.name ?? r.uid}
                            </td>
                            <td className="py-3 px-3.5 font-mono text-[#18181B]">{r.student?.studentId || '—'}</td>
                            <td className="py-3 px-3.5 capitalize text-[#52525B]">
                              {r.method.replace('_', ' ')}
                              {r.manualReason ? ` (${r.manualReason})` : ''}
                            </td>
                            <td className="py-3 px-3.5 tabular-nums text-[#18181B]">
                              {r.distanceMeters !== null && r.distanceMeters !== undefined
                                ? `${r.distanceMeters}m`
                                : '—'}
                            </td>
                            <td className="py-3 px-3.5 tabular-nums text-[#71717A]">
                              {formatISTDateTime(r.checkedInAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <EmptyState
                  title="No check-ins recorded yet"
                  description="Verified QR+GPS check-ins and audited manual corrections will appear here."
                />
              )}
            </div>

            {/* Audited Manual Correction Form */}
            {canOperateSelectedSession && (
              <div className="rounded-2xl border border-[#E7E5EC] bg-[#FAF8F5] p-4 space-y-3">
                <h4 className="text-xs font-bold text-[#241F5D]">
                  Manual Attendance Correction (Audited)
                </h4>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <SelectInput value={manualUid} onChange={(e) => setManualUid(e.target.value)}>
                    <option value="">Select eligible student...</option>
                    {(recordsQuery.data?.eligibleStudents ?? []).map((st) => (
                      <option key={st.uid} value={st.uid}>
                        {st.name} ({st.studentId || st.email})
                      </option>
                    ))}
                  </SelectInput>
                  <Input
                    value={manualReason}
                    onChange={(e) => setManualReason(e.target.value)}
                    placeholder="Required audit reason (e.g. Phone battery died)"
                  />
                  <div className="lg:col-span-2 flex justify-end">
                    <Button
                      size="sm"
                      disabled={
                        !manualUid ||
                        manualReason.trim().length < 5 ||
                        manualCorrectionMutation.isPending
                      }
                      onClick={() => manualCorrectionMutation.mutate()}
                    >
                      Record Manual Attendance
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Two-Step Take Attendance Modal */}
      <Modal
        open={openWindowModal}
        onOpenChange={(open) => {
          setOpenWindowModal(open);
          if (!open) {
            setWinStep(1);
            setWinTargetId('');
          }
        }}
        title="Take Attendance"
        description={
          winStep === 1
            ? 'Step 1 of 2: Choose whether you are taking attendance for a practice session or an ongoing event.'
            : `Step 2 of 2: Select a managed ${winType === 'EVENT' ? 'ongoing event' : 'approved practice session'} to launch the 10-second QR screen.`
        }
      >
        {winStep === 1 ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setWinType('PRACTICE');
                  setWinTargetId('');
                  setWinStep(2);
                }}
                className="text-left rounded-2xl border border-[#E7E5EC] bg-white hover:border-[#4F46E5] hover:bg-[#F7F5FC] p-4 space-y-2 transition-colors cursor-pointer"
              >
                <div className="w-9 h-9 rounded-xl bg-[#F3E8FF] text-[#6D28D9] flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#241F5D]">Practice Session</p>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    Approved club practice sessions you coordinate or manage.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setWinType('EVENT');
                  setWinTargetId('');
                  setWinStep(2);
                }}
                className="text-left rounded-2xl border border-[#E7E5EC] bg-white hover:border-[#4F46E5] hover:bg-[#F7F5FC] p-4 space-y-2 transition-colors cursor-pointer"
              >
                <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#241F5D]">Ongoing Event</p>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    Active ongoing campus or club events you manage.
                  </p>
                </div>
              </button>
            </div>
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => setOpenWindowModal(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setWinStep(1);
                  setWinTargetId('');
                }}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Change Type
              </Button>
              <span className="text-xs font-semibold text-[#4F46E5]">
                {winType === 'EVENT' ? 'Ongoing Events' : 'Approved Practice Sessions'}
              </span>
            </div>

            {winType === 'EVENT' ? (
              eventsQuery.isLoading || clubsQuery.isLoading ? (
                <LoadingRows count={3} />
              ) : managedOngoingEvents.length > 0 ? (
                <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                  {managedOngoingEvents.map((ev) => {
                    const selected = winTargetId === ev.id;
                    const activeWin = (sessionsQuery.data?.sessions ?? []).find(
                      (s) => s.active && s.type === 'EVENT' && s.targetId === ev.id,
                    );
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          setWinTargetId(ev.id);
                          setWinRadius(ev.venue.radiusMeters || 100);
                        }}
                        className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#4F46E5] bg-[#F4F2FF]'
                            : 'border-[#E7E5EC] bg-white hover:bg-[#FAF8FC]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#241F5D] truncate">
                              {ev.title}
                            </p>
                            <p className="text-xs text-[#71717A] mt-0.5 tabular-nums">
                              {ev.type === 'college' ? 'College Event' : ev.clubName} ·{' '}
                              {ev.venue.name} ({ev.venue.radiusMeters}m)
                            </p>
                          </div>
                          {activeWin ? (
                            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5 shrink-0">
                              Active QR Open
                            </span>
                          ) : selected ? (
                            <CheckCircle2 className="w-4 h-4 text-[#4F46E5] shrink-0 mt-0.5" />
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  icon={<Calendar className="w-5 h-5" />}
                  title="No managed ongoing events"
                  description="Mark an event as Ongoing in Event Management first, or verify you manage the host club."
                />
              )
            ) : practiceQuery.isLoading || clubsQuery.isLoading ? (
              <LoadingRows count={3} />
            ) : managedPracticeSessions.length > 0 ? (
              <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                {managedPracticeSessions.map((ps) => {
                  const selected = winTargetId === ps.id;
                  const activeWin = (sessionsQuery.data?.sessions ?? []).find(
                    (s) => s.active && s.type === 'PRACTICE' && s.targetId === ps.id,
                  );
                  return (
                    <button
                      key={ps.id}
                      type="button"
                      onClick={() => {
                        setWinTargetId(ps.id);
                        setWinRadius(ps.venue.radiusMeters || 100);
                      }}
                      className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#4F46E5] bg-[#F4F2FF]'
                          : 'border-[#E7E5EC] bg-white hover:bg-[#FAF8FC]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#241F5D] truncate">
                            {ps.clubName} — {ps.purpose}
                          </p>
                          <p className="text-xs text-[#71717A] mt-0.5 tabular-nums">
                            {ps.date} · {ps.startTime}–{ps.endTime} IST · {ps.venue.name}
                          </p>
                        </div>
                        {activeWin ? (
                          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5 shrink-0">
                            Active QR Open
                          </span>
                        ) : selected ? (
                          <CheckCircle2 className="w-4 h-4 text-[#4F46E5] shrink-0 mt-0.5" />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon={<Users className="w-5 h-5" />}
                title="No managed approved practice sessions"
                description="Once a practice session is approved for a club you manage, it will appear here."
              />
            )}

            {winTargetId && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-[#F1EFF6]">
                <div>
                  <FieldLabel required>Geofence Radius (m)</FieldLabel>
                  <Input
                    type="number"
                    min={20}
                    max={2000}
                    value={winRadius}
                    onChange={(e) => setWinRadius(Number(e.target.value))}
                  />
                </div>
                <div>
                  <FieldLabel required>Max GPS Accuracy Tolerance (m)</FieldLabel>
                  <Input
                    type="number"
                    min={10}
                    max={500}
                    value={winMaxAccuracy}
                    onChange={(e) => setWinMaxAccuracy(Number(e.target.value))}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpenWindowModal(false)}>
                Cancel
              </Button>
              <Button
                disabled={!winTargetId || openSessionMutation.isPending}
                onClick={() => {
                  const existingActive = (sessionsQuery.data?.sessions ?? []).find(
                    (s) => s.active && s.type === winType && s.targetId === winTargetId,
                  );
                  if (existingActive) {
                    setOpenWindowModal(false);
                    setSelectedSession(existingActive);
                    return;
                  }
                  openSessionMutation.mutate(undefined);
                }}
              >
                {openSessionMutation.isPending ? 'Opening QR...' : 'Open QR Screen'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </PortalLayout>
  );
}
