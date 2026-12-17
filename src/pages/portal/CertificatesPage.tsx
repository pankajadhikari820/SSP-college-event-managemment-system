import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Award, CheckCircle2, Download, ExternalLink, Search, ShieldOff } from 'lucide-react';
import { PortalLayout } from './PortalLayout';
import {
  Button,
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
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/authContext';
import { downloadCertificatePdf } from '../../lib/certificatePdf';
import { formatISTDate } from '../../shared/ist';
import type { CertificateRecord } from '../../shared/types';

export function CertificatesPage() {
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const role = me?.profile.role ?? 'student';
  const myUid = me?.profile.uid ?? '';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [revokeTarget, setRevokeTarget] = useState<CertificateRecord | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  const certsQuery = useQuery({
    queryKey: ['portal-certificates'],
    queryFn: () => apiFetch<{ certificates: CertificateRecord[] }>('/api/certificates'),
  });

  const filtered = useMemo(() => {
    let items = certsQuery.data?.certificates ?? [];
    if (statusFilter !== 'all') {
      items = items.filter((c) => c.status === statusFilter);
    }
    if (typeFilter !== 'all') {
      items = items.filter((c) => c.type === typeFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      items = items.filter(
        (c) =>
          c.recipientName.toLowerCase().includes(q) ||
          (c.recipientStudentId ?? '').toLowerCase().includes(q) ||
          c.eventTitle.toLowerCase().includes(q) ||
          c.certificateNumber.toLowerCase().includes(q),
      );
    }
    return items;
  }, [certsQuery.data, statusFilter, typeFilter, search]);

  const pageSize = 10;
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const actionMutation = useMutation({
    mutationFn: (params: {
      id: string;
      action: 'coordinator_verify' | 'admin_approve' | 'reject' | 'revoke';
      reason?: string;
    }) =>
      apiFetch<{ certificate: CertificateRecord }>(`/api/certificates/${params.id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action: params.action, reason: params.reason ?? '' }),
      }),
    onSuccess: (data) => {
      toast.success(`Certificate status: ${data.certificate.status.replace(/_/g, ' ')}`);
      setRevokeTarget(null);
      setRevokeReason('');
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-certificates'] }),
        queryClient.invalidateQueries({ queryKey: ['portal-pending-approvals'] }),
      ]);
    },
    onError: (err) => toast.error(err.message),
  });

  return (
    <PortalLayout
      title="Certificates & Verification"
      subtitle="Three-step issuance workflow: Organizer submission -> Coordinator verification -> Admin approval."
    >
      <Panel glass className="p-4 sm:p-5 ssp-fade-up">
        <div className="grid sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6 relative">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-3.5 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search certificate ID, recipient, Student ID, or event..."
              className="pl-10"
              aria-label="Search certificates"
            />
          </div>
          <div className="sm:col-span-3">
            <SelectInput
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Statuses</option>
              <option value="pending_coordinator">Pending Coordinator</option>
              <option value="pending_admin">Pending Admin</option>
              <option value="issued">Issued</option>
              <option value="rejected">Rejected</option>
              <option value="revoked">Revoked</option>
            </SelectInput>
          </div>
          <div className="sm:col-span-3">
            <SelectInput
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Types</option>
              <option value="participation">Participation</option>
              <option value="volunteer">Volunteer</option>
              <option value="winner">Winner</option>
              <option value="runner-up">Runner-Up</option>
              <option value="achievement">Achievement</option>
              <option value="custom">Custom</option>
            </SelectInput>
          </div>
        </div>
      </Panel>

      {certsQuery.isLoading ? (
        <LoadingRows count={4} />
      ) : certsQuery.isError ? (
        <ErrorBanner message={certsQuery.error.message} onRetry={() => void certsQuery.refetch()} />
      ) : paged.length > 0 ? (
        <Panel className="overflow-hidden ssp-fade-up">
          <div className="md:hidden divide-y divide-[#F1EFF6]">
            {paged.map((c) => (
              <div key={c.id} className="p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-[#4F46E5] break-all">
                      {c.certificateNumber}
                    </p>
                    <p className="font-semibold text-sm text-[#18181B] mt-0.5">{c.recipientName}</p>
                    <p className="font-mono text-[#71717A]">{c.recipientStudentId || '—'}</p>
                  </div>
                  <StatusText status={c.status} />
                </div>
                <div>
                  <p className="font-medium text-[#18181B]">{c.eventTitle}</p>
                  <p className="text-[#71717A] capitalize">
                    {c.type === 'custom' && c.customTitle ? c.customTitle : c.type} ·{' '}
                    {formatISTDate(c.eventDate)}
                  </p>
                  {c.revokeReason && (
                    <p className="text-xs text-rose-600 mt-1">{c.revokeReason}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {(role === 'teacher' || role === 'admin') &&
                    c.status === 'pending_coordinator' &&
                    c.submittedBy !== myUid && (
                      <Button
                        size="sm"
                        onClick={() => actionMutation.mutate({ id: c.id, action: 'coordinator_verify' })}
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        Verify
                      </Button>
                    )}
                  {role === 'admin' &&
                    (c.status === 'pending_admin' || c.status === 'pending_coordinator') &&
                    !(c.submittedBy === myUid && c.clubId) && (
                      <Button
                        size="sm"
                        onClick={() => actionMutation.mutate({ id: c.id, action: 'admin_approve' })}
                      >
                        <Award className="w-4 h-4 shrink-0" />
                        Approve &amp; Issue
                      </Button>
                    )}
                  {(role === 'teacher' || role === 'admin') &&
                    ['pending_coordinator', 'pending_admin'].includes(c.status) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => actionMutation.mutate({ id: c.id, action: 'reject' })}
                      >
                        Reject
                      </Button>
                    )}
                  {c.status === 'issued' && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void downloadCertificatePdf(c)}
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        PDF
                      </Button>
                      <Link
                        to={`/verify/${encodeURIComponent(c.certificateNumber)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Open public verification link"
                          title="Open public verification link"
                        >
                          <ExternalLink className="w-4 h-4 shrink-0" />
                        </Button>
                      </Link>
                    </>
                  )}
                  {role === 'admin' && c.status === 'issued' && (
                    <Button size="sm" variant="danger" onClick={() => setRevokeTarget(c)}>
                      <ShieldOff className="w-4 h-4 shrink-0" />
                      Revoke
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#FAF8F5] border-b border-[#E7E5EC] text-xs text-[#71717A]">
                <tr>
                  <th className="py-3.5 px-4 font-semibold">Certificate ID</th>
                  <th className="py-3.5 px-4 font-semibold">Recipient</th>
                  <th className="py-3.5 px-4 font-semibold">Event &amp; Type</th>
                  <th className="py-3.5 px-4 font-semibold">Status</th>
                  <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EFF6]">
                {paged.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAF8FC] transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#241F5D]">
                      {c.certificateNumber}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#18181B]">{c.recipientName}</p>
                      <p className="text-xs text-[#71717A] font-mono">
                        {c.recipientStudentId || '—'}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <p className="font-semibold text-[#18181B]">{c.eventTitle}</p>
                      <p className="text-[#71717A] capitalize">
                        {c.type === 'custom' && c.customTitle ? c.customTitle : c.type} ·{' '}
                        {formatISTDate(c.eventDate)}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusText status={c.status} />
                      {c.revokeReason && (
                        <p className="text-xs text-rose-600 mt-0.5">{c.revokeReason}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                      {(role === 'teacher' || role === 'admin') &&
                        c.status === 'pending_coordinator' &&
                        c.submittedBy !== myUid && (
                          <Button
                            size="sm"
                            onClick={() =>
                              actionMutation.mutate({ id: c.id, action: 'coordinator_verify' })
                            }
                          >
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            Verify
                          </Button>
                        )}
                      {role === 'admin' &&
                        (c.status === 'pending_admin' || c.status === 'pending_coordinator') &&
                        !(c.submittedBy === myUid && c.clubId) && (
                          <Button
                            size="sm"
                            onClick={() =>
                              actionMutation.mutate({ id: c.id, action: 'admin_approve' })
                            }
                          >
                            <Award className="w-4 h-4 shrink-0" />
                            Approve &amp; Issue
                          </Button>
                        )}
                      {(role === 'teacher' || role === 'admin') &&
                        ['pending_coordinator', 'pending_admin'].includes(c.status) && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => actionMutation.mutate({ id: c.id, action: 'reject' })}
                          >
                            Reject
                          </Button>
                        )}
                      {c.status === 'issued' && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void downloadCertificatePdf(c)}
                          >
                            <Download className="w-4 h-4 shrink-0" />
                            PDF
                          </Button>
                          <Link
                            to={`/verify/${encodeURIComponent(c.certificateNumber)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label="Open public verification link"
                              title="Open public verification link"
                            >
                              <ExternalLink className="w-4 h-4 shrink-0" />
                            </Button>
                          </Link>
                        </>
                      )}
                      {role === 'admin' && c.status === 'issued' && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => setRevokeTarget(c)}
                        >
                          <ShieldOff className="w-4 h-4 shrink-0" />
                          Revoke
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4">
            <PaginationBar
              page={page}
              pageSize={pageSize}
              total={filtered.length}
              onPageChange={setPage}
            />
          </div>
        </Panel>
      ) : (
        <EmptyState
          icon={<Award className="w-5 h-5" />}
          title="No certificates found"
          description="Organizers submit verified attendees from completed events on the Events page."
        />
      )}

      {/* Revoke Certificate Modal (Reason Required) */}
      <Modal
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setRevokeTarget(null);
            setRevokeReason('');
          }
        }}
        title="Revoke Issued Certificate"
        description={`Certificate ${revokeTarget?.certificateNumber} will immediately show as REVOKED on the public verification portal.`}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div>
            <FieldLabel required>Revocation Reason</FieldLabel>
            <Input
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="e.g. Issued for duplicate attendance entry"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRevokeTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={revokeReason.trim().length < 4 || actionMutation.isPending}
              onClick={() =>
                revokeTarget &&
                actionMutation.mutate({
                  id: revokeTarget.id,
                  action: 'revoke',
                  reason: revokeReason,
                })
              }
            >
              Confirm Revocation
            </Button>
          </div>
        </div>
      </Modal>
    </PortalLayout>
  );
}
