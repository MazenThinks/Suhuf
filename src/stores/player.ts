'use client';

import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { Unit } from '@/lib/divisions';
import type { Recitation } from '@/lib/reciters';

/**
 * The player's state (architecture §7). The audio element and everything that drives it live in
 * the engine module (lib/audio/engine.ts), outside React, loaded the first time something plays;
 * this store is the small part every page carries, so the player bar can appear on any page.
 */

/**
 * How many times the range plays, and each Ayah in it (spec §4.4, the owner's tenth pass): once to
 * nine times, or until the listener stops it (Infinity).
 */
export const REPEAT_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, Number.POSITIVE_INFINITY] as const;
export const isRepeatCount = (n: unknown): n is number =>
  (REPEAT_COUNTS as readonly unknown[]).includes(n);

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

/**
 * How the Ayah being recited is known: from published timings, from per-Ayah files, not at all
 * (the honest "not available" state), or not yet (timings loading). "lost": timings exist, but the
 * listener moved within a VBR file, where the browser places a seek only approximately, so the
 * place is no longer known exactly until the file plays from its start again.
 */
export type SyncMode = 'loading' | 'timings' | 'per-ayah' | 'none' | 'lost';

/**
 * The division a queued item belongs to: a selection that spans Surahs (a Juz', a page…) is queued
 * as one item per Surah, sharing a key. A range the listener chose ("From … to …") is a part too,
 * `unit: 'range'` with `n: 0`: nothing follows or precedes it.
 */
export type Part = { unit: Unit | 'range'; n: number; key: string };

export type QueueItem = {
  recitation: Recitation;
  surah: number;
  /** Ayahs `from` to `to` of the Surah; both omitted for the whole Surah. */
  from?: number;
  to?: number;
  part?: Part;
};

export type PlayerState = {
  queue: QueueItem[];
  /** The item playing or ready to play; -1 when the queue is empty. */
  index: number;
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
  /** range: the recording can't play the item's Ayahs on their own (no timings, no per-Ayah files). */
  error: 'network' | 'unavailable' | 'range' | null;
  sync: SyncMode;
  /** The Ayah being recited (0: the Bismillah heading), or null between or before Ayahs. */
  current: number | null;
  /** Seconds, in the file playing (per-Ayah mode: the Ayah's file). */
  position: number;
  duration: number;
  /** Seconds buffered ahead of the position. */
  buffered: number;
  /**
   * A range of Ayahs in a whole-Surah file: where it begins and ends, in seconds (end null: the
   * file's end). null: the whole file is the item.
   */
  span: { start: number; end: number | null } | null;
  volume: number;
  muted: boolean;
  speed: number;
  /** How many times the queue (the range) plays before it stops; Infinity: until stopped. */
  repeatRange: number;
  /** How many times each Ayah plays before the next; Infinity: until stopped or stepped past. */
  repeatVerse: number;
  /** Which time through this is: the range's (from 1), and the Ayah being recited's (from 1). */
  round: { range: number; verse: number };
};

export const INITIAL_PLAYER_STATE: PlayerState = {
  queue: [],
  index: -1,
  status: 'idle',
  error: null,
  sync: 'loading',
  current: null,
  position: 0,
  duration: 0,
  buffered: 0,
  span: null,
  volume: 1,
  muted: false,
  speed: 1,
  repeatRange: 1,
  repeatVerse: 1,
  round: { range: 1, verse: 1 },
};

export const playerStore = createStore<PlayerState>()(() => INITIAL_PLAYER_STATE);

export function usePlayer<T>(selector: (state: PlayerState) => T): T {
  return useStore(playerStore, selector);
}

export const currentItem = (state: PlayerState): QueueItem | null =>
  state.queue[state.index] ?? null;

/** localStorage key of the saved session (lib/audio/session.ts). */
export const PLAYER_STORAGE_KEY = 'suhuf.player';

type Engine = typeof import('@/lib/audio/engine');
let engine: Promise<Engine> | null = null;
let loaded: Engine | null = null;

/** Loads the audio engine (once). Pages call it early so a press of Play finds it ready. */
export function loadEngine(): Promise<Engine> {
  engine ??= import('@/lib/audio/engine').then((module) => {
    loaded = module;
    return module;
  });
  return engine;
}

/** The engine if it has loaded, so a click can start playback in the same task (iOS needs it). */
export const loadedEngine = (): Engine | null => loaded;

/**
 * Runs an engine function now if the engine has loaded, inside the click that asked for it (iOS
 * starts audio only there), else as soon as it loads.
 */
export function withEngine(run: (engine: Engine) => void) {
  if (loaded) run(loaded);
  else void loadEngine().then(run);
}
