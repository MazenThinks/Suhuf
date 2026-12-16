/**
 * Al-Quran Cloud (architecture §3): translations and Tafsir, fetched per Surah when a reader opens
 * them. No key; CORS allowed; responses carry `Cache-Control: max-age=86400` and an ETag, so the
 * browser's HTTP cache serves repeat visits. Text is returned exactly as received.
 */

export const ALQURAN_API = 'https://api.alquran.cloud/v1';

export class EditionError extends Error {}

type ApiAyah = { numberInSurah?: unknown; text?: unknown };

/** The texts of one edition for one Surah, index 0 = Ayah 1. Throws EditionError if malformed. */
export async function fetchSurahEdition(
  surah: number,
  edition: string,
  ayahCount: number,
  signal?: AbortSignal,
): Promise<string[]> {
  const response = await fetch(`${ALQURAN_API}/surah/${surah}/${edition}`, { signal });
  if (!response.ok) throw new EditionError(`${edition} ${surah}: HTTP ${response.status}`);
  const body = (await response.json()) as { code?: unknown; data?: { ayahs?: unknown } };
  const ayahs = body.data?.ayahs;
  if (body.code !== 200 || !Array.isArray(ayahs) || ayahs.length !== ayahCount) {
    throw new EditionError(`${edition} ${surah}: unexpected response`);
  }
  return (ayahs as ApiAyah[]).map((ayah, index) => {
    if (ayah.numberInSurah !== index + 1 || typeof ayah.text !== 'string') {
      throw new EditionError(`${edition} ${surah}:${index + 1}: unexpected Ayah`);
    }
    return ayah.text;
  });
}
