/**
 * Filling Mushaf flow's lines the way a printed Mushaf does (the owner's eleventh pass): each line
 * is set from the right and filled toward the left by lengthening letters, not by opening the gaps
 * between words. DigitalKhatt New Madina carries the Madinah Mushaf's own lengthened forms as
 * justification alternates (OpenType 'jalt': the long final noon, seen, sad, qaf and yeh, the long
 * kaf, 54 glyphs in all); a word is drawn with them by a font feature, so its text, letter for
 * letter, is unchanged. What lengthening can't fill goes into the gaps between words, a little at
 * most; a line that would need more is left a little short rather than gaping. The last line of a
 * paragraph keeps its natural length, as in a Mushaf where a Surah ends mid-line.
 *
 * planLine is the choice for one line; justifyParagraphs (below) measures and applies it.
 *
 * Printed lines (the owner's twelfth pass): where the reader has room, its lines are the printed
 * Madinah Mushaf's own (content/mushaf-lines.json, globals.css). Each is filled the same way, with
 * more room to fill (PRINTED); before that, each page's text is scaled a little so that its lines
 * fill the measure as nearly as they can (pageScale). fillPrintedPages measures and applies both.
 */

/** The most words lengthened on one line: a Mushaf line has one or two, rarely three. */
export const MAX_LENGTHENED = 3;
/** The most added to one gap between words, in em: above it a line looks gapped. */
export const MAX_EXTRA_GAP_EM = 0.25;
/** What one more lengthened word costs, in em, against the same width spread over the gaps. */
const LENGTHEN_COST_EM = 0.15;
/** A line left short costs this much more than the same width spread over its gaps. */
const SHORT_WEIGHT = 4;
/** The most words planLine weighs lengthening on one line. */
const CANDIDATES = 10;

/** What planLine may use on one line. */
export type LineLimits = { maxLengthened: number; maxGapEm: number };

/**
 * Printed lines: a page's text is scaled between minScale and maxScale (to lastScale only where a
 * line would overflow at minScale with its gaps at their floor). A gap may lose squeezeEm to fit a
 * line (floorEm at most), and gain maxGapEm; up to maxLengthened words a line are lengthened. Chosen
 * over all 8,820 printed lines in DigitalKhatt New Madina (design system §3.1): half the lines
 * change their gaps by less than 0.04em, nine in ten by less than 0.31em; one in twenty can't be
 * filled within the limits and is centred, short by 0.6em (median).
 */
export const PRINTED = {
  maxScale: 1.08,
  minScale: 0.88,
  lastScale: 0.8,
  squeezeEm: 0.1,
  floorEm: 0.18,
  maxGapEm: 0.4,
  maxLengthened: 5,
} as const;

export type LinePlan = {
  /** Indexes (into the line's items) of the words to draw lengthened. */
  lengthen: number[];
  /** Added to each gap between the line's items, in px. */
  gap: number;
};

/**
 * Which words of a line to lengthen, and what to add to its gaps, to fill `slack` px.
 * `gains[i]` is how much wider item i is lengthened (0 if it can't be). Never more than the slack,
 * so the line's words stay on it.
 */
export function planLine(
  slack: number,
  gains: readonly number[],
  em: number,
  limits: LineLimits = { maxLengthened: MAX_LENGTHENED, maxGapEm: MAX_EXTRA_GAP_EM },
): LinePlan {
  const gaps = Math.max(0, gains.length - 1);
  const maxGap = limits.maxGapEm * em;
  const none: LinePlan = { lengthen: [], gap: 0 };
  if (!(slack > 0.5)) return none;
  // The words that can be lengthened, the ten that gain most (a printed line has up to 17 words).
  const candidates = gains
    .flatMap((gain, i) => (gain >= 0.5 && gain <= slack ? [i] : []))
    .sort((a, b) => (gains[b] ?? 0) - (gains[a] ?? 0) || a - b)
    .slice(0, CANDIDATES)
    .sort((a, b) => a - b);
  const cost = (filled: number, count: number) => {
    const rest = slack - filled;
    const spread = gaps > 0 ? Math.min(rest, maxGap * gaps) : 0;
    return SHORT_WEIGHT * (rest - spread) + spread + count * LENGTHEN_COST_EM * em;
  };
  let best = { chosen: [] as number[], filled: 0, cost: cost(0, 0) };
  const search = (from: number, chosen: number[], filled: number) => {
    for (let k = from; k < candidates.length; k++) {
      const i = candidates[k] as number;
      const next = filled + (gains[i] ?? 0);
      if (next > slack) continue;
      const picked = [...chosen, i];
      const c = cost(next, picked.length);
      if (c < best.cost - 1e-9) best = { chosen: picked, filled: next, cost: c };
      if (picked.length < limits.maxLengthened) search(k + 1, picked, next);
    }
  };
  search(0, [], 0);
  const rest = slack - best.filled;
  return {
    lengthen: best.chosen.sort((a, b) => a - b),
    gap: gaps > 0 ? Math.min(rest / gaps, maxGap) : 0,
  };
}

