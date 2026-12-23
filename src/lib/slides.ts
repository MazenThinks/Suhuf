import { MUSHAF_PAGES, type MushafPage } from '@/lib/mushaf';

/**
 * The Mushaf page by page (components/quran/mushaf-slides.tsx): a row of slides from right to left,
 * a page each, or two facing ones (1 and 2, 3 and 4, …), numbered from 1.
 */

export const slidesIn = (spread: boolean) => (spread ? Math.ceil(MUSHAF_PAGES / 2) : MUSHAF_PAGES);

export const slideOf = (page: number, spread: boolean) => (spread ? Math.ceil(page / 2) : page);

/** The page on a slide, or the right-hand one of its two. */
export const firstPageOfSlide = (slide: number, spread: boolean) =>
  spread ? slide * 2 - 1 : slide;

/**
 * The slide most in view: the row runs from right to left, so its scroll position goes from 0 down.
 * A row pulled past its first page (where a browser lets it) is still at the first.
 */
export function slideAt(scrollLeft: number, width: number): number {
  return width > 0 ? Math.max(1, Math.round(-scrollLeft / width) + 1) : 1;
}

/**
 * What a slide's page holds, for the stylesheet to set its text at the size that shows it whole
 * (globals.css): its printed lines, each Bismillah counted as one, the Surah titles on it, and its
 * parts. Of two facing pages, the fuller one's, so both are set alike. The two opening pages, whose
 * few lines stand in a medallion, count as a page of fifteen.
 */
export function roomFor(pages: readonly (MushafPage | undefined)[]) {
  let most = 0;
  let room = { '--rows': 15, '--titles': 0, '--parts': 1 };
  for (const page of pages) {
    if (!page) continue;
    const { segments } = page;
    const titles = segments.filter((segment) => segment.from === 1).length;
    const rows =
      page.page <= 2
        ? 15
        : segments.reduce(
            (sum, part) => sum + (part.breaks?.length ?? 0) + (part.bismillah === null ? 1 : 2),
            0,
          );
    // A title takes about the room of two lines.
    if (rows + 2 * titles <= most) continue;
    most = rows + 2 * titles;
    room = { '--rows': rows, '--titles': titles, '--parts': segments.length };
  }
  return room;
}
