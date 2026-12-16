'use client';

import { QueryClientProvider, useQueries } from '@tanstack/react-query';
import { useEffect } from 'react';
import { fetchSurahEdition } from '@/lib/alquran';
import { ayahCountOf } from '@/lib/divisions';
import { type Edition, resolveTranslation } from '@/lib/translations';
import { queryClient } from './query-client';

/** One Surah's translation as the reader sees it. */
export type SurahTexts = {
  status: 'loading' | 'error' | 'ready';
  /** Index 0 = Ayah 1. */
  texts?: readonly string[];
  retry: () => void;
};

/** What the source reports: the edition it reads (from the catalog) and each Surah's texts. */
export type TranslationReport = {
  edition: Edition;
  texts: ReadonlyMap<number, SurahTexts>;
};

/**
 * Fetches a translation for the Surahs on the reader's pages (Al-Quran Cloud, per Surah) and
 * reports them. Loaded on demand: only a reader who shows a translation loads TanStack Query and
 * the translations catalog.
 */
export default function TranslationSource({
  saved,
  ...props
}: {
  /** The saved edition id; one no longer offered reads the default. */
  saved: string;
  surahs: readonly number[];
  onChange: (report: TranslationReport) => void;
}) {
  const edition = resolveTranslation(saved);
  if (!edition) return null;
  return (
    <QueryClientProvider client={queryClient}>
      <Source edition={edition} {...props} />
    </QueryClientProvider>
  );
}

function Source({
  edition,
  surahs,
  onChange,
}: {
  edition: Edition;
  surahs: readonly number[];
  onChange: (report: TranslationReport) => void;
}) {
  const results = useQueries({
    queries: surahs.map((surah) => ({
      queryKey: ['edition', edition.id, surah],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchSurahEdition(surah, edition.id, ayahCountOf(surah), signal),
    })),
  });
  // A key that changes when any result does, so the report is sent once per change.
  const key = results
    .map((r) => `${r.status}${r.data ? '+' : ''}${r.isFetching ? '~' : ''}`)
    .join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the results.
  useEffect(() => {
    onChange({
      edition,
      texts: new Map(
        surahs.map((surah, i) => {
          const result = results[i];
          return [
            surah,
            {
              status: result?.data
                ? 'ready'
                : result?.isError && !result.isFetching
                  ? 'error'
                  : 'loading',
              texts: result?.data,
              retry: () => void result?.refetch(),
            },
          ];
        }),
      ),
    });
  }, [key, edition, surahs.join(), onChange]);
  return null;
}