/** Room kept at the end of every line, in px: line breaking measures to fractions of a pixel. */
const SAFETY = 2;

type Line = { items: HTMLElement[]; left: number };

/**
 * The lines of a paragraph laid out from the right (start-aligned RTL), from its items' boxes: a
 * new line begins where an item sits lower than the line's first item by half the font size.
 */
function linesOf(items: readonly HTMLElement[], em: number): Line[] {
  const lines: Line[] = [];
  let top = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    const box = item.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) continue;
    const line = lines.at(-1);
    if (!line || box.top > top + em / 2) {
      lines.push({ items: [item], left: box.left });
      top = box.top;
    } else {
      line.items.push(item);
      line.left = Math.min(line.left, box.left);
    }
  }
  return lines;
}

const itemsOf = (paragraph: HTMLElement) => [
  ...paragraph.querySelectorAll<HTMLElement>('[data-w]'),
];

/** Back to plain: no lengthened words, no added gaps. */
export function clearParagraph(paragraph: HTMLElement) {
  for (const item of itemsOf(paragraph)) {
    item.style.removeProperty('margin-inline-start');
    delete item.dataset.jalt;
  }
}

/**
 * Fills the lines of these paragraphs (Mushaf flow's, right-to-left; their words marked data-w).
 * Measured and written in batches, so any number of paragraphs costs five layouts, not five each.
 * `lengthen`: the face has the Mushaf's lengthened forms (DigitalKhatt New Madina); without them,
 * only the gaps are filled. A paragraph whose lines would change once filled is left unfilled.
 */
export function justifyParagraphs(paragraphs: readonly HTMLElement[], lengthen: boolean) {
  const live = paragraphs.filter((p) => p.isConnected);
  // Plain (start-aligned, as the paragraphs always are), to measure what the browser sets itself.
  for (const p of live) clearParagraph(p);
  const measured = live.flatMap((paragraph) => {
    const box = paragraph.getBoundingClientRect();
    if (box.width === 0) return [];
    const style = getComputedStyle(paragraph);
    const em = Number.parseFloat(style.fontSize) || 16;
    const contentLeft = box.left + (Number.parseFloat(style.paddingLeft) || 0);
    const items = itemsOf(paragraph);
    const lines = linesOf(items, em);
    const widths = new Map(items.map((item) => [item, item.getBoundingClientRect().width]));
    return [{ paragraph, em, contentLeft, items, lines, widths }];
  });
  // What each word gains lengthened: measured with every word lengthened at once.
  const gains = new Map<HTMLElement, number>();
  if (lengthen) {
    for (const { items } of measured) for (const item of items) item.dataset.jalt = '';
    for (const { items, widths } of measured) {
      for (const item of items) {
        const gain = item.getBoundingClientRect().width - (widths.get(item) ?? 0);
        if (gain > 0.25) gains.set(item, gain);
      }
    }
    for (const { items } of measured) for (const item of items) delete item.dataset.jalt;
  }
  for (const { em, contentLeft, lines } of measured) {
    // Every line but the last.
    for (const line of lines.slice(0, -1)) {
      const slack = line.left - contentLeft - SAFETY;
      const plan = planLine(
        slack,
        line.items.map((item) => gains.get(item) ?? 0),
        em,
      );
      for (const i of plan.lengthen) {
        const item = line.items[i];
        if (item) item.dataset.jalt = '';
      }
      setGap(line.items, plan.gap);
    }
  }
  // Checked: every line still holds the same words (else the paragraph goes back to plain). And
  // what a line still lacks (the browser's own rounding, a few px at most) goes into its gaps, up to
  // the same limit.
  for (const { paragraph, em, contentLeft, lines } of measured) {
    const now = linesOf(itemsOf(paragraph), em);
    const same =
      now.length === lines.length &&
      now.every((line, i) => line.items.length === lines[i]?.items.length);
    if (!same) {
      clearParagraph(paragraph);
      continue;
    }
    for (const line of now.slice(0, -1)) {
      const gaps = line.items.length - 1;
      const rest = line.left - contentLeft - SAFETY;
      if (gaps < 1 || rest < 0.5) continue;
      const gap = Number.parseFloat(line.items[1]?.style.marginInlineStart || '0') || 0;
      setGap(line.items, Math.min(gap + rest / gaps, MAX_EXTRA_GAP_EM * em));
    }
  }
}

