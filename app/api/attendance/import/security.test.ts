import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { POST } from './route';
import { validateSecurity } from '@/lib/auth/security';
import { getTokenFromCookie } from '@/utils/api/upstreamProxy';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('@/lib/auth/security', () => ({ validateSecurity: vi.fn() }));

vi.mock('@/utils/api/upstreamProxy', () => ({
  BACKEND_URL: 'http://backend.test',
  getTokenFromCookie: vi.fn(() => Promise.resolve('valid-token')),
}));

vi.mock('@/lib/api/apiProxy', () => ({
  parseJsonSafe: vi.fn((res: Response) =>
    res.json().then((data: unknown) => ({ data, parseError: false }))
  ),
  unauthorizedResponse: vi.fn(() =>
    NextResponse.json({ success: false, message: 'unauthorized' }, { status: 401 })
  ),
}));

function makeRequest(body: unknown, level = 'ADM') {
  return new NextRequest('http://localhost/api/attendance/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: `SECURE_USER_LEVEL=${level}` },
    body: JSON.stringify(body),
  });
}

const validRecord = {
  id: 1,
  dirty: true,
  photo_path: '/local/photo.jpg',
  nama_karyawan: 'FANDI BININTU',
  tanggal: '2026-11-20',
  kode_karyawan: '06-001',
  time_in: '2026-11-20 06:08:17',
  fcba: 'MTE',
  section: 'AFD-04',
  gang: 'PN042',
  kemandoran: 'MD041',
  attendance: 'KJ',
  status_attendance: 'Draft',
  no_ancak: '12',
  mandays: 1.0,
};

describe('Attendance Import API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(validateSecurity).mockResolvedValue(null);
    vi.mocked(getTokenFromCookie).mockResolvedValue('valid-token');
  });

  it('returns the security response when validateSecurity fails', async () => {
    vi.mocked(validateSecurity).mockResolvedValue(
      NextResponse.json({ ok: false, error: 'Security fail' }, { status: 403 })
    );
    const res = await POST(makeRequest({ data: [validRecord] }));
    expect(res.status).toBe(403);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('returns 401 when there is no token', async () => {
    vi.mocked(getTokenFromCookie).mockResolvedValue(undefined);
    const res = await POST(makeRequest({ data: [validRecord] }));
    expect(res.status).toBe(401);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('returns 403 for non-ADM users without calling the backend', async () => {
    const res = await POST(makeRequest({ data: [validRecord] }, 'KSI'));
    expect(res.status).toBe(403);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('rejects an empty or malformed payload', async () => {
    expect((await POST(makeRequest({ data: [] }))).status).toBe(400);
    expect((await POST(makeRequest({ data: [{ tanggal: '2026-11-20' }] }))).status).toBe(400);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('rejects more than 5000 records', async () => {
    const data = Array.from({ length: 5001 }, (_, i) => ({
      ...validRecord,
      kode_karyawan: `K${i}`,
    }));
    const res = await POST(makeRequest({ data }));
    expect(res.status).toBe(400);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('maps mobile JSON to backend multipart fields', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    } as Response);

    const res = await POST(makeRequest({ data: [validRecord] }));
    expect(res.status).toBe(200);

    const fd = mockFetch.mock.calls[0][1].body as FormData;
    expect(fd.get('pengancakan')).toBe('12');
    expect(fd.get('mandays')).toBe('1');
    expect(fd.get('tanggal')).toBe('2026-11-20');
    expect(fd.has('no_ancak')).toBe(false);
    expect(fd.has('id')).toBe(false);
    expect(fd.has('dirty')).toBe(false);
    expect(fd.has('photo_path')).toBe(false);
    expect(fd.has('nama_karyawan')).toBe(false);
    expect(fd.has('status_attendance')).toBe(false);
  });

  it('reports per-record success and failure with the upstream reason', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ success: true, data: { kode_karyawan: '06-001' } }),
      } as Response)
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          message: 'Karyawan sudah melakukan absensi pada tanggal tersebut.',
        }),
      } as Response);

    const res = await POST(
      makeRequest({ data: [validRecord, { ...validRecord, kode_karyawan: '06-002' }] })
    );
    const json = await res.json();

    expect(json.success).toBe(true);
    expect(json.data.successCount).toBe(1);
    expect(json.data.failCount).toBe(1);
    expect(json.data.failed[0].error).toBe(
      'Karyawan sudah melakukan absensi pada tanggal tersebut.'
    );
  });

  it('surfaces the first Laravel validation error on 422', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({
        message: 'The given data was invalid.',
        errors: { time_in: ['The time in field is required.'] },
      }),
    } as Response);

    const res = await POST(makeRequest({ data: [validRecord] }));
    const json = await res.json();
    expect(json.data.failed[0].error).toBe('The time in field is required.');
  });
});
