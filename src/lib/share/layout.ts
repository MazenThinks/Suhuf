import { mushafNumber } from '@/lib/format';
import { wordGroups } from '@/lib/line-breaks';

/**
 * How an Ayah or a few are set on a share card (the owner's twenty-first pass): centred lines of
 * whole words, as large as the room allows. Pure functions, in ems of the text's size, so one
 * measurement serves every size. The words are Tanzil's, exactly: a line is drawn word by word,
 * and the words of an Ayah's lines, joined by single spaces, are its text (tests/share.test.ts).
 */

export type CardAyah = { number: number; text: string };

/**
 * One drawn piece: a word; a pause mark or another sign Tanzil writes after a word, with the space
 * before it (` ۚ`), as the text has it; or an Ayah's numbered sign.
 */
export type CardToken = {
  text: string;
  kind: 'word' | 'sign';
  ayah: number;
  /** Which of the Ayah's words it is or belongs to, from 0; its numbered sign comes after them. */
  word: number;
};

/**
 * Tokens never parted by a line's end: a word with the signs that belong to it, and an Ayah's last
 * word with its numbered sign. `gap`: the space added before a token, in ems.
 */
export type CardGroup = {
  tokens: readonly { token: CardToken; width: number; gap: number }[];
  width: number;
};

/** What the reader adds to DigitalKhatt's narrow space, in ems (globals.css --quran-word-spacing). */
export const ADDED_SPACE = 0.28;
/** The height of a line, in ems (as the reader's: marks above and below never meet). */
export const LINE_HEIGHT = 2.2;

/** The end-of-Ayah sign with its number, as in the Mushaf. */
export const ayahSign = (number: number) => `۝${mushafNumber(number)}`;

const PAUSE = /^[\u06d6-\u06dc\u06e9]+$/;

export type Measured = {
  groups: CardGroup[];
  /** The gap between two words, in ems. */
  gap: number;
};

/** The Ayahs as groups, each piece measured (`measure`: a text's advance, in ems). */
export function cardGroups(
  ayahs: readonly CardAyah[],
  measure: (text: string) => number,
): Measured {
  const space = measure(' ') + ADDED_SPACE;
  const groups = ayahs.flatMap(({ number, text }) => {
    const words = wordGroups(text);
    return words.map((word, i): CardGroup => {
      const tokens = word.text.split(' ').map((piece) => {
        const mark = PAUSE.test(piece);
        const token: CardToken = {
          text: mark ? ` ${piece}` : piece,
          kind: 'word',
          ayah: number,
          word: i,
        };
        return { token, width: measure(token.text), gap: mark ? ADDED_SPACE : space };
      });
      if (i === words.length - 1) {
        const token: CardToken = {
          text: ayahSign(number),
          kind: 'sign',
          ayah: number,
          word: words.length,
        };
        tokens.push({ token, width: measure(token.text), gap: space });
      }
      return {
        tokens,
        width: tokens.reduce((sum, { width, gap }, n) => sum + width + (n ? gap : 0), 0),
      };
    });
  });
  return { groups, gap: space };
}

const widthOf = (line: readonly CardGroup[], gap: number) =>
  line.reduce((sum, group) => sum + group.width, Math.max(0, line.length - 1) * gap);

/** Lines filled one after another, none wider than `max` ems (a wider word has its own). */
export function fillLines({ groups, gap }: Measured, max: number): CardGroup[][] {
  const lines: CardGroup[][] = [];
  let width = 0;
  for (const group of groups) {
    const line = lines.at(-1);
    if (line && width + gap + group.width <= max) {
      line.push(group);
      width += gap + group.width;
    } else {
      lines.push([group]);
      width = group.width;
    }
  }
  return lines;
}

/**
 * The same number of lines, as even as whole words allow: the narrowest measure that still needs
 * no more lines, so a card never ends on one stranded word.
 */
export function evenLines(text: Measured, max: number): CardGroup[][] {
  const count = fillLines(text, max).length;
  let low = 0;
  let high = max;
  for (let step = 0; step < 18; step++) {
    const middle = (low + high) / 2;
    if (fillLines(text, middle).length <= count) high = middle;
    else low = middle;
  }
  return fillLines(text, high);
}

export type CardText = {
  /** The text's size, in pixels. */
  size: number;
  lines: CardGroup[][];
  /** The gap between two words, in ems. */
  gap: number;
  /** The widest line, in pixels. */
  width: number;
};

/**
 * The text at its largest size from `max` down to `min` that fits `width` by `height`; with
 * `maxLines`, a size that would need more lines is passed over too, down to `min`. Null when it
 * doesn't fit even at `min`: too long for the card, which then says so.
 */
export function fitText(
  text: Measured,
  {
    width,
    height,
    min,
    max,
    maxLines = Number.POSITIVE_INFINITY,
    over = 0,
  }: {
    width: number;
    height: number;
    min: number;
    max: number;
    maxLines?: number;
    /** What stands over the text and grows with it (the Bismillah's line), in ems. */
    over?: number;
  },
): CardText | null {
  const widest = Math.max(...text.groups.map((group) => group.width));
  for (let size = max; size >= min; size -= 1) {
    if (widest * size > width) continue;
    const lines = evenLines(text, width / size);
    if ((lines.length * LINE_HEIGHT + over) * size > height) continue;
    if (lines.length > maxLines && size > min) continue;
    const longest = Math.max(...lines.map((line) => widthOf(line, text.gap)));
    return { size, lines, gap: text.gap, width: longest * size };
  }
  return null;
}

/** Where a video's recitation is in its Ayah: the word recited now, and the furthest one reached. */
export type Recited = { now: number; reached: number };

/** A stretch of a line to draw a band under: from its right edge, in ems. */
export type Band = { from: number; to: number };

/**
 * The bands under a line at one moment of the recitation: one unbroken band under what has been
 * recited, and one under the word being recited (with its pause mark, if it has one).
 */
export function bandsOf(
  pieces: readonly { token: CardToken; from: number; width: number }[],
  { now, reached }: Recited,
): { played: Band | null; now: Band | null } {
  const span = (wanted: (word: number) => boolean): Band | null => {
    const found = pieces.filter(({ token }) => wanted(token.word));
    const [first, last] = [found[0], found.at(-1)];
    return first && last ? { from: first.from, to: last.from + last.width } : null;
  };
  return { played: span((word) => word <= reached), now: span((word) => word === now) };
}

/** Where each piece of a line begins, from its right edge, in ems (the first word is rightmost). */
export function piecesOf(line: readonly CardGroup[], gap: number) {
  const pieces: { token: CardToken; from: number; width: number }[] = [];
  let from = 0;
  line.forEach((group, i) => {
    if (i) from += gap;
    group.tokens.forEach(({ token, width, gap: before }, n) => {
      if (n) from += before;
      pieces.push({ token, from, width });
      from += width;
    });
  });
  return { pieces, width: from };
}
