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
 */

/** The most words lengthened on one line: a Mushaf line has one or two, rarely three. */
export const MAX_LENGTHENED = 3;
/** The most added to one gap between words, in em: above it a line looks gapped. */
export const MAX_EXTRA_GAP_EM = 0.25;
/** What one more lengthened word costs, in em, against the same width spread over the gaps. */
const LENGTHEN_COST_EM = 0.15;
/** A line left short costs this much more than the same width spread over its gaps. */
const SHORT_WEIGHT = 4;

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
export function planLine(slack: number, gains: readonly number[], em: number): LinePlan {
  const gaps = Math.max(0, gains.length - 1);
  const maxGap = MAX_EXTRA_GAP_EM * em;
  const none: LinePlan = { lengthen: [], gap: 0 };
  if (!(slack > 0.5)) return none;
  const candidates = gains.flatMap((gain, i) => (gain >= 0.5 && gain <= slack ? [i] : []));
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
      if (picked.length < MAX_LENGTHENED) search(k + 1, picked, next);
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

/** Adds `gap` px before every item of a line but its first. */
function setGap(items: readonly HTMLElement[], gap: number) {
  if (gap <= 0.05) return;
  for (const item of items.slice(1)) {
    item.style.setProperty('margin-inline-start', `${gap.toFixed(2)}px`);
  }
}
