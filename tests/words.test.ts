import { describe, expect, it } from 'vitest';
import { wordGroups } from '../src/lib/line-breaks';
import { getSurahText } from '../src/lib/quran';
import { bandsOf, cardGroups, piecesOf } from '../src/lib/share/layout';
import { fits, readWords } from '../src/lib/share/word-times';
import { estimateWords, lengthOf, recitedAt, voicedParts } from '../src/lib/share/words';

const quran = Array.from({ length: 114 }, (_, i) =>
  getSurahText(i + 1).ayahs.map((text, n) => ({ surah: i + 1, ayah: n + 1, text })),
).flat();
const ayah = (surah: number, number: number) =>
  quran.find((a) => a.surah === surah && a.ayah === number)?.text ?? '';

describe('how long a word is held', () => {
  const [bismi, , rahman] = ayah(1, 1).split(' ') as [string, string, string];

  it('goes by tajweed, not by how many characters are written', () => {
    expect(lengthOf(rahman)).toBeGreaterThan(lengthOf(bismi));
    // A madd is held longer than a plain long vowel.
    const [ja] = ayah(110, 1).split(' ').slice(1);
    expect(lengthOf(ja ?? '')).toBeGreaterThan(4);
    // The last word is drawn out.
    expect(lengthOf(bismi, true)).toBeGreaterThan(lengthOf(bismi));
  });

  it('gives the letters that open a Surah their names', () => {
    const letters = lengthOf(ayah(2, 1).split(' ')[0] ?? '');
    expect(letters).toBeGreaterThan(12);
  });
});

describe('the words of an Ayah over its recitation', () => {
  it('every Ayah: each of its words once, in order, end to end', () => {
    for (const { text } of quran) {
      const words = estimateWords(text, [[0, 10]]);
      const count = wordGroups(text).length;
      if (words.length !== count || words[0]?.start !== 0) throw new Error(text);
      words.forEach((word, i) => {
        const next = words[i + 1];
        const joined = next
          ? Math.abs(next.start - word.end) < 1e-6
          : Math.abs(word.end - 10) < 1e-6;
        if (word.word !== i || !(word.end > word.start) || !joined) throw new Error(text);
      });
    }
    expect(quran).toHaveLength(6236);
  });

  it('a pause falls between two words, the likelier after a pause mark', () => {
    // 2:255, stopping where its first two pause marks are.
    const text = ayah(2, 255);
    const groups = wordGroups(text).map((group) => group.text);
    const marks = groups.flatMap((word, i) => (/ [\u06d6-\u06dc]/.test(word) ? [i] : []));
    const lengths = groups.map((word, i) => lengthOf(word, i === groups.length - 1));
    const sum = (a: number, b: number) => lengths.slice(a, b).reduce((x, y) => x + y, 0) / 5;
    const [one, two] = [(marks[0] ?? 0) + 1, (marks[1] ?? 0) + 1];
    const first: [number, number] = [0.2, 0.2 + sum(0, one)];
    const second: [number, number] = [first[1] + 0.9, first[1] + 0.9 + sum(one, two) * 1.12];
    const third: [number, number] = [second[1] + 1.1, second[1] + 1.1 + sum(two, groups.length)];
    const words = estimateWords(text, [first, second, third]);
    expect(words[one - 1]?.end).toBeCloseTo(first[1], 5);
    expect(words[one]?.start).toBeCloseTo(second[0], 5);
    expect(words[two - 1]?.end).toBeCloseTo(second[1], 5);
    expect(words[two]?.start).toBeCloseTo(third[0], 5);
  });

  it('more pauses than words: they are only passed over', () => {
    const words = estimateWords(ayah(103, 1), [
      [0, 1],
      [2, 3],
      [4, 5],
    ]);
    expect(words).toHaveLength(1);
    expect([words[0]?.start, words[0]?.end]).toEqual([0, 5]);
  });

  it('the voice is found between breaths, however quiet the recording', () => {
    const rate = 8000;
    for (const size of [0.5, 0.02]) {
      const samples = Float32Array.from({ length: rate * 4 }, (_, i) => {
        const t = i / rate;
        const on = (t > 0.5 && t < 1.5) || (t > 1.7 && t < 2.2) || (t > 3 && t < 3.8);
        return (on ? size : size / 200) * Math.sin(2 * Math.PI * 200 * t);
      });
      // The gap of 0.2 s is within a word; the one of 0.8 s is a breath.
      const parts = voicedParts(samples, rate, 0, 4);
      expect(parts).toHaveLength(2);
      expect(parts.flat().map((t) => Math.round(t * 10) / 10)).toEqual([0.5, 2.2, 3, 3.8]);
    }
    expect(voicedParts(new Float32Array(rate), rate, 0, 1)).toEqual([[0, 1]]);
  });
});

