import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, ShieldAlert } from 'lucide-react';
import { PortalLayout } from './PortalLayout';
import {
  EmptyState,
  ErrorBanner,
  Input,
  LoadingRows,
  PaginationBar,
  Panel,
  SelectInput,
} from '../../components/ui/primitives';
import { apiFetch } from '../../lib/api';
import { formatISTDateTime } from '../../shared/ist';
import type { AuditLogItem } from '../../shared/types';

export function AuditLogsPage() {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [page, setPage] = useState(1);

  const logsQuery = useQuery({
    queryKey: ['portal-audit-logs', search, actionFilter, page],
    queryFn: () => {
      const params = new URLSearchParams({
        search,
        action: actionFilter,
        page: String(page),
        pageSize: '20',
      });
      return apiFetch<{ logs: AuditLogItem[]; total: number; page: number; pageSize: number }>(
        `/api/audit-logs?${params.toString()}`,
      );
    },
  });

  return (
    <PortalLayout
      title="Admin Audit Log Viewer"
      subtitle="Immutable server log of privileged user, club, event, attendance, and certificate actions."
    >
      <Panel glass className="p-4 sm:p-5 ssp-fade-up">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-8 relative">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-3.5 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search action, actor UID, or target ID..."
              className="pl-10"
            />
          </div>
          <div className="lg:col-span-4">
            <SelectInput
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Actions</option>
              <option value="create_user">User Created</option>
              <option value="import_students_csv">CSV Import</option>
              <option value="create_club">Club Created</option>
              <option value="replace_faculty_coordinator">Coordinator Replaced</option>
              <option value="event_">Event Transitions</option>
              <option value="manual_attendance">Manual Attendance</option>
              <option value="certificate_">Certificate Actions</option>
            </SelectInput>
          </div>
        </div>
      </Panel>

      {logsQuery.isLoading ? (
        <LoadingRows count={5} />
      ) : logsQuery.isError ? (
        <ErrorBanner message={logsQuery.error.message} onRetry={() => void logsQuery.refetch()} />
      ) : logsQuery.data && logsQuery.data.logs.length > 0 ? (
        <Panel className="overflow-hidden ssp-fade-up">
          <div className="md:hidden divide-y divide-[#F1EFF6]">
            {logsQuery.data.logs.map((log) => (
              <div key={log.id} className="p-4 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[#241F5D] break-all">{log.action}</span>
                  <span className="text-[#71717A] tabular-nums">{formatISTDateTime(log.createdAt)}</span>
                </div>
                <p className="font-mono text-[#18181B] break-all">
                  {log.targetType}:{log.targetId}
                </p>
                <p className="font-mono text-[#71717A] break-all">Actor: {log.actorUid}</p>
                <p className="font-mono text-xs text-[#71717A] break-all">
                  {JSON.stringify(log.details ?? {})}
                </p>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF8F5] border-b border-[#E7E5EC] text-[#71717A]">
                <tr>
                  <th className="py-3.5 px-4 font-semibold">Timestamp (IST)</th>
                  <th className="py-3.5 px-4 font-semibold">Action</th>
                  <th className="py-3.5 px-4 font-semibold">Actor UID</th>
                  <th className="py-3.5 px-4 font-semibold">Target</th>
                  <th className="py-3.5 px-4 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EFF6]">
                {logsQuery.data.logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#FAF8FC] transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap tabular-nums text-[#71717A]">
                      {formatISTDateTime(log.createdAt)}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-[#241F5D]">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#71717A]">{log.actorUid}</td>
                    <td className="py-3 px-4 font-mono text-[#18181B]">
                      {log.targetType}:{log.targetId}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#71717A] max-w-xs truncate">
                      {JSON.stringify(log.details ?? {})}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4">
            <PaginationBar
              page={logsQuery.data.page}
              pageSize={logsQuery.data.pageSize}
              total={logsQuery.data.total}
              onPageChange={setPage}
            />
          </div>
        </Panel>
      ) : (
        <EmptyState
          icon={<ShieldAlert className="w-5 h-5" />}
          title="No audit logs found"
          description="Privileged server operations are logged here automatically."
        />
      )}
    </PortalLayout>
  );
}
