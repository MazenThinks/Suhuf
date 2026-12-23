'use client';

import surahFile from '@content/surahs.json';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { BookmarkButton } from '@/components/library/bookmark-button';
import { useLibraryStatus } from '@/components/library/use-library';
import { ReciterPicker } from '@/components/reciters/reciter-picker';
import { canStep, isPartial, itemRange } from '@/lib/audio/scope';
import { formatNumber, surahName } from '@/lib/format';
import { reciterPhoto } from '@/lib/reciter-photos';
import { useCatalog } from '@/lib/use-catalog';
import {
  currentItem,
  loadEngine,
  playerStore,
  type QueueItem,
  usePlayer,
  withEngine,
} from '@/stores/player';
import { usePreferences } from '@/stores/preferences';
import { useRange } from '@/stores/range';
import { useCardRoom, useEdge, useWorkspace } from '@/stores/workspace';
import type { MiniForm } from './mini-player';
import { PlayerBar } from './player-bar';
import { PlayerControls, type SyncStatus } from './player-controls';
import { RangeEditor } from './range-editor';
import { AyahSlider, SeekSlider } from './seek-slider';
import { rangeItems, useRangeActions, useRangePlan } from './use-range-plan';
import { VolumeControl } from './volume-control';

const PlaylistDialog = dynamic(() => import('@/components/library/playlist-dialog'), {
  ssr: false,
});

type SurahMeta = { number: number; name: string; transliteration: string; ayahCount: number };
const surahs = (surahFile as { surahs: SurahMeta[] }).surahs;

/** How long a recitation plays before the bar recedes into its quiet strip. */
const QUIET_AFTER_MS = 3000;

/** How long the range rests unedited before what plays follows it (a stepper is pressed in runs). */
const APPLY_RANGE_AFTER_MS = 700;

/** The same Ayahs of the same Surahs, in the same recordings. */
const sameItems = (a: readonly QueueItem[], b: readonly QueueItem[]) =>
  a.length === b.length &&
  a.every((item, i) => {
    const other = b[i];
    return (
      other !== undefined &&
      item.surah === other.surah &&
      item.recitation.code === other.recitation.code &&
      itemRange(item).from === itemRange(other).from &&
      itemRange(item).to === itemRange(other).to
    );
  });

const SYNC: Record<string, SyncStatus> = {
  timings: 'available',
  'per-ayah': 'per-ayah',
  loading: 'loading',
  none: 'unavailable',
  lost: 'lost',
};

/**
 * The persistent player (spec §4.4): the floating bar docked at the bottom of every page, which
 * expands in place to show every control (PlayerBar, PlayerControls), who recites (ReciterPicker)
 * and the range (RangeEditor). On a reading page it is there before anything plays, idle, so the
 * reciter and the range are too. Lives in the
 * locale layout, so it never unmounts on navigation; the audio itself lives in the engine module
 * and keeps playing even while a language switch re-mounts this.
 */
