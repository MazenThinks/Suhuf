import { ayahCountOf, UNITS, type Unit, unitCount } from '@/lib/divisions';
import { sanitizeRecitation } from '@/lib/reciters';
import { INITIAL_PLAYER_STATE, isRepeatCount, type QueueItem, SPEEDS } from '@/stores/player';

/**
 * What the player keeps on this device between visits (spec §4.4): the queue (with each item's
 * range of Ayahs and the selection it belongs to) and the place in it,
 * the position, and the volume, speed and repeat settings. Saved every few seconds while playing
 * and on pause or leaving the page; read back paused, never playing by itself. The repeat counts
 * are stored with 0 for "until stopped" (JSON has no Infinity); the `repeat` and `autoAdvance` of
 * sessions saved before the owner's tenth pass are ignored.
 */
export type PlayerSession = {
  queue: QueueItem[];
  index: number;
  /** Seconds into the file. */
  position: number;
  /** Per-Ayah mode: the Ayah whose file was playing (0: the Bismillah). */
  ayah: number | null;
  volume: number;
  muted: boolean;
  speed: number;
  repeatRange: number;
  repeatVerse: number;
};

export const SESSION_VERSION = 1;

const isSurah = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 114;

const isInteger = (n: unknown, min: number, max: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;

/** A queued item read back: the whole Surah unless its range and selection are valid. */
function sanitizeItem(value: unknown): QueueItem | null {
  const item = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  const recitation = sanitizeRecitation(item.recitation);
  const surah = item.surah;
  if (!recitation || !isSurah(surah)) return null;
  const count = ayahCountOf(surah);
  const from = item.from;
  const to = item.to;
  const ranged =
    isInteger(from, 1, count) && isInteger(to, from, count) && (from > 1 || to < count);
  const part = item.part as Record<string, unknown> | undefined;
  const validPart =
    typeof part === 'object' &&
    part !== null &&
    (part.unit === 'range'
      ? part.n === 0
      : UNITS.includes(part.unit as Unit) && isInteger(part.n, 1, unitCount(part.unit as Unit))) &&
    typeof part.key === 'string' &&
    /^[\w-]{1,40}$/.test(part.key);
  return {
    recitation,
    surah,
    ...(ranged ? { from, to } : {}),
    ...(validPart
      ? {
          part: {
            unit: part.unit as Unit | 'range',
            n: part.n as number,
            key: part.key as string,
          },
        }
      : {}),
  };
}

/** Whatever is stored, only valid values come back; anything else takes the default. Never throws. */
export function sanitizeSession(stored: unknown): PlayerSession {
  const s = (
    typeof stored === 'object' &&
    stored !== null &&
    (stored as { v?: unknown }).v === SESSION_VERSION
      ? stored
      : {}
  ) as Record<string, unknown>;
  const queue: QueueItem[] = [];
  if (Array.isArray(s.queue)) {
    for (const value of s.queue.slice(0, 200)) {
      const item = sanitizeItem(value);
      if (item) queue.push(item);
    }
  }
  const index =
    typeof s.index === 'number' &&
    Number.isInteger(s.index) &&
    s.index >= 0 &&
    s.index < queue.length
      ? s.index
      : queue.length > 0
        ? 0
        : -1;
  const d = INITIAL_PLAYER_STATE;
  const number = (value: unknown, min: number, max: number) =>
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
      ? value
      : null;
  return {
    queue,
    index,
    position: index >= 0 ? (number(s.position, 0, 24 * 3600) ?? 0) : 0,
    ayah:
      index >= 0 &&
      typeof s.ayah === 'number' &&
      Number.isInteger(s.ayah) &&
      s.ayah >= 0 &&
      s.ayah <= 286
        ? s.ayah
        : null,
    volume: number(s.volume, 0, 1) ?? d.volume,
    muted: typeof s.muted === 'boolean' ? s.muted : d.muted,
    speed: SPEEDS.includes(s.speed as (typeof SPEEDS)[number]) ? (s.speed as number) : d.speed,
    repeatRange: readCount(s.repeatRange) ?? d.repeatRange,
    repeatVerse: readCount(s.repeatVerse) ?? d.repeatVerse,
  };
}

/** A stored repeat count: 1 to 9, or 0 for "until stopped". */
function readCount(value: unknown): number | null {
  const n = value === 0 ? Number.POSITIVE_INFINITY : value;
  return isRepeatCount(n) ? n : null;
}

const storedCount = (n: number) => (Number.isFinite(n) ? n : 0);

export const serializeSession = (session: PlayerSession) =>
  JSON.stringify({
    v: SESSION_VERSION,
    ...session,
    repeatRange: storedCount(session.repeatRange),
    repeatVerse: storedCount(session.repeatVerse),
  });
