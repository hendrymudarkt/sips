import { describe, it, expect } from 'vitest';
import { parseHarvestDocPlace } from './harvestDoc';

describe('parseHarvestDocPlace', () => {
  it('menandai assistensi saat FCBA/Afdeling dokumen berbeda dari data panen', () => {
    expect(parseHarvestDocPlace('FCBA2/AFD2/F123-01/161126/0001', 'FCBA1', 'AFD1')).toEqual({
      assistensi: true,
      fcba: 'FCBA2',
      afdeling: 'AFD2',
    });
  });

  it('menganggap regular saat FCBA/Afdeling dokumen sama dengan data panen', () => {
    expect(parseHarvestDocPlace('FCBA1/AFD1/F123-01/161126/0001', 'FCBA1', 'AFD1')).toEqual({
      assistensi: false,
      fcba: '',
      afdeling: '',
    });
  });

  it('menganggap regular saat nomor dokumen kosong atau tidak berpola', () => {
    expect(parseHarvestDocPlace('', 'FCBA1', 'AFD1')).toEqual({
      assistensi: false,
      fcba: '',
      afdeling: '',
    });
    expect(parseHarvestDocPlace(null, 'FCBA1', 'AFD1')).toEqual({
      assistensi: false,
      fcba: '',
      afdeling: '',
    });
  });
});
