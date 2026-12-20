import { describe, expect, it } from 'vitest';
import { lineBreakSegments, wordGroups } from '@/lib/line-breaks';
import { getAyahs, getSurahText } from '@/lib/quran';

const PAUSE = 'ۖ'; // small high ligature sad with lam with alef maksura
const SAJDAH = '۩';
const HIZB = '۞';

/** The spaces where a line may break: those outside the segments kept together. */
function breakableSpaces(text: string) {
  const offsets = new Set<number>();
  for (const s of lineBreakSegments(text)) {
    if (s.keep) continue;
    for (let i = 0; i < s.text.length; i++) if (s.text[i] === ' ') offsets.add(s.start + i);
  }
  return offsets;
}

describe('lineBreakSegments', () => {
  it('keeps a pause mark and the sajdah sign with the word before, the rub el hizb with the word after', () => {
    expect(lineBreakSegments(`a b ${PAUSE} c`)).toEqual([
      { start: 0, text: 'a ', keep: false },
      { start: 2, text: `b ${PAUSE}`, keep: true },
      { start: 5, text: ' c', keep: false },
    ]);
    expect(lineBreakSegments(`a ${SAJDAH}`)).toEqual([
      { start: 0, text: `a ${SAJDAH}`, keep: true },
    ]);
    expect(lineBreakSegments(`${HIZB} a b`)).toEqual([
      { start: 0, text: `${HIZB} a`, keep: true },
      { start: 3, text: ' b', keep: false },
    ]);
    expect(lineBreakSegments('a b c')).toEqual([{ start: 0, text: 'a b c', keep: false }]);
  });

  // Every Ayah of the stored text, as each display mode renders it (Bismillah split off).
  const ayahs = Array.from({ length: 114 }, (_, i) => getSurahText(i + 1).ayahs).flat();

  it('returns the text unchanged, character for character, for all 6,236 Ayahs', () => {
    expect(ayahs).toHaveLength(6236);
    for (const text of ayahs) {
      const segments = lineBreakSegments(text);
      expect(segments.map((s) => s.text).join('')).toBe(text);
      for (const s of segments) expect(text.slice(s.start, s.start + s.text.length)).toBe(s.text);
    }
  });

  it('never allows a break before a pause mark or the sajdah sign, or after the rub el hizb', () => {
    let signs = 0;
    for (const text of ayahs) {
      const breakable = breakableSpaces(text);
      const tokens = text.split(' ');
      let offset = 0;
      tokens.forEach((token, i) => {
        if (/^[ۖ-ۜ۩]+$/.test(token) && i > 0) {
          signs++;
          expect(breakable.has(offset - 1)).toBe(false);
        }
        if (token === HIZB && i < tokens.length - 1) {
          signs++;
          expect(breakable.has(offset + token.length)).toBe(false);
        }
        offset += token.length + 1;
      });
    }
    // 4,364 pause marks, 15 sajdah signs and 199 rub el hizb signs stand alone in Tanzil's text.
    expect(signs).toBe(4364 + 15 + 199);
  });

  it('leaves every other space breakable', () => {
    const text = getAyahs(2)[1]!;
    const breakable = breakableSpaces(text);
    const spaces = [...text].filter((c) => c === ' ').length;
    const signs = text.split(' ').filter((t) => /^[ۖ-ۜ۩۞]+$/.test(t)).length;
    expect(breakable.size).toBe(spaces - signs);
  });
});

describe('wordGroups (Mushaf flow: one span per word)', () => {
  it('groups each sign with its word, as lineBreakSegments keeps them', () => {
    expect(wordGroups(`${HIZB} a b ${PAUSE} c`)).toEqual([
      { start: 0, text: `${HIZB} a`, keep: true },
      { start: 4, text: `b ${PAUSE}`, keep: true },
      { start: 8, text: 'c', keep: false },
    ]);
  });

  it('joined by single spaces, is the text unchanged, character for character, for all 6,236 Ayahs', () => {
    const ayahs = Array.from({ length: 114 }, (_, i) => getSurahText(i + 1).ayahs).flat();
    expect(ayahs).toHaveLength(6236);
    for (const text of ayahs) {
      const groups = wordGroups(text);
      expect(groups.map((g) => g.text).join(' ')).toBe(text);
      for (const g of groups) expect(text.slice(g.start, g.start + g.text.length)).toBe(g.text);
      // A group is a word with its signs: a space inside only when it keeps a sign.
      for (const g of groups) expect(g.text.includes(' ')).toBe(g.keep);
    }
  });
});
