import { describe, expect, it } from 'vitest';
import {
  canPlaySegment,
  canStep,
  followingSelection,
  inItem,
  isPartial,
  itemRange,
  neighborItems,
  partIndexes,
  precedingSelection,
  RANGE_KINDS,
  rangeCount,
  rangeSelection,
  scopeItems,
  scopeRecording,
  scopeSelection,
  selectionItems,
  selectionSegments,
  skippedSurahs,
  unplayableSegments,
} from '@/lib/audio/scope';
import { sanitizeSession, serializeSession } from '@/lib/audio/session';
import { segmentsBetween, unitBounds } from '@/lib/divisions';
import type { Recitation } from '@/lib/reciters';
import type { QueueItem } from '@/stores/player';

const base = {
  reciter: { code: 'test', ar: 'اختبار', en: 'Test' },
  style: 'murattal' as const,
  audio: 'https://server1.mp3quran.net/test/',
  surahs: '1-114',
};
/** Timings for every Surah, in files that seek exactly. */
const timed: Recitation = { ...base, code: 'timed/r1', timed: '1-114' };
/** Timings, VBR files: followed from a file's start only. */
const vbr: Recitation = { ...base, code: 'vbr/r1', timed: '1-114', vbr: true };
/** No timings, no per-Ayah files: whole Surahs only. */
const plain: Recitation = { ...base, code: 'plain/r1', timed: '' };
/** No timings, per-Ayah files. */
const perAyah: Recitation = { ...base, code: 'per-ayah/r1', timed: '', everyAyah: 'Test_64kbps' };
/** Only some Surahs. */
const partialCollection: Recitation = {
  ...base,
  code: 'some/r1',
  surahs: '1-2,78-114',
  timed: '1-114',
};

describe('items and ranges', () => {
  it('a whole Surah has no range; Ayahs 255 to 257 of Al-Baqarah do', () => {
    expect(itemRange({ surah: 2 })).toEqual({ from: 1, to: 286, count: 286 });
    expect(isPartial({ surah: 2 })).toBe(false);
    expect(isPartial({ surah: 2, from: 255, to: 257 })).toBe(true);
    expect(inItem({ surah: 2, from: 255, to: 257 }, 256)).toBe(true);
    expect(inItem({ surah: 2, from: 255, to: 257 }, 258)).toBe(false);
    // The Bismillah heading belongs with Ayah 1.
    expect(inItem({ surah: 2, from: 1, to: 5 }, 0)).toBe(true);
    expect(inItem({ surah: 2, from: 2, to: 5 }, 0)).toBe(false);
  });

  it('a selection is queued as one item per Surah, whole Surahs without a range', () => {
    const items = selectionItems(timed, { kind: 'unit', unit: 'juz', n: 1 });
    expect(items.map(({ surah, from, to }) => ({ surah, from, to }))).toEqual([
      { surah: 1, from: undefined, to: undefined },
      { surah: 2, from: 1, to: 141 },
    ]);
    expect(items[0]?.part?.key).toBe(items[1]?.part?.key);
    expect(items[0]?.part).toMatchObject({ unit: 'juz', n: 1 });
    expect(selectionItems(timed, { kind: 'ayahs', surah: 67, from: 1, to: 30 })).toEqual([
      { recitation: timed, surah: 67 },
    ]);
  });

  it('the items of one selection are found together in the queue', () => {
    const juz = selectionItems(timed, { kind: 'unit', unit: 'juz', n: 30 });
    const queue = [{ recitation: timed, surah: 1 }, ...juz, { recitation: timed, surah: 2 }];
    expect(partIndexes(queue, 5)).toEqual([1, juz.length]);
    expect(partIndexes(queue, 0)).toEqual([0, 0]);
  });
});

