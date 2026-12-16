// Fetches an English translation from Al-Quran Cloud for the /design review page, on the
// development server. The reader (Phase 4) fetches in the browser and caches in IndexedDB.

export type FetchedTranslation = {
  /** Edition name as the API gives it, e.g. "Saheeh International". */
  edition: string;
  /** Index 0 is Ayah 1. */
  texts: string[];
};

type ApiResponse = {
  data?: {
    edition?: { name?: unknown };
    ayahs?: Array<{ numberInSurah?: unknown; text?: unknown }>;
  };
};

/** Returns null when the request fails or the response doesn't have the expected shape. */
export async function fetchTranslation(
  surah: number,
  ayahCount: number,
  edition = 'en.sahih',
): Promise<FetchedTranslation | null> {
  try {
    const response = await fetch(`https://api.alquran.cloud/v1/surah/${surah}/${edition}`, {
      cache: 'force-cache',
    });
    if (!response.ok) return null;
    const body = (await response.json()) as ApiResponse;
    const name = body.data?.edition?.name;
    const ayahs = body.data?.ayahs;
    if (typeof name !== 'string' || !ayahs || ayahs.length !== ayahCount) return null;
    const texts: string[] = [];
    for (const [index, ayah] of ayahs.entries()) {
      if (ayah.numberInSurah !== index + 1 || typeof ayah.text !== 'string') return null;
      texts.push(ayah.text);
    }
    return { edition: name, texts };
  } catch {
    return null;
  }
}
