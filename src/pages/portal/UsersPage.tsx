import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Plus,
  Search,
  Trash2,
  Upload,
  Users as UsersIcon,
  X,
} from 'lucide-react';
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
import { ApiError, apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/authContext';
import { previewStudentCsv } from '../../shared/csv';
import { createUserSchema } from '../../shared/validation';
import { binarySearchStudentById } from '../../dsa/BinarySearch';
import { requiresFirstLoginPasswordSetup } from '../../services/helpers';
import type { DeleteUserResult, UserProfile } from '../../shared/types';
import { z } from 'zod';

type CreateUserInput = z.input<typeof createUserSchema>;
type CreateUserOutput = z.output<typeof createUserSchema>;

interface CsvBatchResultRow {
  row: number;
  email?: string;
  studentId?: string;
  reason: string;
}

interface CsvImportReport {
  createdCount: number;
  repairedCount: number;
  duplicateCount: number;
  errorCount: number;
  created: Array<{ row: number; email: string; studentId: string; resetEmailSent: boolean }>;
  repaired: CsvBatchResultRow[];
  skippedDuplicates: CsvBatchResultRow[];
  errors: CsvBatchResultRow[];
}

const SAMPLE_CSV = [
  'studentId,name,email,department,semester',
  'SSP2025CS001,Riya Kulkarni,student1@ssp.edu.in,Computer Science,4',
  'SSP2025EC002,Vikram Joshi,student2@ssp.edu.in,Electronics,2',
].join('\n');

const BATCH_SIZE = 10;

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function UsersPage() {
  const { me } = useAuth();
  const currentAdminUid = me?.profile.uid ?? '';
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState('name_asc');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvProgress, setCsvProgress] = useState<{
    processed: number;
    total: number;
    currentBatch: number;
    totalBatches: number;
  } | null>(null);
  const [csvReport, setCsvReport] = useState<CsvImportReport | null>(null);

  const [sidLookup, setSidLookup] = useState('');
  const [toggleConfirm, setToggleConfirm] = useState<UserProfile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteFailureState, setDeleteFailureState] = useState<{
    message: string;
    partial: DeleteUserResult | null;
  } | null>(null);
  const [deletedBanner, setDeletedBanner] = useState<DeleteUserResult | null>(null);

  const csvPreview = useMemo(
    () => previewStudentCsv(csvText, { requirePassword: false }),
    [csvText],
  );

  const usersQuery = useQuery({
    queryKey: ['portal-users', search, roleFilter, statusFilter, sort, page],
    queryFn: () => {
      const params = new URLSearchParams({
        search,
        role: roleFilter,
        status: statusFilter,
        sort,
        page: String(page),
        pageSize: '12',
      });
      return apiFetch<{ users: UserProfile[]; total: number; page: number; pageSize: number }>(
        `/api/users?${params.toString()}`,
      );
    },
  });

  // Sorted roster for Binary Search Student ID lookup
  const allStudentsQuery = useQuery({
    queryKey: ['portal-all-students-sorted'],
    queryFn: () => apiFetch<{ users: UserProfile[] }>('/api/users?role=student&sort=studentId_asc&pageSize=50'),
  });

  const binaryMatchedStudent = useMemo(() => {
    if (!sidLookup.trim()) return null;
    const sorted = [...(allStudentsQuery.data?.users ?? [])].sort((a, b) =>
      (a.studentId ?? '').localeCompare(b.studentId ?? ''),
    );
    return binarySearchStudentById(sorted, sidLookup);
  }, [allStudentsQuery.data, sidLookup]);

  const form = useForm<CreateUserInput, unknown, CreateUserOutput>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      email: '',
      name: '',
      role: 'student',
      studentId: '',
      department: '',
      semester: 1,
      phone: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateUserOutput) =>
      apiFetch<{ user: UserProfile; restoredFromDeleted?: boolean }>('/api/users', {
        method: 'POST',
        body: JSON.stringify(values),
      }),
    onSuccess: (data) => {
      if (data.restoredFromDeleted) {
        toast.success(
          `Recreated profile for ${data.user.name} using the same UID. Their old password still applies.`,
        );
      } else if (data.user.role === 'admin') {
        toast.success(`Admin account created for ${data.user.name}.`);
      } else {
        toast.success(
          `Account created for ${data.user.name} (Status: FIRST_LOGIN_PENDING). Default password: admin123 — no email sent.`,
        );
      }
      setCreateOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['portal-users'] });
      void queryClient.invalidateQueries({ queryKey: ['portal-all-students-sorted'] });
    },
    onError: (err) => toast.error(err.message),
  });

  const handleFileUpload = async (file: File) => {
    try {
      const content = await file.text();
      setCsvText(content);
      setCsvReport(null);
      setCsvProgress(null);
      toast.success(`Loaded ${file.name} into preview`);
    } catch {
      toast.error('Unable to read the selected CSV file.');
    }
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ssp_students_template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const runBatchedCsvImport = async () => {
    if (csvPreview.missingRequiredHeaders.length > 0) {
      toast.error(`Missing CSV columns: ${csvPreview.missingRequiredHeaders.join(', ')}`);
      return;
    }

    const validRows = csvPreview.rows.filter((r) => r.status === 'valid');
    if (validRows.length === 0) {
      toast.error('No valid student rows to import. Fix row errors first.');
      return;
    }

    setCsvImporting(true);
    setCsvReport(null);

    const preSkipped: CsvBatchResultRow[] = csvPreview.rows
      .filter((r) => r.status === 'duplicate')
      .map((r) => ({
        row: r.rowNumber,
        email: r.email,
        studentId: r.studentId,
        reason: r.errors[0] ?? 'Duplicate entry in CSV',
      }));

    const preErrors: CsvBatchResultRow[] = csvPreview.rows
      .filter((r) => r.status === 'error')
      .map((r) => ({
        row: r.rowNumber,
        email: r.email,
        studentId: r.studentId,
        reason: r.errors.join('; '),
      }));

    const aggregated: CsvImportReport = {
      createdCount: 0,
      repairedCount: 0,
      duplicateCount: preSkipped.length,
      errorCount: preErrors.length,
      created: [],
      repaired: [],
      skippedDuplicates: [...preSkipped],
      errors: [...preErrors],
    };

    const totalBatches = Math.ceil(validRows.length / BATCH_SIZE);
    setCsvProgress({
      processed: 0,
      total: validRows.length,
      currentBatch: 1,
      totalBatches,
    });

    try {
      for (let b = 0; b < totalBatches; b += 1) {
        const chunk = validRows.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);
        setCsvProgress({
          processed: b * BATCH_SIZE,
          total: validRows.length,
          currentBatch: b + 1,
          totalBatches,
        });

        const res = await apiFetch<CsvImportReport>('/api/users/import-csv', {
          method: 'POST',
          body: JSON.stringify({
            rows: chunk.map((row) => ({
              rowNumber: row.rowNumber,
              studentId: row.studentId,
              name: row.name,
              email: row.email,
              department: row.department,
              semester: row.semester,
              password: row.password,
              phone: row.phone,
            })),
          }),
        });

        aggregated.createdCount += res.createdCount;
        aggregated.repairedCount += res.repairedCount ?? 0;
        aggregated.duplicateCount += res.duplicateCount;
        aggregated.errorCount += res.errorCount;
        aggregated.created.push(...(res.created ?? []));
        aggregated.repaired.push(...(res.repaired ?? []));
        aggregated.skippedDuplicates.push(...(res.skippedDuplicates ?? []));
        aggregated.errors.push(...(res.errors ?? []));

        setCsvProgress({
          processed: Math.min((b + 1) * BATCH_SIZE, validRows.length),
          total: validRows.length,
          currentBatch: b + 1,
          totalBatches,
        });
      }

      setCsvReport(aggregated);
      toast.success(
        `Import complete: ${aggregated.createdCount} created, ${aggregated.repairedCount} repaired, ${aggregated.duplicateCount} skipped, ${aggregated.errorCount} failed.`,
      );
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-users'] }),
        queryClient.invalidateQueries({ queryKey: ['portal-all-students-sorted'] }),
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Batch CSV import failed');
    } finally {
      setCsvImporting(false);
    }
  };

  const toggleMutation = useMutation({
    mutationFn: (user: UserProfile) =>
      apiFetch(`/api/users/${user.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({ disabled: !user.disabled }),
      }),
    onSuccess: () => {
      toast.success('Account status updated');
      setToggleConfirm(null);
      void queryClient.invalidateQueries({ queryKey: ['portal-users'] });
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (user: UserProfile) =>
      apiFetch<DeleteUserResult>(`/api/users/${user.uid}`, {
        method: 'DELETE',
      }),
    onSuccess: (data) => {
      setDeleteTarget(null);
      setDeleteConfirmText('');
      setDeleteFailureState(null);
      setDeletedBanner(data);
      toast.success(data.consoleGuidance);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['portal-users'] }),
        queryClient.invalidateQueries({ queryKey: ['portal-all-students-sorted'] }),
      ]);
    },
    onError: (err) => {
      const partial =
        err instanceof ApiError && err.data && typeof err.data === 'object'
          ? (err.data as DeleteUserResult)
          : null;
      setDeleteFailureState({
        message: err.message,
        partial,
      });
      toast.error(err.message);
      void queryClient.invalidateQueries({ queryKey: ['portal-users'] });
    },
  });

  const openDeleteModal = (user: UserProfile) => {
    setDeleteTarget(user);
    setDeleteConfirmText('');
    setDeleteFailureState(null);
  };

  const progressPct = csvProgress
    ? Math.round((csvProgress.processed / Math.max(1, csvProgress.total)) * 100)
    : 0;

  return (
    <PortalLayout
      title="Users & Student Management"
      subtitle="Provision students, faculty coordinators, and administrators across campus."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCsvReport(null);
              setCsvProgress(null);
              setCsvOpen(true);
            }}
          >
            <Upload className="w-4 h-4 shrink-0" />
            Import CSV
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4 shrink-0" />
            Add Account
          </Button>
        </div>
      }
    >
      {deletedBanner && (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 flex items-start justify-between gap-3 text-sm text-amber-950"
        >
          <div className="flex items-start gap-3 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <p className="font-semibold">
                {deletedBanner.consoleGuidance}
              </p>
              <p className="text-xs text-amber-800">
                Removed {deletedBanner.counts.memberships} membership(s),{' '}
                {deletedBanner.counts.positionAssignments + deletedBanner.counts.facultyAssignments}{' '}
                assignment(s), {deletedBanner.counts.registrations} registration(s)
                {deletedBanner.counts.waitlistPromoted > 0
                  ? ` (${deletedBanner.counts.waitlistPromoted} waitlisted student(s) promoted)`
                  : ''}
                , and {deletedBanner.counts.notifications} notification(s). Issued certificates and
                past attendance records were preserved.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDeletedBanner(null)}
            aria-label="Dismiss deletion notice"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-amber-800 hover:bg-amber-100 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Binary Search Quick Student ID Lookup */}
      <Panel glass className="p-4 sm:p-5 bg-gradient-to-br from-white/95 via-white/90 to-[#EEF2FF]/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ssp-fade-up">
        <div className="flex items-center gap-3 flex-1 max-w-lg w-full">
          <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] border border-[#DCE2FF] flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4 text-[#4F46E5]" />
          </div>
          <div className="flex-1 min-w-0">
            <Input
              value={sidLookup}
              onChange={(e) => setSidLookup(e.target.value)}
              placeholder="Exact Student ID lookup (Binary Search, e.g. SSP2025CS001)"
              className="font-mono"
              aria-label="Exact Student ID lookup"
            />
          </div>
        </div>
        {sidLookup.trim() ? (
          <div className="text-xs break-words">
            {binaryMatchedStudent ? (
              <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2 text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <strong className="font-semibold">{binaryMatchedStudent.name}</strong> ({binaryMatchedStudent.email}) ·{' '}
                  {binaryMatchedStudent.department || 'SSP'}
                </span>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E3EE] bg-[#FAF8F5] px-3.5 py-2 text-[#71717A]">
                No student matches &ldquo;{sidLookup}&rdquo;
              </span>
            )}
          </div>
        ) : (
          <p className="text-xs text-[#71717A]">
            Instant O(log n) lookup over sorted active student IDs.
          </p>
        )}
      </Panel>

      {/* Search & Filters */}
      <Panel glass className="p-4 sm:p-5 ssp-fade-up">
        <div className="grid sm:grid-cols-12 gap-3">
          <div className="sm:col-span-5 relative">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-3.5 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, email, student ID, department..."
              className="pl-10"
              aria-label="Search accounts"
            />
          </div>
          <div className="sm:col-span-2">
            <SelectInput
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by role"
            >
              <option value="all">All Roles</option>
              <option value="student">Students</option>
              <option value="teacher">Teachers</option>
              <option value="staff">Staff</option>
              <option value="admin">Admins</option>
            </SelectInput>
          </div>
          <div className="sm:col-span-2">
            <SelectInput
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="first_login_pending">First Login Pending</option>
              <option value="disabled">Disabled</option>
            </SelectInput>
          </div>
          <div className="sm:col-span-3">
            <SelectInput value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort accounts">
              <option value="name_asc">Name (A–Z)</option>
              <option value="studentId_asc">Student ID</option>
              <option value="newest">Newest First</option>
            </SelectInput>
          </div>
        </div>
      </Panel>

      {usersQuery.isLoading ? (
        <LoadingRows count={5} />
      ) : usersQuery.isError ? (
        <ErrorBanner message={usersQuery.error.message} onRetry={() => void usersQuery.refetch()} />
      ) : usersQuery.data && usersQuery.data.users.length > 0 ? (
        <Panel className="overflow-hidden ssp-fade-up">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#FAF8F5] border-b border-[#E7E5EC] text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                <tr>
                  <th className="py-3.5 px-4">Account</th>
                  <th className="py-3.5 px-4">Role</th>
                  <th className="py-3.5 px-4">Student ID</th>
                  <th className="py-3.5 px-4">Department</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1EFF6]">
                {usersQuery.data.users.map((u) => (
                  <tr key={u.uid} className="hover:bg-[#FAF8FC] transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] border border-[#DCE2FF] text-[#3730A3] font-bold text-xs flex items-center justify-center shrink-0">
                          {getInitials(u.name) || 'U'}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-[#18181B] truncate">{u.name}</p>
                          <p className="text-xs text-[#71717A] truncate">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center rounded-lg bg-[#F5F3FA] border border-[#E7E5EC] px-2.5 py-0.5 text-xs font-medium capitalize text-[#241F5D]">
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#27272A]">
                      {u.studentId || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#52525B]">
                      {u.department || '—'}
                      {u.semester ? ` · Sem ${u.semester}` : ''}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusText
                        status={
                          u.disabled
                            ? 'disabled'
                            : requiresFirstLoginPasswordSetup(u)
                              ? 'first_login_pending'
                              : 'active'
                        }
                      />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        {u.uid !== currentAdminUid && (
                          <Button
                            size="sm"
                            variant={u.disabled ? 'outline' : 'secondary'}
                            onClick={() => setToggleConfirm(u)}
                          >
                            {u.disabled ? 'Enable' : 'Disable'}
                          </Button>
                        )}
                        {u.role !== 'admin' && u.uid !== currentAdminUid && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => openDeleteModal(u)}
                            aria-label={`Delete ${u.name}`}
                            title={`Permanently delete ${u.name}`}
                          >
                            <Trash2 className="w-4 h-4 shrink-0" />
                            Delete
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-[#F1EFF6]">
            {usersQuery.data.users.map((u) => (
              <div key={u.uid} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] border border-[#DCE2FF] text-[#3730A3] font-bold text-xs flex items-center justify-center shrink-0">
                      {getInitials(u.name) || 'U'}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-[#18181B] text-sm truncate">{u.name}</p>
                      <p className="text-xs text-[#71717A] break-all">{u.email}</p>
                    </div>
                  </div>
                  <StatusText
                    status={
                      u.disabled
                        ? 'disabled'
                        : requiresFirstLoginPasswordSetup(u)
                          ? 'first_login_pending'
                          : 'active'
                    }
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl border border-[#F1EFF6] bg-[#FAF8F5] p-3 text-xs text-[#71717A]">
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider">Role</span>
                    <span className="capitalize font-medium text-[#18181B] mt-0.5 block">{u.role}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider">Student ID</span>
                    <span className="font-mono text-[#18181B] mt-0.5 block">{u.studentId || '—'}</span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider">Department</span>
                    <span className="text-[#18181B] mt-0.5 block">
                      {u.department || '—'}
                      {u.semester ? ` · Sem ${u.semester}` : ''}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {u.uid !== currentAdminUid && (
                    <Button
                      size="sm"
                      variant={u.disabled ? 'outline' : 'secondary'}
                      onClick={() => setToggleConfirm(u)}
                    >
                      {u.disabled ? 'Enable' : 'Disable'}
                    </Button>
                  )}
                  {u.role !== 'admin' && u.uid !== currentAdminUid && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => openDeleteModal(u)}
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      Delete
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="px-4 pb-4">
            <PaginationBar
              page={usersQuery.data.page}
              pageSize={usersQuery.data.pageSize}
              total={usersQuery.data.total}
              onPageChange={setPage}
            />
          </div>
        </Panel>
      ) : (
        <EmptyState
          icon={<UsersIcon className="w-5 h-5" />}
          title="No accounts found"
          description="Create a student or teacher account, or import students via CSV."
        />
      )}

      {/* Create Single Account Modal */}
      <Modal
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Provision Campus Account"
        description="Provisioned via a secondary Firebase Auth app instance so your Admin session stays signed in. New accounts start with temporary password admin123 and must set a new password on first login."
      >
        <form onSubmit={form.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel required>Full Name</FieldLabel>
              <Input {...form.register('name')} placeholder="Aarav Sharma" />
              {form.formState.errors.name && (
                <p className="text-xs text-rose-600 mt-1">{form.formState.errors.name.message}</p>
              )}
            </div>
            <div>
              <FieldLabel required>Role</FieldLabel>
              <SelectInput {...form.register('role')}>
                <option value="student">Student</option>
                <option value="teacher">Teacher (Faculty)</option>
                <option value="staff">Staff</option>
                <option value="admin">Admin (SSP Head)</option>
              </SelectInput>
            </div>
          </div>

          <div>
            <FieldLabel required>Campus Email</FieldLabel>
            <Input {...form.register('email')} type="email" placeholder="aarav@ssp.edu.in" />
            {form.formState.errors.email && (
              <p className="text-xs text-rose-600 mt-1">{form.formState.errors.email.message}</p>
            )}
          </div>

          {form.watch('role') === 'student' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              <div>
                <FieldLabel required>Student ID</FieldLabel>
                <Input {...form.register('studentId')} placeholder="SSP2025CS014" className="font-mono" />
              </div>
              <div>
                <FieldLabel>Semester</FieldLabel>
                <Input {...form.register('semester')} type="number" min={1} max={12} />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel>Department</FieldLabel>
              <Input {...form.register('department')} placeholder="Computer Science" />
            </div>
            <div>
              <FieldLabel>Phone</FieldLabel>
              <Input {...form.register('phone')} placeholder="+91 ..." />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#F1EFF6]">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating...' : 'Create Account'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* CSV Bulk Import Modal */}
      <Modal
        open={csvOpen}
        onOpenChange={(open) => {
          if (!csvImporting) setCsvOpen(open);
        }}
        title="Bulk Student CSV Import"
        description="Required columns: studentId,name,email,department,semester (password optional). Accepts UTF-8 BOM, Windows CRLF, extra spaces, and any header case. Imported students start with temporary password admin123."
        maxWidth="max-w-4xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E5EC] bg-[#FAF8F5] p-3.5">
            <div className="flex items-center gap-2.5 text-xs text-[#27272A]">
              <div className="w-8 h-8 rounded-lg bg-[#EEF2FF] border border-[#DCE2FF] flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4 text-[#4F46E5]" />
              </div>
              <span>Upload a .csv file or paste rows below. Processed in batches of 10.</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={handleDownloadSample}>
                <Download className="w-4 h-4 shrink-0" />
                Sample CSV
              </Button>
              <label className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl border border-[#E2DFEB] bg-white text-sm font-medium text-[#18181B] shadow-[0_1px_2px_rgba(24,24,27,0.03)] hover:bg-[#F7F5FC] hover:border-[#CFC9E2] hover:text-[#241F5D] cursor-pointer transition-colors">
                <Upload className="w-4 h-4 shrink-0" />
                Choose CSV File
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileUpload(file);
                  }}
                />
              </label>
            </div>
          </div>

          <div>
            <FieldLabel>CSV Content</FieldLabel>
            <Textarea
              rows={5}
              value={csvText}
              disabled={csvImporting}
              onChange={(e) => {
                setCsvText(e.target.value);
                setCsvReport(null);
              }}
              className="font-mono text-sm"
            />
          </div>

          {csvPreview.missingRequiredHeaders.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>
                Missing required columns:{' '}
                <strong className="font-mono">
                  {csvPreview.missingRequiredHeaders.join(', ')}
                </strong>
              </span>
            </div>
          )}

          {/* Pre-import Preview Table */}
          {csvPreview.rows.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#241F5D]">
                  Pre-Import Preview ({csvPreview.totalRows} row{csvPreview.totalRows === 1 ? '' : 's'})
                </span>
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span className="text-emerald-700 font-medium">
                    Ready: {csvPreview.validCount}
                  </span>
                  <span className="text-amber-700 font-medium">
                    Duplicates: {csvPreview.duplicateCount}
                  </span>
                  <span className="text-rose-700 font-medium">
                    Row Errors: {csvPreview.errorCount}
                  </span>
                </div>
              </div>

              <div className="hidden md:block max-h-56 overflow-auto rounded-xl border border-[#E7E5EC]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F5] border-b border-[#E7E5EC] text-[#71717A] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Row</th>
                      <th className="py-2.5 px-3 font-semibold">Student ID</th>
                      <th className="py-2.5 px-3 font-semibold">Name</th>
                      <th className="py-2.5 px-3 font-semibold">Email</th>
                      <th className="py-2.5 px-3 font-semibold">Dept / Sem</th>
                      <th className="py-2.5 px-3 font-semibold">Status &amp; Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1EFF6]">
                    {csvPreview.rows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={
                          row.status === 'error'
                            ? 'bg-rose-50/50'
                            : row.status === 'duplicate'
                              ? 'bg-amber-50/50'
                              : 'bg-white'
                        }
                      >
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[#71717A]">
                          #{row.rowNumber}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#18181B]">{row.studentId || '—'}</td>
                        <td className="py-2.5 px-3 text-[#18181B] font-medium">{row.name || '—'}</td>
                        <td className="py-2.5 px-3 text-[#52525B]">{row.email || '—'}</td>
                        <td className="py-2.5 px-3 text-[#71717A] tabular-nums">
                          {row.department || '—'}
                          {row.semester ? ` · Sem ${row.semester}` : ''}
                        </td>
                        <td className="py-2.5 px-3">
                          {row.status === 'valid' ? (
                            <span className="text-emerald-700 font-medium inline-flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              Ready
                            </span>
                          ) : (
                            <span
                              className={
                                row.status === 'duplicate'
                                  ? 'text-amber-700 font-medium'
                                  : 'text-rose-700 font-medium'
                              }
                            >
                              {row.errors.join('; ')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile preview cards */}
              <div className="md:hidden max-h-56 overflow-auto rounded-xl border border-[#E7E5EC] divide-y divide-[#F1EFF6] bg-white">
                {csvPreview.rows.map((row) => (
                  <div key={row.rowNumber} className="p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#18181B]">
                        Row #{row.rowNumber} · {row.studentId || '—'}
                      </span>
                      <StatusText
                        status={
                          row.status === 'valid'
                            ? 'active'
                            : row.status === 'duplicate'
                              ? 'skipped'
                              : 'error'
                        }
                      />
                    </div>
                    <p className="text-[#27272A]">
                      {row.name || '—'} ({row.email || '—'})
                    </p>
                    {row.errors.length > 0 && (
                      <p className={row.status === 'duplicate' ? 'text-amber-700' : 'text-rose-700'}>
                        {row.errors.join('; ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Batch Progress Bar */}
          {csvProgress && (
            <div className="rounded-xl border border-[#DCE2FF] bg-[#EEF2FF]/70 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-[#241F5D]">
                <span>
                  {csvImporting
                    ? `Processing batch ${csvProgress.currentBatch} of ${csvProgress.totalBatches} (10 per batch)...`
                    : 'Batch processing complete'}
                </span>
                <span className="font-mono tabular-nums">
                  {csvProgress.processed}/{csvProgress.total} ({progressPct}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[#DCE2FF] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Final Aggregated Import Report */}
          {csvReport && (
            <div className="rounded-xl border border-[#E7E5EC] bg-[#FAF8F5] p-4 text-xs space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl bg-white border border-[#E7E5EC] p-3">
                  <span className="text-[#71717A] block">Created</span>
                  <span className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5 block">
                    {csvReport.createdCount}
                  </span>
                </div>
                <div className="rounded-xl bg-white border border-[#E7E5EC] p-3">
                  <span className="text-[#71717A] block">Repaired</span>
                  <span className="text-lg font-bold text-[#4F46E5] tabular-nums mt-0.5 block">
                    {csvReport.repairedCount}
                  </span>
                </div>
                <div className="rounded-xl bg-white border border-[#E7E5EC] p-3">
                  <span className="text-[#71717A] block">Skipped</span>
                  <span className="text-lg font-bold text-amber-700 tabular-nums mt-0.5 block">
                    {csvReport.duplicateCount}
                  </span>
                </div>
                <div className="rounded-xl bg-white border border-[#E7E5EC] p-3">
                  <span className="text-[#71717A] block">Failed</span>
                  <span className="text-lg font-bold text-rose-700 tabular-nums mt-0.5 block">
                    {csvReport.errorCount}
                  </span>
                </div>
              </div>

              {(csvReport.repaired.length > 0 ||
                csvReport.skippedDuplicates.length > 0 ||
                csvReport.errors.length > 0) && (
                <div className="max-h-40 overflow-auto space-y-1 pt-1">
                  {csvReport.repaired.map((r, i) => (
                    <p key={`rep-${i}`} className="text-[#4F46E5]">
                      Row {r.row} ({r.email || r.studentId}): {r.reason}
                    </p>
                  ))}
                  {csvReport.skippedDuplicates.map((d, i) => (
                    <p key={`dup-${i}`} className="text-amber-700">
                      Row {d.row} ({d.email || d.studentId}): {d.reason}
                    </p>
                  ))}
                  {csvReport.errors.map((e, i) => (
                    <p key={`err-${i}`} className="text-rose-700">
                      Row {e.row} ({e.email || e.studentId || 'row'}): {e.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#F1EFF6]">
            <Button variant="outline" disabled={csvImporting} onClick={() => setCsvOpen(false)}>
              Close
            </Button>
            <Button
              disabled={
                csvImporting ||
                csvPreview.validCount === 0 ||
                csvPreview.missingRequiredHeaders.length > 0
              }
              onClick={() => void runBatchedCsvImport()}
            >
              {csvImporting
                ? 'Importing Batches...'
                : `Import ${csvPreview.validCount} Valid Student${csvPreview.validCount === 1 ? '' : 's'}`}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleConfirm)}
        onOpenChange={(open) => !open && setToggleConfirm(null)}
        title={toggleConfirm?.disabled ? 'Enable User Account?' : 'Disable User Account?'}
        description={
          toggleConfirm?.disabled
            ? `Re-enable portal access for ${toggleConfirm.name}?`
            : `Disabling ${toggleConfirm?.name} immediately blocks Firestore data access via security rules.`
        }
        confirmLabel={toggleConfirm?.disabled ? 'Enable Account' : 'Disable Account'}
        destructive={!toggleConfirm?.disabled}
        loading={toggleMutation.isPending}
        onConfirm={() => {
          if (toggleConfirm) toggleMutation.mutate(toggleConfirm);
        }}
      />

      {/* Permanent Delete Confirmation & Partial-Failure Retry Dialog */}
      <Modal
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) {
            setDeleteTarget(null);
            setDeleteConfirmText('');
            setDeleteFailureState(null);
          }
        }}
        title="Permanently Delete User Data?"
        description="This action permanently deletes the user's campus portal data while preserving issued certificates and past attendance records."
        maxWidth="max-w-lg"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E7E5EC] bg-[#FAF8F5] p-3.5 text-sm space-y-1">
              <p className="font-semibold text-[#18181B]">{deleteTarget.name}</p>
              <p className="text-xs text-[#52525B] break-all">{deleteTarget.email}</p>
              <p className="text-xs text-[#71717A] capitalize">
                Role: {deleteTarget.role}
                {deleteTarget.studentId ? ` · ID: ${deleteTarget.studentId}` : ''}
              </p>
            </div>

            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-900 space-y-1.5 leading-relaxed">
              <p className="font-semibold">What will be permanently deleted:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>Profile documents in users and directoryProfiles</li>
                <li>Club memberships, officer positions, and coordinator assignments</li>
                <li>Event registrations (seats freed and waitlisted students promoted)</li>
                <li>In-app notifications</li>
              </ul>
              <p className="pt-1 text-emerald-800 font-medium">
                Preserved: Issued certificates and past attendance check-ins remain intact.
              </p>
            </div>

            {deleteFailureState && (
              <div
                role="alert"
                className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-900 space-y-2"
              >
                <div className="flex items-start gap-2 font-semibold">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{deleteFailureState.message}</span>
                </div>
                {deleteFailureState.partial && deleteFailureState.partial.failedSteps.length > 0 && (
                  <div className="space-y-1 pl-6">
                    <p className="font-semibold text-rose-950">What was not deleted:</p>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {deleteFailureState.partial.failedSteps.map((f) => (
                        <li key={f.step}>
                          <span className="font-medium">{f.label}:</span> {f.reason}
                        </li>
                      ))}
                    </ul>
                    {deleteFailureState.partial.completedSteps.length > 0 && (
                      <p className="text-[11px] text-rose-800 pt-1">
                        Completed steps: {deleteFailureState.partial.completedSteps.join(', ')}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {!deleteFailureState && (
              <div>
                <FieldLabel htmlFor="confirm-delete-input" required>
                  Type DELETE to confirm
                </FieldLabel>
                <Input
                  id="confirm-delete-input"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  autoComplete="off"
                  disabled={deleteMutation.isPending}
                />
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[#F1EFF6]">
              <Button
                variant="outline"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteConfirmText('');
                  setDeleteFailureState(null);
                }}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={
                  deleteMutation.isPending ||
                  (!deleteFailureState && deleteConfirmText.trim() !== 'DELETE')
                }
                onClick={() => deleteMutation.mutate(deleteTarget)}
              >
                {deleteMutation.isPending
                  ? 'Deleting...'
                  : deleteFailureState
                    ? 'Retry Delete'
                    : 'Permanently Delete'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </PortalLayout>
  );
}
