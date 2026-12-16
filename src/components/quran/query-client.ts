import { QueryClient } from '@tanstack/react-query';

/**
 * Translations and Tafsir fetched in this visit, kept while the tab is open (moving through the
 * Mushaf reuses them). Across visits the browser's HTTP cache serves them (Al-Quran Cloud sends
 * max-age=86400); an IndexedDB copy for offline reading comes with Phase 10. Imported only by the
 * modules that load on demand (the translations, the Tafsir), so the reader's first load carries
 * no TanStack Query (architecture §9).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: 60 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});
