'use client';

import { Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { embedUrl, type Video } from '@/lib/dawah/model';
import { loadedEngine, playerStore, usePlayer } from '@/stores/player';
import { Picture } from './picture';

const PLAYER = 'https://www.youtube-nocookie.com';
/** YouTube's name for "playing" in what its player says of itself. */
const PLAYING = 1;

const tell = (frame: HTMLIFrameElement | null, message: object) =>
  frame?.contentWindow?.postMessage(JSON.stringify(message), PLAYER);

/**
 * YouTube's own player, put on the page only when Play is pressed: until then nothing is asked of
 * Google. One sound at a time: starting the video pauses a recitation, and starting a recitation
 * pauses the video, by the messages YouTube's player exchanges with the page that holds it. No
 * script of YouTube's runs in Suhuf's page; should those messages ever change, the video still
 * plays, and both can be paused by hand.
 */
export function VideoFrame({ video, title }: { video: Video; title: string }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const [started, setStarted] = useState(false);
  const note = useId();
  const frame = useRef<HTMLIFrameElement>(null);
  const reciting = usePlayer((s) => s.status === 'playing' || s.status === 'loading');

  // YouTube's page has to be there before it can be told anything.
  const loaded = useRef(false);

  // A recitation started: the video gives way.
  useEffect(() => {
    if (reciting && loaded.current)
      tell(frame.current, { event: 'command', func: 'pauseVideo', args: [] });
  }, [reciting]);

  // The video started (or was resumed in its own controls): the recitation gives way.
  useEffect(() => {
    if (!started) return;
    let playing = false;
    const hear = (event: MessageEvent) => {
      if (event.origin !== PLAYER || event.source !== frame.current?.contentWindow) return;
      let state: unknown;
      try {
        const { info } = JSON.parse(String(event.data)) as { info?: unknown };
        state = typeof info === 'object' ? (info as { playerState?: unknown })?.playerState : info;
      } catch {
        return;
      }
      if (typeof state !== 'number') return;
      if (state === PLAYING && !playing) pauseRecitation();
      playing = state === PLAYING;
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [started]);

  const box = cx(
    'relative w-full overflow-hidden rounded-sheet border border-rule bg-paper-sunken',
    // YouTube asks for 200 pixels each way at least.
    video.vertical
      ? 'mx-auto aspect-9/16 max-h-[75dvh] min-h-80 max-w-md'
      : 'aspect-video min-h-50',
  );
  if (started) {
    return (
      <div className={box}>
        <iframe
          ref={frame}
          src={embedUrl(video.id, locale, window.location.origin)}
          title={t('frameTitle', { title })}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          // YouTube refuses to play where it isn't told which site asks.
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => {
            loaded.current = true;
            tell(frame.current, { event: 'listening', id: 1, channel: 'widget' });
          }}
          className="absolute inset-0 size-full"
        />
      </div>
    );
  }
  return (
    <div className={cx(box, 'flex flex-col items-center justify-center gap-4 p-4 text-center')}>
      <button
        type="button"
        aria-label={t('play', { title })}
        aria-describedby={note}
        onClick={() => {
          pauseRecitation();
          setStarted(true);
        }}
        className="group absolute inset-0 rounded-sheet focus-visible:-outline-offset-4"
      >
        <Picture video={video.id} className="size-full" />
        <span className="absolute inset-0 flex items-center justify-center pb-14">
          <span className="flex size-16 items-center justify-center rounded-full bg-accent text-paper shadow-md transition-transform duration-150 group-hover:scale-105 motion-reduce:transition-none">
            <Play
              aria-hidden="true"
              fill="currentColor"
              strokeWidth={1.5}
              className="ml-1 size-7"
            />
          </span>
        </span>
      </button>
      <p
        id={note}
        className="pointer-events-none absolute inset-x-3 bottom-3 mx-auto w-fit rounded-control bg-paper px-3 py-1 text-sm text-ink-muted"
      >
        {t('playNote')}
      </p>
    </div>
  );
}

/** The engine is there only where something has recited; without it there is nothing to pause. */
function pauseRecitation() {
  const { status } = playerStore.getState();
  if (status === 'playing' || status === 'loading') loadedEngine()?.pause();
}
