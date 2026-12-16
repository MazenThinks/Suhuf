/**
 * Ayah synchronization from exact data only (spec §4.5, architecture §6): mp3quran v4's published
 * Ayah timings, or per-Ayah files where the file *is* the Ayah. Nothing here estimates a time.
 */

/** One published timing: the Ayah (0: the Bismillah, -1: the isti'adha) and its span in ms. */
export type AyahTiming = { ayah: number; start: number; end: number };

export class TimingsError extends Error {}

/** mp3quran documents up to 50 ms of decoder variance between players. */
export const DECODER_TOLERANCE_MS = 50;

/**
 * Checks an `/ayah-timings` response against Tanzil's Ayah count and returns the entries sorted by
 * start. Throws TimingsError unless the timings are complete and number the Ayahs exactly as the
 * text does: every Ayah 1..ayahCount once, plus at most one Bismillah (0) and isti'adha (-1).
 *
 * mp3quran sometimes publishes one Ayah in pieces that follow each other (the reciter pauses inside
 * it: Alafasy, As-Saffat 151, in two pieces 0.3 s apart). Those pieces are joined into one span,
 * from the first piece's published start to the last one's published end: nothing is estimated. An
 * Ayah that comes back after another one (a repetition) is still refused.
 */
export function validateTimings(body: unknown, surah: number, ayahCount: number): AyahTiming[] {
  const data = (body as { data?: { surah?: unknown; complete?: unknown; ayahs?: unknown } })?.data;
  if (!data || data.surah !== surah) throw new TimingsError(`timings ${surah}: wrong Surah`);
  if (data.complete !== true) throw new TimingsError(`timings ${surah}: incomplete`);
  if (!Array.isArray(data.ayahs)) throw new TimingsError(`timings ${surah}: no entries`);
  const pieces: AyahTiming[] = [];
  for (const entry of data.ayahs as unknown[]) {
    if (!Array.isArray(entry) || entry.length < 3)
      throw new TimingsError(`timings ${surah}: entry`);
    const [ayah, start, end] = entry as unknown[];
    if (
      !Number.isInteger(ayah) ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      (ayah as number) < -1 ||
      (ayah as number) > ayahCount ||
      (start as number) < 0 ||
      (end as number) < (start as number)
    ) {
      throw new TimingsError(`timings ${surah}: bad entry ${JSON.stringify(entry)}`);
    }
    pieces.push({ ayah: ayah as number, start: start as number, end: end as number });
  }
  pieces.sort((a, b) => a.start - b.start);
  const seen = new Set<number>();
  const timings: AyahTiming[] = [];
  for (const piece of pieces) {
    const last = timings.at(-1);
    if (last && last.ayah === piece.ayah) {
      // The next piece of the same Ayah.
      last.end = Math.max(last.end, piece.end);
      continue;
    }
    if (seen.has(piece.ayah)) {
      throw new TimingsError(`timings ${surah}: Ayah ${piece.ayah} comes back`);
    }
    seen.add(piece.ayah);
    timings.push({ ...piece });
  }
  for (let n = 1; n <= ayahCount; n++) {
    if (!seen.has(n)) throw new TimingsError(`timings ${surah}: Ayah ${n} missing`);
  }
  // The Ayahs must come in order: a recording read in another order can't be followed.
  const numbered = timings.filter((t) => t.ayah >= 1).map((t) => t.ayah);
  if (numbered.some((ayah, i) => ayah !== i + 1)) throw new TimingsError(`timings ${surah}: order`);
  return timings;
}

/**
 * The Ayah being recited at `ms`: the last entry that has started (a pause after an Ayah belongs to
 * it). null before the first entry and during the isti'adha; the Bismillah (0) only for a Surah
 * that shows it as a heading (all but 1, where it is Ayah 1, and 9).
 */
export function ayahAt(timings: readonly AyahTiming[], ms: number, hasHeading: boolean) {
  let low = 0;
  let high = timings.length - 1;
  let found = -1;
  const at = ms + DECODER_TOLERANCE_MS;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if ((timings[mid] as AyahTiming).start <= at) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  if (found < 0) return null;
  const { ayah } = timings[found] as AyahTiming;
  if (ayah === -1) return null;
  if (ayah === 0) return hasHeading ? 0 : null;
  return ayah;
}

export const timingOf = (timings: readonly AyahTiming[], ayah: number) =>
  timings.find((t) => t.ayah === ayah) ?? null;

/** Surahs 1 and 9 have no Bismillah heading; every other Surah does (CLAUDE.md, Bismillah). */
export const hasBismillahHeading = (surah: number) => surah !== 1 && surah !== 9;

/**
 * The files of a Surah in per-Ayah mode: the reciter's Bismillah first (EveryAyah's Ayah-1 files
 * leave it out), except in Surah 1, where Ayah 1 is the Bismillah, and Surah 9, which has none.
 */
export function perAyahSequence(surah: number, ayahCount: number): number[] {
  const ayahs = Array.from({ length: ayahCount }, (_, i) => i + 1);
  return hasBismillahHeading(surah) ? [0, ...ayahs] : ayahs;
}

/** Moves one item of a list by `step` places, within bounds; returns a new list. */
export function moveItem<T>(items: readonly T[], index: number, step: number): T[] {
  const target = index + step;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item as T);
  return next;
}
