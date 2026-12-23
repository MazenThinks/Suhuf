import { wordGroups } from '@/lib/line-breaks';
import { hasTimings, MP3QURAN_API, type Recitation } from '@/lib/reciters';
import type { WordTime } from './words';

/**
 * The word times mp3quran.net publishes for a recording (API v4, `/word-timings`: when each word is
 * heard, in milliseconds of the Surah's file, to about 40 ms). Its positions count the words of its
 * own Hafs text; an Ayah's are used only where they agree with the words of Tanzil's text, as they
 * do in all but one of the 6,236 (15:7, whose "لَّوْ مَا" it counts as one word).
 */

/** Each Ayah's words in the order heard, in seconds of the file; a word said again is there again. */
export type SurahWords = ReadonlyMap<number, readonly WordTime[]>;

/** Reads the service's answer: `[ayah, position, start, end, occurrence]`; what isn't that is left out. */
export function readWords(body: unknown): SurahWords {
  const entries = (body as { data?: { words?: unknown } } | null)?.data?.words;
  if (!Array.isArray(entries)) throw new Error('share: no word times');
  const ayahs = new Map<number, WordTime[]>();
  for (const entry of entries) {
    if (!Array.isArray(entry) || !entry.slice(0, 4).every(Number.isFinite)) continue;
    const [ayah, position, start, end] = entry as [number, number, number, number];
    if (position < 1 || end <= start) continue;
    const words = ayahs.get(ayah) ?? [];
    ayahs.set(ayah, words);
    words.push({ word: position - 1, start: start / 1000, end: end / 1000 });
  }
  return ayahs;
}

/** Whether an Ayah's word times are those of its words: in order of time, from its first to its last. */
export function fits(words: readonly WordTime[] | undefined, text: string): boolean {
  if (!words?.length) return false;
  const last = wordGroups(text).length - 1;
  return (
    Math.max(...words.map(({ word }) => word)) === last &&
    words[0]?.word === 0 &&
    words.every((word, i) => i === 0 || word.start >= (words[i - 1] as WordTime).start)
  );
}

// A video never waits longer than this for them.
const WAIT_MS = 8000;

const kept = new Map<string, Promise<SurahWords | null>>();

/**
 * The published word times of some Ayahs, or null where there are none to be had: the words are then
 * followed by an estimate, so nothing here is ever an error. Asked for once a visit. Only for a
 * recording whose own file is used (audio.ts): the times are that file's.
 */
export function fetchWords(
  r: Recitation,
  surah: number,
  from: number,
  to: number,
): Promise<SurahWords | null> {
  if (!hasTimings(r, surah) || r.vbr) return Promise.resolve(null);
  const url = `${MP3QURAN_API}/recitations/${r.code}/surahs/${surah}/word-timings?ayah=${from === to ? from : `${from}-${to}`}&estimate=false`;
  let words = kept.get(url);
  if (!words) {
    words = fetch(url, { signal: AbortSignal.timeout(WAIT_MS) }).then(async (response) => {
      // 404 is its answer for a recording without them; anything else may be otherwise next time.
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`share: word times, HTTP ${response.status}`);
      return readWords(await response.json());
    });
    words = words.catch(() => {
      kept.delete(url);
      return null;
    });
    kept.set(url, words);
  }
  return words;
}
