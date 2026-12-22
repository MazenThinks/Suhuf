'use client';

import { LayoutGrid, List, Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { SurahRow } from '@/components/quran/surah-row';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SegmentedControl } from '@/components/ui/segmented';
import { Link } from '@/i18n/navigation';
import { formatNumber, surahName } from '@/lib/format';
import type { IndexGroup, IndexView } from '@/lib/preferences';
import type { Surah, SurahType } from '@/lib/quran';
import { type DivisionStart, groupSurahs, matchesSurah, parseSurahQuery } from '@/lib/surah-search';
import { usePreferences } from '@/stores/preferences';

type Filter = 'all' | SurahType;

function SurahList({ surahs }: { surahs: readonly Surah[] }) {
  return (
    <ul className="index-grid:grid index-grid:gap-3 index-grid:sm:grid-cols-2 index-grid:lg:grid-cols-3">
      {surahs.map((surah) => (
        <SurahRow key={surah.number} surah={surah} href={`/quran/${surah.number}`} layout="index" />
      ))}
    </ul>
  );
}

/**
 * The 114 Surahs (spec §4.1): search by name, number or reference, filter by place of revelation,
 * arranged in order or grouped by Juz' or Hizb, as a list or a grid. One search field and one row
 * of controls (design system §5). The list is in the static HTML; searching needs scripts. View
 * and arrangement are saved preferences, applied before the first paint (see globals.css).
 */
export function SurahIndex({
  surahs,
  juzStarts,
  hizbStarts,
}: {
  surahs: readonly Surah[];
  juzStarts: readonly DivisionStart[];
  hizbStarts: readonly DivisionStart[];
}) {
  const t = useTranslations('QuranIndex');
  const ts = useTranslations('Surah');
  const locale = useLocale();
  const searchId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const { indexView, indexGroup, update } = usePreferences(
    useShallow((s) => ({ indexView: s.indexView, indexGroup: s.indexGroup, update: s.update })),
  );

  const parsed = parseSurahQuery(query);
  const visible = surahs.filter(
    (surah) => matchesSurah(surah, parsed) && (filter === 'all' || surah.type === filter),
  );
  const reference =
    parsed.kind === 'number' && parsed.ayah !== null && visible.length === 1 ? parsed : null;
  const referenced = reference && surahs[reference.surah - 1];

  const clear = () => {
    setQuery('');
    setFilter('all');
    inputRef.current?.focus();
  };

  return (
    <div className="mt-8">
      <div className="relative max-w-reading">
        <label htmlFor={`${searchId}-q`} className="sr-only">
          {t('searchLabel')}
        </label>
        <Search
          aria-hidden="true"
          strokeWidth={1.5}
          className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
        />
        <input
          ref={inputRef}
          id={`${searchId}-q`}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-describedby={`${searchId}-hint`}
          autoComplete="off"
          spellCheck={false}
          className="h-12 w-full rounded-sheet border border-rule bg-paper-raised ps-11 pe-3 text-ink placeholder:text-ink-muted"
        />
        <p id={`${searchId}-hint`} className="sr-only">
          {t('searchHint')}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <SegmentedControl<Filter>
          legend={t('filterLegend')}
          name="revelation"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('filterAll') },
            { value: 'Meccan', label: ts('meccan') },
            { value: 'Medinan', label: ts('medinan') },
          ]}
        />
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <SegmentedControl<IndexGroup>
            legend={t('arrangeLegend')}
            name="index-group"
            value={indexGroup}
            onChange={(value) => update({ indexGroup: value })}
            options={[
              { value: 'surah', label: t('arrangeOrder') },
              { value: 'juz', label: t('arrangeJuz') },
              { value: 'hizb', label: t('arrangeHizb') },
            ]}
          />
          <SegmentedControl<IndexView>
            legend={t('viewLegend')}
            name="index-view"
            iconsOnly
            value={indexView}
            onChange={(value) => update({ indexView: value })}
            options={[
              {
                value: 'list',
                label: t('viewList'),
                icon: <List aria-hidden="true" strokeWidth={1.5} className="size-5" />,
              },
              {
                value: 'grid',
                label: t('viewGrid'),
                icon: <LayoutGrid aria-hidden="true" strokeWidth={1.5} className="size-5" />,
              },
            ]}
          />
        </div>
      </div>

      <p role="status" className="mt-6 text-sm text-ink-muted">
        {t('count', { count: visible.length, formatted: formatNumber(visible.length, locale) })}
      </p>

      {reference && referenced && (
        <p className="mt-3">
          <Link
            href={`/quran/${reference.surah}/#ayah-${reference.ayah}`}
            className="touch-area inline-block font-semibold text-accent underline underline-offset-4"
          >
            {t('goToAyah', {
              ayah: formatNumber(reference.ayah ?? 1, locale),
              surah: surahName(referenced, locale),
            })}
          </Link>
        </p>
      )}

      <div data-index-grouping={indexGroup} className="mt-3">
        {visible.length === 0 ? (
          <Notice
            kind="empty"
            action={
              <Button size="sm" onClick={clear}>
                {t('clear')}
              </Button>
            }
          >
            {t('empty', { query: query.trim() })}
          </Notice>
        ) : indexGroup !== 'surah' ? (
          groupSurahs(visible, indexGroup === 'juz' ? juzStarts : hizbStarts, indexGroup)
            .filter((group) => group.surahs.length > 0)
            .map(({ start, surahs: inGroup }) => {
              const first = surahs[start.surah - 1];
              const headingId = `${searchId}-${indexGroup}-${start.number}`;
              return (
                <section key={headingId} aria-labelledby={headingId} className="mt-8 first:mt-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule pb-2 index-grid:mb-3">
                    <h2 id={headingId} className="text-lg font-semibold">
                      {t(indexGroup === 'juz' ? 'juzTitle' : 'hizbTitle', {
                        number: formatNumber(start.number, locale),
                      })}
                    </h2>
                    {first && (
                      <Link
                        href={`/quran/${start.surah}/#ayah-${start.ayah}`}
                        className="touch-area text-sm text-accent underline underline-offset-4"
                      >
                        {t('juzStart', {
                          surah: surahName(first, locale),
                          ayah: formatNumber(start.ayah, locale),
                        })}
                      </Link>
                    )}
                  </div>
                  <SurahList surahs={inGroup} />
                </section>
              );
            })
        ) : (
          <SurahList surahs={visible} />
        )}
      </div>
    </div>
  );
}
