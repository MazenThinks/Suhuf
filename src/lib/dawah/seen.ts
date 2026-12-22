'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { DawahUpdates } from './model';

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
  /** The videos' pictures, which come from YouTube: only for those who ask. */
  pictures: boolean;
};

const KEY = 'suhuf.dawah';
const DEFAULTS: Choices = { seen: null, mark: true, pictures: false };
let choices: Choices | null = null;
const listeners = new Set<() => void>();

function read(): Choices {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    return {
      seen: typeof stored.seen === 'string' ? stored.seen : null,
      mark: stored.mark !== false,
      pictures: stored.pictures === true,
    };
  } catch {
    return DEFAULTS;
  }
}

const current = () => {
  choices ??= read();
  return choices;
};

export function choose(change: Partial<Choices>) {
  choices = { ...current(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(choices));
  } catch {
    // Not kept; it holds for this visit.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  // Another tab saw it, or chose.
  const changed = (event: StorageEvent) => {
    if (event.key !== KEY) return;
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

export const useDawahChoices = () => useSyncExternalStore(subscribe, current, () => DEFAULTS);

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

/** The newest arrival known: the page's own, or a later one found while the page stays open. */
let newest = '';
let asked = Date.now();
const HOUR = 3_600_000;

async function look() {
  if (document.visibilityState !== 'visible' || Date.now() - asked < HOUR) return;
  if (current().seen === null || !current().mark) return;
  asked = Date.now();
  try {
    const response = await fetch('/data/dawah/updates.json', { cache: 'no-cache' });
    if (!response.ok) return;
    const { latest } = (await response.json()) as DawahUpdates;
    if (latest > newest) newest = latest;
    for (const listener of listeners) listener();
  } catch {
    // Offline, most likely: the next look is an hour away.
  }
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
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  return mark && seen !== null && known > seen;
}
