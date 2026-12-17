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
  Upload,
  Users as UsersIcon,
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
import { apiFetch } from '../../lib/api';
import { previewStudentCsv } from '../../shared/csv';
import { createUserSchema } from '../../shared/validation';
import { binarySearchStudentById } from '../../dsa/BinarySearch';
import type { UserProfile } from '../../shared/types';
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
  'studentId,name,email,department,semester,password',
  'SSP2025CS001,Riya Kulkarni,student1@ssp.edu.in,Computer Science,4,Campus@2025',
  'SSP2025EC002,Vikram Joshi,student2@ssp.edu.in,Electronics,2,Campus@2025',
].join('\n');

const BATCH_SIZE = 10;

export function UsersPage() {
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
  const [resetEmailNotice, setResetEmailNotice] = useState<{ email: string; message: string } | null>(null);
  const [toggleConfirm, setToggleConfirm] = useState<UserProfile | null>(null);

  const csvPreview = useMemo(
    () => previewStudentCsv(csvText, { requirePassword: true }),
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
      apiFetch<{ user: UserProfile; resetLink: string | null; resetEmailSent?: boolean }>('/api/users', {
        method: 'POST',
        body: JSON.stringify(values),
      }),
    onSuccess: (data) => {
      toast.success(`Account created for ${data.user.name}`);
      setCreateOpen(false);
      form.reset();
      setResetEmailNotice({
        email: data.user.email,
        message: data.resetEmailSent
          ? `Firebase Authentication has sent a password-setup email to ${data.user.email}. Your Admin session remains active.`
          : `Account provisioned for ${data.user.email}. Ask the user to click "First-time setup or forgot password?" on the Sign In page to set their password.`,
      });
      void queryClient.invalidateQueries({ queryKey: ['portal-users'] });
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

  const resetPwdMutation = useMutation({
    mutationFn: (uid: string) =>
      apiFetch<{ email: string; emailSent: boolean; message: string }>(
        `/api/users/${uid}/reset-password`,
        { method: 'POST' },
      ),
    onSuccess: (data, uid) => {
      const target = usersQuery.data?.users.find((u) => u.uid === uid);
      setResetEmailNotice({
        email: data.email || target?.email || '',
        message: data.message,
      });
      toast.success(`Password reset email sent to ${data.email || target?.email}`);
    },
    onError: (err) => toast.error(err.message),
  });

  const progressPct = csvProgress
    ? Math.round((csvProgress.processed / Math.max(1, csvProgress.total)) * 100)
    : 0;

  return (
    <PortalLayout
      title="Users & Student Management"
      subtitle="Provision students, faculty coordinators, and administrators."
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCsvReport(null);
              setCsvProgress(null);
              setCsvOpen(true);
            }}
          >
            <Upload className="w-4 h-4" />
            Import CSV
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" />
            Add Account
          </Button>
        </div>
      }
    >
      {/* Binary Search Quick Student ID Lookup */}
      <Panel className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-md w-full">
          <Input
            value={sidLookup}
            onChange={(e) => setSidLookup(e.target.value)}
            placeholder="Exact Student ID lookup (Binary Search, e.g. SSP2025CS001)"
            className="font-mono"
            aria-label="Exact Student ID lookup"
          />
        </div>
        {sidLookup.trim() && (
          <div className="text-xs break-words">
            {binaryMatchedStudent ? (
              <span className="text-emerald-700 font-medium">
                Found: {binaryMatchedStudent.name} ({binaryMatchedStudent.email}) ·{' '}
                {binaryMatchedStudent.department || 'SSP'}
              </span>
            ) : (
              <span className="text-[#64748B]">No student matches &ldquo;{sidLookup}&rdquo;</span>
            )}
          </div>
        )}
      </Panel>

      {/* Search & Filters */}
      <Panel className="p-4">
        <div className="grid sm:grid-cols-12 gap-3">
          <div className="sm:col-span-5 relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-3.5 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, email, student ID, department..."
              className="pl-9"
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
            >
              <option value="all">All Roles</option>
              <option value="student">Students</option>
              <option value="teacher">Teachers</option>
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
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </SelectInput>
          </div>
          <div className="sm:col-span-3">
            <SelectInput value={sort} onChange={(e) => setSort(e.target.value)}>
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
        <Panel className="overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Name &amp; Email</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Student ID</th>
                  <th className="py-3 px-4 font-semibold">Department</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersQuery.data.users.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#0F172A]">{u.name}</p>
                      <p className="text-xs text-[#64748B]">{u.email}</p>
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-700">{u.role}</td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700">
                      {u.studentId || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#64748B]">
                      {u.department || '—'}
                      {u.semester ? ` · Sem ${u.semester}` : ''}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={u.disabled ? 'disabled' : 'active'} />
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={resetPwdMutation.isPending}
                        onClick={() => resetPwdMutation.mutate(u.uid)}
                      >
                        <KeyRound className="w-4 h-4 shrink-0" />
                        Send Reset Email
                      </Button>
                      <Button
                        size="sm"
                        variant={u.disabled ? 'outline' : 'danger'}
                        onClick={() => setToggleConfirm(u)}
                      >
                        {u.disabled ? 'Enable' : 'Disable'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-slate-100">
            {usersQuery.data.users.map((u) => (
              <div key={u.uid} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F172A] text-sm">{u.name}</p>
                    <p className="text-xs text-[#64748B] break-all">{u.email}</p>
                  </div>
                  <StatusText status={u.disabled ? 'disabled' : 'active'} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#64748B]">
                  <div>
                    <span className="block text-[11px] uppercase tracking-wider">Role</span>
                    <span className="capitalize font-medium text-[#0F172A]">{u.role}</span>
                  </div>
                  <div>
                    <span className="block text-[11px] uppercase tracking-wider">Student ID</span>
                    <span className="font-mono text-[#0F172A]">{u.studentId || '—'}</span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="block text-[11px] uppercase tracking-wider">Department</span>
                    <span className="text-[#0F172A]">
                      {u.department || '—'}
                      {u.semester ? ` · Sem ${u.semester}` : ''}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={resetPwdMutation.isPending}
                    onClick={() => resetPwdMutation.mutate(u.uid)}
                  >
                    <KeyRound className="w-4 h-4 shrink-0" />
                    Reset Email
                  </Button>
                  <Button
                    size="sm"
                    variant={u.disabled ? 'outline' : 'danger'}
                    onClick={() => setToggleConfirm(u)}
                  >
                    {u.disabled ? 'Enable' : 'Disable'}
                  </Button>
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
        description="Provisioned via a secondary Firebase Auth app instance so your Admin session stays signed in. Users set their password from the Firebase reset email."
      >
        <form onSubmit={form.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div>
              <FieldLabel required>Full Name</FieldLabel>
              <Input {...form.register('name')} placeholder="Aarav Sharma" />
              {form.formState.errors.name && (
                <p className="text-xs text-red-600 mt-1">{form.formState.errors.name.message}</p>
              )}
            </div>
            <div>
              <FieldLabel required>Role</FieldLabel>
              <SelectInput {...form.register('role')}>
                <option value="student">Student</option>
                <option value="teacher">Teacher (Faculty)</option>
                <option value="admin">Admin (SSP Head)</option>
              </SelectInput>
            </div>
          </div>

          <div>
            <FieldLabel required>Campus Email</FieldLabel>
            <Input {...form.register('email')} type="email" placeholder="aarav@ssp.edu.in" />
            {form.formState.errors.email && (
              <p className="text-xs text-red-600 mt-1">{form.formState.errors.email.message}</p>
            )}
          </div>

          {form.watch('role') === 'student' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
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

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div>
              <FieldLabel>Department</FieldLabel>
              <Input {...form.register('department')} placeholder="Computer Science" />
            </div>
            <div>
              <FieldLabel>Phone</FieldLabel>
              <Input {...form.register('phone')} placeholder="+91 ..." />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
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
        description="Required columns: studentId,name,email,department,semester,password. Accepts UTF-8 BOM, Windows CRLF, extra spaces, and any header case."
        maxWidth="max-w-4xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center gap-2 text-xs text-[#0F172A]">
              <FileSpreadsheet className="w-4 h-4 text-[#4F46E5]" />
              <span>Upload a .csv file or paste rows below. Processed in batches of 10.</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={handleDownloadSample}>
                <Download className="w-4 h-4 shrink-0" />
                Sample CSV
              </Button>
              <label className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer">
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
              className="font-mono"
            />
          </div>

          {csvPreview.missingRequiredHeaders.length > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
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
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#0F172A]">
                  Pre-Import Preview ({csvPreview.totalRows} row{csvPreview.totalRows === 1 ? '' : 's'})
                </span>
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span className="text-emerald-700 font-medium">
                    Ready: {csvPreview.validCount}
                  </span>
                  <span className="text-amber-700 font-medium">
                    Duplicates: {csvPreview.duplicateCount}
                  </span>
                  <span className="text-red-700 font-medium">
                    Row Errors: {csvPreview.errorCount}
                  </span>
                </div>
              </div>

              <div className="hidden md:block max-h-56 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[#64748B] sticky top-0">
                    <tr>
                      <th className="py-2 px-3 font-semibold">Row</th>
                      <th className="py-2 px-3 font-semibold">Student ID</th>
                      <th className="py-2 px-3 font-semibold">Name</th>
                      <th className="py-2 px-3 font-semibold">Email</th>
                      <th className="py-2 px-3 font-semibold">Dept / Sem</th>
                      <th className="py-2 px-3 font-semibold">Status &amp; Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {csvPreview.rows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={
                          row.status === 'error'
                            ? 'bg-red-50/50'
                            : row.status === 'duplicate'
                              ? 'bg-amber-50/50'
                              : 'bg-white'
                        }
                      >
                        <td className="py-2 px-3 font-mono tabular-nums text-[#64748B]">
                          #{row.rowNumber}
                        </td>
                        <td className="py-2 px-3 font-mono text-[#0F172A]">{row.studentId || '—'}</td>
                        <td className="py-2 px-3 text-[#0F172A]">{row.name || '—'}</td>
                        <td className="py-2 px-3 text-[#64748B]">{row.email || '—'}</td>
                        <td className="py-2 px-3 text-[#64748B] tabular-nums">
                          {row.department || '—'}
                          {row.semester ? ` · Sem ${row.semester}` : ''}
                        </td>
                        <td className="py-2 px-3">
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
                                  : 'text-red-700 font-medium'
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
              <div className="md:hidden max-h-56 overflow-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                {csvPreview.rows.map((row) => (
                  <div key={row.rowNumber} className="p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-[#0F172A]">
                        Row #{row.rowNumber} · {row.studentId || '—'}
                      </span>
                      <StatusText status={row.status === 'valid' ? 'active' : row.status === 'duplicate' ? 'skipped' : 'error'} />
                    </div>
                    <p className="text-[#0F172A]">{row.name || '—'} ({row.email || '—'})</p>
                    {row.errors.length > 0 && (
                      <p className={row.status === 'duplicate' ? 'text-amber-700' : 'text-red-700'}>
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
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-[#312E81]">
                <span>
                  {csvImporting
                    ? `Processing batch ${csvProgress.currentBatch} of ${csvProgress.totalBatches} (10 per batch)...`
                    : 'Batch processing complete'}
                </span>
                <span className="font-mono tabular-nums">
                  {csvProgress.processed}/{csvProgress.total} ({progressPct}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-indigo-100 overflow-hidden">
                <div
                  className="h-full bg-[#4F46E5] transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Final Aggregated Import Report */}
          {csvReport && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                  <span className="text-[#64748B] block">Created</span>
                  <span className="text-lg font-bold text-emerald-700 tabular-nums">
                    {csvReport.createdCount}
                  </span>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                  <span className="text-[#64748B] block">Repaired</span>
                  <span className="text-lg font-bold text-[#4F46E5] tabular-nums">
                    {csvReport.repairedCount}
                  </span>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                  <span className="text-[#64748B] block">Skipped</span>
                  <span className="text-lg font-bold text-amber-700 tabular-nums">
                    {csvReport.duplicateCount}
                  </span>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                  <span className="text-[#64748B] block">Failed</span>
                  <span className="text-lg font-bold text-red-700 tabular-nums">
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
                    <p key={`err-${i}`} className="text-red-700">
                      Row {e.row} ({e.email || e.studentId || 'row'}): {e.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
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

      {/* Password Reset Email Confirmation Modal */}
      <Modal
        open={Boolean(resetEmailNotice)}
        onOpenChange={(open) => !open && setResetEmailNotice(null)}
        title="Password Setup Email Dispatched"
        description={resetEmailNotice?.email ?? ''}
      >
        {resetEmailNotice && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700 leading-relaxed">{resetEmailNotice.message}</p>
            <div className="flex justify-end">
              <Button onClick={() => setResetEmailNotice(null)}>Done</Button>
            </div>
          </div>
        )}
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
    </PortalLayout>
  );
}
