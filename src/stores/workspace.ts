'use client';

import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import type { Recitation } from '@/lib/reciters';
import { currentItem, playerStore, withEngine } from '@/stores/player';
import { usePreferences } from '@/stores/preferences';

/**
 * The Quran workspace (design system §5): the Surahs column, the text, the Reciters column. On wide
 * screens the side columns sit beside the text and each can be collapsed (a saved preference);
 * below that width they open as drawers over the text, one at a time, never saved.
 */
export type Panel = 'surahs' | 'reciters';

/** The ids of the columns (and, with "-drawer", of the drawers). */
export const panelIds = { surahs: 'surahs-panel', reciters: 'reciters-panel' } as const;

/** The workspace's breakpoint (xl, 1440px): side columns from here, drawers below (design system §5). */
export const WIDE_QUERY = '(width >= 90rem)';

const PREFERENCE = { surahs: 'surahsPanel', reciters: 'recitersPanel' } as const;

/** The Surahs panel's lists: the Surahs, or where each Juz', Hizb or page begins. */
export const SURAH_TABS = ['surahs', 'juz', 'hizb', 'page'] as const;
export type SurahTab = (typeof SURAH_TABS)[number];

type WorkspaceState = {
  /** The drawer open on a narrow screen. */
  drawer: Panel | null;
  /** A panel whose search should take focus once it is on screen (it may still be loading). */
  focusRequest: Panel | null;
  /**
   * Where the reader is in the open Surah: the first Ayah in view (in "One Ayah", the Ayah shown).
   * The Surahs panel marks its Juz', Hizb and page; the Reciters panel plays from it.
   */
  place: { surah: number; ayah: number } | null;
  /** The Surahs panel's list (kept while the visit lasts, not saved). */
  surahsTab: SurahTab;
};

export const useWorkspace = create<WorkspaceState>(() => ({
  drawer: null,
  focusRequest: null,
  place: null,
  surahsTab: 'surahs',
}));

/** The reader reports its place (null when it closes). */
export function setPlace(surah: number | null, ayah = 1) {
  const place = useWorkspace.getState().place;
  if (surah === null) {
    if (place) useWorkspace.setState({ place: null });
  } else if (place?.surah !== surah || place.ayah !== ayah) {
    useWorkspace.setState({ place: { surah, ayah } });
  }
}

const isWide = () => window.matchMedia(WIDE_QUERY).matches;

function subscribeWide(onChange: () => void) {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** True on wide screens. False on the server and during hydration, then the real value. */
export function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, isWide, () => false);
}

/** Whether a side column is shown on wide screens (the saved preference). */
export function usePanelShown(panel: Panel): boolean {
  return usePreferences((s) => s[PREFERENCE[panel]]);
}

/**
 * Shows a panel: its column, then (with `focus`) its search field; or, on a narrow screen, its
 * drawer, which takes focus itself (its search is not focused there, so no keyboard covers it).
 */
export function showPanel(panel: Panel, { focus = false } = {}) {
  if (isWide()) {
    usePreferences.getState().update({ [PREFERENCE[panel]]: true });
    if (focus) useWorkspace.setState({ focusRequest: panel });
  } else useWorkspace.setState({ drawer: panel });
}

/** The toolbar's toggle: collapses or shows the column, or opens and closes the drawer. */
export function togglePanel(panel: Panel) {
  if (isWide()) {
    const shown = usePreferences.getState()[PREFERENCE[panel]];
    usePreferences.getState().update({ [PREFERENCE[panel]]: !shown });
  } else {
    useWorkspace.setState((s) => ({ drawer: s.drawer === panel ? null : panel }));
  }
}

export function hidePanel(panel: Panel) {
  usePreferences.getState().update({ [PREFERENCE[panel]]: false });
}

export function closeDrawer() {
  useWorkspace.setState({ drawer: null });
}

/** Reading without distraction: both side columns collapsed. Pressed again, both come back. */
export function setFocusReading(on: boolean) {
  usePreferences.getState().update({ surahsPanel: !on, recitersPanel: !on });
}

/**
 * Makes `next` the recording the reader listens to (saved on this device). If this Surah is in the
 * player, it switches there too, keeping the place when it can (engine.switchRecitation).
 */
export function chooseRecitation(next: Recitation, surah: number | null) {
  usePreferences.getState().update({ recitation: next.code });
  const item = currentItem(playerStore.getState());
  if (surah !== null && item?.surah === surah && item.recitation.code !== next.code) {
    withEngine((engine) => engine.switchRecitation(next));
  }
}