export default function PlayerDock() {
  const t = useTranslations('Player');
  const tRange = useTranslations('Range');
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
      volume: s.volume,
      muted: s.muted,
      speed: s.speed,
    })),
  );
  const updatePreferences = usePreferences((s) => s.update);
  const edge = useEdge();
  const cardRoom = useCardRoom();
  const form: MiniForm = !edge ? 'pill' : cardRoom ? 'card' : 'stack';
  const barRef = useRef<HTMLElement>(null);

  // The catalog, once there is something to play: a recitation, or a reading page (its range).
  const placeSurah = useWorkspace((s) => s.place?.surah ?? null);
  const reading = placeSurah !== null;
  const catalog = useCatalog(Boolean(state.item) || reading);
  const plan = useRangePlan(catalog);
  const range = useRangeActions(plan);
  // Played before the catalog arrived: it plays once it has.
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (pending && plan.chosen) {
      setPending(false);
      range.play();
    }
  });
  const playRange = () => {
    if (!range.play()) setPending(true);
  };
  // The owner's tenth pass: no "Play range". A range edited while something is loaded applies to it
  // once the edits rest: the Ayah being recited carries on where the new range still holds it, else
  // the range starts from its beginning, playing or paused as before.
  const latest = useRef({ plan, range });
  latest.current = { plan, range };
  useEffect(() => {
    let timer: number | undefined;
    const unsubscribe = useRange.subscribe((next, previous) => {
      if (next.set === previous.set) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const player = playerStore.getState();
        const loaded = currentItem(player);
        // Nothing loaded, the range not whole yet (it says why), or already what is queued.
        if (!loaded || !latest.current.plan.selection) return;
        const items = rangeItems(latest.current.plan);
        if (items && sameItems(items, player.queue)) return;
        latest.current.range.play({
          ...(player.current !== null && { at: [loaded.surah, Math.max(1, player.current)] }),
          autoplay: player.status === 'playing' || player.status === 'loading',
        });
      }, APPLY_RANGE_AFTER_MS);
    });
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, []);
  const rangeEditor = <RangeEditor plan={plan} />;
  // The reciter of what plays, else the listener's: their photo behind the bar, where there is one.
  const photo = reciterPhoto(
    state.item?.recitation.reciter.code ?? plan.using?.reciter.code ?? plan.chosen?.reciter.code,
  );
  // Who recites what plays: the Surah playing, else the one being read.
  const reciterPicker = <ReciterPicker surah={state.item?.surah ?? placeSurah} />;

  // Spec §4.5: for a recording that can't be followed, one that can.
  const unfollowed = state.sync === 'none' || state.sync === 'lost' ? state.item : null;
  const alternative =
    unfollowed && catalog
      ? catalog.followableAlternative(unfollowed.recitation, unfollowed.surah)
      : null;

  // The saved session, once per visit.
  useEffect(() => {
    void loadEngine().then((engine) => engine.restore());
  }, []);

  const { item } = state;
  const meta = item ? surahs[item.surah - 1] : undefined;
  const title = meta ? t('surahTitle', { name: surahName(meta, locale) }) : '';
  const reciter = item ? item.recitation.reciter[locale] : '';
  const ayahsOf = ({ from, to }: { from: number; to: number }) =>
    t('ayahRange', {
      count: to - from + 1,
      from: formatNumber(from, locale),
      to: formatNumber(to, locale),
    });
  /** The division or range an item is a part of: "Juz' 2", "Your range"; empty for a Surah's own. */
  const partOf = ({ part }: QueueItem) =>
    part
      ? t(`units.${part.unit}`, {
          number: formatNumber(part.n, locale),
          // Half Hizb n is the first or second half of Hizb ⌈n/2⌉.
          hizb: formatNumber(Math.ceil(part.n / 2), locale),
          half: part.n % 2 === 1 ? 'first' : 'second',
        })
      : '';
  /** What of the Surah an item is: "Juz' 2 · Ayahs 142–202"; empty for a whole Surah. */
  const detailOf = (q: QueueItem) =>
    [partOf(q), isPartial(q) ? ayahsOf(itemRange(q)) : ''].filter(Boolean).join(' · ');

  // Lock screen and media keys, in the interface language.
  useEffect(() => {
    withEngine((engine) =>
      engine.setLabels(item ? { title, artist: reciter, album: t('album') } : null),
    );
  }, [item, title, reciter, t]);

  // Nothing played yet, on a reading page: the bar waits there, idle, with the range.
  const idle = !item && plan.here !== null;

  // Keep page content clear of the docked bar: its row's height (--player-row), for the spacer and
  // fixed elements, which read --player-height (globals.css: the row's height where the bar docks
  // at the bottom, none where it floats along the end edge). Not its expanded height: expanded, it
  // floats over the page for a moment, and nothing moves.
  const shown = Boolean(item) || idle;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the bar exists only while an item does.
  useLayoutEffect(() => {
    const bar = barRef.current;
    const row = bar?.querySelector<HTMLElement>('[data-player-main]') ?? bar;
    const html = document.documentElement;
    if (!row) return;
    // The pill floats a gap above the bottom: the room kept below the page includes it.
    const observer = new ResizeObserver(() =>
      html.style.setProperty('--player-row', `calc(${row.offsetHeight}px + var(--player-gap))`),
    );
    observer.observe(row);
    return () => {
      observer.disconnect();
      html.style.removeProperty('--player-row');
    };
  }, [shown]);

  // The calm playing state (PlayerBar): once a recitation has played for a few seconds without a
  // pause, the bar recedes. Loading, a pause, an error or expanding the bar bring it back.
  const [settled, setSettled] = useState(false);
  const steady = state.status === 'playing';
  useEffect(() => {
    if (!steady) return setSettled(false);
    const timer = window.setTimeout(() => setSettled(true), QUIET_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [steady]);

  const nameOf = (n: number) => {
    const m = surahs[n - 1];
    return m ? surahName(m, locale) : String(n);
  };
  if (!item || !meta) {
    if (!idle) return null;
    const first = plan.segments[0];
    const last = plan.segments.at(-1);
    const startSurah = first?.surah ?? plan.here?.[0] ?? 1;
    // "Ayahs 3–30", or "Ayah 3 to An-Naba, Ayah 40"; nothing for a whole Surah.
    const what =
      !first || !last
        ? ''
        : first !== last
          ? tRange('onward', {
              from: formatNumber(first.from, locale),
              surah: nameOf(last.surah),
              to: formatNumber(last.to, locale),
            })
          : first.from > 1 || last.to < (surahs[first.surah - 1]?.ayahCount ?? 0)
            ? ayahsOf({ from: first.from, to: last.to })
            : '';
    const by = plan.using ? plan.using.reciter[locale] : '';
    return (
      <>
        <div aria-hidden="true" style={{ height: 'var(--player-height, 4rem)' }} />
        <PlayerBar
          ref={barRef}
          docked
          photo={photo}
          quiet
          title={t('surahTitle', { name: nameOf(startSurah) })}
          subtitle={[by, what].filter(Boolean).join(' · ')}
          playing={pending}
          busy={pending}
          playLabel={
            first && last
              ? tRange('playSpan', {
                  startSurah: nameOf(first.surah),
                  startAyah: formatNumber(first.from, locale),
                  endSurah: nameOf(last.surah),
                  endAyah: formatNumber(last.to, locale),
                })
              : undefined
          }
          onToggle={() => (pending ? setPending(false) : playRange())}
          more={
            <div className="space-y-3">
              {reciterPicker}
              <div className="border-t border-rule pt-3">{rangeEditor}</div>
            </div>
          }
        />
      </>
    );
  }

  const playing = state.status === 'playing' || state.status === 'loading';
  const busy = state.status === 'loading';
  const known = state.current !== null && state.current >= 1;
  const ayahLabel = known
    ? t('ayahProgress', {
        number: formatNumber(state.current ?? 0, locale),
        total: formatNumber(meta.ayahCount, locale),
      })
    : undefined;
  // A range of Ayahs: its place in the file (the seek bar covers only the range).
  const { from, to } = itemRange(item);
  const spanStart = state.span?.start ?? 0;
  const spanEnd = state.span?.end ?? state.duration;
  const position = Math.max(0, state.position - spanStart);
  const duration = state.duration > 0 ? Math.max(0, spanEnd - spanStart) : 0;
  const error =
    state.status === 'error'
      ? state.error === 'network'
        ? t('errorNetwork')
        : state.error === 'range'
          ? t('errorRange')
          : t('errorUnavailable')
      : undefined;
  const seek = (seconds: number) => withEngine((engine) => engine.seek(seconds + spanStart));
  const seekSlider = (
    <SeekSlider position={position} duration={duration} buffered={state.buffered} onSeek={seek} />
  );
  const canNext = canStep(state.queue, state.index, 1);
  const canPrevious = canStep(state.queue, state.index, -1);

  return (
    <>
      {/* Room at the end of the page, so the docked bar never hides the footer. */}
      <div aria-hidden="true" style={{ height: 'var(--player-height, 4rem)' }} />
      <PlayerBar
        ref={barRef}
        docked
        photo={photo}
        title={title}
        subtitle={reciter}
        playing={playing}
        busy={busy}
        canNext={canNext}
        quiet={steady && settled}
        mini={{
          form,
          code: item.recitation.reciter.code,
          reciter,
          surah: surahName(meta, locale),
          // Always said, the whole Surah's too; what it is a part of, where there is the room.
          range: [form === 'card' ? partOf(item) : '', ayahsOf({ from, to })]
            .filter(Boolean)
            .join(' · '),
          error,
          exact: seekSlider,
          // One file per Ayah: the place among them, not the seconds of each.
          seek:
            state.sync === 'per-ayah' && to > from ? (
              <AyahSlider
                from={from}
                to={to}
                current={state.current ?? from}
                total={meta.ayahCount}
                onAyah={(ayah) => withEngine((engine) => void engine.goToAyah(ayah))}
              />
            ) : (
              seekSlider
            ),
        }}
        volume={
          <VolumeControl
            volume={state.volume}
            muted={state.muted}
            onVolume={(volume) => withEngine((engine) => engine.setVolume(volume))}
            onMute={(muted) => withEngine((engine) => engine.setMuted(muted))}
            className={form === 'stack' ? 'flex flex-col' : 'flex'}
            sliderClassName={
              form === 'stack' ? 'w-13' : form === 'card' ? 'w-18' : 'w-18 max-sm:hidden'
            }
          />
        }
        onToggle={() => withEngine((engine) => engine.toggle())}
        onNext={() => withEngine((engine) => engine.stepSurah(1))}
        more={
          <PlayerControls
            around={form === 'card'}
            position={position}
            duration={duration}
            buffered={state.buffered}
            sync={
              state.sync === 'timings' && item.recitation.vbr
                ? 'from-start'
                : (SYNC[state.sync] ?? 'unavailable')
            }
            ayahLabel={ayahLabel}
            ranged={isPartial(item)}
            reciter={reciterPicker}
            range={rangeEditor}
            speed={state.speed}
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
            onStop={() => withEngine((engine) => engine.stop())}
            onSeek={seek}
            onStepAyah={(step) => withEngine((engine) => engine.stepAyah(step))}
            onStepSurah={(step) => withEngine((engine) => engine.stepSurah(step))}
            onSpeed={(speed) => withEngine((engine) => engine.setSpeed(speed))}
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
        }
      />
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
