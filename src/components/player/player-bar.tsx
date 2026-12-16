import { LoaderCircle, Pause, Play, SkipForward } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Ref } from 'react';
import { IconButton } from '@/components/ui/button';
import { cx } from '@/lib/cx';

const icon = 'size-5';

/**
 * Collapsed player (design system §5): title, play/pause, next Surah, and a thin progress line
 * along the top edge. Pressing the title opens the full player. Media controls keep their
 * left-to-right order in both languages (§8).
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
      className={cx(
        'border-t border-rule bg-paper-raised shadow-float',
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
      <div className="mx-auto flex max-w-content items-center gap-2 px-4 py-2 sm:px-6">
        <button
          type="button"
          aria-expanded={expanded}
          aria-haspopup="dialog"
          onClick={onOpen}
          className="min-w-0 flex-1 rounded-control px-1 py-1 text-start"
        >
          <span className="sr-only">{t('open')}: </span>
          <span className="block truncate font-semibold">{title}</span>
          <span className="block truncate text-sm text-ink-muted">{subtitle}</span>
        </button>
        <div dir="ltr" className="flex items-center gap-1">
          <IconButton
            variant="primary"
            label={playing ? t('pause') : t('play')}
            onClick={onToggle}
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
            icon={<SkipForward aria-hidden="true" strokeWidth={1.5} className={icon} />}
          />
        </div>
      </div>
    </section>
  );
}
