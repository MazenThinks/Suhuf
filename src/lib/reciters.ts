/**
 * Recitations the reader offers (content/reciters.json, from mp3quran.net API v4 and EveryAyah;
 * architecture §3, §6). Types and helpers only: the catalog itself is loaded on demand from
 * `reciters-catalog.ts`, so it never weighs on a page's first load.
 */

export const RECITATION_STYLES = [
  'murattal',
  'mujawwad',
  'muallim',
  'featured',
  'archival',
] as const;
export type RecitationStyle = (typeof RECITATION_STYLES)[number];

export type Recitation = {
  /** mp3quran v4 recitation code, e.g. "mishary-alafasy/r1". Stored, never a numeric id. */
  code: string;
  reciter: { code: string; ar: string; en: string };
  style: RecitationStyle;
  /** Base URL of the whole-Surah files: `{audio}{surah:03d}.mp3`. */
  audio: string;
  /** Surahs the recording covers, as ranges ("1-5,7,9-114"). */
  surahs: string;
  /** Surahs mp3quran publishes Ayah timings for, as ranges; "" when none. */
  timed: string;
  /** EveryAyah folder of the same reciter in the same style, with its own bismillah.mp3. */
  everyAyah?: string;
  /**
   * The whole-Surah files are VBR MP3s (Xing or VBRI header). Browsers place a seek in them from an
   * approximate table (measured up to 1.3 s off), so the Ayah is known only while a file plays on
   * from its start (architecture §6).
   */
  vbr?: true;
};

export const EVERYAYAH_BASE = 'https://everyayah.com/data/';
export const MP3QURAN_API = 'https://api.mp3quran.net/v4';

const CODE = /^[a-z0-9-]+\/r\d+$/;
const AUDIO_BASE = /^https:\/\/[a-z0-9.-]+\.mp3quran\.net\/[^?#\s]+\/$/;
const FOLDER = /^[A-Za-z0-9_.-]+$/;
const RANGES = /^(\d+(-\d+)?(,\d+(-\d+)?)*)?$/;

/** Parses "1-5,7" into a set of numbers. */
export function parseRanges(ranges: string): Set<number> {
  const numbers = new Set<number>();
  if (!ranges) return numbers;
  for (const part of ranges.split(',')) {
    const [from, to = from] = part.split('-').map(Number);
    if (from === undefined || to === undefined) continue;
    for (let n = from; n <= to; n++) numbers.add(n);
  }
  return numbers;
}

const rangeCache = new Map<string, Set<number>>();
function rangeSet(ranges: string) {
  let set = rangeCache.get(ranges);
  if (!set) {
    set = parseRanges(ranges);
    rangeCache.set(ranges, set);
  }
  return set;
}

export const coversSurah = (r: Recitation, surah: number) => rangeSet(r.surahs).has(surah);
export const hasTimings = (r: Recitation, surah: number) => rangeSet(r.timed).has(surah);

/**
 * Whether the reader can follow this recording of a Surah verse by verse: published timings, or
 * per-Ayah files of the same reciter (spec §4.5).
 */
export const canFollow = (r: Recitation, surah: number) =>
  coversSurah(r, surah) && (hasTimings(r, surah) || Boolean(r.everyAyah));

/**
 * Whether the player can go straight to an Ayah of this Surah (play from here, previous/next Ayah,
 * repeat this Ayah): timings in a file that seeks exactly, or per-Ayah files.
 */
export const canFindAyah = (r: Recitation, surah: number) =>
  coversSurah(r, surah) && (hasTimings(r, surah) ? !r.vbr : Boolean(r.everyAyah));

/** The next (or previous) Surah this recording covers, or null. */
export function adjacentSurah(r: Recitation, surah: number, step: 1 | -1): number | null {
  for (let n = surah + step; n >= 1 && n <= 114; n += step) if (coversSurah(r, n)) return n;
  return null;
}

const pad = (n: number, width: number) => String(n).padStart(width, '0');

export const surahFileUrl = (r: Recitation, surah: number) => `${r.audio}${pad(surah, 3)}.mp3`;

/** An EveryAyah file: Ayah 0 is the folder's own Bismillah. */
export const everyAyahUrl = (folder: string, surah: number, ayah: number) =>
  ayah === 0
    ? `${EVERYAYAH_BASE}${folder}/bismillah.mp3`
    : `${EVERYAYAH_BASE}${folder}/${pad(surah, 3)}${pad(ayah, 3)}.mp3`;

export const ayahTimingsUrl = (code: string, surah: number) =>
  `${MP3QURAN_API}/recitations/${code}/surahs/${surah}/ayah-timings`;

/** A recitation read back from storage or another untrusted place, or null if malformed. */
export function sanitizeRecitation(value: unknown): Recitation | null {
  if (typeof value !== 'object' || value === null) return null;
  const r = value as Record<string, unknown>;
  const reciter = r.reciter as Record<string, unknown> | undefined;
  if (
    typeof r.code !== 'string' ||
    !CODE.test(r.code) ||
    typeof reciter !== 'object' ||
    reciter === null ||
    typeof reciter.code !== 'string' ||
    typeof reciter.ar !== 'string' ||
    typeof reciter.en !== 'string' ||
    !RECITATION_STYLES.includes(r.style as RecitationStyle) ||
    typeof r.audio !== 'string' ||
    !AUDIO_BASE.test(r.audio) ||
    typeof r.surahs !== 'string' ||
    !RANGES.test(r.surahs) ||
    typeof r.timed !== 'string' ||
    !RANGES.test(r.timed) ||
    (r.everyAyah !== undefined && (typeof r.everyAyah !== 'string' || !FOLDER.test(r.everyAyah))) ||
    (r.vbr !== undefined && typeof r.vbr !== 'boolean')
  ) {
    return null;
  }
  return {
    code: r.code,
    reciter: { code: reciter.code, ar: reciter.ar, en: reciter.en },
    style: r.style as RecitationStyle,
    audio: r.audio,
    surahs: r.surahs,
    timed: r.timed,
    ...(r.everyAyah ? { everyAyah: r.everyAyah as string } : {}),
    ...(r.vbr === true ? { vbr: true as const } : {}),
  };
}