describe('what a recording can play exactly', () => {
  const middle = { surah: 2, from: 255, to: 257 };
  const opening = { surah: 2, from: 1, to: 5 };
  const whole = { surah: 2, from: 1, to: 286 };

  it('timings in a file that seeks exactly: any Ayahs', () => {
    expect([whole, opening, middle].map((s) => canPlaySegment(timed, s))).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('VBR: only Ayahs that start with the file (its end is found from the timings)', () => {
    expect([whole, opening, middle].map((s) => canPlaySegment(vbr, s))).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('per-Ayah files: any Ayahs; neither: whole Surahs only', () => {
    expect([whole, opening, middle].map((s) => canPlaySegment(perAyah, s))).toEqual([
      true,
      true,
      true,
    ]);
    expect([whole, opening, middle].map((s) => canPlaySegment(plain, s))).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('nothing from a Surah the recording does not have', () => {
    expect(canPlaySegment(partialCollection, { surah: 3, from: 1, to: 200 })).toBe(false);
    const juz3 = selectionSegments({ kind: 'unit', unit: 'juz', n: 3 });
    expect(unplayableSegments(partialCollection, juz3).map((s) => s.surah)).toEqual([3]);
    expect(unplayableSegments(timed, juz3)).toEqual([]);
  });
});

describe('continuous playback', () => {
  it('after a division, the next of the same kind; after the last, nothing', () => {
    const [item] = selectionItems(timed, { kind: 'unit', unit: 'hizb', n: 3 });
    expect(followingSelection(item as QueueItem)).toEqual({ kind: 'unit', unit: 'hizb', n: 4 });
    expect(precedingSelection(item as QueueItem)).toEqual({ kind: 'unit', unit: 'hizb', n: 2 });
    const last = selectionItems(timed, { kind: 'unit', unit: 'page', n: 604 }).at(-1) as QueueItem;
    expect(followingSelection(last)).toBeNull();
  });

  it('after some Ayahs, the rest of their Surah; after a Surah, the next one', () => {
    expect(followingSelection({ recitation: timed, surah: 2, from: 255, to: 257 })).toEqual({
      kind: 'ayahs',
      surah: 2,
      from: 258,
      to: 286,
    });
    expect(followingSelection({ recitation: timed, surah: 2, from: 280, to: 286 })).toEqual({
      kind: 'surah',
      surah: 3,
    });
    expect(followingSelection({ recitation: partialCollection, surah: 2 })).toEqual({
      kind: 'surah',
      surah: 78,
    });
  });

  it('stops where the recording cannot play what follows exactly', () => {
    // Hizb 2 begins in the middle of Al-Baqarah.
    const [hizb1] = selectionItems(plain, { kind: 'unit', unit: 'hizb', n: 1 });
    expect(neighborItems(hizb1 as QueueItem, 1)).toBe('unplayable');
    expect(canStep([hizb1 as QueueItem], 0, 1)).toBe(false);
    expect(Array.isArray(neighborItems({ recitation: plain, surah: 2 }, 1))).toBe(true);
    expect(canStep([{ recitation: plain, surah: 114 }], 0, 1)).toBe(false);
  });
});

describe('the saved session', () => {
  it('keeps ranges and selections', () => {
    const queue = selectionItems(timed, { kind: 'unit', unit: 'page', n: 49 });
    const session = {
      queue,
      index: 0,
      position: 12,
      ayah: null,
      volume: 1,
      muted: false,
      speed: 1,
      repeat: 'surah' as const,
      autoAdvance: true,
    };
    expect(sanitizeSession(JSON.parse(serializeSession(session)))).toEqual(session);
  });

  it('plays the whole Surah when a saved range or selection is not valid', () => {
    const session = sanitizeSession({
      v: 1,
      index: 0,
      queue: [
        { recitation: timed, surah: 2, from: 255, to: 300 },
        { recitation: timed, surah: 2, from: 1, to: 286 },
        { recitation: timed, surah: 2, part: { unit: 'juz', n: 31, key: 'x' } },
        { recitation: timed, surah: 2, part: { unit: 'chapter', n: 1, key: 'x' } },
      ],
    });
    expect(session.queue).toEqual(Array(4).fill({ recitation: timed, surah: 2 }));
  });
});

describe('play to the end of…', () => {
  const segments = (scope: Parameters<typeof scopeSelection>[0], start: [number, number]) =>
    selectionSegments(scopeSelection(scope, start));

  it('a division: from the place to where Tanzil ends it, across Surahs when it goes on', () => {
    // Page 42 is Al-Baqarah 253–256; page 554 is Al-Jumu'ah 9 to Al-Munafiqun 4.
    expect(segments('page', [2, 254])).toEqual([{ surah: 2, from: 254, to: 256 }]);
    expect(segments('page', [62, 10])).toEqual([
      { surah: 62, from: 10, to: 11 },
      { surah: 63, from: 1, to: 4 },
    ]);
    // Juz' 2 ends at Al-Baqarah 252; Hizb 5 and its first half begin at 253.
    expect(segments('juz', [2, 250])).toEqual([{ surah: 2, from: 250, to: 252 }]);
    const hizb5 = unitBounds('hizb', 5);
    expect(segments('hizb', [2, 253])).toEqual(segmentsBetween([2, 253], hizb5?.end ?? [2, 253]));
    expect(segments('half', [2, 253])).toEqual([{ surah: 2, from: 253, to: 271 }]);
    expect(segments('surah', [2, 255])).toEqual([{ surah: 2, from: 255, to: 286 }]);
    expect(segments('quran', [2, 255])).toEqual([{ surah: 2, from: 255, to: 286 }]);
  });

  it('the Surah and the Quran: the whole Surah from the Ayah; a division: one part, per Surah', () => {
    expect(scopeItems(timed, 'surah', [2, 255])).toEqual({
      items: [{ recitation: timed, surah: 2 }],
      fromAyah: 255,
    });
    expect(scopeItems(timed, 'quran', [2, 1])).toEqual({
      items: [{ recitation: timed, surah: 2 }],
    });
    const { items, fromAyah } = scopeItems(timed, 'page', [62, 10]);
    expect(fromAyah).toBeUndefined();
    expect(items.map(({ surah, from, to }) => ({ surah, from, to }))).toEqual([
      { surah: 62, from: 10, to: 11 },
      { surah: 63, from: 1, to: 4 },
    ]);
    expect(items[0]?.part).toMatchObject({ unit: 'page', n: 554 });
    expect(items[1]?.part?.key).toBe(items[0]?.part?.key);
  });

  it("the listener's recording when it can play it exactly, else the alternative, else none", () => {
    expect(scopeRecording(timed, 'page', [2, 254])).toBe(timed);
    // Whole Surahs only: the Surah from its start, but no page.
    expect(scopeRecording(plain, 'surah', [2, 1])).toBe(plain);
    expect(scopeRecording(plain, 'page', [2, 1])).toBeNull();
    expect(scopeRecording(plain, 'page', [2, 1], () => timed)).toBe(timed);
    // VBR: from a file's start only.
    expect(scopeRecording(vbr, 'page', [2, 1])).toBe(vbr);
    expect(scopeRecording(vbr, 'quran', [2, 255], () => null)).toBeNull();
    expect(scopeRecording(perAyah, 'juz', [2, 200])).toBe(perAyah);
    // A Surah the recording doesn't have.
    expect(scopeRecording(partialCollection, 'page', [62, 10], () => timed)).toBe(timed);
  });

  it('to the end of the Quran skips the Surahs the recording does not have, and says how many', () => {
    expect(skippedSurahs(timed, 2)).toBe(0);
    expect(skippedSurahs(partialCollection, 2)).toBe(75);
    expect(skippedSurahs(partialCollection, 100)).toBe(0);
  });
});

describe('a range the listener chooses', () => {
  it('runs from where one division or Surah begins to where another ends', () => {
    const range = rangeSelection({ kind: 'page', n: 42 }, { kind: 'juz', n: 3 });
    expect(range).toEqual({ kind: 'range', from: [2, 253], to: unitBounds('juz', 3)?.end });
    expect(selectionSegments(range ?? { kind: 'surah', surah: 1 })).toEqual(
      segmentsBetween([2, 253], unitBounds('juz', 3)?.end ?? [2, 253]),
    );
    expect(rangeSelection({ kind: 'surah', n: 112 }, { kind: 'surah', n: 114 })).toEqual({
      kind: 'range',
      from: [112, 1],
      to: [114, 6],
    });
    expect(rangeSelection({ kind: 'hizb', n: 60 }, { kind: 'hizb', n: 60 })).toEqual({
      kind: 'range',
      from: unitBounds('hizb', 60)?.start,
      to: [114, 6],
    });
  });

  it("counts each kind the panel offers, half Hizb included, from Tanzil's divisions", () => {
    expect(RANGE_KINDS.map(rangeCount)).toEqual([604, 30, 60, 120, 114]);
    // Half Hizb 2 is quarters 3 and 4: Al-Baqarah 44 to 74 (Hizb 2 begins at 75).
    expect(rangeSelection({ kind: 'half', n: 1 }, { kind: 'half', n: 2 })).toEqual({
      kind: 'range',
      from: [1, 1],
      to: [2, 74],
    });
    expect(rangeSelection({ kind: 'half', n: 120 }, { kind: 'half', n: 120 })).toEqual({
      kind: 'range',
      from: unitBounds('half', 120)?.start,
      to: [114, 6],
    });
    expect(rangeSelection({ kind: 'half', n: 121 }, { kind: 'half', n: 121 })).toBeNull();
  });

  it('refuses an end before its start, or a division that does not exist', () => {
    expect(rangeSelection({ kind: 'juz', n: 3 }, { kind: 'page', n: 42 })).not.toBeNull();
    expect(rangeSelection({ kind: 'juz', n: 4 }, { kind: 'page', n: 42 })).toBeNull();
    expect(rangeSelection({ kind: 'page', n: 605 }, { kind: 'page', n: 605 })).toBeNull();
    expect(rangeSelection({ kind: 'surah', n: 0 }, { kind: 'surah', n: 2 })).toBeNull();
  });

  it('queues one item per Surah, as one selection with nothing before or after it', () => {
    const range = rangeSelection({ kind: 'surah', n: 112 }, { kind: 'surah', n: 114 });
    if (!range) throw new Error('no range');
    const items = selectionItems(timed, range);
    expect(items.map((item) => item.surah)).toEqual([112, 113, 114]);
    expect(new Set(items.map((item) => item.part?.key)).size).toBe(1);
    expect(items[0]?.part).toMatchObject({ unit: 'range', n: 0 });
    expect(partIndexes(items, 1)).toEqual([0, 2]);
    const last = items[2];
    if (!last) throw new Error('no item');
    expect(followingSelection(last)).toBeNull();
    expect(precedingSelection(items[0] as QueueItem)).toBeNull();
    // The saved session keeps the range's part.
    const restored = sanitizeSession(
      JSON.parse(serializeSession({ queue: items, index: 1 } as never)),
    );
    expect(restored?.queue?.[1]?.part).toMatchObject({ unit: 'range', n: 0 });
  });
});
