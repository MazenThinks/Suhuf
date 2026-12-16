import divisionFile from '@content/quran-divisions.json';
import surahFile from '@content/surahs.json';
import type { DivisionStart } from '@/lib/surah-search';

/**
 * Surah metadata and where each Juz' and Hizb begins, from Tanzil's metadata (content/). Safe in
 * the browser: no Quran text here, which stays in lib/quran.ts (server only). The workspace's
 * Surahs column imports it on demand; pages get it through lib/quran.ts.
 */

export type SurahType = 'Meccan' | 'Medinan';

export type Surah = {
  number: number;
  /** Arabic name, as in Tanzil's metadata. */
  name: string;
  /** Transliteration and English meaning, as in Tanzil's metadata. */
  transliteration: string;
  meaning: string;
  type: SurahType;
  revelationOrder: number;
  ayahCount: number;
  /** First and last Juz' the Surah spans. */
  juz: [number, number];
  /** First and last Hizb the Surah spans. */
  hizb: [number, number];
};

export const surahs = surahFile.surahs as Surah[];

/** Where each of the 30 Juz' begins. */
export const juzStarts: readonly DivisionStart[] = surahFile.juz;

/** Where each of the 60 Hizb begins: every fourth quarter. */
export const hizbStarts: readonly DivisionStart[] = (divisionFile.quarters as number[][])
  .filter((_, i) => i % 4 === 0)
  .map(([surah = 0, ayah = 0], i) => ({ number: i + 1, surah, ayah }));
