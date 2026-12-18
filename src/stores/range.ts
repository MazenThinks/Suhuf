'use client';

import { create } from 'zustand';
import type { WhenEnded } from '@/lib/audio/engine';
import type { RangeEnd } from '@/lib/audio/scope';
import type { QueueItem } from '@/stores/player';

/**
 * The range the listener set in the player (spec §4.4: "From … to …", then what happens after it),
 * kept while the visit lasts and not saved. `set` is null until they set one: the range is then the
 * reader's own place to the end of its Surah, and follows the reader as they read. `ending` is null
 * until they choose one: a range they set then plays once; the reader's place plays on as the
 * player is set (components/player/use-range-plan.ts). `played` is the queue the range last played:
 * while the player's queue is still that one, what happens after the range is the player's own.
 */
type RangeState = {
  set: { from: RangeEnd; to: RangeEnd } | null;
  ending: WhenEnded | null;
  played: readonly QueueItem[] | null;
};

export const useRange = create<RangeState>(() => ({ set: null, ending: null, played: null }));

export function setRange(from: RangeEnd, to: RangeEnd) {
  useRange.setState({ set: { from, to } });
}

/** Back to the reader's place. */
export function clearRange() {
  useRange.setState({ set: null });
}

export function setRangeEnding(ending: WhenEnded) {
  useRange.setState({ ending });
}

export function setRangePlayed(played: readonly QueueItem[]) {
  useRange.setState({ played });
}