/** Adds `gap` px before every item of a line but its first (takes it away if negative). */
function setGap(items: readonly HTMLElement[], gap: number) {
  if (Math.abs(gap) <= 0.05) {
    for (const item of items.slice(1)) item.style.removeProperty('margin-inline-start');
    return;
  }
  for (const item of items.slice(1)) {
    item.style.setProperty('margin-inline-start', `${gap.toFixed(2)}px`);
  }
}

/** A printed line as measured at scale 1: its width, its gaps, its paragraph's measure and em, in px. */
export type MeasuredLine = { width: number; gaps: number; measure: number; em: number };

/**
 * The scale for a printed page: the largest, up to maxScale, at which every line fits its measure
 * with its gaps squeezed by squeezeEm at most, so that the page's lines need as little added as
 * they can. Below minScale, the gaps go down to their floor first, and the scale only as far as
 * lastScale. A page with no line to fill (pages 1 and 2) keeps its size where its lines fit.
 */
export function pageScale(lines: readonly MeasuredLine[], fill: readonly MeasuredLine[]): number {
  const fits = (list: readonly MeasuredLine[], squeeze: number) =>
    Math.min(
      Number.POSITIVE_INFINITY,
      ...list.map((l) => l.measure / Math.max(1, l.width - l.gaps * squeeze * l.em)),
    );
  if (fill.length === 0) return Math.min(1, fits(lines, 0));
  const scale = Math.min(PRINTED.maxScale, fits(lines, PRINTED.squeezeEm));
  if (scale >= PRINTED.minScale) return scale;
  return Math.max(PRINTED.lastScale, Math.min(PRINTED.minScale, fits(lines, PRINTED.floorEm)));
}

/**
 * One printed line at the page's scale: what to lengthen and add to its gaps (negative: taken from
 * them) to fill `slack` px. `final`: a Surah's last line, filled only if it can be filled
 * entirely, else left as it is (centred), as the print leaves it.
 */
export function planPrintedLine(
  slack: number,
  gains: readonly number[],
  em: number,
  final: boolean,
): LinePlan {
  const gaps = gains.length - 1;
  if (slack < 0) {
    return { lengthen: [], gap: gaps > 0 ? Math.max(slack / gaps, -PRINTED.floorEm * em) : 0 };
  }
  const plan = planLine(slack, gains, em, PRINTED);
  if (final) {
    const filled =
      plan.lengthen.reduce((sum, i) => sum + (gains[i] ?? 0), 0) + plan.gap * Math.max(0, gaps);
    if (slack - filled > 0.5) return { lengthen: [], gap: 0 };
  }
  return plan;
}

/** A printed page: its element (it takes --page-scale) and its printed paragraphs. */
export type PrintedPage = { page: HTMLElement; paragraphs: readonly HTMLElement[] };

/** Room kept at the end of a printed line, in px (it cannot wrap: this only absorbs rounding). */
const PRINTED_SAFETY = 0.5;

