import { ayahCountOf, type Place, unitOf } from '@/lib/divisions';

/**
 * The Mushaf as the reader shows it (spec §4.2): the 604 pages of the Madina Mushaf as printed
 * today (content/quran-divisions.json), each with the Ayahs on it split by Surah and where each of
 * its lines begins. Safe in the browser: no Quran text here. The server builds the pages from Tanzil's text (lib/quran.ts getMushafPage); the reader
 * gets the pages it opens with in its HTML and the rest in chunks of ten pages
 * (/data/mushaf/{chunk}.json, generated at build time with Tanzil's copyright block).
 */

export const MUSHAF_PAGES = 604;
export const CHUNK_PAGES = 10;
export const CHUNK_COUNT = Math.ceil(MUSHAF_PAGES / CHUNK_PAGES);

/** The Ayahs of one Surah on a page. */
export type MushafSegment = {
  surah: number;
  /** The first and last Ayah of the Surah on this page. */
  from: number;
  to: number;
  /**
   * The Bismillah heading, split from this Surah's own Ayah 1; only where the Surah begins on this
   * page (`from` is 1), and null for Surahs 1 and 9. When set, `ayahs[0]` is the rest of Ayah 1:
   * `bismillah + ' ' + ayahs[0]` is exactly Tanzil's text.
   */
  bismillah: string | null;
  /** Ayahs `from` to `to`, exactly as published by Tanzil (but for the Bismillah, as above). */
  ayahs: readonly string[];
  /**
   * Where the printed Mushaf begins each line of these Ayahs after the first (which begins with
   * `from`), as [ayah, word]: the word counted from 0 in the Ayah's `ayahs` text as
   * lib/line-breaks wordGroups groups it; a word equal to the Ayah's word count, its end-of-Ayah
   * sign (content/mushaf-lines.json). Absent outside the Mushaf's pages (the design review).
   */
  breaks?: readonly LineStart[];
};

/** Where a printed line begins: an Ayah and its word, from 0 (see MushafSegment.breaks). */
export type LineStart = readonly [ayah: number, word: number];

export type MushafPage = {
  page: number;
  /** The Juz' and Hizb of the page's first Ayah. */
  juz: number;
  hizb: number;
  segments: readonly MushafSegment[];
};

export type MushafChunk = {
  /** Tanzil's terms ask for their copyright block in every file derived from their text. */
  tanzilCopyright: readonly string[];
  source: { edition: string; url: string };
  chunk: number;
  pages: readonly MushafPage[];
};

/** The chunk file a page is in (1 to 61). */
export const chunkOf = (page: number) => Math.ceil(page / CHUNK_PAGES);

export function chunkPages(chunk: number): [number, number] {
  return [(chunk - 1) * CHUNK_PAGES + 1, Math.min(chunk * CHUNK_PAGES, MUSHAF_PAGES)];
}

export const chunkPath = (chunk: number) => `/data/mushaf/${chunk}.json`;

/** The page an Ayah is on. */
export const pageOf = (surah: number, ayah: number) => unitOf('page', surah, Math.max(1, ayah));

export const isPage = (n: number) => Number.isInteger(n) && n >= 1 && n <= MUSHAF_PAGES;

/** The Ayah after a place, across Surahs; null after the last Ayah of the Quran. */
export function nextPlace([surah, ayah]: Place): Place | null {
  if (ayah < ayahCountOf(surah)) return [surah, ayah + 1];
  return surah < 114 ? [surah + 1, 1] : null;
}

/** The Ayah before a place, across Surahs; null before the first. */
export function previousPlace([surah, ayah]: Place): Place | null {
  if (ayah > 1) return [surah, ayah - 1];
  return surah > 1 ? [surah - 1, ayahCountOf(surah - 1)] : null;
}

/** A place compared with another: negative before it, 0 the same, positive after. */
export const comparePlaces = (a: Place, b: Place) => a[0] - b[0] || a[1] - b[1];

/** Where a page's text sits in the reader: the element ids it uses, shared by every mode. */
export const pageId = (page: number) => `page-${page}`;
export const surahId = (surah: number) => `surah-${surah}`;
export const ayahId = (surah: number, ayah: number) => `ayah-${surah}-${ayah}`;
export const bismillahId = (surah: number) => `bismillah-${surah}`;

/** The place an Ayah element's id names ("ayah-2-255"), or null. */
export function placeOfId(id: string): Place | null {
  const match = /^ayah-(\d{1,3})-(\d{1,3})$/.exec(id);
  if (!match) return null;
  const surah = Number(match[1]);
  const ayah = Number(match[2]);
  return surah >= 1 && surah <= 114 && ayah >= 1 && ayah <= ayahCountOf(surah)
    ? [surah, ayah]
    : null;
}

/** One Ayah's text on a page, with the Bismillah heading if it is a Surah's Ayah 1; null if not there. */
export function ayahOnPage(page: MushafPage, surah: number, ayah: number) {
  const segment = page.segments.find((s) => s.surah === surah && ayah >= s.from && ayah <= s.to);
  if (!segment) return null;
  return {
    text: segment.ayahs[ayah - segment.from] ?? '',
    bismillah: ayah === 1 ? segment.bismillah : null,
  };
}
