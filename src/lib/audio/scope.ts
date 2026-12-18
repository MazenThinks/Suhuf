import {
  ayahCountOf,
  isWholeSurah,
  type Place,
  type Segment,
  segmentsBetween,
  type Unit,
  unitBounds,
  unitCount,
  unitOf,
  unitSegments,
} from '@/lib/divisions';
import type { PlayScope } from '@/lib/preferences';
import {
  adjacentSurah,
  canFindAyah,
  coversSurah,
  hasTimings,
  type Recitation,
} from '@/lib/reciters';
import type { Part, QueueItem } from '@/stores/player';

/**
 * What the player plays (spec §4.4): a whole Surah, Ayahs of a Surah, or a division of the Quran
 * (a page, a Juz', a Hizb…), queued as one item per Surah. Pure functions; the engine applies them.
 */

/** Something to play, before it becomes queue items. */
export type Selection =
  | { kind: 'surah'; surah: number }
  | { kind: 'ayahs'; surah: number; from: number; to: number }
  /** A division; with `from`, only from that place in it to its end. */
  | { kind: 'unit'; unit: Unit; n: number; from?: Place }
  /** A range the listener chose: from the start of one division or Surah to the end of another. */
  | { kind: 'range'; from: Place; to: Place };

/** The Ayahs of an item: `from`..`to` of a Surah of `count` Ayahs. */
export function itemRange(item: Pick<QueueItem, 'surah' | 'from' | 'to'>) {
  const count = ayahCountOf(item.surah);
  return { from: item.from ?? 1, to: item.to ?? count, count };
}

/** An item that is less than its whole Surah. */
export function isPartial(item: Pick<QueueItem, 'surah' | 'from' | 'to'>): boolean {
  const { from, to, count } = itemRange(item);
  return from > 1 || to < count;
}

/** Whether an Ayah is inside an item (0: the Bismillah heading, which belongs to Ayah 1). */
export function inItem(item: Pick<QueueItem, 'surah' | 'from' | 'to'>, ayah: number): boolean {
  const { from, to } = itemRange(item);
  return ayah === 0 ? from === 1 : ayah >= from && ayah <= to;
}

/**
 * Whether a recording can play these Ayahs, and only these, exactly:
 * - a whole Surah: any recording that covers it;
 * - from Ayah 1: published timings (the file plays from its start, so a VBR file is fine and its
 *   end is found from the timings) or per-Ayah files;
 * - from a later Ayah: the player must go straight to it (canFindAyah: not a VBR file).
 */
export function canPlaySegment(r: Recitation, segment: Segment): boolean {
  if (!coversSurah(r, segment.surah)) return false;
  if (isWholeSurah(segment)) return true;
  if (segment.from === 1) return hasTimings(r, segment.surah) || Boolean(r.everyAyah);
  return canFindAyah(r, segment.surah);
}

export function selectionSegments(selection: Selection): Segment[] {
  switch (selection.kind) {
    case 'surah':
      return [{ surah: selection.surah, from: 1, to: ayahCountOf(selection.surah) }];
    case 'ayahs':
      return [{ surah: selection.surah, from: selection.from, to: selection.to }];
    case 'unit': {
      if (!selection.from) return unitSegments(selection.unit, selection.n);
      const bounds = unitBounds(selection.unit, selection.n);
      return bounds ? segmentsBetween(selection.from, bounds.end) : [];
    }
    case 'range':
      return comesAfter(selection.from, selection.to)
        ? []
        : segmentsBetween(selection.from, selection.to);
  }
}

/** Whether place `a` comes after place `b` in the Mushaf. */
const comesAfter = (a: Place, b: Place) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);

/** The kinds of division a range can start or end with ("From [Page 10] to [Juz' 3]"). */
export const RANGE_KINDS = ['page', 'juz', 'hizb', 'half', 'surah'] as const;
export type RangeKind = (typeof RANGE_KINDS)[number];
export type RangeEnd = { kind: RangeKind; n: number };

/** How many of a kind there are: 604 pages, 30 Juz', 60 Hizb, 120 half Hizb, 114 Surahs. */
export const rangeCount = (kind: RangeKind) => (kind === 'surah' ? 114 : unitCount(kind));

/**
 * A range from where one division or Surah begins to where another ends, from Tanzil's divisions;
 * null if either end does not exist or the end comes before the start.
 */
export function rangeSelection(from: RangeEnd, to: RangeEnd): Selection | null {
  const start = boundsOf(from)?.start;
  const end = boundsOf(to)?.end;
  if (!start || !end || comesAfter(start, end)) return null;
  return { kind: 'range', from: start, to: end };
}

function boundsOf({ kind, n }: RangeEnd): { start: Place; end: Place } | null {
  if (kind !== 'surah') return unitBounds(kind, n);
  const count = ayahCountOf(n);
  return Number.isInteger(n) && count > 0 ? { start: [n, 1], end: [n, count] } : null;
}

/** The segments a recording can't play exactly (empty: it can play all of them). */
export const unplayableSegments = (r: Recitation, segments: readonly Segment[]) =>
  segments.filter((segment) => !canPlaySegment(r, segment));

let partKeys = 0;

/** Queue items for a selection: one per Surah; a division's items share a part key. */
export function selectionItems(recitation: Recitation, selection: Selection): QueueItem[] {
  const segments = selectionSegments(selection);
  const key = `${Date.now().toString(36)}-${++partKeys}`;
  const part: Part | undefined =
    selection.kind === 'unit'
      ? { unit: selection.unit, n: selection.n, key }
      : selection.kind === 'range'
        ? { unit: 'range', n: 0, key }
        : undefined;
  return segments.map((segment) => ({
    recitation,
    surah: segment.surah,
    ...(isWholeSurah(segment) ? {} : { from: segment.from, to: segment.to }),
    ...(part ? { part } : {}),
  }));
}

