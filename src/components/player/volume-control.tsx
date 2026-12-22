'use client';

import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IconButton } from '@/components/ui/button';
import { cx } from '@/lib/cx';

/**
 * Mute and volume (design system §5), in the mini-player. They drive the engine's own volume, and
 * the choice is saved. On a phone only the mute button shows: phones have their own volume buttons,
 * and iOS ignores a page's volume.
 */
export function VolumeControl({
  volume,
  muted,
  onVolume,
  onMute,
  className,
  sliderClassName = 'w-24',
}: {
  /** 0 to 1 */
  volume: number;
  muted: boolean;
  onVolume?: (volume: number) => void;
  onMute?: (muted: boolean) => void;
  /** Its display (e.g. "hidden md:flex"): it is a flex row. */
  className?: string;
  sliderClassName?: string;
}) {
  const t = useTranslations('Player');
  const silent = muted || volume === 0;
  const Icon = silent ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a pair of controls named together; a fieldset would draw a box.
    <div
      dir="ltr"
      role="group"
      aria-label={t('volume')}
      className={cx('items-center gap-1', className)}
    >
      <IconButton
        size="sm"
        label={silent ? t('unmute') : t('mute')}
        aria-pressed={silent}
        // A slider at 0 is "silent" too: unmuting it brings the sound back to half.
        onClick={() => (volume === 0 ? onVolume?.(0.5) : onMute?.(!muted))}
        icon={<Icon aria-hidden="true" strokeWidth={1.5} className="size-5" />}
      />
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round((muted ? 0 : volume) * 100)}
        onChange={(event) => onVolume?.(Number(event.target.value) / 100)}
        aria-label={t('volume')}
        data-mini-slider
        className={cx('accent-accent pointer-coarse:h-9', sliderClassName)}
      />
    </div>
  );
}
