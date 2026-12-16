/**
 * Finding and ordering reciters in the library (spec §4.3): by name in Arabic or Latin letters,
 * ignoring diacritics, letter variants and the usual spelling differences. Matching only: names are
 * always shown as the catalog has them. No catalog import here, so client code can use it freely.
 */
import type { Locale } from '@/i18n/routing';
import { normalizeArabic, normalizeLatin } from '@/lib/surah-search';

export type SearchableReciter = {
  /** mp3quran's reciter code, e.g. "mishary-alafasy": a second, plainer spelling to match. */
  code: string;
  ar: string;
  en: string;
};

export type ReciterQuery = { arabic: string[]; latin: string[] } | null;

/** "Alafasy" and "Alafasi", "Sudais" and "Alsudaes": y read as i, as well as the Surah foldings. */
const foldLatin = (text: string) => normalizeLatin(text).replace(/y/g, 'i');

/** The words of a query, each folded; null when there is nothing to search for. */
export function parseReciterQuery(raw: string): ReciterQuery {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  return {
    arabic: words.map(normalizeArabic).filter(Boolean),
    latin: words.map(foldLatin).filter(Boolean),
  };
}

/** Every word of the query is found in the Arabic name, or every one in the Latin name or code. */
export function matchesReciter(reciter: SearchableReciter, query: ReciterQuery): boolean {
  if (!query) return true;
  const arabic = normalizeArabic(reciter.ar);
  if (query.arabic.length > 0 && query.arabic.every((word) => arabic.includes(word))) return true;
  const latin = [foldLatin(reciter.en), foldLatin(reciter.code)];
  return (
    query.latin.length > 0 && latin.some((name) => query.latin.every((word) => name.includes(word)))
  );
}

/** The reciter's name in the interface language. */
export const reciterName = (reciter: SearchableReciter, locale: Locale) =>
  locale === 'ar' ? reciter.ar : reciter.en;

/** The letter a reciter is listed under: the first of the name in the interface language. */
export function initialOf(reciter: SearchableReciter, locale: Locale): string {
  const name =
    locale === 'ar'
      ? normalizeArabic(reciter.ar)
      : reciter.en.normalize('NFD').replace(/[^A-Za-z]/g, '');
  return (name[0] ?? '#').toLocaleUpperCase(locale);
}

/** Alphabetical in the interface language, by name, then code (stable for equal names). */
export function sortReciters<R extends SearchableReciter>(reciters: readonly R[], locale: Locale) {
  const collator = new Intl.Collator(locale, { sensitivity: 'base' });
  return [...reciters].sort(
    (a, b) =>
      collator.compare(reciterName(a, locale), reciterName(b, locale)) ||
      a.code.localeCompare(b.code),
  );
}

export type InitialGroup<R> = { initial: string; reciters: R[] };

/** Sorted reciters in sections by their first letter, in alphabetical order. */
export function groupByInitial<R extends SearchableReciter>(
  reciters: readonly R[],
  locale: Locale,
): InitialGroup<R>[] {
  const groups: InitialGroup<R>[] = [];
  for (const reciter of sortReciters(reciters, locale)) {
    const initial = initialOf(reciter, locale);
    const last = groups.at(-1);
    if (last && last.initial === initial) last.reciters.push(reciter);
    else groups.push({ initial, reciters: [reciter] });
  }
  return groups;
}
