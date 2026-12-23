'use client';

import {
  ArrowDown,
  ArrowUp,
  Gauge,
  Info,
  ListMusic,
  ListPlus,
  SkipBack,
  StepBack,
  StepForward,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useId, useState } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { cx } from '@/lib/cx';
import { formatDuration, formatNumber } from '@/lib/format';
import { SPEEDS } from '@/stores/player';
import { SeekSlider } from './seek-slider';

/**
 * - available: published timings; per-ayah: one file per Ayah; from-start: timings in a VBR file,
 *   followed while it plays on from its start; lost: such a file after a move within it;
 *   loading: timings on their way; unavailable: no timings and no per-Ayah files.
 */
export type SyncStatus =
  | 'available'
  | 'per-ayah'
  | 'from-start'
  | 'lost'
  | 'loading'
  | 'unavailable';

export type QueueEntry = { key: string; title: string; subtitle: string };

const icon = 'size-5';

/**
 * The player's further controls (design system §5), revealed in the floating bar itself as it grows
 * (PlayerBar; owner, 2026-12-18: no side panel): above its own row, or from 900px beside it, where
 * the wide form has what works the playback around the mini-player (`around`). Top to bottom: why playback
 * stopped or failed (with Try again), the seek bar and times with "Ayah 3 of 30", the controls
 * (previous Surah, previous/next Ayah when the recording can be followed, speed, the queue, the
 * bookmark, stop), the queue under its button, the reciter (ReciterPicker: who recites, and in which
 * recording), the range (RangeEditor: from where to where, and how many times, the range and each
 * Ayah), then, only when the recitation can't be followed verse by verse, that state, said plainly,
 * with what can be done (the owner's tenth pass: "Following verse by verse", "When the queue ends"
 * and the repeat button are gone). Play, pause, next Surah and the volume stay in the bar's own row.
 *
 * Without handlers it is a static specimen (the design review page).
 */
