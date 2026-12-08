import { describe, it, expect } from 'vitest';
import { harvestImportSchema } from './inputSanitizer';

const base = {
  nodokumen: 'MTE/AFD-10/AWJ/051226/0001',
  tanggal: '2026-12-05 08:44:15',
  kode_karyawan: '06-800701-251108-0451',
  noancak: '1A',
  tph: '01',
  fieldcode: 'A14',
  afdeling: 'AFD-10',
  fcba: 'MTE',
  output: '14',
};

describe('harvestImportSchema', () => {
  it('menerima null pada kolom opsional hasil eksport mobile', () => {
    const result = harvestImportSchema.safeParse({
      data: [
        {
          ...base,
          images: null,
          afdeling_destination: null,
          fcba_destination: null,
          status_docket: null,
          no_spb: null,
        },
      ],
    });

    expect(result.success).toBe(true);
  });

  it('tetap menolak tipe yang salah', () => {
    const result = harvestImportSchema.safeParse({
      data: [{ ...base, images: { path: 'x' } }],
    });

    expect(result.success).toBe(false);
  });
});