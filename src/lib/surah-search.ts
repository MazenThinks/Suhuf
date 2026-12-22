/**
 * Finding Surahs in the index (spec §4.1): by number, Arabic name or transliteration, ignoring
 * diacritics, letter variants and spelling of long vowels. Matching only: names are always shown
 * as Tanzil's metadata has them.
 */

export type SearchableSurah = {
  number: number;
  name: string;
  transliteration: string;
  meaning: string;
  ayahCount: number;
};

/** Harakat, Quranic marks and tatweel: ignored when matching Arabic. */
const ARABIC_MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
const EASTERN_DIGITS = /[٠-٩۰-۹]/g;

/** One spelling for matching: marks dropped, the letters that are written several ways made one. */
export function foldArabic(text: string): string {
  return text
    .replace(ARABIC_MARKS, '')
    .replace(/[آأإٱ]/g, 'ا') // alef forms → bare alef
    .replace(/ى/g, 'ي') // alef maqsura → yeh
    .replace(/ة/g, 'ه') // teh marbuta → heh
    .replace(/ؤ/g, 'و') // waw with hamza → waw
    .replace(/ئ/g, 'ي') // yeh with hamza → yeh
    .replace(/\s+/g, ' ')
    .trim();
}

/** A Surah's or a reciter's name for matching: folded, without a leading "سورة". */
export function normalizeArabic(text: string): string {
  return foldArabic(text).replace(/^سوره\s*/, '');
}

/**
 * Folds the common ways of spelling a Surah name in Latin letters together, for matching only:
 * "Al-Baqara" and "baqarah", "Yaseen" and "yasin", "Al-Muzzammil" and "muzammil", "Ar-Room" and
 * "rum". Letters only; a final h after a vowel dropped; e as i, o as u; doubled letters single.
 */
export function normalizeLatin(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^(surah|surat|sura)\s+/, '')
    .replace(/([aeiou])h\b/g, '$1')
    .replace(/[^a-z0-9]/g, '')
    .replace(/e/g, 'i')
    .replace(/o/g, 'u')
    .replace(/([a-z])\1+/g, '$1');
}

export function westernDigits(text: string): string {
  return text.replace(EASTERN_DIGITS, (d) => String((d.charCodeAt(0) & 0xf) % 10));
}

export type SurahQuery =
  | { kind: 'all' }
  | { kind: 'number'; surah: number; ayah: number | null }
  | { kind: 'text'; arabic: string; latin: string };

/** "67", "٦٧", "2:255" (Surah and Ayah), or a name in Arabic or Latin letters. */
export function parseSurahQuery(raw: string): SurahQuery {
  const query = westernDigits(raw).trim();
  if (!query) return { kind: 'all' };
  const reference = /^(\d{1,3})(?:\s*[:：.\s]\s*(\d{1,3}))?$/.exec(query);
  if (reference) {
    return {
      kind: 'number',
      surah: Number(reference[1]),
      ayah: reference[2] ? Number(reference[2]) : null,
    };
  }
  return { kind: 'text', arabic: normalizeArabic(query), latin: normalizeLatin(query) };
}

export function matchesSurah(surah: SearchableSurah, query: SurahQuery): boolean {
  switch (query.kind) {
    case 'all':
      return true;
    case 'number':
      return (
        surah.number === query.surah &&
        (query.ayah === null || (query.ayah >= 1 && query.ayah <= surah.ayahCount))
      );
    case 'text':
      return (
        (query.arabic !== '' && normalizeArabic(surah.name).includes(query.arabic)) ||
        (query.latin !== '' &&
          (normalizeLatin(surah.transliteration).includes(query.latin) ||
            normalizeLatin(surah.meaning).includes(query.latin)))
      );
  }
}

/** Where a Juz' or a Hizb begins (Tanzil's metadata). */
export type DivisionStart = { number: number; surah: number; ayah: number };

export type DivisionGroup<S> = { start: DivisionStart; surahs: S[] };

/**
 * The 30 Juz' or 60 Hizb, each with the Surahs that have Ayahs in it (a long Surah appears under
 * every division it spans), keeping only the Surahs given.
 */
export function groupSurahs<
  S extends { number: number; juz: readonly [number, number]; hizb: readonly [number, number] },
>(surahs: readonly S[], starts: readonly DivisionStart[], by: 'juz' | 'hizb'): DivisionGroup<S>[] {
  return starts.map((start) => ({
    start,
    surahs: surahs.filter((s) => s[by][0] <= start.number && start.number <= s[by][1]),
  }));
}
