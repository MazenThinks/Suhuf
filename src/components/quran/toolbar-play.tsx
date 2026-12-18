'use client';

import { Pause, Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useRangeActions, useRangePlan } from '@/components/player/use-range-plan';
import { IconButton } from '@/components/ui/button';
import type { Locale } from '@/i18n/routing';
import type { Place } from '@/lib/divisions';
import { formatNumber, surahName } from '@/lib/format';
import { surahs } from '@/lib/surah-list';
import type { Catalog } from '@/lib/use-catalog';

/**
 * The reading toolbar's Play (2026-12-18, the owner's request), beside the Reciters button: one
 * press plays the player's range (RangeEditor), in the listener's recording; until they set one,
 * from where they are reading to the end of that Surah, in every display mode. While a recitation
 * plays or loads it pauses it; paused with the Ayah it stopped at still on screen, it resumes there.
 * Its name (also its tooltip) says which, and what it plays.
 *
 * Its own component, so the reader's place, which changes as the text scrolls, re-renders only it.
 */
export function ToolbarPlay({
  active,
  resume,
  fallback,
  catalog,
  onStart,
  onPause,
  onResume,
  className,
}: {
  /** A recitation is playing or loading. */
  active: boolean;
  /** A paused recitation whose Ayah is on screen. */
  resume: boolean;
  /** Where the reader is before the reader has reported a place. */
  fallback: Place;
  /** The recitation catalog (null while it loads: a press then plays once it arrives). */
  catalog: Catalog | null;
  /** The range is about to play (the reader follows it). */
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  className?: string;
}) {
  const t = useTranslations('Reader');
  const tRange = useTranslations('Range');
  const tPlayer = useTranslations('Player');
  const locale = useLocale() as Locale;
  const plan = useRangePlan(catalog, fallback);
  const range = useRangeActions(plan);
  const [pending, setPending] = useState(false);
  const play = () => {
    onStart();
    if (!range.play()) setPending(true);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: plays once the catalog is here.
  useEffect(() => {
    if (pending && plan.chosen) {
      setPending(false);
      range.play();
    }
  }, [pending, plan.chosen]);

  const name = (n: number) => {
    const meta = surahs[n - 1];
    return meta ? surahName(meta, locale) : String(n);
  };
  const first = plan.segments[0];
  const last = plan.segments.at(-1);
  const label = active
    ? t('pauseRecitation')
    : resume
      ? t('resumeRecitation')
      : first && last
        ? tRange('playSpan', {
            startSurah: name(first.surah),
            startAyah: formatNumber(first.from, locale),
            endSurah: name(last.surah),
            endAyah: formatNumber(last.to, locale),
          })
        : tPlayer('play');
  const Icon = active || pending ? Pause : Play;
  return (
    <IconButton
      size="sm"
      variant="accent"
      label={label}
      disabled={!active && !resume && !first}
      onClick={() => (active ? onPause() : resume ? onResume() : play())}
      className={className}
      icon={<Icon aria-hidden="true" strokeWidth={1.5} className="size-5" />}
    />
  );
}
