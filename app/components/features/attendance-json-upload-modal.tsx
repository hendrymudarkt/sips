'use client';

import React, { useState, useRef, useMemo, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { cookieStore } from '@/utils/auth/cookieStore';
import { Icon } from '@/app/components/ui/icons';

interface JsonRecord {
  id?: number | string;
  tanggal?: string;
  kode_karyawan?: string;
  nama_karyawan?: string;
  fcba?: string;
  section?: string;
  gang?: string;
  kemandoran?: string;
  attendance?: string;
  attendance_type?: string;
  status_attendance?: string;
  time_in?: string;
  time_out?: string;
  [key: string]: unknown;
}

interface Progress {
  percent: number;
  processed: number;
  total: number;
  currentBatch: number;
  totalBatches: number;
  currentRecord: string;
  successCount: number;
  failCount: number;
}

interface ImportResultItem {
  kode_karyawan: string;
  tanggal?: string;
  error?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

type Phase = 'idle' | 'preview' | 'importing' | 'done';

export default function AttendanceJsonUploadModal({ open, onClose }: Props) {
  const t = useTranslations('Attendance');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>('idle');
  const [records, setRecords] = useState<JsonRecord[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<{
    success: ImportResultItem[];
    failed: ImportResultItem[];
  } | null>(null);

  const allowed = useMemo(() => cookieStore.getLevel() === 'ADM', []);

  const handleFileSelect = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      setParseError(null);
      setResult(null);
      setPhase('idle');

      if (!file.name.endsWith('.json')) {
        setParseError(t('uploadJsonErrExt'));
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      try {
        const parsed = JSON.parse(await file.text());
        const data = Array.isArray(parsed) ? parsed : (parsed.data ?? parsed.records ?? []);

        if (!Array.isArray(data) || data.length === 0) {
          setParseError(t('uploadJsonErrEmpty'));
          if (fileInputRef.current) fileInputRef.current.value = '';
          return;
        }

        setRecords(data as JsonRecord[]);
        setPhase('preview');
      } catch {
        setParseError(t('uploadJsonErrParse'));
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [t]
  );

  const handleImport = useCallback(async () => {
    if (records.length === 0) return;

    setPhase('importing');
    setResult(null);

    const total = records.length;
    const batchSize = total > 10000 ? 500 : total > 1000 ? 100 : 20;
    const totalBatches = Math.ceil(total / batchSize);
    let accSuccess = 0;
    let accFail = 0;
    const allSuccess: ImportResultItem[] = [];
    const allFailed: ImportResultItem[] = [];

    for (let i = 0; i < total; i += batchSize) {
      const batch = records.slice(i, i + batchSize);
      const currentBatch = Math.floor(i / batchSize) + 1;

      setProgress({
        percent: Math.round((i / total) * 100),
        processed: i,
        total,
        currentBatch,
        totalBatches,
        currentRecord: String(batch[0]?.kode_karyawan || '...'),
        successCount: accSuccess,
        failCount: accFail,
      });

      try {
        const res = await fetch('/api/attendance/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ data: batch }),
        });

        const json = await res.json();

        if (json.success && json.data) {
          const d = json.data as {
            successCount: number;
            failCount: number;
            success: ImportResultItem[];
            failed: ImportResultItem[];
          };
          accSuccess += d.successCount;
          accFail += d.failCount;
          allSuccess.push(...(d.success || []));
          allFailed.push(...(d.failed || []));
        } else {
          for (const record of batch) {
            allFailed.push({
              kode_karyawan: String(record.kode_karyawan || 'unknown'),
              tanggal: String(record.tanggal || ''),
              error: json.message || t('uploadJsonErrParse'),
            });
            accFail++;
          }
        }
      } catch (err) {
        for (const record of batch) {
          allFailed.push({
            kode_karyawan: String(record.kode_karyawan || 'unknown'),
            tanggal: String(record.tanggal || ''),
            error: err instanceof Error ? err.message : t('uploadJsonErrParse'),
          });
          accFail++;
        }
      }
    }

    setProgress({
      percent: 100,
      processed: total,
      total,
      currentBatch: totalBatches,
      totalBatches,
      currentRecord: '',
      successCount: accSuccess,
      failCount: accFail,
    });

    setResult({ success: allSuccess, failed: allFailed });
    setPhase('done');
  }, [records, t]);

  const handleClose = useCallback(() => {
    setPhase('idle');
    setRecords([]);
    setParseError(null);
    setProgress(null);
    setResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    onClose();
  }, [onClose]);

  const resetFile = () => {
    setPhase('idle');
    setRecords([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  if (!open || !allowed) return null;

  return (
    <div className="modal modal-open">
      <div className="modal-box max-w-[calc(100vw-1rem)] sm:max-w-5xl mx-2 sm:mx-0 p-2 sm:p-6">
        <div className="sticky top-0 z-10 bg-base-100 pb-2 -mx-2 sm:-mx-6 px-2 sm:px-6 border-b border-base-300">
          <div className="flex items-start justify-between">
            <h3 className="font-bold text-lg">{t('uploadJsonTitle')}</h3>
            <button
              type="button"
              className="btn btn-sm btn-circle btn-ghost"
              onClick={handleClose}
              disabled={phase === 'importing'}
              aria-label={t('close')}
              title={t('close')}
            >
              <Icon name="close" className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="py-4 space-y-4 max-h-[70vh] overflow-y-auto">
          {phase === 'idle' && (
            <div className="flex flex-col items-center gap-4 py-8">
              <div className="text-base-content/60 text-center">
                <p className="text-lg font-medium mb-2">{t('uploadJsonPickFile')}</p>
                <p className="text-sm">{t('uploadJsonDesc')}</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                className="file-input file-input-bordered w-full max-w-md"
                onChange={handleFileSelect}
              />
              {parseError && (
                <div className="alert alert-error shadow-sm max-w-md">
                  <p>{parseError}</p>
                </div>
              )}
            </div>
          )}

          {phase === 'preview' && (
            <>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <div className="badge badge-lg gap-2">
                    <span>{t('uploadJsonPreviewCount', { count: records.length })}</span>
                  </div>
                  {records.length > 10000 ? (
                    <span className="badge badge-error gap-1">🔴</span>
                  ) : records.length > 5000 ? (
                    <span className="badge badge-warning gap-1">⚠️</span>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={resetFile}>
                    {t('uploadJsonChooseAnother')}
                  </button>
                  <button type="button" className="btn btn-sm btn-primary" onClick={handleImport}>
                    {t('uploadJsonImport', { count: records.length })}
                  </button>
                </div>
              </div>

              {records.length > 10000 && (
                <div className="alert alert-error shadow-sm text-sm">
                  {t('uploadJsonFileHuge', { count: records.length })}
                </div>
              )}

              {records.length > 5000 && records.length <= 10000 && (
                <div className="alert alert-warning shadow-sm text-sm">
                  {t('uploadJsonFileLarge', { count: records.length })}
                </div>
              )}

              {records.length <= 10000 && (
                <div className="overflow-x-auto">
                  <table className="table table-zebra table-xs">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>{t('colTanggal')}</th>
                        <th>{t('colKaryawan')}</th>
                        <th>{t('colNama')}</th>
                        <th>{t('colFcba')}</th>
                        <th>{t('colSection')}</th>
                        <th>{t('colGang')}</th>
                        <th>{t('colKemandoran')}</th>
                        <th>{t('colAttd')}</th>
                        <th>{t('colStatus')}</th>
                        <th>{t('colMasuk')}</th>
                        <th>{t('colPulang')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {records.slice(0, 50).map((r, i) => (
                        <tr key={i}>
                          <td>{i + 1}</td>
                          <td>{r.tanggal || '-'}</td>
                          <td className="font-mono text-xs">{r.kode_karyawan || '-'}</td>
                          <td>{r.nama_karyawan || '-'}</td>
                          <td>{r.fcba || '-'}</td>
                          <td>{r.section || '-'}</td>
                          <td>{r.gang || '-'}</td>
                          <td>{r.kemandoran || '-'}</td>
                          <td>{r.attendance || '-'}</td>
                          <td>{r.status_attendance || '-'}</td>
                          <td>{r.time_in || '-'}</td>
                          <td>{r.time_out || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {records.length > 50 && (
                    <p className="text-xs text-base-content/50 text-center mt-2">
                      {t('uploadJsonPreviewTruncated', { shown: 50, total: records.length })}
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          {phase === 'importing' && progress && (
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="font-medium">{progress.percent}%</span>
                  <span className="text-base-content/60">
                    {progress.processed} / {progress.total}
                  </span>
                </div>
                <progress
                  className="progress progress-primary w-full"
                  value={progress.percent}
                  max={100}
                />
              </div>
              <div className="text-sm text-base-content/60 space-y-1">
                <p>
                  {t('uploadJsonBatch', {
                    current: progress.currentBatch,
                    total: progress.totalBatches,
                  })}
                </p>
                <p>
                  <span className="loading loading-spinner loading-xs" /> {progress.currentRecord}
                </p>
              </div>
              <div className="flex gap-4 text-sm font-medium">
                <span className="text-success">
                  ✅ {t('uploadJsonSuccess', { count: progress.successCount })}
                </span>
                <span className="text-error">
                  ❌ {t('uploadJsonFailed', { count: progress.failCount })}
                </span>
              </div>
            </div>
          )}

          {phase === 'done' && result && (
            <div className="space-y-4">
              <div className="flex gap-4 items-center">
                {result.failed.length === 0 ? (
                  <div className="alert alert-success shadow-sm flex-1">
                    <p className="font-semibold">
                      ✅ {t('uploadJsonAllSuccess', { count: result.success.length })}
                    </p>
                  </div>
                ) : result.success.length === 0 ? (
                  <div className="alert alert-error shadow-sm flex-1">
                    <p className="font-semibold">
                      ❌ {t('uploadJsonAllFailed', { count: result.failed.length })}
                    </p>
                  </div>
                ) : (
                  <div className="alert alert-warning shadow-sm flex-1">
                    <p className="font-semibold">
                      ⚠️{' '}
                      {t('uploadJsonPartial', {
                        success: result.success.length,
                        failed: result.failed.length,
                      })}
                    </p>
                  </div>
                )}
              </div>

              {result.success.length > 0 && (
                <details className="collapse collapse-arrow bg-base-200 rounded-lg">
                  <summary className="collapse-title text-sm font-medium text-success">
                    ✅ {t('uploadJsonSuccess', { count: result.success.length })}
                  </summary>
                  <div className="collapse-content">
                    <div className="max-h-40 overflow-y-auto">
                      {result.success.slice(0, 100).map((item, i) => (
                        <p key={i} className="text-xs font-mono py-0.5">
                          {item.tanggal ? `${item.tanggal} · ` : ''}
                          {item.kode_karyawan}
                        </p>
                      ))}
                      {result.success.length > 100 && (
                        <p className="text-xs text-base-content/50 mt-1">
                          {t('uploadJsonMore', { count: result.success.length - 100 })}
                        </p>
                      )}
                    </div>
                  </div>
                </details>
              )}

              {result.failed.length > 0 && (
                <details className="collapse collapse-arrow bg-base-200 rounded-lg" open>
                  <summary className="collapse-title text-sm font-medium text-error">
                    ❌ {t('uploadJsonFailed', { count: result.failed.length })}
                  </summary>
                  <div className="collapse-content">
                    <div className="max-h-60 overflow-y-auto space-y-1">
                      {result.failed.slice(0, 100).map((item, i) => (
                        <div key={i} className="text-xs bg-base-100 rounded p-2">
                          <span className="font-mono font-medium">
                            {item.tanggal ? `${item.tanggal} · ` : ''}
                            {item.kode_karyawan}
                          </span>
                          <br />
                          <span className="text-error">{item.error}</span>
                        </div>
                      ))}
                      {result.failed.length > 100 && (
                        <p className="text-xs text-base-content/50 mt-1">
                          {t('uploadJsonMore', { count: result.failed.length - 100 })}
                        </p>
                      )}
                    </div>
                  </div>
                </details>
              )}
            </div>
          )}
        </div>

        <div className="sticky bottom-0 z-10 bg-base-100 pt-2 -mx-2 sm:-mx-6 px-2 sm:px-6 border-t border-base-300">
          <div className="flex flex-wrap gap-2 justify-end">
            {phase === 'preview' && (
              <button type="button" className="btn btn-sm" onClick={resetFile}>
                {t('uploadJsonCancel')}
              </button>
            )}
            {(phase === 'done' || phase === 'idle') && (
              <button type="button" className="btn btn-sm" onClick={handleClose}>
                {t('close')}
              </button>
            )}
            {phase === 'importing' && (
              <button type="button" className="btn btn-sm btn-disabled" disabled>
                <span className="loading loading-spinner loading-xs" />
                {t('uploadJsonImporting')}
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="modal-backdrop" onClick={phase !== 'importing' ? handleClose : undefined} />
    </div>
  );
}
