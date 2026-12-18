import { LoaderCircle, Pause, Play, SkipForward } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode, Ref } from 'react';
import { IconButton } from '@/components/ui/button';
import { cx } from '@/lib/cx';

const icon = 'size-5';
/**
 * What fades out of the quiet pill and folds to no width, so the pill narrows (still there for the
 * keyboard and screen readers: focus inside brings it all back).
 */
const fades =
  'quiet:w-0 quiet:overflow-hidden quiet:opacity-0 motion-safe:transition-opacity motion-safe:duration-300';

/**
 * Collapsed player (design system §5): title, the volume (from 900px), play/pause, next Surah, and
 * a thin progress line along its lower edge. Docked, it floats as a pill above the bottom edge (or
 * the phone's section bar), centered over the text (between the Quran workspace's open columns)
 * and no wider than a Mushaf page (owner, 2026-12-18). Pressing the title opens the full player. Media
 * controls keep their left-to-right order in both languages (§8).
 *
 * Quiet (owner, 2026-12-18): while a recitation plays, the bar recedes into a plain strip (the
 * progress line, the Surah in muted text, a quiet pause button, the pill narrowed to a capsule and
 * without its shadow) and the rest fades out and folds away, until a
 * pointer rests on it, a tap lands on it or focus enters it (the `quiet` variant, globals.css).
 * Its height never changes, and it floats, so the page never moves. Faded controls stay in the accessibility
 * tree, and the reciter line stays for screen readers.
 *
 * Without handlers it is a static specimen (the design review page); PlayerDock connects it to the
 * audio engine and docks it at the bottom of every page once something has been played.
 */
export function PlayerBar({
  title,
  subtitle,
  playing,
  busy = false,
  progress,
  docked = false,
  expanded = false,
  canNext = true,
  quiet = false,
  volume,
  onOpen,
  onToggle,
  onNext,
  ref,
}: {
  title: string;
  subtitle: string;
  playing: boolean;
  /** Loading or buffering. */
  busy?: boolean;
  /** 0 to 1 */
  progress: number;
  docked?: boolean;
  /** The full player is open. */
  expanded?: boolean;
  canNext?: boolean;
  /** Playing, and settled: the calm strip (above). */
  quiet?: boolean;
  /** The volume control, shown from 900px. */
  volume?: ReactNode;
  onOpen?: () => void;
  onToggle?: () => void;
  onNext?: () => void;
  ref?: Ref<HTMLElement>;
}) {
  const t = useTranslations('Player');
  return (
    <section
      ref={ref}
      aria-label={t('region')}
      data-player-docked={docked ? '' : undefined}
      data-player-quiet={quiet ? '' : undefined}
      className={cx(
        // A pill floating over the page, as wide as the reading column at most.
        'mx-auto max-w-[40rem] rounded-full border border-rule bg-paper-raised/95 shadow-float backdrop-blur-sm',
        // Quiet: a small capsule, without its shadow.
        'quiet:max-w-80 quiet:border-rule/60 quiet:bg-paper/90 quiet:shadow-none',
        'motion-safe:transition-[background-color,border-color,box-shadow,max-width] motion-safe:duration-300',
        // One position utility only: with both, Tailwind's order (not ours) decides which wins.
        // Centered over the text, between the Quran workspace's open columns where there are any.
        docked
          ? 'fixed start-[calc(var(--workspace-start,0px)+0.5rem)] end-[calc(var(--workspace-end,0px)+0.5rem)] bottom-[calc(var(--tabbar-height)+var(--player-gap))] z-40 sm:start-[calc(var(--workspace-start,0px)+1rem)] sm:end-[calc(var(--workspace-end,0px)+1rem)]'
          : 'relative',
      )}
    >
      {/* Along the pill's lower edge, inside its curve. */}
      <div
        dir="ltr"
        aria-hidden="true"
        className="absolute inset-x-7 bottom-1 h-0.5 overflow-hidden rounded-full bg-rule quiet:bg-rule/60"
      >
        <div
          className="h-full bg-accent"
          style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 1000) / 10}%` }}
        />
      </div>
      <div className="flex h-15 items-center gap-2 ps-5 pe-2">
        <button
          type="button"
          aria-expanded={expanded}
          aria-haspopup="dialog"
          onClick={onOpen}
          className="min-w-0 flex-1 rounded-control px-1 py-1 text-start"
        >
          <span className="sr-only">{t('open')}: </span>
          <span className="block truncate font-semibold quiet:font-normal quiet:text-ink-muted">
            {title}
          </span>
          <span className="block truncate text-sm text-ink-muted quiet:sr-only">{subtitle}</span>
        </button>
        {volume && <div className={cx('hidden md:flex', fades)}>{volume}</div>}
        <div dir="ltr" className="flex items-center gap-1">
          <IconButton
            variant="primary"
            label={playing ? t('pause') : t('play')}
            onClick={onToggle}
            className="quiet:bg-transparent quiet:text-accent"
            icon={
              busy ? (
                <LoaderCircle
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className={cx(icon, 'motion-safe:animate-spin')}
                />
              ) : playing ? (
                <Pause aria-hidden="true" strokeWidth={1.5} className={icon} />
              ) : (
                <Play aria-hidden="true" strokeWidth={1.5} className={icon} />
              )
            }
          />
          <IconButton
            label={t('nextSurah')}
            onClick={onNext}
            disabled={!canNext}
            className={fades}
            icon={<SkipForward aria-hidden="true" strokeWidth={1.5} className={icon} />}
          />
        </div>
      </div>
    </section>
  );
}
