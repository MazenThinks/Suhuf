'use client';

import type { Locale } from '@/i18n/routing';
import { useDataFile } from '@/lib/use-data-file';
import {
  type ArabicHadith,
  type EnglishHadith,
  type HadithChunk,
  type HadithList,
  type HadithTexts,
  type PackedHadithList,
  unpackList,
} from './model';

export type { Loaded } from '@/lib/use-data-file';

export const useHadithList = (locale: Locale, needed: boolean) =>
  useDataFile<HadithList, PackedHadithList>(
    needed ? `/data/hadith/list-${locale}.json` : null,
    unpackList,
  );

export const useHadithTexts = (language: Locale, needed: boolean) =>
  useDataFile<HadithTexts>(needed ? `/data/hadith/text-${language}.json` : null);

export const useArabicChunk = (chunk: number | null) =>
  useDataFile<HadithChunk<ArabicHadith>>(chunk === null ? null : `/data/hadith/ar-${chunk}.json`);

export const useEnglishChunk = (chunk: number | null) =>
  useDataFile<HadithChunk<EnglishHadith>>(chunk === null ? null : `/data/hadith/en-${chunk}.json`);

/**
 * The results a Hadith was opened from, for the reader's previous and next and the way back. Kept
 * for this visit only, in memory: a Hadith opened from a link has none.
 */
export type HadithResults = { href: string; ids: readonly string[]; shown: number };
let results: HadithResults | null = null;
export const rememberResults = (next: HadithResults) => {
  results = next;
};
export const lastResults = () => results;
