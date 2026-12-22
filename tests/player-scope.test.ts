import { describe, expect, it } from 'vitest';
import {
  canPlaySegment,
  canStep,
  endAt,
  endPlace,
  followingSelection,
  inItem,
  isPartial,
  itemRange,
  neighborItems,
  partIndexes,
  precedingSelection,
  RANGE_KINDS,
  rangeCount,
  rangeFrom,
  rangeInKind,
  rangeSelection,
  rangeToEnd,
  selectionItems,
  selectionSegments,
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
      repeatRange: 3,
      repeatVerse: Number.POSITIVE_INFINITY,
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

describe('a range the listener sets', () => {
  it("each end of its own kind: an Ayah, a Surah, a page, a Juz', a Hizb or a half Hizb", () => {
    // From page 42 (Al-Baqarah 253) to the end of Juz' 3.
    const range = rangeSelection({ kind: 'page', n: 42 }, { kind: 'juz', n: 3 });
    expect(range).toEqual({ kind: 'range', from: [2, 253], to: unitBounds('juz', 3)?.end });
    expect(selectionSegments(range ?? { kind: 'surah', surah: 1 })).toEqual(
      segmentsBetween([2, 253], unitBounds('juz', 3)?.end ?? [2, 253]),
    );
    // From the reader's page through two more Surahs: page 554 (Al-Jumu'ah 9) to Surah 64's end.
    expect(rangeSelection({ kind: 'page', n: 554 }, { kind: 'surah', n: 64 })).toEqual({
      kind: 'range',
      from: [62, 9],
      to: [64, 18],
    });
    // An Ayah to an Ayah, across Surahs.
    expect(
      rangeSelection({ kind: 'ayah', surah: 67, ayah: 3 }, { kind: 'ayah', surah: 68, ayah: 5 }),
    ).toEqual({ kind: 'range', from: [67, 3], to: [68, 5] });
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

  it("starts where its first division begins and stops where its last ends, from Tanzil's divisions", () => {
    expect(endPlace({ kind: 'juz', n: 2 }, 'start')).toEqual([2, 142]);
    expect(endPlace({ kind: 'juz', n: 2 }, 'end')).toEqual([2, 252]);
    expect(endPlace({ kind: 'surah', n: 2 }, 'end')).toEqual([2, 286]);
    expect(endPlace({ kind: 'ayah', surah: 2, ayah: 255 }, 'end')).toEqual([2, 255]);
    // Hizb 1 is quarters 1 to 4: Al-Fatiha 1 to Al-Baqarah 74 (Hizb 2 begins at 75).
    expect(rangeSelection({ kind: 'hizb', n: 1 }, { kind: 'hizb', n: 1 })).toEqual({
      kind: 'range',
      from: [1, 1],
      to: [2, 74],
    });
    expect((['surah', 'page', 'juz', 'hizb'] as const).map(rangeCount)).toEqual([114, 604, 30, 60]);
    // The half Hizb gave way to the end of the Quran (the owner's seventeenth pass).
    expect(RANGE_KINDS).toEqual(['ayah', 'surah', 'page', 'juz', 'hizb', 'toEnd']);
  });

  it('to the end of the Quran: from where the listener is through the last Ayah of An-Naas', () => {
    const { from, to } = rangeToEnd([110, 2]);
    expect(from).toEqual({ kind: 'ayah', surah: 110, ayah: 2 });
    expect(to).toEqual({ kind: 'ayah', surah: 114, ayah: 6 });
    const selection = rangeSelection(from, to);
    expect(selection).toEqual({ kind: 'range', from: [110, 2], to: [114, 6] });
    if (!selection) throw new Error('no range');
    // One item per Surah, as one selection: the rest of An-Nasr, then four whole Surahs.
    const items = selectionItems(timed, selection);
    expect(items.map((item) => [item.surah, item.from, item.to])).toEqual([
      [110, 2, 3],
      [111, undefined, undefined],
      [112, undefined, undefined],
      [113, undefined, undefined],
      [114, undefined, undefined],
    ]);
    // From the last Ayah, just that one.
    const last = rangeToEnd([114, 6]);
    expect(rangeSelection(last.from, last.to)).toEqual({
      kind: 'range',
      from: [114, 6],
      to: [114, 6],
    });
  });

  it('an end of another kind is the one that holds the same place', () => {
    expect(endAt('page', [62, 9])).toEqual({ kind: 'page', n: 554 });
    expect(endAt('juz', [2, 142])).toEqual({ kind: 'juz', n: 2 });
    expect(endAt('surah', [62, 9])).toEqual({ kind: 'surah', n: 62 });
    expect(endAt('ayah', [62, 9])).toEqual({ kind: 'ayah', surah: 62, ayah: 9 });
  });

  it('until the listener sets one, it runs from where they read to the end of that Surah', () => {
    const { from, to } = rangeFrom([67, 3]);
    // In Ayahs, as the range's one Division shows it.
    expect(from).toEqual({ kind: 'ayah', surah: 67, ayah: 3 });
    expect(to).toEqual({ kind: 'ayah', surah: 67, ayah: 30 });
    expect(rangeSelection(from, to)).toEqual({ kind: 'range', from: [67, 3], to: [67, 30] });
    // From Ayah 1: the whole Surah, one item as any Surah played whole.
    const whole = rangeFrom([112, 1]);
    const selection = rangeSelection(whole.from, whole.to);
    if (!selection) throw new Error('no range');
    expect(selectionItems(timed, selection)).toEqual([{ recitation: timed, surah: 112 }]);
  });

  it('in another Division, both ends become the divisions their Ayahs are in', () => {
    const here = rangeFrom([62, 9]);
    // Page 554 holds Al-Jumu'a 9 and its last Ayah, 11: from page 554 to page 554.
    expect(rangeInKind('page', here.from, here.to)).toEqual({
      from: { kind: 'page', n: 554 },
      to: { kind: 'page', n: 554 },
    });
    const pages = rangeInKind('page', here.from, here.to);
    if (!pages) throw new Error('no range');
    expect(rangeSelection(pages.from, pages.to)).toEqual({
      kind: 'range',
      from: [62, 9],
      to: [63, 4],
    });
    // And back: Ayahs from the first Ayah of the first page to the last of the last.
    expect(rangeInKind('ayah', pages.from, pages.to)).toEqual({
      from: { kind: 'ayah', surah: 62, ayah: 9 },
      to: { kind: 'ayah', surah: 63, ayah: 4 },
    });
    expect(rangeInKind('surah', pages.from, pages.to)).toEqual({
      from: { kind: 'surah', n: 62 },
      to: { kind: 'surah', n: 63 },
    });
    expect(rangeInKind('juz', { kind: 'page', n: 605 }, pages.to)).toBeNull();
  });

  it('refuses an end before its start, or one that does not exist', () => {
    expect(rangeSelection({ kind: 'juz', n: 3 }, { kind: 'page', n: 42 })).not.toBeNull();
    expect(rangeSelection({ kind: 'juz', n: 4 }, { kind: 'page', n: 42 })).toBeNull();
    expect(rangeSelection({ kind: 'page', n: 605 }, { kind: 'page', n: 605 })).toBeNull();
    expect(rangeSelection({ kind: 'surah', n: 0 }, { kind: 'surah', n: 2 })).toBeNull();
    expect(rangeSelection({ kind: 'hizb', n: 61 }, { kind: 'hizb', n: 61 })).toBeNull();
    expect(
      rangeSelection({ kind: 'ayah', surah: 112, ayah: 5 }, { kind: 'surah', n: 114 }),
    ).toBeNull();
  });

  it('queues one item per Surah, as one selection; what follows plays on from its last Ayah', () => {
    const range = rangeSelection(
      { kind: 'ayah', surah: 112, ayah: 2 },
      { kind: 'ayah', surah: 114, ayah: 3 },
    );
    if (!range) throw new Error('no range');
    const items = selectionItems(timed, range);
    expect(items.map(({ surah, from, to }) => ({ surah, from, to }))).toEqual([
      { surah: 112, from: 2, to: 4 },
      { surah: 113, from: undefined, to: undefined },
      { surah: 114, from: 1, to: 3 },
    ]);
    expect(new Set(items.map((item) => item.part?.key)).size).toBe(1);
    expect(items[0]?.part).toMatchObject({ unit: 'range', n: 0 });
    expect(partIndexes(items, 1)).toEqual([0, 2]);
    // "When the queue ends: play what follows": the rest of An-Nas; before it, Al-Ikhlas' Surah.
    expect(followingSelection(items[2] as QueueItem)).toEqual({
      kind: 'ayahs',
      surah: 114,
      from: 4,
      to: 6,
    });
    expect(precedingSelection(items[0] as QueueItem)).toEqual({ kind: 'surah', surah: 111 });
    // In one Surah, a range is that Surah's Ayahs, as any other.
    const one = rangeSelection({ kind: 'ayah', surah: 67, ayah: 3 }, { kind: 'surah', n: 67 });
    if (!one) throw new Error('no range');
    expect(selectionItems(timed, one)).toEqual([{ recitation: timed, surah: 67, from: 3, to: 30 }]);
    // The saved session keeps the range's part.
    const restored = sanitizeSession(
      JSON.parse(serializeSession({ queue: items, index: 1 } as never)),
    );
    expect(restored?.queue?.[1]?.part).toMatchObject({ unit: 'range', n: 0 });
  });

  it('which recordings can play it exactly', () => {
    const page = selectionSegments(
      rangeSelection({ kind: 'page', n: 42 }, { kind: 'page', n: 42 }) ?? {
        kind: 'surah',
        surah: 1,
      },
    );
    expect(unplayableSegments(timed, page)).toEqual([]);
    expect(unplayableSegments(perAyah, page)).toEqual([]);
    // Whole Surahs only, or VBR from a file's start only: not from the middle of Al-Baqarah.
    expect(unplayableSegments(plain, page)).toHaveLength(1);
    expect(unplayableSegments(vbr, page)).toHaveLength(1);
  });
});
