'use client';

import { create } from 'zustand';
import type { RangeEnd } from '@/lib/audio/scope';

/**
 * The range the listener set in the player (spec §4.4: "From … to …"), kept while the visit lasts
 * and not saved. `set` is null until they set one: the range is then the reader's own place to the
 * end of its Surah, and follows the reader as they read (components/player/use-range-plan.ts).
 * 'toEnd' (the Division "End of Quran") follows the reader too, to the end of An-Naas. How many
 * times it plays, and each Ayah in it, are the player's own settings (stores/player.ts).
 */
type RangeState = {
  set: { from: RangeEnd; to: RangeEnd } | 'toEnd' | null;
};

export const useRange = create<RangeState>(() => ({ set: null }));

export function setRange(from: RangeEnd, to: RangeEnd) {
  useRange.setState({ set: { from, to } });
}

/** From where the listener is to the end of the Quran. */
export function setRangeToEnd() {
  useRange.setState({ set: 'toEnd' });
}

/** Back to the reader's place. */
export function clearRange() {
  useRange.setState({ set: null });
}
