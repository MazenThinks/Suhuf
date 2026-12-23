'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { LAST_READ_KEY } from '@/lib/last-read-key';

// The Surahs' names and pages load only for a reader who has a place.
const LastReadLink = dynamic(() => import('./last-read-link'), { ssr: false });

/**
 * "Continue from Al-Baqara, Ayah 97" on the home page and in My Library (the owner's twenty-sixth
 * pass), for a visitor who has read here before; for anyone else, nothing, and nothing loaded.
 */
export function ContinueReading() {
  const [read, setRead] = useState(false);
  useEffect(() => {
    try {
      setRead(window.localStorage.getItem(LAST_READ_KEY) !== null);
    } catch {
      // Storage refused: no last place.
    }
  }, []);
  return read && <LastReadLink />;
}
