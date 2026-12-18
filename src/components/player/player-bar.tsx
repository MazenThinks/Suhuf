import { LoaderCircle, Pause, Play, SkipForward } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode, Ref } from 'react';
import { IconButton } from '@/components/ui/button';
import { cx } from '@/lib/cx';

const icon = 'size-5';
/** What fades out of the quiet strip (still there for the keyboard and screen readers). */
const fades = 'quiet:opacity-0 motion-safe:transition-opacity motion-safe:duration-300';

/**
 * Collapsed player (design system §5): title, the volume (from 900px), play/pause, next Surah, and
 * a thin progress line along the top edge. Pressing the title opens the full player. Media
 * controls keep their left-to-right order in both languages (§8).
 *
 * Quiet (owner, 2026-12-18): while a recitation plays, the bar recedes into a plain strip (the
 * progress line, the Surah in muted text, a quiet pause button) and the rest fades out, until a
 * pointer rests on it, a tap lands on it or focus enters it (the `quiet` variant, globals.css).
 * Its height never changes, so the page never moves. Faded controls stay in the accessibility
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
        'border-t border-rule bg-paper-raised shadow-float quiet:bg-paper quiet:shadow-none',
        'motion-safe:transition-[background-color,box-shadow] motion-safe:duration-300',
        // One position utility only: with both, Tailwind's order (not ours) decides which wins.
        docked ? 'fixed inset-x-0 bottom-(--tabbar-height) z-40' : 'relative',
      )}
    >
      <div dir="ltr" aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-rule">
        <div
          className="h-full bg-accent"
          style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 1000) / 10}%` }}
        />
      </div>
      <div className="mx-auto flex h-15 max-w-content items-center gap-2 px-4 sm:px-6">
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
