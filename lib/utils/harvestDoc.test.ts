import { describe, it, expect } from 'vitest';
import { parseHarvestDocPlace } from './harvestDoc';

describe('parseHarvestDocPlace', () => {
  it('menandai assistensi saat fcba_destination terisi', () => {
    expect(parseHarvestDocPlace('FCBA2', 'AFD2')).toEqual({
      assistensi: true,
      fcba: 'FCBA2',
      afdeling: 'AFD2',
    });
  });

  it('menganggap regular saat fcba_destination kosong', () => {
    expect(parseHarvestDocPlace('', 'AFD1')).toEqual({
      assistensi: false,
      fcba: '',
      afdeling: '',
    });
  });

  it('menganggap regular saat fcba_destination null', () => {
    expect(parseHarvestDocPlace(null, null)).toEqual({
      assistensi: false,
      fcba: '',
      afdeling: '',
    });
  });
});
