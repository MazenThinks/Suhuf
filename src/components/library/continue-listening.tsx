'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { loadLibrary, useLibrary } from '@/stores/library';
import { PLAYER_STORAGE_KEY } from '@/stores/player';

// The list, its Surah names and the catalog load only for a listener who has history.
const HomeHistory = dynamic(() => import('./home-history'), { ssr: false });

/**
 * The home page's "Continue listening" (spec §4.6): the latest Surahs listened to, each resumed
 * where it stopped. Nothing is loaded for a visitor who has never played anything here (no saved
 * player session); otherwise My Library opens after the page, and the section appears only if it
 * holds some history.
 */
export function ContinueListening({ title, more }: { title: string; more: string }) {
  const [listened, setListened] = useState(false);
  useEffect(() => {
    try {
      if (!window.localStorage.getItem(PLAYER_STORAGE_KEY)) return;
    } catch {
      return;
    }
    setListened(true);
    void loadLibrary();
  }, []);
  const ready = useLibrary((s) => s.status === 'ready' && s.history.length > 0);
  if (!listened || !ready) return null;
  return (
    <section aria-labelledby="continue-title" className="mt-12 max-w-reading">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-2">
        <h2 id="continue-title" className="text-lg font-semibold">
          {title}
        </h2>
        <Link
          href="/library"
          className="touch-area text-sm text-accent underline underline-offset-4"
        >
          {more}
        </Link>
      </div>
      <HomeHistory />
    </section>
  );
}
