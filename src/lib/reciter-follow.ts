/**
 * How a recording can be followed verse by verse (spec §4.5), for the reciters library's labels.
 * No catalog import here, so client code can use it freely.
 */
import { hasTimings, parseRanges, type Recitation } from '@/lib/reciters';

/**
 * - `exact`: in every Surah it covers (timings in a file that seeks exactly, or per-Ayah files);
 * - `start`: VBR files, followed while a Surah plays on from its start (architecture §6);
 * - `some`: timings for only some of its Surahs;
 * - `none`: no timings and no per-Ayah files.
 */
export type Following = 'exact' | 'start' | 'some' | 'none';

export const FOLLOWING_RANK: Record<Following, number> = { exact: 3, start: 2, some: 1, none: 0 };

export function followingOf(r: Recitation): Following {
  const covered = [...parseRanges(r.surahs)];
  const timed = covered.filter((surah) => hasTimings(r, surah)).length;
  if (r.everyAyah) return 'exact';
  if (timed === 0) return 'none';
  if (r.vbr) return 'start';
  return timed === covered.length ? 'exact' : 'some';
}

/** Surahs a recording covers, and how many of them can be followed. */
export function coverageOf(r: Recitation) {
  const covered = [...parseRanges(r.surahs)];
  return {
    surahs: covered,
    followed: r.everyAyah ? covered.length : covered.filter((s) => hasTimings(r, s)).length,
  };
}
