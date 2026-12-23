/**
 * The band behind Quran text while it is selected (the owner's twenty-sixth pass). The selection is
 * the browser's own (copying, the keyboard, a phone's handles are as ever); only its band is drawn
 * here, because the browser's own can't be clean on this text: it paints one box a word, with bare
 * gaps where a Mushaf line's words are set apart (lib/mushaf-lines), each box as tall as the face's
 * tall glyphs and over the marks of the words and the line beside it, whose edges it cuts off.
 *
 * Drawn instead as one shape for the paragraph, each line whole from its first selected word to its
 * last, the lines meeting with nothing between them, and beneath all of the paragraph's text and
 * highlights (globals.css, [data-selected]): a clip path on a layer of the paragraph's own, so no
 * element is added, no character touched and nothing laid out again.
 *
 * Not on iOS, which draws every selection itself, a band a line, and takes no colour from a page.
 */

type Box = { left: number; right: number; top: number; bottom: number };

/** How far the band reaches past the words at its ends, in em (as a highlight's stroke does). */
const REACH = 0.12;
/** And at most, in px: its layer is no wider (globals.css, [data-selected]). */
export const REACH_MOST = 8;
const ROUND = 0.3;
/** A centred line this near the column's edge, in em, that the selection goes on past reaches it. */
const NEAR_EDGE = 1.5;

/**
 * The lines selected, from the boxes of the words selected, in the text's order: a new line begins
 * where a word's middle is lower than the line's by half the text's size. Each is as tall as the
 * space between lines, and ends where the next begins.
 */
export function linesOfBoxes(boxes: readonly Box[], em: number, pitch: number): Box[] {
  const lines: (Box & { middle: number })[] = [];
  for (const { left, right, top, bottom } of boxes) {
    const middle = (top + bottom) / 2;
    const line = lines.at(-1);
    if (line && middle - line.middle < em / 2) {
      line.left = Math.min(line.left, left);
      line.right = Math.max(line.right, right);
    } else {
      lines.push({ left, right, top: middle - pitch / 2, bottom: middle + pitch / 2, middle });
    }
  }
  return lines.map(({ left, right, top, bottom, middle }, i) => {
    const above = lines[i - 1];
    const below = lines[i + 1];
    return {
      left,
      right,
      top: above ? (above.middle + middle) / 2 : top,
      bottom: below ? (middle + below.middle) / 2 : bottom,
    };
  });
}

/**
 * The band's outline, as an SVG path: a rectangle a line, rounded only at the corners that no line
 * beside it covers. `column`: the text's own edges, which a line reaches if the selection goes on
 * past its end there (right to left: every line but the last on the left, but the first on the
 * right), so lines of different lengths don't show as steps; `centred` lines only if they nearly do.
 */
export function bandPath(lines: readonly Box[], em: number, column: Box, centred = false): string {
  const reach = Math.min(REACH * em, REACH_MOST);
  const near = centred ? NEAR_EDGE * em : Number.POSITIVE_INFINITY;
  const rows = lines.map((line, i) => ({
    left: Math.round(
      (i < lines.length - 1 && line.left - column.left < near ? column.left : line.left) - reach,
    ),
    right: Math.round(
      (i > 0 && column.right - line.right < near ? column.right : line.right) + reach,
    ),
    top: Math.round(line.top),
    bottom: Math.round(line.bottom),
  }));
  // Edges a pixel or two apart are one edge.
  rows.forEach((row, i) => {
    const above = rows[i - 1];
    if (!above) return;
    if (Math.abs(row.left - above.left) <= 2) row.left = above.left;
    if (Math.abs(row.right - above.right) <= 2) row.right = above.right;
  });
  return rows
    .map(({ left, right, top, bottom }, i) => {
      const r = Math.round(Math.min(ROUND * em, (bottom - top) / 2, (right - left) / 2));
      const covered = (x: number, row: Box | undefined) =>
        row && row.left <= x && x <= row.right && row.left < right && left < row.right ? 0 : r;
      const [tl, tr] = [covered(left, rows[i - 1]), covered(right, rows[i - 1])];
      const [bl, br] = [covered(left, rows[i + 1]), covered(right, rows[i + 1])];
      const turn = (radius: number, x: number, y: number) =>
        radius ? `a${radius} ${radius} 0 0 1 ${x * radius} ${y * radius}` : '';
      return (
        `M${left + tl} ${top}H${right - tr}${turn(tr, 1, 1)}V${bottom - br}${turn(br, -1, 1)}` +
        `H${left + bl}${turn(bl, -1, -1)}V${top + tl}${turn(tl, 1, -1)}Z`
      );
    })
    .join('');
}

