'use client';

import { BookOpen } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';
import { Link } from '@/i18n/navigation';
import { unitOf } from '@/lib/divisions';
import { formatNumber, surahName } from '@/lib/format';
import { lastRead, onLastRead } from '@/lib/last-read';
import { surahMetas } from './history-list';

/** The way back to the last place read in the Quran, by its Surah, Ayah and page. */
export default function LastReadLink() {
  const t = useTranslations('Bookmarks');
  const tAyah = useTranslations('AyahMenu');
  const tWorkspace = useTranslations('Workspace');
  const locale = useLocale();
  const last = useSyncExternalStore(onLastRead, lastRead, () => null);
  if (!last) return null;
  const [surah, ayah] = last;
  const meta = surahMetas[surah - 1];
  const place = tAyah('one', {
    surah: meta ? surahName(meta, locale) : String(surah),
    from: formatNumber(ayah, locale),
  });
  return (
    <Link
      href={`/quran/${surah}#ayah-${ayah}`}
      data-last-read
      className="inline-flex min-h-10 items-center gap-2 rounded-control border border-rule bg-paper-raised px-4 py-1 text-sm font-semibold transition-colors duration-150 hover:border-accent"
    >
      <BookOpen aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0 text-accent" />
      <span>
        {t('continueFrom', { place })}
        <span className="font-normal text-ink-muted">
          {tWorkspace('onPage', { page: formatNumber(unitOf('page', surah, ayah), locale) })}
        </span>
      </span>
    </Link>
  );
}
