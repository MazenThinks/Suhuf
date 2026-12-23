'use client';

import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { coversSurah, type Recitation } from '@/lib/reciters';
import { currentItem, playerStore, withEngine } from '@/stores/player';
import { usePreferences } from '@/stores/preferences';

/**
 * The Quran workspace (design system §5): the Surahs column beside the text. On wide screens it
 * sits at the text's start and can be collapsed (a saved preference); below that width it opens as
 * a drawer over the text, never saved. (The Reciters column it had until the owner's ninth pass is
 * now the reciter picker in the player bar.)
 */
export type Panel = 'surahs';

/** The ids of the column (and, with "-drawer", of the drawer). */
export const panelIds = { surahs: 'surahs-panel' } as const;

/**
 * The workspace's breakpoint (xl, 1440px): from here the Surahs panel, kept open, stands in its own
 * column beside the text (a saved preference), and the text keeps the middle of the window.
 */
export const WIDE_QUERY = '(width >= 90rem)';

/**
 * From 900px (md) the reader's margins have room for what floats along the window's edges (the
 * owner's thirteenth pass, design system §5): the Surahs at the start edge, the player's controls at
 * the end. Below it, the Surahs are a button in the reader's toolbar that opens a drawer, and the
 * player floats along the bottom.
 */
export const EDGE_QUERY = '(width >= 56.25rem)';

/**
 * From 1280px the Mushaf flow can open as a printed Mushaf does, two facing pages side by side (the
 * owner's fifteenth pass; a switch in the reader's toolbar, saved). Below it, one page at a time.
 */
export const SPREAD_QUERY = '(width >= 80rem)';

const PREFERENCE = { surahs: 'surahsPanel' } as const;

/** The Surahs panel's lists: the Surahs, where each Juz', Hizb or page begins, or the reader's places. */
export const SURAH_TABS = ['surahs', 'juz', 'hizb', 'page', 'bookmarks'] as const;
export type SurahTab = (typeof SURAH_TABS)[number];

type WorkspaceState = {
  /** The drawer open on a narrow screen. */
  drawer: Panel | null;
  /** A panel whose search should take focus once it is on screen (it may still be loading). */
  focusRequest: Panel | null;
  /**
   * Where the reader is in the open Surah: the first Ayah in view (in "One Ayah", the Ayah shown).
   * The Surahs panel marks its Juz', Hizb and page; the player's range starts there.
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

const isEdge = () => window.matchMedia(EDGE_QUERY).matches;

function subscribeEdge(onChange: () => void) {
  const query = window.matchMedia(EDGE_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/**
 * True where the Surahs and the player float along the window's edges (EDGE_QUERY). False on the
 * server and during hydration, then the real value.
 */
export function useEdge(): boolean {
  return useSyncExternalStore(subscribeEdge, isEdge, () => false);
}

const isSpreadRoom = () => window.matchMedia(SPREAD_QUERY).matches;

function subscribeSpreadRoom(onChange: () => void) {
  const query = window.matchMedia(SPREAD_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/**
 * True while the Mushaf flow shows two facing pages: the reader chose the spread, reads in the flow,
 * and the window has room for it (SPREAD_QUERY; globals.css lays it out). Then the Surahs float at
 * the window's edge at every width, never in a column, which the spread needs. False on the server
 * and during hydration, then the real value.
 */
export function useSpread(): boolean {
  const room = useSyncExternalStore(subscribeSpreadRoom, isSpreadRoom, () => false);
  const chosen = usePreferences((s) => s.hydrated && s.mushafSpread && s.ayahDisplay === 'flow');
  return room && chosen;
}

/**
 * From these widths the mini-player's card (14rem, components/player/mini-player.tsx) stands at the
 * window's end edge clear of the page: beside the reading column, One Ayah, the two facing pages,
 * or another page's wider column.
 */
const CARD_QUERIES = {
  column: '(width >= 75rem)',
  focus: '(width >= 90rem)',
  page: '(width >= 101rem)',
  spread: '(width >= 113rem)',
} as const;

/** Whether the mini-player has the room for its card along the end edge (else a narrow stack). */
export function useCardRoom(): boolean {
  const reading = useWorkspace((s) => s.place !== null);
  const focus = usePreferences((s) => s.ayahDisplay === 'focus');
  const spread = useSpread();
  const query = CARD_QUERIES[!reading ? 'page' : spread ? 'spread' : focus ? 'focus' : 'column'];
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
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

/**
 * Makes `next` the recording the reader listens to (saved on this device). If this Surah is in the
 * player, it switches there too, keeping the place when it can (engine.switchRecitation).
 */
export function chooseRecitation(next: Recitation, surah: number | null) {
  usePreferences.getState().update({ recitation: next.code });
  const item = currentItem(playerStore.getState());
  // Playing this Surah: it switches, if the recording has it (else what plays carries on).
  if (
    surah !== null &&
    item?.surah === surah &&
    item.recitation.code !== next.code &&
    coversSurah(next, surah)
  ) {
    withEngine((engine) => engine.switchRecitation(next));
  }
}