describe('the word times a recording publishes', () => {
  // As mp3quran.net answers: [ayah, position, start, end, occurrence].
  const answer = (words: unknown[]) => ({ data: { surah: 112, words, estimated: [] } });
  const second = [
    [2, 1, 10290, 11379, 1],
    [2, 2, 11379, 12310, 1],
  ];

  it('are read as they are, a word said again kept, anything else left out', () => {
    const words = readWords(
      answer([
        ...second,
        [2, 1, 12400, 12900, 2],
        [2, 2, 12900, 13600, 2],
        [3, 'x', 1, 2, 1],
        [3, 1, 9, 9, 1],
        null,
      ]),
    );
    expect(words.get(2)).toEqual([
      { word: 0, start: 10.29, end: 11.379 },
      { word: 1, start: 11.379, end: 12.31 },
      { word: 0, start: 12.4, end: 12.9 },
      { word: 1, start: 12.9, end: 13.6 },
    ]);
    expect(words.get(3) ?? []).toEqual([]);
    expect(() => readWords({ error: { code: 'not_found' } })).toThrow();
  });

  it('are used only where they count the words Tanzil’s text has', () => {
    const words = readWords(answer(second)).get(2);
    expect(fits(words, ayah(112, 2))).toBe(true);
    expect(fits(words, ayah(112, 3))).toBe(false);
    expect(fits(words?.slice(1), ayah(112, 2))).toBe(false);
    expect(fits(undefined, ayah(112, 2))).toBe(false);
    // 15:7 has "لَّوْ مَا" as two words in Tanzil's text, and as one in the service's.
    const seven = Array.from({ length: 7 }, (_, i) => [7, i + 1, i * 500, i * 500 + 500, 1]);
    expect(fits(readWords(answer(seven)).get(7), ayah(15, 7))).toBe(false);
  });
});

describe('where the recitation is', () => {
  const words = [
    { word: 0, start: 0.2, end: 0.8 },
    { word: 1, start: 0.8, end: 1.5 },
    { word: 2, start: 1.9, end: 2.4 },
  ];

  it('keeps what was recited, marks the word being recited, and ends with the whole Ayah', () => {
    expect(recitedAt(words, 3, 0)).toEqual({ now: -1, reached: -1 });
    expect(recitedAt(words, 3, 0.2)).toEqual({ now: 0, reached: 0 });
    // Through a breath the last word stays.
    expect(recitedAt(words, 3, 1.7)).toEqual({ now: 1, reached: 1 });
    expect(recitedAt(words, 3, 2)).toEqual({ now: 2, reached: 2 });
    expect(recitedAt(words, 3, 2.4)).toEqual({ now: -1, reached: 3 });
  });

  it('a reciter who goes back keeps what they had reached', () => {
    const again = [...words, { word: 1, start: 2.6, end: 3 }, { word: 2, start: 3, end: 3.5 }];
    expect(recitedAt(again, 3, 2.7)).toEqual({ now: 1, reached: 2 });
    expect(recitedAt(again, 3, 3.5)).toEqual({ now: -1, reached: 3 });
  });

  it('one unbroken band under the words recited, and one under the word itself', () => {
    const measured = cardGroups([{ number: 1, text: ayah(114, 1) }], (text) => text.length / 2);
    const { pieces, width } = piecesOf(measured.groups, measured.gap);
    expect(bandsOf(pieces, { now: -1, reached: -1 })).toEqual({ played: null, now: null });
    const second = bandsOf(pieces, { now: 1, reached: 1 });
    expect(second.played?.from).toBe(0);
    expect(second.now?.from).toBeGreaterThan(0);
    expect(second.now?.to).toBe(second.played?.to);
    // The whole Ayah: to the end of its numbered sign.
    expect(bandsOf(pieces, { now: -1, reached: 4 }).played).toEqual({ from: 0, to: width });
  });
});
