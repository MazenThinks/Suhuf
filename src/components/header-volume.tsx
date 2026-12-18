'use client';

import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useShallow } from 'zustand/react/shallow';
import { IconButton } from '@/components/ui/button';
import { usePlayer, withEngine } from '@/stores/player';

/**
 * The header's volume (design system §4, Navigation): mute and a slider, the same settings as the
 * full player's. Shown once there is something to play (the player bar is docked), so it never
 * sits there doing nothing; and from 900px only, like the full player's, since phones keep their
 * own volume buttons (iOS ignores a page's volume).
 */
export function HeaderVolume() {
  const t = useTranslations('Player');
  const { active, volume, muted } = usePlayer(
    useShallow((s) => ({ active: s.queue.length > 0, volume: s.volume, muted: s.muted })),
  );
  if (!active) return null;
  const silent = muted || volume === 0;
  const Icon = silent ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a pair of controls named together; a fieldset would draw a box.
    <div dir="ltr" role="group" aria-label={t('volume')} className="hidden items-center md:flex">
      <IconButton
        size="sm"
        label={silent ? t('unmute') : t('mute')}
        aria-pressed={silent}
        onClick={() =>
          withEngine((engine) =>
            // A slider at 0 is "silent" too: unmuting it brings the sound back to half.
            volume === 0 ? engine.setVolume(0.5) : engine.setMuted(!muted),
          )
        }
        icon={<Icon aria-hidden="true" strokeWidth={1.5} className="size-5" />}
      />
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round((muted ? 0 : volume) * 100)}
        onChange={(event) => {
          const value = Number(event.target.value) / 100;
          withEngine((engine) => engine.setVolume(value));
        }}
        aria-label={t('volume')}
        className="w-20 accent-accent"
      />
    </div>
  );
}
