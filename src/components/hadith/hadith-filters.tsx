'use client';

import { SlidersHorizontal } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Choices } from '@/components/ui/choices';
import { FilterSelect } from '@/components/ui/filter-select';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { formatNumber } from '@/lib/format';
import type { HadithFacets } from '@/lib/hadith/data';
import type { HadithFilters, HadithList, Topic } from '@/lib/hadith/model';

const ANY = 'any';

type FiltersProps = {
  facets: HadithFacets;
  /** Every topic and narrator, once it is here; the page itself has the first ones. */
  list: HadithList | null;
  filters: HadithFilters;
  set: (change: Partial<HadithFilters>) => void;
};

/**
 * What narrows the Hadiths in one press, in reach at every moment: the collections, and the source's
 * topics, a level at a time.
 */
export function Filters({
  facets,
  list,
  filters,
  set,
  onReach,
}: FiltersProps & {
  /** The filters are about to be used. */
  onReach: () => void;
}) {
  const t = useTranslations('Hadith');

  const topics: Topic[] =
    list?.topics ?? facets.topics.flatMap(({ children, ...topic }) => [topic, ...children]);
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  // The chosen topic and those above it, from the top.
  const path: Topic[] = [];
  for (let at = byId.get(filters.topic ?? ''); at; at = byId.get(at.parent ?? '')) path.unshift(at);
  const within = (parent: string | null) =>
    topics.filter((topic) => topic.parent === parent).sort((a, b) => b.count - a.count);
  const title = (topic: Topic) =>
    topic.arabicOnly ? (
      <bdi lang="ar" dir="rtl">
        {topic.title}
      </bdi>
    ) : (
      topic.title
    );

  return (
    <search
      aria-label={t('filtersLegend')}
      onFocus={onReach}
      onPointerEnter={onReach}
      className="flex min-w-0 flex-col gap-1 md:gap-7"
    >
      <Choices
        side="pills"
        legend={t('collection')}
        value={filters.collection ?? ANY}
        onChange={(collection) => set({ collection: collection === ANY ? null : collection })}
        options={[
          { value: ANY, label: t('anyCollection') },
          ...facets.collections.map((c) => ({
            value: c.value,
            label: t(`compilers.${c.value}`),
            count: c.count,
          })),
        ]}
      />
      <div className="flex min-w-0 flex-col gap-1 md:gap-4">
        <Choices
          side="rows"
          legend={t('topics')}
          value={path[0]?.id ?? ANY}
          opened={path[0] !== undefined && within(path[0].id).length > 0}
          onChange={(topic) => set({ topic: topic === ANY ? null : topic })}
          options={[
            { value: ANY, label: t('allTopics') },
            ...within(null).map((topic) => ({
              value: topic.id,
              label: title(topic),
              count: topic.count,
            })),
          ]}
        />
        {path.map((parent, level) => {
          const inside = within(parent.id);
          return (
            inside.length > 0 && (
              <div key={parent.id} className="min-w-0 md:border-s md:border-rule md:ps-3">
                <Choices
                  side="rows"
                  legend={t.rich('within', { topic: () => title(parent) })}
                  value={path[level + 1]?.id ?? ANY}
                  opened={path.slice(level + 1, level + 2).some((one) => within(one.id).length > 0)}
                  onChange={(topic) => set({ topic: topic === ANY ? parent.id : topic })}
                  options={[
                    { value: ANY, label: t('allWithin') },
                    ...inside.map((topic) => ({
                      value: topic.id,
                      label: title(topic),
                      count: topic.count,
                    })),
                  ]}
                />
              </div>
            )
          );
        })}
      </div>
    </search>
  );
}

/** The grading and the narrator, over the Hadiths: on a phone, behind a button. */
export function MoreFilters({
  facets,
  list,
  filters,
  set,
  count,
}: FiltersProps & { count: ReactNode }) {
  const t = useTranslations('Hadith');
  const locale = useLocale() as Locale;
  const id = useId();
  const [open, setOpen] = useState(filters.grade !== null || filters.narrator !== null);
  const option = <T extends string>(choice: { value: T; label: string; count: number }) => ({
    value: choice.value,
    label: t('option', { name: choice.label, count: formatNumber(choice.count, locale) }),
  });
  const narrators = facets.narrators.map((n) => ({ value: n.key, label: n.label, count: n.count }));
  const chosen = list?.narrators.findIndex((n) => n.key === filters.narrator) ?? -1;
  if (list && chosen >= 0 && !narrators.some((n) => n.value === filters.narrator)) {
    // Named in one Hadith only, so not among the choices: a link from that Hadith led here.
    const one = list.narrators[chosen];
    if (one) {
      const count = list.hadiths.filter((h) => h.narrators.includes(chosen)).length;
      narrators.unshift({ value: one.key, label: one.label, count });
    }
  }

  return (
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      {count}
      <Button
        size="sm"
        variant="ghost"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="-me-3 md:hidden"
      >
        <SlidersHorizontal aria-hidden="true" strokeWidth={1.5} className="size-4" />
        {t('moreFilters')}
      </Button>
      <div
        id={id}
        className={cx(
          'grid grid-cols-2 gap-2 max-md:w-full max-sm:grid-cols-1 md:grid-cols-[11rem_13rem]',
          !open && 'max-md:hidden',
        )}
      >
        <FilterSelect
          quiet
          label={t('grade')}
          any={t('anyGrade')}
          value={filters.grade}
          onChange={(grade) => set({ grade })}
          options={facets.grades.map((g) => option({ ...g, label: t(`grades.${g.value}`) }))}
        />
        <FilterSelect
          quiet
          label={t('narrator')}
          any={t('anyNarrator')}
          value={filters.narrator}
          onChange={(narrator) => set({ narrator })}
          options={narrators.map(option)}
        />
      </div>
    </div>
  );
}
