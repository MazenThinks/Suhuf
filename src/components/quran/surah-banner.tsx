'use client';

import calligraphy from '@content/surah-calligraphy.json';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { BookmarkButton } from '@/components/library/bookmark-button';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { formatNumber, surahName } from '@/lib/format';
import { surahId } from '@/lib/mushaf';
import { surahs } from '@/lib/surah-list';

/**
 * A Surah's title in the Madinah Mushaf's Thuluth: "سُورَةُ" and the name, as the King Fahd
 * Complex's calligraphers drew it for the Mushaf's Surah headers (public/surah-names, from the
 * Complex's header font; scripts/surah-calligraphy.py). Drawn in the text's colour (a mask over
 * currentColor, so it follows the theme), sized by its height, its width known before it loads.
 * Decoration: whoever shows it also gives the name as text.
 */
export function SurahCalligraphy({ surah, className }: { surah: number; className?: string }) {
  const width = calligraphy.widths[surah - 1];
  if (!width) return null;
  return (
    <span
      aria-hidden="true"
      className={cx('surah-calligraphy', className)}
      style={{
        maskImage: `url(/surah-names/${String(surah).padStart(3, '0')}.svg)`,
        aspectRatio: `${width} / ${calligraphy.height}`,
      }}
    />
  );
}

/**
 * Where a Surah begins in the Mushaf (design system §5): its title in an illuminated banner, a
 * cartouche between two arabesque end-pieces (the owner's ninth pass, 2026-12-20; drawn in CSS,
 * globals.css), then what kind of Surah it is and how long, kept quiet, with its bookmark.
 *
 * The heading's text is the Surah's name for screen readers ("سورة آل عمران", "Surah Aal-i-Imraan");
 * what shows is the calligraphy, hidden from them, so the heading reads once. English pages pair
 * the English name with it: "Surah Aal-i-Imraan – [calligraphy]" inside the cartouche where the
 * banner is wide enough (from 576px), the English name above the banner where it isn't.
 */
export function SurahTitle({ surah }: { surah: number }): ReactNode {
  const t = useTranslations('Reader');
  const ts = useTranslations('Surah');
  const tLibrary = useTranslations('Library');
  const locale = useLocale() as Locale;
  const meta = surahs[surah - 1];
  if (!meta) return null;
  const heading = t('heading', { name: surahName(meta, locale) });
  const english = locale !== 'ar';
  return (
    <header id={surahId(surah)} className="@container mx-4 my-4 scroll-mt-20 text-center">
      <h2>
        <span className="sr-only">{heading}</span>
        {english && (
          <span aria-hidden="true" className="surah-title-above text-xl font-semibold">
            {heading}
          </span>
        )}
        <span aria-hidden="true" className={cx('surah-banner', english && 'surah-banner-paired')}>
          <span className="surah-banner-cap" />
          <span className="surah-banner-middle">
            {english && (
              <span className="surah-title-inline text-lg font-semibold">
                {heading}
                <span className="px-2 font-normal text-ink-muted">–</span>
              </span>
            )}
            <SurahCalligraphy surah={surah} />
          </span>
          <span className="surah-banner-cap" />
        </span>
      </h2>
      <div className="mt-1 flex items-center justify-center gap-1 text-sm text-ink-muted">
        <p>
          {english && `${meta.meaning} · `}
          {ts(meta.type === 'Meccan' ? 'meccan' : 'medinan')} ·{' '}
          {ts('ayahCount', {
            count: meta.ayahCount,
            formatted: formatNumber(meta.ayahCount, locale),
          })}
        </p>
        <BookmarkButton target={{ kind: 'surah', surah }} label={tLibrary('bookmarkSurah')} />
      </div>
    </header>
  );
}
