'use client';

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { Bookmark, Highlight, HistoryEntry, Playlist } from '@/lib/library/model';

/**
 * My Library as the interface sees it (spec §4.6, architecture §7): a mirror of the IndexedDB
 * database, which stays the source of truth. The database code (Dexie) loads on demand, the first
 * time a page needs the library (lib/library/actions.ts), so it never weighs on a first load.
 *
 * `unavailable`: this browser won't open IndexedDB (some private modes). The interface then says
 * that nothing can be saved here instead of offering buttons that would do nothing.
 */
export type LibraryState = {
  status: 'idle' | 'loading' | 'ready' | 'unavailable';
  /** By bookmark key (model.ts). */
  bookmarks: Record<string, Bookmark>;
  /** By place, "2:255" (model.ts, highlightKey). */
  highlights: Record<string, Highlight>;
  /** Most recently changed first. */
  playlists: Playlist[];
  /** Most recent first, at most HISTORY_MAX. */
  history: HistoryEntry[];
};

export const libraryStore = createStore<LibraryState>()(() => ({
  status: 'idle',
  bookmarks: {},
  highlights: {},
  playlists: [],
  history: [],
}));

export function useLibrary<T>(selector: (state: LibraryState) => T): T {
  return useStore(libraryStore, selector);
}

type Actions = typeof import('@/lib/library/actions');
let actions: Promise<Actions> | null = null;
let loaded: Actions | null = null;

/** Loads the library code and reads the database (once). */
export function loadLibrary(): Promise<Actions> {
  actions ??= import('@/lib/library/actions').then(async (module) => {
    await module.open();
    loaded = module;
    return module;
  });
  return actions;
}

/** Runs a library action, loading the library first if it hasn't loaded yet. */
export function withLibrary<T>(run: (library: Actions) => T | Promise<T>): Promise<T> {
  return loaded ? Promise.resolve(run(loaded)) : loadLibrary().then(run);
}
