'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect } from 'react';
import { say } from '@/components/ui/toast';
import { formatNumber } from '@/lib/format';
import { type BookmarkTarget, PLAYLIST_ITEMS_MAX } from '@/lib/library/model';
import { type LibraryState, loadLibrary, useLibrary, withLibrary } from '@/stores/library';

/** Opens My Library after the page has loaded (its code loads on demand) and returns its status. */
export function useLibraryStatus(): LibraryState['status'] {
  useEffect(() => {
    void loadLibrary();
  }, []);
  return useLibrary((s) => s.status);
}

const isFull = (error: unknown) => error instanceof Error && error.name === 'LibraryFullError';

/**
 * The sentence for a library action that failed: the library is full, this browser won't keep it,
 * or the write failed.
 */
export function useLibraryProblem() {
  const t = useTranslations('Library');
  const locale = useLocale();
  return useCallback(
    (error: unknown, playlist = false) => {
      if (!isFull(error)) return t('failed');
      return playlist
        ? t('playlistFull', { max: formatNumber(PLAYLIST_ITEMS_MAX, locale) })
        : t('full');
    },
    [t, locale],
  );
}

/** Saves or removes a bookmark, then says which (or what went wrong). */
export function useToggleBookmark() {
  const t = useTranslations('Library');
  const problem = useLibraryProblem();
  return useCallback(
    (target: BookmarkTarget) => {
      withLibrary((library) => library.toggleBookmark(target)).then(
        (saved) => say(saved ? t('saved') : t('removed')),
        (error: unknown) => {
          // The library couldn't open: its buttons are gone now (status "unavailable"); say why.
          if (error instanceof Error && error.message === 'library: not open') {
            say(t('unavailable'));
          } else say(problem(error));
        },
      );
    },
    [t, problem],
  );
}
