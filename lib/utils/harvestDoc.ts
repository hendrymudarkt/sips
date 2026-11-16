export type HarvestDocPlace = {
  assistensi: boolean;
  /** FCBA tujuan assistensi, kosong bila panen regular. */
  fcba: string;
  /** Afdeling tujuan assistensi, kosong bila panen regular. */
  afdeling: string;
};

/**
 * Nomor dokumen berpola FCBA/Afdeling/Field-Ancak/DDMMYY/Running, jadi FCBA & Afdeling
 * yang berbeda dari data panen menandakan dokumen dibuat untuk tujuan assistensi.
 */
export function parseHarvestDocPlace(
  nodokumen: string | null | undefined,
  fcba: string | null | undefined,
  afdeling: string | null | undefined
): HarvestDocPlace {
  const [docFcba = '', docAfdeling = ''] = String(nodokumen ?? '')
    .trim()
    .split('/');
  const assistensi =
    !!docFcba && !!docAfdeling && (docFcba !== (fcba ?? '') || docAfdeling !== (afdeling ?? ''));
  return assistensi
    ? { assistensi, fcba: docFcba, afdeling: docAfdeling }
    : { assistensi: false, fcba: '', afdeling: '' };
}
