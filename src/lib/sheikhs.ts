/**
 * Reciters as people (Sheikhs), each with their recordings: the reader chooses the Sheikh first,
 * then which of their recordings (Murattal, Mujawwad, a second Murattal…). Recording styles are
 * never stuck onto a Sheikh's name. Pure functions over catalog entries, so the catalog itself still
 * loads on demand (lib/reciters-catalog.ts) and tests can use them directly.
 */
import {
  canFindAyah,
  canFollow,
  coversSurah,
  type Recitation,
  type RecitationStyle,
} from '@/lib/reciters';

export type Sheikh = {
  /** mp3quran's reciter code, e.g. "mishary-alafasy". */
  code: string;
  ar: string;
  en: string;
  /** In mp3quran's order (r1, r2, …). */
  recordings: Recitation[];
};

const recordingNumber = (r: Recitation) => Number(r.code.slice(r.code.lastIndexOf('/r') + 2));

/** Recordings grouped by Sheikh; with `surah`, only recordings of that Surah (and their Sheikhs). */
export function sheikhsOf(recitations: readonly Recitation[], surah?: number): Sheikh[] {
  const byCode = new Map<string, Sheikh>();
  for (const r of recitations) {
    if (surah !== undefined && !coversSurah(r, surah)) continue;
    let sheikh = byCode.get(r.reciter.code);
    if (!sheikh) {
      sheikh = { code: r.reciter.code, ar: r.reciter.ar, en: r.reciter.en, recordings: [] };
      byCode.set(sheikh.code, sheikh);
    }
    sheikh.recordings.push(r);
  }
  for (const sheikh of byCode.values()) {
    sheikh.recordings.sort((a, b) => recordingNumber(a) - recordingNumber(b));
  }
  return [...byCode.values()];
}

/** How a recording of a Surah can be followed: every Ayah, only from the file's start, or not. */
export type SurahFollowing = 'exact' | 'start' | 'none';

export function followingIn(r: Recitation, surah: number): SurahFollowing {
  if (!canFollow(r, surah)) return 'none';
  return canFindAyah(r, surah) ? 'exact' : 'start';
}

const RANK: Record<SurahFollowing, number> = { exact: 0, start: 1, none: 2 };

/**
 * The recording a Sheikh is heard in when chosen for a Surah: one in the style listened to before,
 * if they have it; among those, the one best followed (verse by verse, then from the start);
 * then mp3quran's order.
 */
export function preferredRecording(
  sheikh: Sheikh,
  surah: number,
  style?: RecitationStyle,
): Recitation | null {
  const usable = sheikh.recordings.filter((r) => coversSurah(r, surah));
  const styleRank = (r: Recitation) => (style && r.style === style ? 0 : 1);
  return (
    [...usable].sort(
      (a, b) =>
        styleRank(a) - styleRank(b) ||
        RANK[followingIn(a, surah)] - RANK[followingIn(b, surah)] ||
        recordingNumber(a) - recordingNumber(b),
    )[0] ?? null
  );
}

/**
 * What tells a Sheikh's recordings apart: the style, numbered when the Sheikh has two in the same
 * style ("Murattal (1)", "Murattal (2)"; null number when the style is enough).
 */
export function recordingNames(
  recordings: readonly Recitation[],
): Map<string, { style: RecitationStyle; number: number | null }> {
  const names = new Map<string, { style: RecitationStyle; number: number | null }>();
  for (const r of recordings) {
    const twins = recordings.filter((other) => other.style === r.style);
    names.set(r.code, { style: r.style, number: twins.length > 1 ? twins.indexOf(r) + 1 : null });
  }
  return names;
}
