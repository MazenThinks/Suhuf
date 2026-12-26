/**
 * A translation under its Ayah on a video (the owner's thirty-third pass), set in lines as even as
 * its words allow. The text is the edition's own, exactly: only where a line ends is chosen here.
 * Pure functions, in ems, as the Ayahs' lines are (layout.ts).
 */

/** The height of a line, in ems. */
export const CAPTION_LINE = 1.42;

/** A piece never parted by a line's end, and whether a space stands before it. */
type Unit = { text: string; width: number; spaced: boolean };
export type CaptionText = { units: readonly Unit[]; space: number };

/** Longer than this without a space, in ems, it is a script written without them (or a long link). */
const LONG = 9;

/** The pieces of a text, each measured (`measure`: a text's advance, in ems). */
export function captionOf(
  text: string,
  language: string,
  measure: (text: string) => number,
): CaptionText {
  const units: Unit[] = [];
  for (const chunk of text.trim().split(/\s+/)) {
    const width = measure(chunk);
    if (width <= LONG) {
      units.push({ text: chunk, width, spaced: true });
      continue;
    }
    // Chinese, Japanese, Thai, Burmese: by the words the browser finds, signs with the one before.
    let spaced = true;
    const words = new Intl.Segmenter(language, { granularity: 'word' }).segment(chunk);
    for (const { segment, isWordLike } of words) {
      const last = units.at(-1);
      if (!isWordLike && !spaced && last) {
        last.text += segment;
        last.width = measure(last.text);
      } else {
        units.push({ text: segment, width: measure(segment), spaced });
      }
      spaced = false;
    }
  }
  return { units, space: measure(' ') };
}

type Line = { text: string; width: number };

function filled({ units, space }: CaptionText, max: number): Line[] {
  const lines: Line[] = [];
  for (const unit of units) {
    const line = lines.at(-1);
    const gap = unit.spaced ? space : 0;
    if (line && line.width + gap + unit.width <= max) {
      line.text += (unit.spaced ? ' ' : '') + unit.text;
      line.width += gap + unit.width;
    } else lines.push({ text: unit.text, width: unit.width });
  }
  return lines;
}

/** Its lines, none wider than `max` ems, and none much shorter than the others. */
export function captionLines(caption: CaptionText, max: number): string[] {
  const count = filled(caption, max).length;
  let [low, high] = [0, max];
  for (let step = 0; step < 14; step++) {
    const middle = (low + high) / 2;
    if (filled(caption, middle).length <= count) high = middle;
    else low = middle;
  }
  return filled(caption, high).map((line) => line.text);
}
