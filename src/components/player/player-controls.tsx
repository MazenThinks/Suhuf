'use client';

import {
  ArrowDown,
  ArrowUp,
  BookAudio,
  Gauge,
  Info,
  ListChecks,
  ListMusic,
  ListPlus,
  Repeat,
  Repeat1,
  SkipBack,
  StepBack,
  StepForward,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useId, useState } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented';
import { cx } from '@/lib/cx';
import { formatDuration, formatNumber } from '@/lib/format';
import { REPEAT_MODES, type RepeatMode, SPEEDS } from '@/stores/player';

export type { RepeatMode };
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
 * The player's further controls (design system §5), revealed in place above the floating bar's own
 * row when it expands (PlayerBar; owner, 2026-12-18: no side panel). Top to bottom: why playback
 * stopped or failed (with Try again), the seek bar and times with "Ayah 3 of 30", the controls
 * (previous Surah, previous/next Ayah when the recording can be followed, speed, repeat, the queue,
 * "Choose what to play", the bookmark, stop), the queue or the chooser under their buttons, then
 * what happens when the queue ends and the sync status, said plainly. Play, pause, next Surah and
 * the volume stay in the bar's own row.
 *
 * Without handlers it is a static specimen (the design review page).
 */
export function PlayerControls({
  position,
  duration,
  buffered = 0,
  sync,
  ayahLabel,
  ranged = false,
  partOfSelection = false,
  notice,
  chooser,
  speed = 1,
  repeat = 'off',
  autoAdvance,
  error,
  queue,
  queueIndex = 0,
  canPreviousSurah = true,
  onStop,
  onSeek,
  onStepAyah,
  onStepSurah,
  onSpeed,
  onRepeat,
  onAutoAdvance,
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
  /** The item belongs to a selection (repeat then repeats the selection). */
  partOfSelection?: boolean;
  /** Why playback stopped, when it stopped by itself. */
  notice?: string;
  /** "Choose what to play" (PlayChooser), shown on request. */
  chooser?: ReactNode;
  speed?: number;
  repeat?: RepeatMode;
  /** When the queue ends: play what follows (true) or stop. Omitted: the setting is not shown. */
  autoAdvance?: boolean;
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
  onRepeat?: (mode: RepeatMode) => void;
  onAutoAdvance?: (on: boolean) => void;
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
  const [chooserOpen, setChooserOpen] = useState(false);
  const canStepAyah = sync === 'available' || sync === 'per-ayah';
  const positionLabel = formatDuration(position, locale);
  const durationLabel = formatDuration(duration, locale);
  // Repeat-Ayah needs to know where each Ayah is.
  const modes = REPEAT_MODES.filter((mode) => mode !== 'ayah' || canStepAyah || repeat === 'ayah');
  const nextRepeat = modes[(modes.indexOf(repeat) + 1) % modes.length] ?? 'off';
  const RepeatIcon = repeat === 'ayah' ? Repeat1 : Repeat;
  const playedShare = duration > 0 ? Math.min(1, position / duration) : 0;
  const bufferedShare = duration > 0 ? Math.min(1, (position + buffered) / duration) : 0;

  return (
    <div className="space-y-3">
      {notice && !error && (
        <p className="rounded-control border border-rule bg-paper p-3 text-sm">{notice}</p>
      )}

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

      <div dir="ltr">
        <input
          type="range"
          min={0}
          max={Math.max(1, Math.floor(duration))}
          step={1}
          value={Math.min(Math.floor(position), Math.max(1, Math.floor(duration)))}
          disabled={!onSeek || duration <= 0}
          onChange={(event) => onSeek?.(Number(event.target.value))}
          aria-label={t('seek')}
          aria-valuetext={t('positionText', { position: positionLabel, duration: durationLabel })}
          className="w-full accent-accent"
        />
        {/* What is already loaded, under the seek bar. */}
        <div aria-hidden="true" className="relative mx-1 h-1 overflow-hidden rounded-full bg-rule">
          <div
            className="absolute inset-y-0 left-0 bg-ink-faint"
            style={{ width: `${bufferedShare * 100}%` }}
          />
          <div
            className="absolute inset-y-0 left-0 bg-accent"
            style={{ width: `${playedShare * 100}%` }}
          />
        </div>
        <div className="mt-1 flex justify-between gap-2 text-xs text-ink-muted tabular-nums">
          <span>{positionLabel}</span>
          {ayahLabel && (
            <span dir="auto" className="truncate">
              {ayahLabel}
            </span>
          )}
          <span>{duration > 0 ? durationLabel : '–:––'}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        {/* Media controls keep their left-to-right order in both languages (§8). */}
        <div dir="ltr" className="flex items-center gap-1">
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
        <div className="flex flex-wrap items-center gap-1">
          <label className="inline-flex h-10 items-center gap-1 text-sm text-ink-muted">
            <Gauge aria-hidden="true" strokeWidth={1.5} className={icon} />
            <span className="sr-only">{t('speed')}</span>
            <select
              value={String(speed)}
              onChange={(event) => onSpeed?.(Number(event.target.value))}
              className="h-9 rounded-control border border-rule bg-paper px-2 text-ink"
            >
              {SPEEDS.map((value) => (
                <option key={value} value={String(value)}>
                  {`${formatNumber(value, locale)}×`}
                </option>
              ))}
            </select>
          </label>
          <IconButton
            label={t('repeat', {
              mode:
                repeat === 'surah' && partOfSelection
                  ? t('repeatSelection')
                  : t(`repeatModes.${repeat}`),
            })}
            aria-pressed={repeat !== 'off'}
            onClick={() => onRepeat?.(nextRepeat)}
            className="aria-pressed:text-accent"
            icon={<RepeatIcon aria-hidden="true" strokeWidth={1.5} className={icon} />}
          />
          {queue && (
            <IconButton
              label={t('queue')}
              aria-expanded={queueOpen}
              aria-controls={`${id}-queue`}
              onClick={() => {
                setQueueOpen((open) => !open);
                setChooserOpen(false);
              }}
              className="aria-expanded:bg-paper-sunken aria-expanded:text-accent"
              icon={<ListMusic aria-hidden="true" strokeWidth={1.5} className={icon} />}
            />
          )}
          {chooser && (
            <IconButton
              label={t('choose')}
              aria-expanded={chooserOpen}
              aria-controls={`${id}-chooser`}
              onClick={() => {
                setChooserOpen((open) => !open);
                setQueueOpen(false);
              }}
              className="aria-expanded:bg-paper-sunken aria-expanded:text-accent"
              icon={<BookAudio aria-hidden="true" strokeWidth={1.5} className={icon} />}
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
        </div>
      </div>

      {chooser && chooserOpen && (
        <div id={`${id}-chooser`} className="border-t border-rule pt-3">
          {chooser}
        </div>
      )}

      {queue && queueOpen && (
        <div id={`${id}-queue`} className="border-t border-rule pt-3">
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

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-rule pt-3 text-sm text-ink-muted">
        {autoAdvance !== undefined && (
          <SegmentedControl<'stop' | 'continue'>
            legend={t('scopeLegend')}
            showLegend
            name={`${id}-scope`}
            value={autoAdvance ? 'continue' : 'stop'}
            onChange={(value) => onAutoAdvance?.(value === 'continue')}
            options={[
              { value: 'stop', label: t('scopeStop') },
              { value: 'continue', label: t('scopeContinue') },
            ]}
          />
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <p className="flex items-center gap-2">
            {canStepAyah || sync === 'from-start' ? (
              <ListChecks aria-hidden="true" strokeWidth={1.5} className={cx(icon, 'shrink-0')} />
            ) : (
              <Info aria-hidden="true" strokeWidth={1.5} className={cx(icon, 'shrink-0')} />
            )}
            {sync === 'available'
              ? t('syncAvailable')
              : sync === 'per-ayah'
                ? t('syncPerAyah')
                : sync === 'from-start'
                  ? t('syncFromStart')
                  : sync === 'lost'
                    ? t(ranged ? 'syncLostRange' : 'syncLost')
                    : sync === 'loading'
                      ? t('syncLoading')
                      : t('syncUnavailable')}
          </p>
          {sync === 'lost' && onRestart && (
            <Button variant="ghost" size="sm" onClick={onRestart}>
              {t('playFromStart')}
            </Button>
          )}
          {(sync === 'unavailable' || sync === 'lost') && onSwitchRecording && (
            <Button variant="ghost" size="sm" onClick={onSwitchRecording}>
              {t('switchRecording')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
