'use client';

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Arrival, DawahUpdates, Live } from './model';
import { arrive, useArrivals } from './seen';

/*
 * The live videos (docs/LIVE_UPDATES_PLAN.md): the home page and the Dawah pages ask Suhuf's Worker
 * what came since the site was built. Without an answer they are the pages as they were built.
 */

/** `off`: the site names no Worker, or nothing has been asked yet. */
type State = 'off' | 'asking' | 'here' | 'failed';
let state: State = 'off';
let about: Live | null = null;
let busy = false;
let asked = 0;
const listeners = new Set<() => void>();

function become(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

/** A page left open asks again when it is returned to, this long after the last time. */
const REST = 10 * 60_000;
const PATIENCE = 8000;

export async function askLive() {
  if (!about || busy) return;
  busy = true;
  asked = Date.now();
  if (state !== 'here') become('asking');
  try {
    const response = await fetch(`${about.url}/latest.json?since=${about.since}`, {
      signal: AbortSignal.timeout(PATIENCE),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { videos } = (await response.json()) as DawahUpdates;
    // What the library has, and what the owner hides in it.
    const known = new Set(about.skip);
    arrive(videos.filter((video) => !known.has(video.id)));
    become('here');
  } catch {
    // Away, slow or offline: what the site has is shown, as ever.
    if (state !== 'here') become('failed');
  } finally {
    busy = false;
  }
}

/** Asks when one of its pages opens; draws nothing. In the Dawah section's layout and at home. */
export function LiveVideos({ live }: { live: Live | null }) {
  // Before anything is painted, so that a page waiting for its video never says there is none.
  useLayoutEffect(() => {
    if (!live) return;
    about = live;
    const look = () => {
      if (document.visibilityState !== 'visible') return;
      if (state !== 'here' || Date.now() - asked > REST) askLive();
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [live]);
  return null;
}

/** How the asking stands, for a page that can't do without the answer. */
export const useLive = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => 'off' as State,
  );

/** By then someone may have begun to read. */
const SETTLED = 3000;

/**
 * What came, as a page shows it. What is here when the page opens, or comes in its first moments
 * while nobody has touched it, joins at once; what comes later waits to be `take`n, so that nothing
 * moves under the reader.
 */
export function useNewArrivals() {
  const arrivals = useArrivals();
  const [taken, setTaken] = useState<readonly Arrival[]>(arrivals);
  const settled = useRef(false);
  useEffect(() => {
    const settle = () => {
      settled.current = true;
    };
    const timer = setTimeout(settle, SETTLED);
    const signs = ['pointerdown', 'keydown', 'scroll'] as const;
    for (const sign of signs) window.addEventListener(sign, settle, { once: true, passive: true });
    return () => {
      clearTimeout(timer);
      for (const sign of signs) window.removeEventListener(sign, settle);
    };
  }, []);
  useLayoutEffect(() => {
    if (!settled.current) setTaken(arrivals);
  }, [arrivals]);
  return { arrivals, taken, take: () => setTaken(arrivals) };
}
