'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { PLAYER_STORAGE_KEY, usePlayer } from '@/stores/player';

// The player's code loads only once something has been played (or a saved session waits).
const PlayerDock = dynamic(() => import('./player-dock'), { ssr: false });

/** A saved session with something in its queue (lib/audio/session.ts). */
function hasSavedQueue(): boolean {
  try {
    const raw = window.localStorage.getItem(PLAYER_STORAGE_KEY);
    const queue = raw ? (JSON.parse(raw) as { queue?: unknown }).queue : null;
    return Array.isArray(queue) && queue.length > 0;
  } catch {
    return false;
  }
}

/**
 * Mounted once in the locale layout (spec §4.4: the player stays mounted across route changes).
 * Renders nothing until something has played in this visit or a saved session can be resumed.
 */
export function PlayerHost() {
  const playing = usePlayer((s) => s.queue.length > 0);
  const [saved, setSaved] = useState(false);
  useEffect(() => setSaved(hasSavedQueue()), []);
  return playing || saved ? <PlayerDock /> : null;
}
