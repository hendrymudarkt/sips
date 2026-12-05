import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL, getTokenFromCookie } from '@/utils/api/upstreamProxy';
import { parseJsonSafe, unauthorizedResponse } from '@/lib/api/apiProxy';
import { validateSecurity } from '@/lib/auth/security';
import { CookieName } from '@/lib/constants';
import { attendanceImportSchema } from '@/lib/validations/attendance';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ALLOWED_LEVELS = new Set<string>(['ADM']);
const MAX_RECORDS = 5000;
const CONCURRENCY = 10;

// Samakan dengan sync mobile: field lokal device tidak dikirim ke backend.
const SKIP_FIELDS = new Set([
  'id',
  'dirty',
  'last_sync_error',
  'photo_path',
  'photo_path_out',
  'nama_karyawan',
  'image',
  'images_out',
  // Backend menulis STATUS_ATTENDANCE = 'Planned' sendiri saat create.
  'status_attendance',
]);

function getCookieValue(req: NextRequest, name: string) {
  return req.cookies.get(name)?.value || '';
}

function buildFormData(record: Record<string, unknown>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(record)) {
    if (SKIP_FIELDS.has(key)) continue;
    if (value === null || value === undefined) continue;

    if (key === 'mandays') {
      const num = Number(value);
      // Biarkan backend menghitung mandays dari time_in/time_out bila kosong.
      if (!Number.isFinite(num) || num <= 0) continue;
      fd.append('mandays', String(num));
      continue;
    }

    const text = String(value).trim();
    if (!text || text.toLowerCase() === 'null') continue;
    // no_ancak pada JSON mobile = PENGANCAKAN pada tabel ATTENDANCE.
    fd.append(key === 'no_ancak' ? 'pengancakan' : key, text);
  }
  return fd;
}

function sanitizeErrorMessage(raw: string, maxLen = 200): string {
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/[\x00-\x1F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function extractUpstreamError(data: unknown, status: number): string {
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    // Laravel 422: { message, errors: { field: [msg] } } — the per-field message is more specific.
    if (record.errors && typeof record.errors === 'object') {
      for (const value of Object.values(record.errors as Record<string, unknown>)) {
        if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
        if (typeof value === 'string') return value;
      }
    }
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message;
    }
  }
  return `HTTP ${status}`;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const securityError = await validateSecurity(req);
  if (securityError) return securityError;

  const token = await getTokenFromCookie();
  if (!token) return unauthorizedResponse();

  const userLevel = getCookieValue(req, CookieName.SECURE_USER_LEVEL).toUpperCase();
  if (!ALLOWED_LEVELS.has(userLevel)) {
    return NextResponse.json(
      { success: false, message: 'Akses ditolak. Hanya Admin yang dapat mengimpor data absensi.' },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, message: 'Format request tidak valid' },
      { status: 400 }
    );
  }

  const validation = attendanceImportSchema.safeParse(body);
  if (!validation.success) {
    const issues = validation.error.issues;
    return NextResponse.json(
      {
        success: false,
        message: issues[0]?.message || 'Data tidak valid',
        issues: issues.slice(0, 5).map(issue => ({
          path: issue.path,
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const records = validation.data.data;

  if (records.length > MAX_RECORDS) {
    return NextResponse.json(
      {
        success: false,
        message: `Maksimal ${MAX_RECORDS} records per batch. Data Anda ${records.length} records.`,
      },
      { status: 400 }
    );
  }

  const successes: { kode_karyawan: string; tanggal: string }[] = [];
  const failures: { kode_karyawan: string; tanggal: string; error: string }[] = [];

  async function processRecord(record: Record<string, unknown>): Promise<void> {
    const kode = String(record.kode_karyawan ?? 'unknown');
    const tanggal = String(record.tanggal ?? '');
    try {
      const upstream = await fetch(`${BACKEND_URL}/api/apps/absensis`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        body: buildFormData(record),
      });

      const { data, parseError } = await parseJsonSafe(upstream);

      if (upstream.ok) {
        const returned =
          data && typeof data === 'object' && 'kode_karyawan' in (data as Record<string, unknown>)
            ? String((data as Record<string, unknown>).kode_karyawan)
            : '';
        successes.push({ kode_karyawan: returned || kode, tanggal });
      } else {
        const error = parseError
          ? 'Respon tidak valid dari server'
          : sanitizeErrorMessage(extractUpstreamError(data, upstream.status));
        failures.push({ kode_karyawan: kode, tanggal, error });
        console.error('[ATTENDANCE_IMPORT_RECORD_FAIL]', {
          kode_karyawan: kode,
          tanggal,
          status: upstream.status,
          data,
        });
      }
    } catch (err) {
      const safeMsg = err instanceof Error ? err.message : 'Kesalahan tidak diketahui';
      failures.push({ kode_karyawan: kode, tanggal, error: sanitizeErrorMessage(safeMsg) });
      console.error('[ATTENDANCE_IMPORT_RECORD_ERROR]', {
        kode_karyawan: kode,
        tanggal,
        error: safeMsg,
      });
    }
  }

  for (let i = 0; i < records.length; i += CONCURRENCY) {
    const pool = records.slice(i, i + CONCURRENCY);
    await Promise.all(pool.map(processRecord));
  }

  return NextResponse.json({
    success: true,
    data: {
      successCount: successes.length,
      failCount: failures.length,
      success: successes,
      failed: failures,
    },
  });
}
