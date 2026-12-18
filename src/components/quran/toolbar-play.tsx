'use client';

import { Pause, Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { IconButton } from '@/components/ui/button';
import type { Locale } from '@/i18n/routing';
import type { Place } from '@/lib/divisions';
import { formatNumber, surahName } from '@/lib/format';
import { surahs } from '@/lib/surah-list';
import { useWorkspace } from '@/stores/workspace';

/**
 * The reading toolbar's Play (2026-12-18, the owner's request), beside the Reciters button: one
 * press plays from where the reader is, in their recording, to the end of what the Reciters panel's
 * "Play to the end of" chose (as its "Play from Ayah N" does), in every display mode. While a
 * recitation plays or loads it pauses it; paused with the Ayah it stopped at still on screen, it
 * resumes there. Its name (also its tooltip) says which, and from where.
 *
 * Its own component, so the reader's place, which changes as the text scrolls, re-renders only it.
 */
export function ToolbarPlay({
  active,
  resume,
  fallback,
  onPlay,
  onPause,
  onResume,
  className,
}: {
  /** A recitation is playing or loading. */
  active: boolean;
  /** A paused recitation whose Ayah is on screen. */
  resume: boolean;
  /** Where to play from before the reader has reported a place. */
  fallback: Place;
  onPlay: (place: Place) => void;
  onPause: () => void;
  onResume: () => void;
  className?: string;
}) {
  const t = useTranslations('Reader');
  const locale = useLocale() as Locale;
  const place = useWorkspace((s) => s.place);
  const [surah, ayah]: Place = place ? [place.surah, place.ayah] : fallback;
  const meta = surahs[surah - 1];
  const label = active
    ? t('pauseRecitation')
    : resume
      ? t('resumeRecitation')
      : t('playFromPlace', {
          surah: meta ? surahName(meta, locale) : String(surah),
          ayah: formatNumber(ayah, locale),
        });
  const Icon = active ? Pause : Play;
  return (
    <IconButton
      size="sm"
      variant="accent"
      label={label}
      onClick={() => (active ? onPause() : resume ? onResume() : onPlay([surah, ayah]))}
      className={className}
      icon={<Icon aria-hidden="true" strokeWidth={1.5} className="size-5" />}
    />
  );
}
