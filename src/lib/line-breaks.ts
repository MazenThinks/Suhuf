/**
 * Where a line of Quran text may break. Tanzil writes some signs as tokens of their own, between
 * spaces: the pause marks (U+06D6–U+06DC) and the sajdah sign (U+06E9) after the word they belong
 * to, the rub el hizb (U+06DE) before the Ayah it opens. Left alone, a browser may break the line
 * at those spaces and start a line with a pause mark, cut off from its word. These segments keep
 * each sign on the line of its word. The text itself is not touched: the segments, joined, are
 * the input string, character for character.
 */

/** Signs that belong to the word before them. */
const WITH_PREVIOUS = /^[ۖ-ۜ۩]+$/;
/** Signs that belong to the word after them. */
const WITH_NEXT = /^۞$/;

export type TextSegment = {
  /** Offset of the segment in the original text (a stable key). */
  start: number;
  text: string;
  /** True for a sign and its word, which must not be broken across lines. */
  keep: boolean;
};

/** The text's tokens, each sign with the word it belongs to. */
function tokenGroups(text: string): string[][] {
  const groups: string[][] = [];
  for (const token of text.split(' ')) {
    const last = groups.at(-1);
    const lastToken = last?.at(-1);
    if (
      last &&
      lastToken !== undefined &&
      (WITH_PREVIOUS.test(token) || WITH_NEXT.test(lastToken))
    ) {
      last.push(token);
    } else {
      groups.push([token]);
    }
  }
  return groups;
}

/**
 * Each word, with the signs kept on its line (keep: true when there are any), at its offset; the
 * groups, joined by single spaces, are the input string, character for character.
 */
export function wordGroups(text: string): TextSegment[] {
  let offset = 0;
  return tokenGroups(text).map((group) => {
    const joined = group.join(' ');
    const segment = { start: offset, text: joined, keep: group.length > 1 };
    offset += joined.length + 1;
    return segment;
  });
}

export function lineBreakSegments(text: string): TextSegment[] {
  const groups = tokenGroups(text);
  const segments: TextSegment[] = [];
  let plain = '';
  let offset = 0;
  const flush = () => {
    if (plain) segments.push({ start: offset - plain.length, text: plain, keep: false });
    plain = '';
  };
  groups.forEach((group, index) => {
    if (index > 0) {
      plain += ' ';
      offset += 1;
    }
    const joined = group.join(' ');
    if (group.length === 1) {
      plain += joined;
    } else {
      flush();
      segments.push({ start: offset, text: joined, keep: true });
    }
    offset += joined.length;
  });
  flush();
  return segments;
}
