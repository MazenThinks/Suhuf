import { describe, expect, it } from 'vitest';
import {
  ayahAt,
  hasBismillahHeading,
  moveItem,
  perAyahSequence,
  TimingsError,
  timingOf,
  validateTimings,
} from '@/lib/audio/sync';

// Al-Mulk (67) as mp3quran v4 publishes it for mishary-alafasy/r1, first entries (2026-12-13).
const mulkStart = [
  [0, 7265, 13718],
  [1, 13865, 24086],
  [2, 24680, 38134],
  [3, 38409, 57410],
];

/** A complete response for a Surah of `count` Ayahs, 1 s each, after an isti'adha and Bismillah. */
function response(surah: number, count: number, extra: number[][] = []) {
  const ayahs = [
    [-1, 0, 4000],
    [0, 4000, 6000],
    ...Array.from({ length: count }, (_, i) => [i + 1, 6000 + i * 1000, 6900 + i * 1000]),
    ...extra,
  ];
  return { data: { surah, complete: true, ayahs } };
}

describe('validateTimings', () => {
  it('accepts complete timings numbered as Tanzil numbers the Ayahs, sorted by start', () => {
    const body = response(112, 4);
    body.data.ayahs.reverse();
    const timings = validateTimings(body, 112, 4);
    expect(timings.map((t) => t.ayah)).toEqual([-1, 0, 1, 2, 3, 4]);
  });

  it('joins the pieces of an Ayah published in parts, from the first start to the last end', () => {
    // Alafasy, As-Saffat 151, as mp3quran v4 publishes it (2026-12-14): one Ayah, two pieces.
    const body = response(112, 4);
    const ayahs = body.data.ayahs as number[][];
    ayahs.splice(3, 1, [2, 7000, 7400], [2, 7450, 7900]);
    body.data.ayahs.reverse();
    const timings = validateTimings(body, 112, 4);
    expect(timings.map((t) => t.ayah)).toEqual([-1, 0, 1, 2, 3, 4]);
    expect(timingOf(timings, 2)).toEqual({ ayah: 2, start: 7000, end: 7900 });
    // Inside the pause between the pieces, the Ayah is still Ayah 2.
    expect(ayahAt(timings, 7420, true)).toBe(2);
  });

  it('rejects timings that would highlight the wrong Ayah', () => {
    const cases: [string, unknown][] = [
      ['another Surah', response(113, 4)],
      ['incomplete', { data: { ...response(112, 4).data, complete: false } }],
      ['an Ayah missing', response(112, 3)],
      ['an Ayah too many', response(112, 5)],
      ['an Ayah again after others', response(112, 4, [[2, 9000, 9500]])],
      ['an end before its start', response(112, 4, [])],
      ['not a response', null],
    ];
    const reversed = response(112, 4);
    (reversed.data.ayahs[2] as number[])[2] = 1;
    cases[5] = ['an end before its start', reversed];
    for (const [name, body] of cases) {
      expect(() => validateTimings(body, 112, 4), name).toThrow(TimingsError);
    }
  });

  it('rejects Ayahs recited out of order', () => {
    const body = response(112, 4);
    const ayahs = body.data.ayahs as number[][];
    // Swap the start times of Ayahs 2 and 3.
    const [a, b] = [ayahs[3] as number[], ayahs[4] as number[]];
    [a[1], b[1]] = [b[1] as number, a[1] as number];
    [a[2], b[2]] = [b[2] as number, a[2] as number];
    expect(() => validateTimings(body, 112, 4)).toThrow(TimingsError);
  });
});

describe('ayahAt', () => {
  const timings = validateTimings(response(67, 30), 67, 30);

  it('is null before the first entry and during the isti’adha', () => {
    expect(ayahAt(timings, 0, true)).toBeNull();
    expect(ayahAt(timings, 3000, true)).toBeNull();
  });

  it('gives the Bismillah heading (0) only for Surahs that show one', () => {
    expect(ayahAt(timings, 4500, true)).toBe(0);
    expect(ayahAt(timings, 4500, false)).toBeNull();
  });

  it('gives the Ayah being recited, and keeps it through the pause after it', () => {
    expect(ayahAt(timings, 6000, true)).toBe(1);
    expect(ayahAt(timings, 6920, true)).toBe(1); // after its end, before Ayah 2 starts
    expect(ayahAt(timings, 7000, true)).toBe(2);
    expect(ayahAt(timings, 999_999, true)).toBe(30);
  });

  it('allows for the decoder variance mp3quran documents (50 ms)', () => {
    expect(ayahAt(timings, 6960, true)).toBe(2);
    expect(ayahAt(timings, 6940, true)).toBe(1);
  });

  it('works on the published Al-Mulk data', () => {
    const published = validateTimings(
      {
        data: {
          surah: 67,
          complete: true,
          ayahs: [
            ...mulkStart,
            ...Array.from({ length: 27 }, (_, i) => [i + 4, 60000 + i * 1000, 60500 + i * 1000]),
          ],
        },
      },
      67,
      30,
    );
    expect(ayahAt(published, 7300, true)).toBe(0);
    expect(ayahAt(published, 24500, true)).toBe(1);
    expect(ayahAt(published, 38500, true)).toBe(3);
    expect(timingOf(published, 3)).toEqual({ ayah: 3, start: 38409, end: 57410 });
  });
});

describe('per-Ayah files', () => {
  it('play the Bismillah first, except in Al-Fatiha and At-Tawbah', () => {
    expect(perAyahSequence(112, 4)).toEqual([0, 1, 2, 3, 4]);
    expect(perAyahSequence(1, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(perAyahSequence(9, 3)).toEqual([1, 2, 3]);
    expect([1, 9, 95, 97].map(hasBismillahHeading)).toEqual([false, false, true, true]);
  });
});

describe('moveItem', () => {
  it('moves within bounds and leaves the list alone otherwise', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });
});