/** The boxes of a paragraph's words within a range, without what is only for screen readers. */
function boxesIn(paragraph: Element, range: Range): Box[] {
  const boxes: Box[] = [];
  const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  const piece = document.createRange();
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (!range.intersectsNode(node) || node.parentElement?.closest('.sr-only')) continue;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (node.data.slice(start, end).trim() === '') continue;
    piece.setStart(node, start);
    piece.setEnd(node, end);
    for (const box of piece.getClientRects()) if (box.width > 0) boxes.push(box);
  }
  return boxes;
}

/** The selected lines of each paragraph of Quran text within a screen of the window, in the window. */
function selectedParagraphs(view: Element) {
  const selection = document.getSelection();
  const found: { paragraph: HTMLElement; lines: Box[]; em: number }[] = [];
  if (!selection || selection.isCollapsed) return found;
  const screen = window.innerHeight;
  for (const paragraph of view.querySelectorAll<HTMLElement>('.quran-text')) {
    if (!selection.containsNode(paragraph, true)) continue;
    const { top, bottom } = paragraph.getBoundingClientRect();
    if (bottom < -screen || top > 2 * screen) continue;
    const boxes: Box[] = [];
    for (let i = 0; i < selection.rangeCount; i++)
      boxes.push(...boxesIn(paragraph, selection.getRangeAt(i)));
    if (boxes.length === 0) continue;
    const style = getComputedStyle(paragraph);
    const em = Number.parseFloat(style.fontSize);
    const pitch = Number.parseFloat(style.lineHeight) || em * 2.2;
    found.push({ paragraph, em, lines: linesOfBoxes(boxes, em, pitch) });
  }
  return found;
}

/** Every line of Quran text selected within a screen of the window, top to bottom, in the window. */
export const selectedLines = (view: Element): Box[] =>
  selectedParagraphs(view).flatMap(({ lines }) => lines);

/** Draws the band behind the Quran text selected in `view`, until the returned function is called. */
export function watchSelection(view: HTMLElement): () => void {
  if (CSS.supports('-webkit-touch-callout', 'none')) return () => {};
  let drawn = new Set<HTMLElement>();
  let frame = 0;
  const draw = () => {
    frame = 0;
    const next = selectedParagraphs(view).map(({ paragraph, lines, em }) => {
      const box = paragraph.getBoundingClientRect();
      const style = getComputedStyle(paragraph);
      const at = (line: Box): Box => ({
        // The layer begins REACH_MOST before the paragraph.
        left: line.left - box.left + REACH_MOST,
        right: line.right - box.left + REACH_MOST,
        top: line.top - box.top,
        bottom: line.bottom - box.top,
      });
      const column = at({
        left: box.left + Number.parseFloat(style.paddingLeft),
        right: box.right - Number.parseFloat(style.paddingRight),
        top: box.top,
        bottom: box.bottom,
      });
      const path = bandPath(lines.map(at), em, column, style.textAlign === 'center');
      return { paragraph, path: `path("${path}")` };
    });
    const now = new Set(next.map(({ paragraph }) => paragraph));
    for (const paragraph of drawn) {
      if (now.has(paragraph)) continue;
      delete paragraph.dataset.selected;
      paragraph.style.removeProperty('--selection');
    }
    for (const { paragraph, path } of next) {
      if (paragraph.style.getPropertyValue('--selection') !== path)
        paragraph.style.setProperty('--selection', path);
      paragraph.dataset.selected = '';
    }
    if (now.size !== drawn.size || [...now].some((paragraph) => !drawn.has(paragraph))) {
      sizes.disconnect();
      words.disconnect();
      for (const paragraph of now) {
        sizes.observe(paragraph);
        words.observe(paragraph, { subtree: true, attributeFilter: ['style', 'data-jalt'] });
      }
    }
    drawn = now;
  };
  const soon = () => {
    frame ||= requestAnimationFrame(draw);
  };
  // With the selection as it was: the text's size changed, or its lines were filled (its page came
  // near the screen: lib/mushaf-lines sets its words apart).
  const sizes = new ResizeObserver(soon);
  const words = new MutationObserver((changes) => {
    if (changes.some(({ target }) => !drawn.has(target as HTMLElement))) soon();
  });
  const onScroll = () => {
    if (drawn.size > 0) soon();
  };
  view.dataset.selection = '';
  document.addEventListener('selectionchange', soon);
  window.addEventListener('scroll', onScroll, { passive: true });
  soon();
  return () => {
    cancelAnimationFrame(frame);
    document.removeEventListener('selectionchange', soon);
    window.removeEventListener('scroll', onScroll);
    sizes.disconnect();
    words.disconnect();
    delete view.dataset.selection;
    for (const paragraph of drawn) {
      delete paragraph.dataset.selected;
      paragraph.style.removeProperty('--selection');
    }
  };
}
