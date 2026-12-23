'use client';

import type { Locale } from '@/i18n/routing';
import { useDataFile, useDataFiles } from '@/lib/use-data-file';
import {
  type ArabicHadith,
  CHUNK_SIZE,
  cardFileOf,
  type EnglishHadith,
  type HadithCard,
  type HadithCards,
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

/**
 * The cards at these places of the main screen (`rank`), once all their files are here. The page
 * brings the first file with it.
 */
export function useHadithCards(locale: Locale, ranks: readonly number[], first: HadithCards) {
  const files = [...new Set(ranks.map(cardFileOf))].filter((file) => file !== 1);
  const { data, failed, retry } = useDataFiles<HadithCards>(
    files.map((file) => `/data/hadith/card-${locale}-${file}.json`),
  );
  const cards: HadithCard[] | null =
    data &&
    ranks.flatMap((rank) => {
      const file = cardFileOf(rank);
      const from = file === 1 ? first : data[files.indexOf(file)];
      return from?.hadiths[rank % CHUNK_SIZE] ?? [];
    });
  return { cards, failed, retry };
}

export const useArabicChunk = (chunk: number | null) =>
  useDataFile<HadithChunk<ArabicHadith>>(chunk === null ? null : `/data/hadith/ar-${chunk}.json`);

export const useEnglishChunk = (chunk: number | null) =>
  useDataFile<HadithChunk<EnglishHadith>>(chunk === null ? null : `/data/hadith/en-${chunk}.json`);

/**
 * The results a Hadith was opened from, for the reader's previous and next and the way back. Kept
 * for this visit only, in memory: a Hadith opened from a link has none. `ids` is null for the main
 * screen with nothing asked, which lists them all; `at` is the Hadith to go back to.
 */
export type HadithResults = {
  href: string;
  ids: readonly string[] | null;
  shown: number;
  at: string;
};
let results: HadithResults | null = null;
export const rememberResults = (next: HadithResults) => {
  results = next;
};
export const lastResults = () => results;
