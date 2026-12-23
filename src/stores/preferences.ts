'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  DEFAULT_PREFERENCES,
  migratePreferences,
  PREFERENCES_STORAGE_KEY,
  PREFERENCES_VERSION,
  type Preferences,
  sanitizePreferences,
} from '@/lib/preferences';

type PreferencesState = Preferences & {
  /** False until the saved preferences have been read (right after the first render). */
  hydrated: boolean;
  update: (change: Partial<Preferences>) => void;
};

function pick(state: Preferences): Preferences {
  const {
    ayahDisplay,
    translation,
    quranFont,
    quranSize,
    indexView,
    indexGroup,
    recitation,
    surahsPanel,
    showTranslation,
    focusBlur,
    mushafSpread,
    mushafSlides,
    hints,
  } = state;
  return {
    ayahDisplay,
    translation,
    quranFont,
    quranSize,
    indexView,
    indexGroup,
    recitation,
    surahsPanel,
    showTranslation,
    focusBlur,
    mushafSpread,
    mushafSlides,
    hints,
  };
}

/**
 * The reader's preferences (architecture §7), saved in localStorage on this device. Not read on
 * the server or during hydration: the first render always uses the defaults, like the static
 * HTML; PreferencesSync then reads the saved values before the browser paints.
 */
export const usePreferences = create<PreferencesState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_PREFERENCES,
      hydrated: false,
      update: (change) => set(sanitizePreferences({ ...pick(get()), ...change })),
    }),
    {
      name: PREFERENCES_STORAGE_KEY,
      version: PREFERENCES_VERSION,
      // window.localStorage, not the global: during prerender Node 26 has an experimental
      // localStorage of its own that warns when touched. Without a window this throws, and
      // Zustand then keeps the preferences in memory (nothing is saved on the server).
      storage: createJSONStorage(() => window.localStorage),
      skipHydration: true,
      partialize: (state) => pick(state),
      // Whatever is stored, only valid values come back (see sanitizePreferences).
      merge: (stored, current) => ({ ...current, ...sanitizePreferences(stored) }),
      migrate: (stored, version) => migratePreferences(stored, version),
      onRehydrateStorage: () => () => usePreferences.setState({ hydrated: true }),
    },
  ),
);
