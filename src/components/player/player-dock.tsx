'use client';

import surahFile from '@content/surahs.json';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { BookmarkButton } from '@/components/library/bookmark-button';
import { useLibraryStatus } from '@/components/library/use-library';
import { canStep, isPartial, itemRange } from '@/lib/audio/scope';
import { formatNumber, surahName } from '@/lib/format';
import type { Recitation } from '@/lib/reciters';
import { currentItem, loadEngine, type QueueItem, usePlayer, withEngine } from '@/stores/player';
import { usePreferences } from '@/stores/preferences';
import { PlayChooser } from './play-chooser';
import { PlayerBar } from './player-bar';
import { PlayerPanel, type SyncStatus } from './player-panel';
import { VolumeControl } from './volume-control';

const PlaylistDialog = dynamic(() => import('@/components/library/playlist-dialog'), {
  ssr: false,
});

type SurahMeta = { number: number; name: string; transliteration: string; ayahCount: number };
const surahs = (surahFile as { surahs: SurahMeta[] }).surahs;

/** How long a recitation plays before the bar recedes into its quiet strip. */
const QUIET_AFTER_MS = 3000;

const SYNC: Record<string, SyncStatus> = {
  timings: 'available',
  'per-ayah': 'per-ayah',
  loading: 'loading',
  none: 'unavailable',
  lost: 'lost',
};

/**
 * The persistent player (spec §4.4): the bar docked at the bottom of every page and the full player
 * in a dialog. Lives in the locale layout, so it never unmounts on navigation; the audio itself
 * lives in the engine module and keeps playing even while a language switch re-mounts this.
 */
