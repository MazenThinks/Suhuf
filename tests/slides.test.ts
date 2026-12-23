import { describe, expect, it } from 'vitest';
import type { MushafPage, MushafSegment } from '@/lib/mushaf';
import { firstPageOfSlide, roomFor, slideAt, slideOf, slidesIn } from '@/lib/slides';

describe('the Mushaf page by page', () => {
  it('has a slide for each of the 604 pages, or for each two facing ones', () => {
    expect(slidesIn(false)).toBe(604);
    expect(slidesIn(true)).toBe(302);
    for (let page = 1; page <= 604; page++) {
      expect(firstPageOfSlide(slideOf(page, false), false)).toBe(page);
      // An odd page and the even one after it share one, as a printed Mushaf opens.
      expect(firstPageOfSlide(slideOf(page, true), true)).toBe(page % 2 === 1 ? page : page - 1);
    }
  });

  it('reads the row from right to left: the next page is on the left', () => {
    expect(slideAt(0, 390)).toBe(1);
    expect(slideAt(-390, 390)).toBe(2);
    expect(slideAt(-390 * 603, 390)).toBe(604);
    // Between two pages, the one most in view.
    expect(slideAt(-390 * 9.4, 390)).toBe(10);
    expect(slideAt(-390 * 9.6, 390)).toBe(11);
  });

  it('stays at the first page when pulled past it, and before it has a width', () => {
    expect(slideAt(60, 390)).toBe(1);
    expect(slideAt(300, 390)).toBe(1);
    expect(slideAt(-1000, 0)).toBe(1);
  });

  it('counts what a page holds, so that the text can be set to show it whole', () => {
    // Shaped as pages are, with no text: only the counts matter here.
    const part = (from: number, lines: number, bismillah: boolean): MushafSegment => ({
      surah: 112,
      from,
      to: from,
      bismillah: bismillah ? '-' : null,
      ayahs: ['-'],
      breaks: Array.from({ length: lines - 1 }, () => [from, 1] as const),
    });
    const page = (n: number, ...segments: MushafSegment[]): MushafPage => ({
      page: n,
      juz: 1,
      hizb: 1,
      segments,
    });
    const plain = page(3, part(6, 15, false));
    const short = page(604, part(1, 2, true), part(1, 3, true), part(1, 4, true));
    expect(roomFor([plain])).toEqual({ '--rows': 15, '--titles': 0, '--parts': 1 });
    expect(roomFor([short])).toEqual({ '--rows': 12, '--titles': 3, '--parts': 3 });
    // Two facing pages are set alike, by the fuller one.
    expect(roomFor([plain, short])).toEqual(roomFor([short]));
    // An opening page's few lines stand in a medallion; a page not loaded yet is an ordinary one.
    expect(roomFor([page(1, part(1, 7, false))])['--rows']).toBe(15);
    expect(roomFor([undefined])).toEqual(roomFor([plain]));
  });
});
