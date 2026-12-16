import divisionFile from '@content/quran-divisions.json';
import surahFile from '@content/surahs.json';

/**
 * The divisions of the Quran a listener can play (spec §4.4): Juz', Hizb, Half Hizb, quarter of a
 * Hizb (rub') and Madina Mushaf page, from Tanzil's metadata (content/quran-divisions.json, built
 * and checked against the text's rub el hizb signs by scripts/build-quran-json.mjs). Nothing here
 * estimates a boundary: every start is a published one, and a division ends where the next begins.
 */

export const UNITS = ['page', 'juz', 'hizb', 'half', 'quarter'] as const;
export type Unit = (typeof UNITS)[number];

/** A place in the Quran: [surah, ayah]. */
export type Place = readonly [number, number];

/** Ayahs `from` to `to` of one Surah: a division split where Surahs begin. */
export type Segment = { surah: number; from: number; to: number };

type DivisionFile = { juz: Place[]; quarters: Place[]; pages: Place[] };
const file = divisionFile as unknown as DivisionFile;

const ayahCounts: readonly number[] = (surahFile as { surahs: { ayahCount: number }[] }).surahs.map(
  (s) => s.ayahCount,
);

export const ayahCountOf = (surah: number) => ayahCounts[surah - 1] ?? 0;

const starts: Record<Unit, readonly Place[]> = {
  juz: file.juz,
  quarter: file.quarters,
  // Hizb n is quarters 4n-3 to 4n; Half Hizb n is quarters 2n-1 to 2n.
  hizb: file.quarters.filter((_, i) => i % 4 === 0),
  half: file.quarters.filter((_, i) => i % 2 === 0),
  page: file.pages,
};

export const unitCount = (unit: Unit) => starts[unit].length;

const LAST: Place = [114, ayahCountOf(114)];

const before = (a: Place, b: Place) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

/** The Ayah just before a place (the end of the division that comes before it). */
function previousAyah([surah, ayah]: Place): Place {
  return ayah > 1 ? [surah, ayah - 1] : [surah - 1, ayahCountOf(surah - 1)];
}

/** Where division `n` (from 1) begins and ends; null if there is no such division. */
export function unitBounds(unit: Unit, n: number): { start: Place; end: Place } | null {
  const list = starts[unit];
  const start = list[n - 1];
  if (!Number.isInteger(n) || !start) return null;
  const next = list[n];
  return { start, end: next ? previousAyah(next) : LAST };
}

/** The division of a kind that contains an Ayah. */
export function unitOf(unit: Unit, surah: number, ayah: number): number {
  const list = starts[unit];
  let low = 0;
  let high = list.length - 1;
  let found = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (before([surah, ayah], list[mid] as Place)) high = mid - 1;
    else {
      found = mid;
      low = mid + 1;
    }
  }
  return found + 1;
}

/** The Ayahs from `start` to `end`, split into one segment per Surah. */
export function segmentsBetween(start: Place, end: Place): Segment[] {
  const segments: Segment[] = [];
  for (let surah = start[0]; surah <= end[0]; surah++) {
    segments.push({
      surah,
      from: surah === start[0] ? start[1] : 1,
      to: surah === end[0] ? end[1] : ayahCountOf(surah),
    });
  }
  return segments;
}

export function unitSegments(unit: Unit, n: number): Segment[] {
  const bounds = unitBounds(unit, n);
  return bounds ? segmentsBetween(bounds.start, bounds.end) : [];
}

/** A segment that is a whole Surah. */
export const isWholeSurah = (segment: Segment) =>
  segment.from === 1 && segment.to === ayahCountOf(segment.surah);

/** Where division `n` begins, or null if there is no such division. */
export const unitStart = (unit: Unit, n: number): Place | null => starts[unit][n - 1] ?? null;

/**
 * A page of the Madina Mushaf as a Surah's reader shows it: the Surah's Ayahs on it, and whether the
 * page also holds the end of the Surah before or the start of the one after (a page the reader of
 * this Surah sees only in part).
 */
export type SurahPage = {
  page: number;
  /** This Surah's first and last Ayah on the page. */
  from: number;
  to: number;
  /** The Juz' and Hizb of the page's first Ayah in this Surah. */
  juz: number;
  hizb: number;
  /** The page begins in an earlier Surah. */
  startsBefore: boolean;
  /** The page goes on into a later Surah. */
  endsAfter: boolean;
};

/** The pages a Surah is on, in order, from Tanzil's page starts (no page boundary is estimated). */
export function surahPages(surah: number): SurahPage[] {
  const count = ayahCountOf(surah);
  if (count === 0) return [];
  const first = unitOf('page', surah, 1);
  const last = unitOf('page', surah, count);
  const pages: SurahPage[] = [];
  for (let page = first; page <= last; page++) {
    const bounds = unitBounds('page', page);
    if (!bounds) break;
    const from = bounds.start[0] === surah ? bounds.start[1] : 1;
    pages.push({
      page,
      from,
      to: bounds.end[0] === surah ? bounds.end[1] : count,
      juz: unitOf('juz', surah, from),
      hizb: unitOf('hizb', surah, from),
      startsBefore: bounds.start[0] < surah,
      endsAfter: bounds.end[0] > surah,
    });
  }
  return pages;
}
