'use client';

import {
  ArrowDown,
  ArrowUp,
  BookAudio,
  ChevronDown,
  Download,
  Gauge,
  Info,
  ListChecks,
  ListMusic,
  ListPlus,
  LoaderCircle,
  Pause,
  Play,
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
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

const icon = 'size-6';
const smallIcon = 'size-5';

/**
 * Full player (design system §5): a bottom sheet on phones, a side panel on desktop (PlayerDock
 * puts it in a dialog). Previous/next Ayah appear only when the recording can be followed. Sync
 * status is plain text, and says so honestly when verse-by-verse following isn't available.
 *
 * Without handlers it is a static specimen (the design review page).
 */
export function PlayerPanel({
  title,
  subtitle,
  playing,
  busy = false,
  position,
  duration,
  buffered = 0,
  sync,
  ayahLabel,
  detail,
  ranged = false,
  partOfSelection = false,
  notice,
  chooser,
  speed = 1,
  repeat = 'off',
  volume = 1,
  muted = false,
  autoAdvance,
  error,
  queue,
  queueIndex = 0,
  canPreviousSurah = true,
  canNextSurah = true,
  downloadable = false,
  onClose,
  onStop,
  onToggle,
  onSeek,
  onStepAyah,
  onStepSurah,
  onSpeed,
  onRepeat,
  onVolume,
  onMute,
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
  title: string;
  subtitle: string;
  playing: boolean;
  busy?: boolean;
  /** Seconds */
  position: number;
  /** Seconds */
  duration: number;
  /** Seconds buffered ahead of the position. */
  buffered?: number;
  sync: SyncStatus;
  /** "Ayah 3 of 30", when the Ayah being recited is known. */
  ayahLabel?: string;
  /** What of the Surah is playing: "Juz' 2 · Ayahs 142–202"; omitted for the whole Surah. */
  detail?: string;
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
  volume?: number;
  muted?: boolean;
  /** When the queue ends: play what follows (true) or stop. Omitted: the setting is not shown. */
  autoAdvance?: boolean;
  /** A message when the recording couldn't be played. */
  error?: string;
  queue?: QueueEntry[];
  queueIndex?: number;
  canPreviousSurah?: boolean;
  canNextSurah?: boolean;
  /** Only for sources whose terms allow saving (spec §4.7). */
  downloadable?: boolean;
  onClose?: () => void;
  onStop?: () => void;
  onToggle?: () => void;
  onSeek?: (seconds: number) => void;
  onStepAyah?: (step: 1 | -1) => void;
  onStepSurah?: (step: 1 | -1) => void;
  onSpeed?: (speed: number) => void;
  onRepeat?: (mode: RepeatMode) => void;
  onVolume?: (volume: number) => void;
  onMute?: (muted: boolean) => void;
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
  const silent = muted || volume === 0;
  const playedShare = duration > 0 ? Math.min(1, position / duration) : 0;
  const bufferedShare = duration > 0 ? Math.min(1, (position + buffered) / duration) : 0;

  return (
    <section
      aria-label={t('fullRegion')}
      className="w-full max-w-md rounded-sheet border border-rule bg-paper-raised p-4 shadow-float sm:p-6"
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold">{title}</p>
          {detail && <p className="truncate text-sm">{detail}</p>}
          <p className="truncate text-sm text-ink-muted">{subtitle}</p>
          {ayahLabel && <p className="text-sm text-ink-muted">{ayahLabel}</p>}
        </div>
        {bookmark}
        {onStop && (
          <IconButton
            label={t('stop')}
            onClick={onStop}
            icon={<X aria-hidden="true" strokeWidth={1.5} className={smallIcon} />}
          />
        )}
        <IconButton
          label={t('close')}
          onClick={onClose}
          icon={<ChevronDown aria-hidden="true" strokeWidth={1.5} className={smallIcon} />}
        />
      </div>

      {notice && !error && (
        <p className="mt-4 rounded-control border border-rule bg-paper p-3 text-sm">{notice}</p>
      )}

      {error && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-control border border-rule bg-paper p-3 text-sm">
          <p className="flex-1">{error}</p>
          {onRetry && (
            <Button size="sm" onClick={onRetry}>
              {t('retry')}
            </Button>
          )}
        </div>
      )}

      <div dir="ltr" className="mt-6">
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
        <div className="mt-1 flex justify-between text-xs text-ink-muted tabular-nums">
          <span>{positionLabel}</span>
          <span>{duration > 0 ? durationLabel : '–:––'}</span>
        </div>
      </div>

      <div dir="ltr" className="mt-4 flex items-center justify-center gap-1 sm:gap-2">
        <IconButton
          label={t('previousSurah')}
          onClick={() => onStepSurah?.(-1)}
          disabled={!canPreviousSurah}
          icon={<SkipBack aria-hidden="true" strokeWidth={1.5} className={icon} />}
        />
        {canStepAyah && (
          <IconButton
            label={t('previousAyah')}
            onClick={() => onStepAyah?.(-1)}
            icon={<StepBack aria-hidden="true" strokeWidth={1.5} className={icon} />}
          />
        )}
        <IconButton
          size="lg"
          variant="primary"
          label={playing ? t('pause') : t('play')}
          onClick={onToggle}
          icon={
            busy ? (
              <LoaderCircle
                aria-hidden="true"
                strokeWidth={1.5}
                className="size-7 motion-safe:animate-spin"
              />
            ) : playing ? (
              <Pause aria-hidden="true" strokeWidth={1.5} className="size-7" />
            ) : (
              <Play aria-hidden="true" strokeWidth={1.5} className="size-7" />
            )
          }
        />
        {canStepAyah && (
          <IconButton
            label={t('nextAyah')}
            onClick={() => onStepAyah?.(1)}
            icon={<StepForward aria-hidden="true" strokeWidth={1.5} className={icon} />}
          />
        )}
        <IconButton
          label={t('nextSurah')}
          onClick={() => onStepSurah?.(1)}
          disabled={!canNextSurah}
          icon={<SkipForward aria-hidden="true" strokeWidth={1.5} className={icon} />}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-1 sm:gap-2">
        <label className="inline-flex h-10 items-center gap-1 text-sm text-ink-muted">
          <Gauge aria-hidden="true" strokeWidth={1.5} className={smallIcon} />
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
          icon={<RepeatIcon aria-hidden="true" strokeWidth={1.5} className={smallIcon} />}
        />
        <div dir="ltr" className="hidden items-center gap-1 md:inline-flex">
          <IconButton
            label={silent ? t('unmute') : t('mute')}
            aria-pressed={silent}
            onClick={() => onMute?.(!muted)}
            icon={
              silent ? (
                <VolumeX aria-hidden="true" strokeWidth={1.5} className={smallIcon} />
              ) : (
                <Volume2 aria-hidden="true" strokeWidth={1.5} className={smallIcon} />
              )
            }
          />
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round((muted ? 0 : volume) * 100)}
            onChange={(event) => onVolume?.(Number(event.target.value) / 100)}
            aria-label={t('volume')}
            className="w-24 accent-accent"
          />
        </div>
        {queue && (
          <IconButton
            label={t('queue')}
            aria-expanded={queueOpen}
            aria-controls={`${id}-queue`}
            onClick={() => setQueueOpen((open) => !open)}
            className="aria-expanded:bg-paper-sunken aria-expanded:text-accent"
            icon={<ListMusic aria-hidden="true" strokeWidth={1.5} className={smallIcon} />}
          />
        )}
        {chooser && (
          <IconButton
            label={t('choose')}
            aria-expanded={chooserOpen}
            aria-controls={`${id}-chooser`}
            onClick={() => setChooserOpen((open) => !open)}
            className="aria-expanded:bg-paper-sunken aria-expanded:text-accent"
            icon={<BookAudio aria-hidden="true" strokeWidth={1.5} className={smallIcon} />}
          />
        )}
        {downloadable && (
          <IconButton
            label={t('download')}
            icon={<Download aria-hidden="true" strokeWidth={1.5} className={smallIcon} />}
          />
        )}
      </div>

      {autoAdvance !== undefined && (
        <div className="mt-4 flex justify-center text-center">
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
        </div>
      )}

      {chooser && chooserOpen && (
        <div id={`${id}-chooser`} className="mt-4 border-t border-rule pt-3">
          {chooser}
        </div>
      )}

      {queue && queueOpen && (
        <div id={`${id}-queue`} className="mt-4 border-t border-rule pt-3">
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

      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-rule pt-4 text-sm text-ink-muted">
        <p className="flex items-center gap-2">
          {canStepAyah || sync === 'from-start' ? (
            <ListChecks aria-hidden="true" strokeWidth={1.5} className={smallIcon} />
          ) : (
            <Info aria-hidden="true" strokeWidth={1.5} className={smallIcon} />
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
    </section>
  );
}