/**
 * What comes after an item, in the Mushaf's order, for continuous playback: the next division of
 * the same kind; after some Ayahs, the rest of their Surah; after a Surah, the next one this
 * recording has. null at the end.
 */
export function followingSelection(item: QueueItem): Selection | null {
  if (item.part?.unit === 'range') return null;
  if (item.part) {
    const n = item.part.n + 1;
    return n <= unitCount(item.part.unit) ? { kind: 'unit', unit: item.part.unit, n } : null;
  }
  const { to, count } = itemRange(item);
  if (to < count) return { kind: 'ayahs', surah: item.surah, from: to + 1, to: count };
  const next = adjacentSurah(item.recitation, item.surah, 1);
  return next === null ? null : { kind: 'surah', surah: next };
}

/** What comes before an item: the previous division of the same kind, or the previous Surah. */
export function precedingSelection(item: QueueItem): Selection | null {
  if (item.part?.unit === 'range') return null;
  if (item.part) {
    const n = item.part.n - 1;
    return n >= 1 ? { kind: 'unit', unit: item.part.unit, n } : null;
  }
  const previous = adjacentSurah(item.recitation, item.surah, -1);
  return previous === null ? null : { kind: 'surah', surah: previous };
}

/**
 * Queue items for what follows (1) or precedes (-1) an item, with its recording: null when there is
 * nothing, "unplayable" when the recording can't play it exactly.
 */
export function neighborItems(item: QueueItem, step: 1 | -1): QueueItem[] | 'unplayable' | null {
  const selection = step === 1 ? followingSelection(item) : precedingSelection(item);
  if (!selection) return null;
  if (unplayableSegments(item.recitation, selectionSegments(selection)).length > 0)
    return 'unplayable';
  return selectionItems(item.recitation, selection);
}

/** Whether Next (1) or Previous (-1) has somewhere to go: the queue, or what follows (precedes) it. */
export function canStep(queue: readonly QueueItem[], index: number, step: 1 | -1): boolean {
  const item = queue[index];
  if (!item) return false;
  if (step === 1 ? index + 1 < queue.length : index > 0) return true;
  return Array.isArray(neighborItems(item, step));
}

/** The first and last queue index of the selection the item at `index` belongs to. */
export function partIndexes(queue: readonly QueueItem[], index: number): [number, number] {
  const key = queue[index]?.part?.key;
  if (!key) return [index, index];
  let first = index;
  let last = index;
  while (queue[first - 1]?.part?.key === key) first--;
  while (queue[last + 1]?.part?.key === key) last++;
  return [first, last];
}

/* ------------------------------------------------------------------------------------------ */
/* "Play to the end of…" (spec §4.4)                                                            */
/* ------------------------------------------------------------------------------------------ */

const SCOPE_UNITS: Partial<Record<PlayScope, Unit>> = {
  page: 'page',
  juz: 'juz',
  hizb: 'hizb',
  half: 'half',
};

/**
 * What playing from an Ayah to the end of a scope plays: for a division, the Ayahs from there to
 * where Tanzil ends it (across Surahs if it goes on); for the Surah, the rest of it; for the
 * Quran, the rest of the Surah, and `continues`: the player then goes on, Surah after Surah.
 */
export function scopeSelection(scope: PlayScope, [surah, ayah]: Place): Selection {
  const unit = SCOPE_UNITS[scope];
  if (unit) return { kind: 'unit', unit, n: unitOf(unit, surah, ayah), from: [surah, ayah] };
  return { kind: 'ayahs', surah, from: ayah, to: ayahCountOf(surah) };
}

/**
 * The recording to play a scope with: the listener's if it can play every part exactly, else what
 * `alternative` finds (reciters-catalog's recitationForSelection: the same Sheikh's other
 * recording, else the default); null if none can.
 */
export function scopeRecording(
  chosen: Recitation,
  scope: PlayScope,
  start: Place,
  alternative?: (chosen: Recitation, segments: readonly Segment[]) => Recitation | null,
): Recitation | null {
  const segments = selectionSegments(scopeSelection(scope, start));
  if (unplayableSegments(chosen, segments).length === 0) return chosen;
  return alternative?.(chosen, segments) ?? null;
}

/**
 * The queue for a scope. The Surah and the Quran: the whole Surah, started at the Ayah (as "play
 * from here" always did, so the seek bar still covers the Surah). A division: one item per Surah,
 * from the Ayah to the division's end, sharing a part key.
 */
export function scopeItems(
  recitation: Recitation,
  scope: PlayScope,
  start: Place,
): { items: QueueItem[]; fromAyah?: number } {
  const [surah, ayah] = start;
  if (scope === 'surah' || scope === 'quran') {
    return { items: [{ recitation, surah }], ...(ayah > 1 ? { fromAyah: ayah } : {}) };
  }
  return { items: selectionItems(recitation, scopeSelection(scope, start)) };
}

/** The Surahs after this one that a recording doesn't have: playing on to the end skips them. */
export function skippedSurahs(recitation: Recitation, surah: number): number {
  let skipped = 0;
  for (let n = surah + 1; n <= 114; n++) if (!coversSurah(recitation, n)) skipped++;
  return skipped;
}
