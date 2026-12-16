import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ayahCountOf,
  isWholeSurah,
  segmentsBetween,
  surahPages,
  UNITS,
  unitBounds,
  unitCount,
  unitOf,
  unitSegments,
  unitStart,
} from '@/lib/divisions';

const quran = JSON.parse(readFileSync('content/quran-uthmani.json', 'utf8')) as {
  surahs: string[][];
};
const RUB_EL_HIZB = '۞';

describe('the divisions', () => {
  it('have the published counts', () => {
    expect(UNITS.map((unit) => [unit, unitCount(unit)])).toEqual([
      ['page', 604],
      ['juz', 30],
      ['hizb', 60],
      ['half', 120],
      ['quarter', 240],
    ]);
  });

  it.each(UNITS)(
    '%s: every Ayah belongs to exactly one, in order, with nothing left out',
    (unit) => {
      let next: [number, number] = [1, 1];
      let ayahs = 0;
      for (let n = 1; n <= unitCount(unit); n++) {
        const segments = unitSegments(unit, n);
        expect(segments.length).toBeGreaterThan(0);
        const first = segments[0]!;
        expect([first.surah, first.from]).toEqual(next);
        for (const segment of segments) {
          expect(segment.from).toBeGreaterThanOrEqual(1);
          expect(segment.to).toBeLessThanOrEqual(ayahCountOf(segment.surah));
          expect(segment.from).toBeLessThanOrEqual(segment.to);
          ayahs += segment.to - segment.from + 1;
        }
        const last = segments.at(-1)!;
        next = last.to < ayahCountOf(last.surah) ? [last.surah, last.to + 1] : [last.surah + 1, 1];
        expect(unitOf(unit, first.surah, first.from)).toBe(n);
        expect(unitOf(unit, last.surah, last.to)).toBe(n);
      }
      expect(ayahs).toBe(6236);
      expect(next).toEqual([115, 1]);
    },
  );

  it("Juz' 1 is Al-Fatihah and Al-Baqarah to 141; Juz' 30 is An-Naba' to An-Nas, whole", () => {
    expect(unitSegments('juz', 1)).toEqual([
      { surah: 1, from: 1, to: 7 },
      { surah: 2, from: 1, to: 141 },
    ]);
    const last = unitSegments('juz', 30);
    expect(last.map((s) => s.surah)).toEqual(Array.from({ length: 37 }, (_, i) => 78 + i));
    expect(last.every(isWholeSurah)).toBe(true);
  });

  it('Hizb, Half Hizb and quarter are built from the same quarters', () => {
    expect(unitBounds('hizb', 1)).toEqual({ start: [1, 1], end: [2, 74] });
    expect(unitBounds('hizb', 2)).toEqual({ start: [2, 75], end: [2, 141] });
    expect(unitBounds('half', 1)).toEqual({ start: [1, 1], end: [2, 43] });
    expect(unitBounds('quarter', 2)).toEqual({ start: [2, 26], end: [2, 43] });
    expect(unitBounds('hizb', 60)?.end).toEqual([114, 6]);
    expect(unitBounds('hizb', 61)).toBeNull();
    expect(unitBounds('juz', 0)).toBeNull();
  });

  it("every quarter that is not a Surah's start begins on an Ayah with the text's ۞, and no other Ayah has one", () => {
    const marked = new Set<string>();
    for (const [s, ayahs] of quran.surahs.entries()) {
      for (const [a, text] of ayahs.entries()) {
        if (text.includes(RUB_EL_HIZB)) marked.add(`${s + 1}:${a + 1}`);
      }
    }
    const starts = new Set<string>();
    for (let n = 1; n <= 240; n++) {
      const { start } = unitBounds('quarter', n)!;
      if (start[1] !== 1) starts.add(`${start[0]}:${start[1]}`);
    }
    expect(starts).toEqual(marked);
    // The one place Tanzil's metadata differs (15:50): the text's sign is used.
    expect(unitBounds('quarter', 106)?.start).toEqual([15, 49]);
  });

  it('pages: the first is Al-Fatihah, the second begins Al-Baqarah, the last three Surahs end the Mushaf', () => {
    expect(unitSegments('page', 1)).toEqual([{ surah: 1, from: 1, to: 7 }]);
    expect(unitBounds('page', 2)?.start).toEqual([2, 1]);
    expect(unitSegments('page', 604).map((s) => s.surah)).toEqual([112, 113, 114]);
    expect(unitOf('page', 2, 255)).toBe(42);
  });

  it('segments split a range where Surahs begin', () => {
    expect(segmentsBetween([2, 280], [3, 2])).toEqual([
      { surah: 2, from: 280, to: 286 },
      { surah: 3, from: 1, to: 2 },
    ]);
    expect(segmentsBetween([67, 3], [67, 5])).toEqual([{ surah: 67, from: 3, to: 5 }]);
  });
});

describe('the pages a Surah is on (the reader marks each one)', () => {
  it('Al-Fatihah is page 1; Al-Baqarah is pages 2 to 49, page 42 from Ayah 253 to 256', () => {
    expect(surahPages(1)).toEqual([
      { page: 1, from: 1, to: 7, juz: 1, hizb: 1, startsBefore: false, endsAfter: false },
    ]);
    const baqarah = surahPages(2);
    expect(baqarah.map((p) => p.page)).toEqual(Array.from({ length: 48 }, (_, i) => i + 2));
    expect(baqarah[0]).toMatchObject({ page: 2, from: 1, to: 5 });
    expect(baqarah.find((p) => p.page === 42)).toEqual({
      page: 42,
      from: 253,
      to: 256,
      juz: 3,
      hizb: 5,
      startsBefore: false,
      endsAfter: false,
    });
    expect(unitStart('page', 42)).toEqual([2, 253]);
    expect(unitStart('juz', 31)).toBeNull();
  });

  it('a page shared with other Surahs says so', () => {
    // Page 602 holds Quraysh, Al-Ma'un and Al-Kawthar; page 554 ends Al-Jumu'ah and begins Al-Munafiqun.
    expect(surahPages(107)).toEqual([
      { page: 602, from: 1, to: 7, juz: 30, hizb: 60, startsBefore: true, endsAfter: true },
    ]);
    expect(surahPages(62).at(-1)).toMatchObject({
      page: 554,
      from: 9,
      to: 11,
      startsBefore: false,
      endsAfter: true,
    });
    expect(surahPages(63)[0]).toMatchObject({ page: 554, from: 1, to: 4, startsBefore: true });
  });

  it('puts every Ayah on exactly one page, in order, and every page is shown somewhere', () => {
    const shown = new Set<number>();
    for (let surah = 1; surah <= 114; surah++) {
      let next = 1;
      for (const page of surahPages(surah)) {
        expect(page.from).toBe(next);
        expect(page.to).toBeGreaterThanOrEqual(page.from);
        expect(unitOf('page', surah, page.from)).toBe(page.page);
        expect(unitOf('page', surah, page.to)).toBe(page.page);
        expect(page.juz).toBe(unitOf('juz', surah, page.from));
        next = page.to + 1;
        shown.add(page.page);
      }
      expect(next - 1).toBe(ayahCountOf(surah));
    }
    expect(shown.size).toBe(604);
  });
});
