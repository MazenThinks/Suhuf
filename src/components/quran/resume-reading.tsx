'use client';

import { BookOpen, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { IconButton } from '@/components/ui/button';
import type { Locale } from '@/i18n/routing';
import { type Place, unitOf } from '@/lib/divisions';
import { formatNumber, surahName } from '@/lib/format';
import { keepLastRead, lastRead } from '@/lib/last-read';
import { surahs } from '@/lib/surah-list';
import { usePlayer } from '@/stores/player';
import { useWorkspace } from '@/stores/workspace';

/** How long the reader rests at a place before it is their last one: passing by isn't reading. */
const REST_MS = 2500;

const pageAt = ([surah, ayah]: Place) => unitOf('page', surah, ayah);

/**
 * Where the Mushaf was opened, if it was at a beginning (the Mushaf's, or a Surah's) rather than at
 * a place asked for in the address.
 */
function openedAtStart(): Place | null {
  if (window.location.hash) return null;
  const surah = /\/quran\/(\d{1,3})\/?$/.exec(window.location.pathname)?.[1];
  return surah ? [Number(surah), 1] : /\/quran\/?$/.test(window.location.pathname) ? [1, 1] : null;
}

/** The last place read, where the Mushaf has just been opened at a beginning and it is elsewhere. */
function placeToOffer(shown: number): Place | null {
  const start = openedAtStart();
  const last = lastRead();
  if (!start || !last) return null;
  const page = pageAt(start);
  // Reloaded, or already on their way.
  if (shown !== page) return null;
  // A Surah opened by name: only its own last place.
  if (start[0] !== 1 && last[0] !== start[0]) return null;
  return pageAt(last) === page ? null : last;
}

/**
 * "Stop and resume" (the owner's twenty-sixth pass): keeps the reader's place as they read
 * (lib/last-read, this device only), and when they open the Mushaf at its beginning, or at the
 * beginning of the Surah they were in, offers the way back to it: a small pill over the text, gone
 * once it is used, closed, or passed by. Until then the place it offers is not written over.
 */
export function ResumeReading({
  framed,
}: {
  /** One Ayah or a page at a time: the buttons are along the bottom, so it stands at the top. */
  framed: boolean;
}) {
  const t = useTranslations('Bookmarks');
  const tAyah = useTranslations('AyahMenu');
  const locale = useLocale() as Locale;
  // Undecided until the reader knows its place.
  const [offer, setOffer] = useState<Place | null | undefined>();
  const page = useWorkspace((s) => s.place && pageAt([s.place.surah, s.place.ayah]));
  const openedPage = useRef(page);
  const playing = usePlayer((s) => s.status === 'playing');
  useEffect(() => {
    if (page === null) return;
    if (openedPage.current === null || offer === undefined) {
      openedPage.current = page;
      setOffer(placeToOffer(page));
    }
    // On to another page, or a recitation under way: they are reading here now.
    else if (page !== openedPage.current || playing) setOffer(null);
  }, [page, offer, playing]);

  const waiting = offer !== null;
  useEffect(() => {
    if (waiting) return;
    let pending: Place | null = null;
    let moved = false;
    let timer = 0;
    const keep = () => {
      window.clearTimeout(timer);
      if (pending) keepLastRead(pending);
      pending = null;
    };
    const rest = () => {
      const { place } = useWorkspace.getState();
      if (!place) return;
      pending = [place.surah, place.ayah];
      window.clearTimeout(timer);
      timer = window.setTimeout(keep, REST_MS);
    };
    // Leaving: the place they had got to, but not one they only opened.
    const leave = () => {
      if (moved) keep();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') leave();
    };
    rest();
    const stop = useWorkspace.subscribe((state, before) => {
      if (state.place === before.place) return;
      if (!state.place) return leave();
      moved = true;
      rest();
    });
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      leave();
      window.clearTimeout(timer);
      stop();
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [waiting]);

  if (!offer) return null;
  const [surah, ayah] = offer;
  const meta = surahs[surah - 1];
  const place = tAyah('one', {
    surah: meta ? surahName(meta, locale) : String(surah),
    from: formatNumber(ayah, locale),
  });
  return (
    <section
      aria-label={t('lastRead')}
      data-resume
      className="follows-header pointer-events-none fixed inset-x-0 z-20 flex justify-center px-4"
      style={
        framed
          ? { top: 'calc(var(--header-shown) + 4.25rem)' }
          : { bottom: 'calc(var(--player-height, 0px) + var(--tabbar-height) + 1rem)' }
      }
    >
      <div className="pointer-events-auto flex max-w-full items-center rounded-full border border-rule bg-paper-raised p-1 shadow-float motion-safe:animate-menu-in">
        <button
          type="button"
          className="touch-area inline-flex min-h-9 min-w-0 items-center gap-2 rounded-full px-3 py-1 text-start text-sm font-semibold text-accent transition-colors duration-150 hover:bg-paper-sunken"
          onClick={() => {
            setOffer(null);
            window.location.hash = `ayah-${surah}-${ayah}`;
          }}
        >
          <BookOpen aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0" />
          <span className="min-w-0">{t('continueFrom', { place })}</span>
        </button>
        <IconButton
          size="sm"
          label={t('dismiss')}
          onClick={() => setOffer(null)}
          icon={<X aria-hidden="true" strokeWidth={1.5} className="size-4" />}
        />
      </div>
    </section>
  );
}
