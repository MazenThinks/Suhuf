'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { applyPreferencesToDocument, preferencesInitScript } from '@/lib/preferences';
import { usePreferences } from '@/stores/preferences';

const subscribeNever = () => () => {};

/**
 * Applies the saved Quran face, size and display mode before the first paint. Only the copy in
 * the server HTML runs (see ThemeScript); after that, PreferencesSync keeps <html> in step.
 */
export function PreferencesScript() {
  const isBrowserRender = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  if (isBrowserRender) return null;
  // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script built from our own constants, no user input.
  return <script dangerouslySetInnerHTML={{ __html: preferencesInitScript }} />;
}

/**
 * Reads the saved preferences once, right after hydration and before the browser paints, then
 * keeps <html> in step with them. It also restores them after a language switch, which re-mounts
 * the root layout and resets the attributes of <html>.
 */
export function PreferencesSync() {
  useLayoutEffect(() => {
    if (!usePreferences.getState().hydrated) void usePreferences.persist.rehydrate();
  }, []);
  const prefs = usePreferences(
    useShallow((s) => ({
      hydrated: s.hydrated,
      ayahDisplay: s.ayahDisplay,
      translation: s.translation,
      quranFont: s.quranFont,
      quranSize: s.quranSize,
      indexView: s.indexView,
      indexGroup: s.indexGroup,
      surahsPanel: s.surahsPanel,
      mushafSpread: s.mushafSpread,
      mushafSlides: s.mushafSlides,
    })),
  );
  useLayoutEffect(() => {
    // Until the saved values are read, leave what the head script applied.
    if (prefs.hydrated) applyPreferencesToDocument(prefs);
  }, [prefs]);
  return null;
}