export default function PlayerDock() {
  const t = useTranslations('Player');
  const tLibrary = useTranslations('Library');
  const locale = useLocale();
  const libraryStatus = useLibraryStatus();
  const [savingQueue, setSavingQueue] = useState(false);
  const state = usePlayer(
    useShallow((s) => ({
      item: currentItem(s),
      queue: s.queue,
      index: s.index,
      status: s.status,
      error: s.error,
      sync: s.sync,
      current: s.current,
      position: s.position,
      duration: s.duration,
      buffered: s.buffered,
      span: s.span,
      notice: s.notice,
      volume: s.volume,
      muted: s.muted,
      speed: s.speed,
      repeat: s.repeat,
      autoAdvance: s.autoAdvance,
    })),
  );
  const updatePreferences = usePreferences((s) => s.update);
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const barRef = useRef<HTMLElement>(null);

  // Spec §4.5: for a recording that can't be followed, one that can (the catalog loads only then).
  const [alternative, setAlternative] = useState<Recitation | null>(null);
  const unfollowed = state.sync === 'none' || state.sync === 'lost' ? state.item : null;
  useEffect(() => {
    setAlternative(null);
    if (!unfollowed) return;
    let live = true;
    void import('@/lib/reciters-catalog').then((catalog) => {
      if (live)
        setAlternative(catalog.followableAlternative(unfollowed.recitation, unfollowed.surah));
    });
    return () => {
      live = false;
    };
  }, [unfollowed]);

  // The saved session, once per visit.
  useEffect(() => {
    void loadEngine().then((engine) => engine.restore());
  }, []);

  const { item } = state;
  const meta = item ? surahs[item.surah - 1] : undefined;
  const title = meta ? t('surahTitle', { name: surahName(meta, locale) }) : '';
  const reciter = item ? item.recitation.reciter[locale] : '';
  /** What of the Surah an item is: "Juz' 2 · Ayahs 142–202"; empty for a whole Surah. */
  const detailOf = (q: QueueItem) => {
    const { from, to } = itemRange(q);
    return [
      q.part
        ? t(`units.${q.part.unit}`, {
            number: formatNumber(q.part.n, locale),
            // Half Hizb n is the first or second half of Hizb ⌈n/2⌉.
            hizb: formatNumber(Math.ceil(q.part.n / 2), locale),
            half: q.part.n % 2 === 1 ? 'first' : 'second',
          })
        : '',
      isPartial(q)
        ? t('ayahRange', {
            count: to - from + 1,
            from: formatNumber(from, locale),
            to: formatNumber(to, locale),
          })
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
  };
  const detail = item ? detailOf(item) : '';

  // Lock screen and media keys, in the interface language.
  useEffect(() => {
    withEngine((engine) =>
      engine.setLabels(item ? { title, artist: reciter, album: t('album') } : null),
    );
  }, [item, title, reciter, t]);

  // Keep page content clear of the docked bar: its height, for the spacer and fixed elements.
  const shown = Boolean(item);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the bar exists only while an item does.
  useLayoutEffect(() => {
    const bar = barRef.current;
    const html = document.documentElement;
    if (!bar) return;
    // The pill floats a gap above the bottom: the room kept below the page includes it.
    const observer = new ResizeObserver(() =>
      html.style.setProperty('--player-height', `calc(${bar.offsetHeight}px + var(--player-gap))`),
    );
    observer.observe(bar);
    return () => {
      observer.disconnect();
      html.style.removeProperty('--player-height');
    };
  }, [shown]);

  // The calm playing state (PlayerBar): once a recitation has played for a few seconds without a
  // pause, the bar recedes. Loading, a pause, an error or the full player bring it back.
  const [settled, setSettled] = useState(false);
  const steady = state.status === 'playing';
  useEffect(() => {
    if (!steady) return setSettled(false);
    const timer = window.setTimeout(() => setSettled(true), QUIET_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [steady]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  if (!item || !meta) return null;

  const playing = state.status === 'playing' || state.status === 'loading';
  const busy = state.status === 'loading';
  const perAyah = state.sync === 'per-ayah';
  const known = state.current !== null && state.current >= 1;
  const ayahLabel = known
    ? t('ayahProgress', {
        number: formatNumber(state.current ?? 0, locale),
        total: formatNumber(meta.ayahCount, locale),
      })
    : undefined;
  // A range of Ayahs: its place in the file (the seek bar and progress cover only the range).
  const { from, to } = itemRange(item);
  const spanStart = state.span?.start ?? 0;
  const spanEnd = state.span?.end ?? state.duration;
  const position = Math.max(0, state.position - spanStart);
  const duration = state.duration > 0 ? Math.max(0, spanEnd - spanStart) : 0;
  const progress = perAyah
    ? Math.max(0, (state.current ?? from) - from + (state.current === 0 ? 0 : 1)) / (to - from + 1)
    : duration > 0
      ? Math.min(1, position / duration)
      : 0;
  const error =
    state.status === 'error'
      ? state.error === 'network'
        ? t('errorNetwork')
        : state.error === 'range'
          ? t('errorRange')
          : t('errorUnavailable')
      : undefined;
  const subtitle = error ?? (detail ? `${detail} · ${reciter}` : reciter);
  const canNext = canStep(state.queue, state.index, 1);
  const canPrevious = canStep(state.queue, state.index, -1);

  return (
    <>
      {/* Room at the end of the page, so the docked bar never hides the footer. */}
      <div aria-hidden="true" style={{ height: 'var(--player-height, 4rem)' }} />
      <PlayerBar
        ref={barRef}
        docked
        title={title}
        subtitle={subtitle}
        playing={playing}
        busy={busy}
        progress={progress}
        expanded={open}
        canNext={canNext}
        quiet={steady && settled && !open}
        volume={
          <VolumeControl
            volume={state.volume}
            muted={state.muted}
            onVolume={(volume) => withEngine((engine) => engine.setVolume(volume))}
            onMute={(muted) => withEngine((engine) => engine.setMuted(muted))}
            className="flex"
            sliderClassName="w-20"
          />
        }
        onOpen={() => setOpen(true)}
        onToggle={() => withEngine((engine) => engine.toggle())}
        onNext={() => withEngine((engine) => engine.stepSurah(1))}
      />
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the backdrop press mirrors Escape, which the dialog handles natively. */}
      <dialog
        ref={dialogRef}
        aria-label={t('fullRegion')}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          // A press on the backdrop (the dialog element itself) closes it.
          if (event.target === event.currentTarget) setOpen(false);
        }}
        className={[
          'm-0 max-h-[90dvh] w-full max-w-full overflow-y-auto bg-transparent p-0 text-ink backdrop:bg-ink/40',
          // Phones: a sheet from the bottom. Desktop: a panel along the inline end.
          'top-auto bottom-0 md:inset-y-0 md:start-auto md:end-0 md:h-dvh md:max-h-dvh md:w-[28rem] md:max-w-[28rem]',
        ].join(' ')}
      >
        {open && (
          <div className="flex min-h-full items-end md:items-stretch">
            <PlayerPanel
              title={title}
              subtitle={error ?? reciter}
              playing={playing}
              busy={busy}
              position={position}
              duration={duration}
              buffered={state.buffered}
              sync={
                state.sync === 'timings' && item.recitation.vbr
                  ? 'from-start'
                  : (SYNC[state.sync] ?? 'unavailable')
              }
              ayahLabel={ayahLabel}
              detail={detail || undefined}
              ranged={isPartial(item)}
              partOfSelection={Boolean(item.part) || isPartial(item)}
              notice={state.notice === 'cannot-continue' ? t('cannotContinue') : undefined}
              chooser={
                <PlayChooser
                  surah={item.surah}
                  ayah={known && state.current !== null ? state.current : from}
                  recitation={item.recitation}
                  onPlay={(items, then) => withEngine((engine) => engine.playItems(items, then))}
                  onQueue={(items) => withEngine((engine) => engine.enqueueItems(items))}
                />
              }
              speed={state.speed}
              repeat={state.repeat}
              volume={state.volume}
              muted={state.muted}
              autoAdvance={state.autoAdvance}
              error={error}
              queue={state.queue.map((q, i) => {
                const m = surahs[q.surah - 1];
                const what = detailOf(q);
                return {
                  key: `${i}-${q.recitation.code}-${q.surah}-${q.from ?? ''}`,
                  title: m ? t('surahTitle', { name: surahName(m, locale) }) : String(q.surah),
                  subtitle: what
                    ? `${what} · ${q.recitation.reciter[locale]}`
                    : q.recitation.reciter[locale],
                };
              })}
              queueIndex={state.index}
              canPreviousSurah={canPrevious}
              canNextSurah={canNext}
              onClose={() => setOpen(false)}
              onStop={() => {
                setOpen(false);
                withEngine((engine) => engine.stop());
              }}
              onToggle={() => withEngine((engine) => engine.toggle())}
              onSeek={(seconds) => withEngine((engine) => engine.seek(seconds + spanStart))}
              onStepAyah={(step) => withEngine((engine) => engine.stepAyah(step))}
              onStepSurah={(step) => withEngine((engine) => engine.stepSurah(step))}
              onSpeed={(speed) => withEngine((engine) => engine.setSpeed(speed))}
              onRepeat={(mode) => withEngine((engine) => engine.setRepeat(mode))}
              onVolume={(volume) => withEngine((engine) => engine.setVolume(volume))}
              onMute={(muted) => withEngine((engine) => engine.setMuted(muted))}
              onAutoAdvance={(on) => withEngine((engine) => engine.setAutoAdvance(on))}
              onRetry={
                state.error === 'range' ? undefined : () => withEngine((engine) => engine.resume())
              }
              onRestart={() => withEngine((engine) => engine.playFromStart())}
              onSwitchRecording={
                alternative
                  ? () => {
                      updatePreferences({ recitation: alternative.code });
                      withEngine((engine) => engine.switchRecitation(alternative));
                    }
                  : undefined
              }
              onQueuePlay={(index) => withEngine((engine) => engine.playIndex(index))}
              onQueueMove={(index, step) => withEngine((engine) => engine.moveInQueue(index, step))}
              bookmark={
                <BookmarkButton
                  target={{
                    kind: 'recitation',
                    recitation: item.recitation.code,
                    surah: item.surah,
                  }}
                  label={tLibrary('bookmarkRecitation')}
                />
              }
              saveQueueLabel={tLibrary('saveQueue')}
              onSaveQueue={libraryStatus === 'unavailable' ? undefined : () => setSavingQueue(true)}
              onQueueRemove={(index) => withEngine((engine) => engine.removeFromQueue(index))}
            />
          </div>
        )}
      </dialog>
      {savingQueue && state.queue.length > 0 && (
        <PlaylistDialog
          items={state.queue.map(({ recitation, surah, from, to }) => ({
            recitation: recitation.code,
            surah,
            ...(from !== undefined && { from }),
            ...(to !== undefined && { to }),
          }))}
          title={tLibrary('dialogSaveQueue')}
          subject={t('queueHeading', { count: formatNumber(state.queue.length, locale) })}
          onClose={() => setSavingQueue(false)}
        />
      )}
    </>
  );
}
