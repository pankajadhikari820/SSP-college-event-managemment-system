import { CustomHashSet } from '../dsa/HashSet';
import { csvStudentRowSchema } from './validation';

export type CanonicalCsvHeader =
  | 'studentId'
  | 'name'
  | 'email'
  | 'department'
  | 'semester'
  | 'password'
  | 'phone';

const HEADER_ALIASES: Record<string, CanonicalCsvHeader> = {
  studentid: 'studentId',
  'student id': 'studentId',
  student_id: 'studentId',
  'student-id': 'studentId',
  sid: 'studentId',
  id: 'studentId',
  name: 'name',
  'full name': 'name',
  fullname: 'name',
  full_name: 'name',
  'student name': 'name',
  student_name: 'name',
  email: 'email',
  'email address': 'email',
  email_address: 'email',
  'e-mail': 'email',
  mail: 'email',
  department: 'department',
  dept: 'department',
  branch: 'department',
  semester: 'semester',
  sem: 'semester',
  password: 'password',
  pass: 'password',
  pwd: 'password',
  phone: 'phone',
  mobile: 'phone',
};

export interface CsvPreviewRow {
  rowNumber: number;
  studentId: string;
  name: string;
  email: string;
  department: string;
  semester: number | null;
  semesterRaw: string;
  password: string;
  phone: string;
  status: 'valid' | 'duplicate' | 'error';
  errors: string[];
}

export interface CsvPreviewResult {
  headersFound: string[];
  missingRequiredHeaders: string[];
  hasPasswordColumn: boolean;
  totalRows: number;
  validCount: number;
  duplicateCount: number;
  errorCount: number;
  rows: CsvPreviewRow[];
}

function normalizeHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function collapseSpaces(val: string): string {
  return val.replace(/\s+/g, ' ').trim();
}

/**
 * Parses RFC-4180 CSV text handling UTF-8 BOM, CRLF/CR/LF endings,
 * quoted fields, and outer whitespace trimming.
 */
export function parseCsvMatrix(csvText: string): string[][] {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(current.trim());
      current = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleanText[i + 1] === '\n') {
        i += 1;
      }
      row.push(current.trim());
      if (row.some((cell) => cell.length > 0)) {
        lines.push(row);
      }
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }
  row.push(current.trim());
  if (row.some((cell) => cell.length > 0)) {
    lines.push(row);
  }
  return lines;
}

export function parseCsvToRecords(csvText: string): {
  headers: string[];
  canonicalHeaders: Array<CanonicalCsvHeader | string>;
  records: Array<Record<string, string>>;
} {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length === 0) {
    return { headers: [], canonicalHeaders: [], records: [] };
  }
  const headers = matrix[0].map(normalizeHeader);
  const canonicalHeaders = headers.map((h) => HEADER_ALIASES[h] ?? h);
  if (matrix.length < 2) {
    return { headers, canonicalHeaders, records: [] };
  }

  const records: Array<Record<string, string>> = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const record: Record<string, string> = {};
    for (let c = 0; c < canonicalHeaders.length; c += 1) {
      const key = canonicalHeaders[c];
      if (!key) continue;
      record[key] = matrix[r][c] ?? '';
    }
    records.push(record);
  }
  return { headers, canonicalHeaders, records };
}

export function previewStudentCsv(
  csvText: string,
  options: { requirePassword?: boolean } = {},
): CsvPreviewResult {
  const { canonicalHeaders, records } = parseCsvToRecords(csvText);
  const canonicalSet = new Set(canonicalHeaders);
  const required: CanonicalCsvHeader[] = ['studentId', 'name', 'email', 'department', 'semester'];
  if (options.requirePassword) {
    required.push('password');
  }
  const missingRequiredHeaders = required.filter((h) => !canonicalSet.has(h));
  const hasPasswordColumn = canonicalSet.has('password');

  const seenEmails = new CustomHashSet(Math.max(16, records.length * 2));
  const seenStudentIds = new CustomHashSet(Math.max(16, records.length * 2));

  const rows: CsvPreviewRow[] = [];
  let validCount = 0;
  let duplicateCount = 0;
  let errorCount = 0;

  for (let idx = 0; idx < records.length; idx += 1) {
    const raw = records[idx];
    const rowNumber = idx + 2;
    const studentId = collapseSpaces(raw.studentId ?? '').replace(/\s+/g, '').toUpperCase();
    const name = collapseSpaces(raw.name ?? '');
    const email = collapseSpaces(raw.email ?? '').toLowerCase();
    const department = collapseSpaces(raw.department ?? '');
    const semesterRaw = collapseSpaces(raw.semester ?? '');
    const password = (raw.password ?? '').trim();
    const phone = collapseSpaces(raw.phone ?? '');

    const errors: string[] = [];
    let parsedSemester: number | null = null;
    if (semesterRaw) {
      const n = Number(semesterRaw);
      if (!Number.isInteger(n) || n < 1 || n > 12) {
        errors.push('Semester must be an integer between 1 and 12');
      } else {
        parsedSemester = n;
      }
    } else if (canonicalSet.has('semester')) {
      errors.push('Semester is required');
    }

    if (canonicalSet.has('department') && !department) {
      errors.push('Department is required');
    }

    if (options.requirePassword && password.length < 6) {
      errors.push('Password must be at least 6 characters');
    } else if (!options.requirePassword && password.length > 0 && password.length < 6) {
      errors.push('Password must be at least 6 characters');
    }

    const schemaCheck = csvStudentRowSchema.safeParse({
      studentId,
      name,
      email,
      department,
      semester: parsedSemester,
      password: password || undefined,
      phone,
    });
    if (!schemaCheck.success) {
      for (const issue of schemaCheck.error.issues) {
        if (!errors.includes(issue.message)) {
          errors.push(issue.message);
        }
      }
    }

    let status: CsvPreviewRow['status'] = 'valid';
    if (errors.length > 0) {
      status = 'error';
      errorCount += 1;
    } else if (!seenEmails.add(email)) {
      status = 'duplicate';
      errors.push(`Duplicate email in CSV: ${email}`);
      duplicateCount += 1;
    } else if (!seenStudentIds.add(studentId)) {
      status = 'duplicate';
      errors.push(`Duplicate Student ID in CSV: ${studentId}`);
      duplicateCount += 1;
    } else {
      validCount += 1;
    }

    rows.push({
      rowNumber,
      studentId,
      name,
      email,
      department,
      semester: parsedSemester,
      semesterRaw,
      password,
      phone,
      status,
      errors,
    });
  }

  return {
    headersFound: canonicalHeaders.map(String),
    missingRequiredHeaders,
    hasPasswordColumn,
    totalRows: rows.length,
    validCount,
    duplicateCount,
    errorCount,
    rows,
  };
}
