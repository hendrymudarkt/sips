export type HarvestDocPlace = {
  assistensi: boolean;
  /** FCBA tujuan assistensi, kosong bila panen regular. */
  fcba: string;
  /** Afdeling tujuan assistensi, kosong bila panen regular. */
  afdeling: string;
};

/**
 * Assistensi ditentukan hanya oleh `fcba_destination` dari backend.
 * Jika `fcba_destination` tidak kosong, dokumen dikategorikan assistensi.
 */
export function parseHarvestDocPlace(
  fcba_destination: string | null | undefined,
  afdeling_destination: string | null | undefined
): HarvestDocPlace {
  const assistensi = !!(fcba_destination ?? '').trim();
  return assistensi
    ? { assistensi, fcba: fcba_destination ?? '', afdeling: afdeling_destination ?? '' }
    : { assistensi: false, fcba: '', afdeling: '' };
}
