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
import {
  adjacentSurah,
  canFindAyah,
  coversSurah,
  hasTimings,
  type Recitation,
} from '@/lib/reciters';
import type { Part, QueueItem } from '@/stores/player';

/**
 * What the player plays (spec §4.4): a whole Surah, Ayahs of a Surah, a division of the Quran (a
 * page, a Juz', a Hizb…), or a range the listener sets from one place to another, queued as one item
 * per Surah. Pure functions; the engine applies them.
 */

/** Something to play, before it becomes queue items. */
export type Selection =
  | { kind: 'surah'; surah: number }
  | { kind: 'ayahs'; surah: number; from: number; to: number }
  /** A division of the Quran. */
  | { kind: 'unit'; unit: Unit; n: number }
  /** A range the listener set (rangeSelection): from one Ayah to another, across Surahs. */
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
    case 'unit':
      return unitSegments(selection.unit, selection.n);
    case 'range':
      return comesAfter(selection.from, selection.to)
        ? []
        : segmentsBetween(selection.from, selection.to);
  }
}

/** Whether place `a` comes after place `b` in the Mushaf. */
const comesAfter = (a: Place, b: Place) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);

/**
 * The range's Division choices (spec §4.4, the owner's sixth pass): an Ayah, a Surah or one of
 * Tanzil's divisions, chosen for From and To ("from page 554 to page 560", "from Al-Mulk 3 to
 * Al-Haaqqa 52"); or the end of the Quran (the owner's seventeenth pass, in place of the half
 * Hizb), which has neither: from where the listener is, straight through to the end of An-Naas.
 */
export const RANGE_KINDS = ['ayah', 'surah', 'page', 'juz', 'hizb', 'toEnd'] as const;
export type RangeKind = (typeof RANGE_KINDS)[number];
/** The kinds a range's From and To are chosen in. */
export type EndKind = Exclude<RangeKind, 'toEnd'>;
/** The kinds that are numbered divisions (or Surahs), chosen by number. */
export type NumberedKind = Exclude<EndKind, 'ayah'>;

/** One end of a range: an Ayah of a Surah, or a numbered Surah or division. */
export type RangeEnd =
  | { kind: 'ayah'; surah: number; ayah: number }
  | { kind: NumberedKind; n: number };

/** How many of a kind there are: 114 Surahs, 604 pages, 30 Juz', 60 Hizb. */
export const rangeCount = (kind: NumberedKind) => (kind === 'surah' ? 114 : unitCount(kind));

/**
 * Where an end of a range lies in the Mushaf, from Tanzil's divisions: a range starts where its
 * first Surah or division begins and stops where its last one ends. null if there is no such place.
 */
export function endPlace(end: RangeEnd, side: 'start' | 'end'): Place | null {
  if (end.kind === 'ayah') {
    const count = ayahCountOf(end.surah);
    return Number.isInteger(end.ayah) && end.ayah >= 1 && end.ayah <= count
      ? [end.surah, end.ayah]
      : null;
  }
  if (end.kind === 'surah') {
    const count = ayahCountOf(end.n);
    if (!Number.isInteger(end.n) || count === 0) return null;
    return side === 'start' ? [end.n, 1] : [end.n, count];
  }
  const bounds = unitBounds(end.kind, end.n);
  return bounds ? (side === 'start' ? bounds.start : bounds.end) : null;
}

/** The end of a kind that holds a place: its Ayah, its Surah, or the division it is in. */
export function endAt(kind: EndKind, [surah, ayah]: Place): RangeEnd {
  if (kind === 'ayah') return { kind, surah, ayah };
  if (kind === 'surah') return { kind, n: surah };
  return { kind, n: unitOf(kind, surah, ayah) };
}

/**
 * The range from one end to another, across Surahs; null if either end does not exist or the end
 * comes before the start.
 */
export function rangeSelection(from: RangeEnd, to: RangeEnd): Selection | null {
  const start = endPlace(from, 'start');
  const end = endPlace(to, 'end');
  if (!start || !end || comesAfter(start, end)) return null;
  return { kind: 'range', from: start, to: end };
}

/**
 * The range a reader at a place starts with, until they set one: from that Ayah to the last Ayah
 * of its Surah (what follows is the player's "When the queue ends").
 */
export const rangeFrom = ([surah, ayah]: Place): { from: RangeEnd; to: RangeEnd } => ({
  from: { kind: 'ayah', surah, ayah },
  to: { kind: 'ayah', surah, ayah: ayahCountOf(surah) },
});

/**
 * The range "to the end of the Quran" from a place: from that Ayah to the last Ayah of An-Naas.
 */
export const rangeToEnd = ([surah, ayah]: Place): { from: RangeEnd; to: RangeEnd } => ({
  from: { kind: 'ayah', surah, ayah },
  to: { kind: 'ayah', surah: 114, ayah: ayahCountOf(114) },
});

/**
 * Both ends of a range in another kind of division (the range's one "Division" choice): From
 * becomes the division its first Ayah is in, To the one its last Ayah is in. null when an end
 * does not exist.
 */
export function rangeInKind(
  kind: EndKind,
  from: RangeEnd,
  to: RangeEnd,
): { from: RangeEnd; to: RangeEnd } | null {
  const start = endPlace(from, 'start');
  const end = endPlace(to, 'end');
  return start && end ? { from: endAt(kind, start), to: endAt(kind, end) } : null;
}

/** The segments a recording can't play exactly (empty: it can play all of them). */
export const unplayableSegments = (r: Recitation, segments: readonly Segment[]) =>
  segments.filter((segment) => !canPlaySegment(r, segment));

let partKeys = 0;

/** Queue items for a selection: one per Surah; a division's or a range's items share a part key. */
export function selectionItems(recitation: Recitation, selection: Selection): QueueItem[] {
  const segments = selectionSegments(selection);
  const key = `${Date.now().toString(36)}-${++partKeys}`;
  // A range in one Surah is that Surah's Ayahs, as any other; across Surahs its items go together.
  const part: Part | undefined =
    selection.kind === 'unit'
      ? { unit: selection.unit, n: selection.n, key }
      : selection.kind === 'range' && segments.length > 1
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
 * the same kind; after some Ayahs (a range's last Surah too), the rest of their Surah; after a
 * Surah, the next one this recording has. null at the end.
 */
export function followingSelection(item: QueueItem): Selection | null {
  if (item.part && item.part.unit !== 'range') {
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
  if (item.part && item.part.unit !== 'range') {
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
