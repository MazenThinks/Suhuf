'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { Follows } from './follows';
import type { Arrival, DawahUpdates } from './model';

/**
 * What this visitor has seen of the Dawah section and what they chose there, on this device only
 * (localStorage): nothing is sent anywhere, so nothing can reach them while Suhuf is closed (the
 * feeds and YouTube's own bell do that; spec §4.8).
 */
type Choices = {
  /** The newest arrival when they last opened the section; null before the first time. */
  seen: string | null;
  /** A mark on "Dawah" when something came since. */
  mark: boolean;
  /** The videos' pictures, which come from YouTube, until turned off; null in the page's HTML. */
  pictures: boolean | null;
  /** Shorts among the others: in the section's feed and on the home page. */
  shorts: boolean;
  /** Who they follow: scholars and channels by their ids (follows.ts). */
  follows: Follows;
};

export const DAWAH_KEY = 'suhuf.dawah';
const DEFAULTS: Choices = { seen: null, mark: true, pictures: true, shorts: true, follows: [] };
/** What the page's HTML is made with: whether they want pictures isn't known there yet. */
const IN_HTML: Choices = { ...DEFAULTS, pictures: null };
let choices: Choices | null = null;
const listeners = new Set<() => void>();

function read(): Choices {
  try {
    const stored = JSON.parse(localStorage.getItem(DAWAH_KEY) ?? '{}') as Record<string, unknown>;
    return {
      seen: typeof stored.seen === 'string' ? stored.seen : null,
      mark: stored.mark !== false,
      // Under a name of its own: until 2026-12-23 pictures were off at first, and `pictures: false`
      // was kept with every other choice, whether or not anyone had chosen it.
      pictures: stored.plain !== true,
      shorts: stored.shorts !== false,
      follows: Array.isArray(stored.follows)
        ? stored.follows.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return DEFAULTS;
  }
}

/** As they are now; `useDawahChoices` in a component. */
export const current = () => {
  choices ??= read();
  return choices;
};

export function choose(change: Partial<Choices>) {
  choices = { ...current(), ...change };
  const { pictures, ...rest } = choices;
  try {
    localStorage.setItem(DAWAH_KEY, JSON.stringify({ ...rest, plain: pictures === false }));
  } catch {
    // Not kept; it holds for this visit.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  // Another tab saw it, or chose.
  const changed = (event: StorageEvent) => {
    if (event.key !== DAWAH_KEY) return;
    choices = null;
    listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', changed);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', changed);
  };
}

export const useDawahChoices = () => useSyncExternalStore(subscribe, current, () => IN_HTML);

let before: string | null | undefined;
/**
 * For the hub: what had been seen before this visit, so that what is new stays marked while they
 * look around; opening the hub counts as having seen it all.
 */
export function useSeenBefore(latest: string): string | null {
  const { seen } = useDawahChoices();
  useEffect(() => {
    before ??= current().seen;
    if (latest > (current().seen ?? '')) choose({ seen: latest });
  }, [latest]);
  return before === undefined ? seen : before;
}

/** What came since the page was made, and the newest of its arrivals. */
let arrivals: readonly Arrival[] = [];
let newest = '';
/** Found by `look` below, or by the live videos' Worker (live.ts). */
export function arrive(videos: readonly Arrival[]) {
  const now = new Set(videos.map((video) => video.id));
  arrivals = [...videos, ...arrivals.filter((video) => !now.has(video.id))];
  for (const { added } of videos) if (added > newest) newest = added;
  for (const listener of listeners) listener();
}

let asked = Date.now();
const HOUR = 3_600_000;

/** `known`: the newest arrival when the page was made. */
async function look(known: string) {
  if (document.visibilityState !== 'visible' || Date.now() - asked < HOUR) return;
  if (current().seen === null) return;
  asked = Date.now();
  try {
    const response = await fetch('/data/dawah/updates.json', { cache: 'no-cache' });
    if (!response.ok) return;
    const { latest, videos } = (await response.json()) as DawahUpdates;
    if (latest > known && latest > newest) arrive(videos.filter(({ added }) => added > known));
  } catch {
    // Offline, most likely: the next look is an hour away.
  }
}

const NONE: readonly Arrival[] = [];
/**
 * What came since the page was made: from the live videos, or once a tab left open has looked again
 * (`look`, which the mark in the header sets going on every page).
 */
export const useArrivals = () =>
  useSyncExternalStore(
    subscribe,
    () => arrivals,
    () => NONE,
  );

/** The section shows them now: nothing is left to mark. */
export function sawArrivals() {
  if (newest > (current().seen ?? '')) choose({ seen: newest });
}

/**
 * Whether to mark "Dawah": something came since the visitor last opened it. Never for someone who
 * hasn't opened it yet. A tab left open looks again when it is returned to, at most once an hour.
 */
export function useSomethingNew(latest: string): boolean {
  const known = useSyncExternalStore(
    subscribe,
    () => (newest > latest ? newest : latest),
    () => latest,
  );
  const { seen, mark } = useDawahChoices();
  useEffect(() => {
    const back = () => look(latest);
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [latest]);
  return mark && seen !== null && known > seen;
}