export function PlayerControls({
  around = false,
  position,
  duration,
  buffered = 0,
  sync,
  ayahLabel,
  ranged = false,
  reciter,
  range,
  speed = 1,
  error,
  queue,
  queueIndex = 0,
  canPreviousSurah = true,
  onStop,
  onSeek,
  onStepAyah,
  onStepSurah,
  onSpeed,
  onRetry,
  onSwitchRecording,
  onRestart,
  onQueuePlay,
  onQueueMove,
  onQueueRemove,
  bookmark,
  saveQueueLabel,
  onSaveQueue,
}: {
  /**
   * What works the playback stands around the mini-player, in the bar's own column: the queue, the
   * bookmark and stop above it, the times, the speed and the steps below (from where the bar is wide
   * enough: MiniForm's card). The mini-player's slider is then the one there is.
   */
  around?: boolean;
  /** Seconds */
  position: number;
  /** Seconds */
  duration: number;
  /** Seconds buffered ahead of the position. */
  buffered?: number;
  sync: SyncStatus;
  /** "Ayah 3 of 30", when the Ayah being recited is known. */
  ayahLabel?: string;
  /** The item is a range of Ayahs (a lost place then plays on to the Surah's end). */
  ranged?: boolean;
  /** Who recites (ReciterPicker), under the controls. */
  reciter?: ReactNode;
  /** The range (RangeEditor), under the reciter. */
  range?: ReactNode;
  speed?: number;
  /** A message when the recording couldn't be played. */
  error?: string;
  queue?: QueueEntry[];
  queueIndex?: number;
  canPreviousSurah?: boolean;
  onStop?: () => void;
  onSeek?: (seconds: number) => void;
  onStepAyah?: (step: 1 | -1) => void;
  onStepSurah?: (step: 1 | -1) => void;
  onSpeed?: (speed: number) => void;
  onRetry?: () => void;
  /** Spec §4.5: one press to a recording of the same Surah that can be followed. */
  onSwitchRecording?: () => void;
  /** Plays the Surah from its start (offered when the place in a VBR file is lost). */
  onRestart?: () => void;
  onQueuePlay?: (index: number) => void;
  onQueueMove?: (index: number, step: 1 | -1) => void;
  onQueueRemove?: (index: number) => void;
  /** My Library's toggle for this Surah in this recording (BookmarkButton). */
  bookmark?: ReactNode;
  /** "Save as a playlist", under the queue's heading (shown with onSaveQueue). */
  saveQueueLabel?: string;
  onSaveQueue?: () => void;
}) {
  const t = useTranslations('Player');
  const locale = useLocale();
  const id = useId();
  const [queueOpen, setQueueOpen] = useState(false);
  const canStepAyah = sync === 'available' || sync === 'per-ayah';
  const positionLabel = formatDuration(position, locale);
  const durationLabel = formatDuration(duration, locale);
  const times = (
    <div className="flex justify-between gap-2 text-xs text-ink-muted tabular-nums">
      <span>{positionLabel}</span>
      {ayahLabel && (
        <span dir="auto" className="truncate">
          {ayahLabel}
        </span>
      )}
      <span>{duration > 0 ? durationLabel : '–:––'}</span>
    </div>
  );
  const steps = (
    // Media controls keep their left-to-right order in both languages (§8).
    <div dir="ltr" className="flex shrink-0 items-center gap-1">
      <IconButton
        label={t('previousSurah')}
        onClick={() => onStepSurah?.(-1)}
        disabled={!canPreviousSurah}
        icon={<SkipBack aria-hidden="true" strokeWidth={1.5} className={icon} />}
      />
      {canStepAyah && (
        <>
          <IconButton
            label={t('previousAyah')}
            onClick={() => onStepAyah?.(-1)}
            icon={<StepBack aria-hidden="true" strokeWidth={1.5} className={icon} />}
          />
          <IconButton
            label={t('nextAyah')}
            onClick={() => onStepAyah?.(1)}
            icon={<StepForward aria-hidden="true" strokeWidth={1.5} className={icon} />}
          />
        </>
      )}
    </div>
  );
  const speedField = (
    <label className="inline-flex h-10 min-w-0 items-center gap-1 text-sm text-ink-muted">
      {!around && <Gauge aria-hidden="true" strokeWidth={1.5} className={icon} />}
      <span className="sr-only">{t('speed')}</span>
      <select
        value={String(speed)}
        onChange={(event) => onSpeed?.(Number(event.target.value))}
        className="h-9 min-w-0 rounded-control border border-rule bg-paper px-2 text-ink pointer-coarse:h-11"
      >
        {SPEEDS.map((value) => (
          <option key={value} value={String(value)}>
            {`${formatNumber(value, locale)}×`}
          </option>
        ))}
      </select>
    </label>
  );
  const tools = (
    <>
      {queue && (
        <IconButton
          label={t('queue')}
          aria-expanded={queueOpen}
          aria-controls={`${id}-queue`}
          onClick={() => setQueueOpen((open) => !open)}
          className="aria-expanded:bg-paper-sunken aria-expanded:text-accent"
          icon={<ListMusic aria-hidden="true" strokeWidth={1.5} className={icon} />}
        />
      )}
      {bookmark}
      {onStop && (
        <IconButton
          label={t('stop')}
          onClick={onStop}
          icon={<X aria-hidden="true" strokeWidth={1.5} className={icon} />}
        />
      )}
    </>
  );

  return (
    // data-sync: how the recitation is followed, for the tests (only its failures are said).
    <div className="space-y-3" data-sync={sync}>
      {error && (
        <div className="flex flex-wrap items-center gap-3 rounded-control border border-rule bg-paper p-3 text-sm">
          <p className="flex-1">{error}</p>
          {onRetry && (
            <Button size="sm" onClick={onRetry}>
              {t('retry')}
            </Button>
          )}
        </div>
      )}

      {around ? (
        <>
          <div className="absolute end-0 bottom-[calc(50%+var(--player-row)/2)] flex w-55.5 justify-end gap-1 px-3">
            {tools}
          </div>
          <div className="absolute end-0 top-[calc(50%+var(--player-row)/2)] w-55.5 px-3">
            <div dir="ltr" className="space-y-2">
              {times}
              <div className="flex items-center justify-between gap-1">
                {speedField}
                {steps}
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <div dir="ltr">
            <SeekSlider
              position={position}
              duration={duration}
              buffered={buffered}
              onSeek={onSeek}
            />
            {times}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            {steps}
            <div className="flex flex-wrap items-center gap-1">
              {speedField}
              {tools}
            </div>
          </div>
        </>
      )}

      {queue && queueOpen && (
        <div id={`${id}-queue`} className={cx((!around || error) && 'border-t border-rule pt-3')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              {t('queueHeading', { count: formatNumber(queue.length, locale) })}
            </h3>
            {onSaveQueue && saveQueueLabel && (
              <Button variant="ghost" size="sm" onClick={onSaveQueue}>
                <ListPlus aria-hidden="true" strokeWidth={1.5} className="size-4" />
                {saveQueueLabel}
              </Button>
            )}
          </div>
          <ol className="mt-2 max-h-60 space-y-1 overflow-y-auto">
            {queue.map((entry, index) => {
              const isPlaying = index === queueIndex;
              return (
                <li
                  key={entry.key}
                  aria-current={isPlaying ? 'true' : undefined}
                  className={cx(
                    'flex items-center gap-1 rounded-control px-2 py-1',
                    isPlaying && 'bg-accent-soft',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onQueuePlay?.(index)}
                    className="min-w-0 flex-1 rounded-control py-1 text-start"
                  >
                    <span className="block truncate text-sm font-semibold">
                      {isPlaying && <span className="sr-only">{t('nowPlaying')}: </span>}
                      {entry.title}
                    </span>
                    <span className="block truncate text-xs text-ink-muted">{entry.subtitle}</span>
                  </button>
                  <IconButton
                    size="sm"
                    label={t('moveUp', { title: entry.title })}
                    disabled={index === 0}
                    onClick={() => onQueueMove?.(index, -1)}
                    icon={<ArrowUp aria-hidden="true" strokeWidth={1.5} className="size-4" />}
                  />
                  <IconButton
                    size="sm"
                    label={t('moveDown', { title: entry.title })}
                    disabled={index === queue.length - 1}
                    onClick={() => onQueueMove?.(index, 1)}
                    icon={<ArrowDown aria-hidden="true" strokeWidth={1.5} className="size-4" />}
                  />
                  {!isPlaying && (
                    <IconButton
                      size="sm"
                      label={t('removeFromQueue', { title: entry.title })}
                      onClick={() => onQueueRemove?.(index)}
                      icon={<X aria-hidden="true" strokeWidth={1.5} className="size-4" />}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {reciter && (
        // First in its column, it has nothing to be ruled off from.
        <div className={cx((!around || error || queueOpen) && 'border-t border-rule pt-3')}>
          {reciter}
        </div>
      )}

      {range && <div className="border-t border-rule pt-3">{range}</div>}

      {/* The honest "not available" states only (spec §4.5): followed verse by verse is the usual case. */}
      {(sync === 'unavailable' || sync === 'lost') && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-rule pt-3 text-sm text-ink-muted">
          <p className="flex items-center gap-2">
            <Info aria-hidden="true" strokeWidth={1.5} className={cx(icon, 'shrink-0')} />
            {sync === 'lost' ? t(ranged ? 'syncLostRange' : 'syncLost') : t('syncUnavailable')}
          </p>
          {sync === 'lost' && onRestart && (
            <Button variant="ghost" size="sm" onClick={onRestart}>
              {t('playFromStart')}
            </Button>
          )}
          {onSwitchRecording && (
            <Button variant="ghost" size="sm" onClick={onSwitchRecording}>
              {t('switchRecording')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