/** The lines of a printed paragraph: its words (data-w) between its line breaks (br data-l). */
function printedLinesOf(paragraph: HTMLElement): HTMLElement[][] {
  const lines: HTMLElement[][] = [[]];
  for (const node of paragraph.querySelectorAll<HTMLElement>('[data-w], br[data-l]')) {
    if (node.tagName === 'BR') lines.push([]);
    else lines.at(-1)?.push(node);
  }
  return lines.filter((line) => line.length > 0);
}

/** How wide a line's words stand, from the first's right edge to the last's left. */
function extentOf(items: readonly HTMLElement[]): number {
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    const box = item.getBoundingClientRect();
    left = Math.min(left, box.left);
    right = Math.max(right, box.right);
  }
  return right > left ? right - left : 0;
}

/** Back to plain: the page at its text's size, its paragraphs unfilled. */
export function clearPrintedPage(page: HTMLElement, paragraphs: readonly HTMLElement[]) {
  page.style.removeProperty('--page-scale');
  for (const paragraph of paragraphs) clearParagraph(paragraph);
}

/**
 * Fills printed pages: scales each page's text (pageScale), then fills each line (planPrintedLine),
 * then corrects what the browser's rounding left, each line to its measure. Measured and written in
 * batches: any number of pages costs five layouts.
 */
export function fillPrintedPages(pages: readonly PrintedPage[], lengthen: boolean) {
  const live = pages.filter(({ page }) => page.isConnected);
  for (const { page, paragraphs } of live) clearPrintedPage(page, paragraphs);
  const measured = live.map(({ page, paragraphs }) => {
    const lines = paragraphs.flatMap((paragraph) => {
      const measure = paragraph.getBoundingClientRect().width;
      const em = Number.parseFloat(getComputedStyle(paragraph).fontSize) || 16;
      const centred = 'centred' in paragraph.dataset;
      const surahEnd = 'surahEnd' in paragraph.dataset;
      const list = printedLinesOf(paragraph);
      return list.map((items, i) => ({
        items,
        width: extentOf(items),
        gaps: items.length - 1,
        measure,
        em,
        natural: centred,
        final: surahEnd && i === list.length - 1,
      }));
    });
    return { page, lines, scale: 1 };
  });
  const gains = new Map<HTMLElement, number>();
  if (lengthen) {
    const all = measured.flatMap(({ lines }) => lines.flatMap((line) => line.items));
    const widths = new Map(all.map((item) => [item, item.getBoundingClientRect().width]));
    for (const item of all) item.dataset.jalt = '';
    for (const item of all) {
      const gain = item.getBoundingClientRect().width - (widths.get(item) ?? 0);
      if (gain > 0.25) gains.set(item, gain);
    }
    for (const item of all) delete item.dataset.jalt;
  }
  for (const entry of measured) {
    const { page, lines } = entry;
    const scale = pageScale(
      lines,
      lines.filter((line) => !line.natural && !line.final),
    );
    entry.scale = scale;
    page.style.setProperty('--page-scale', scale.toFixed(4));
    for (const line of lines) {
      if (line.natural) continue;
      const em = line.em * scale;
      const plan = planPrintedLine(
        line.measure - PRINTED_SAFETY - line.width * scale,
        line.items.map((item) => (gains.get(item) ?? 0) * scale),
        em,
        line.final,
      );
      for (const i of plan.lengthen) {
        const item = line.items[i];
        if (item) item.dataset.jalt = '';
      }
      setGap(line.items, plan.gap);
    }
  }
  // What the browser's rounding left: each filled line to its measure, within the same limits.
  const corrections = measured.flatMap(({ lines, scale }) =>
    lines.flatMap((line) => {
      if (line.natural || line.gaps < 1) return [];
      const rest = line.measure - PRINTED_SAFETY - extentOf(line.items);
      const gap = Number.parseFloat(line.items[1]?.style.marginInlineStart || '0') || 0;
      // A final line left as it is stays so.
      if (line.final && gap === 0 && !line.items.some((item) => 'jalt' in item.dataset)) return [];
      if (Math.abs(rest) < 0.5) return [];
      const em = line.em * scale;
      const next = Math.min(
        Math.max(gap + rest / line.gaps, -PRINTED.floorEm * em),
        PRINTED.maxGapEm * em,
      );
      return [{ items: line.items, gap: next }];
    }),
  );
  for (const { items, gap } of corrections) setGap(items, gap);
}
