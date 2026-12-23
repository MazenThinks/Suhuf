'use client';

import { SlidersHorizontal } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FilterSelect } from '@/components/ui/filter-select';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { formatNumber } from '@/lib/format';
import type { HadithFacets } from '@/lib/hadith/data';
import type { HadithFilters, HadithList, Topic } from '@/lib/hadith/model';

type Choice<T extends string> = { value: T; label: ReactNode; count?: number };

/**
 * One choice of a few, in one press. On a phone a single row that slides sideways under the finger;
 * beside the Hadiths on a wide screen, a list (`rows`) or pills that wrap. Real radio buttons.
 */
function Choices<T extends string>({
  legend,
  options,
  value,
  onChange,
  rows = false,
  opened = false,
}: {
  legend: ReactNode;
  options: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  rows?: boolean;
  /** The one chosen has choices of its own under it: a list on a wide screen folds the others. */
  opened?: boolean;
}) {
  const locale = useLocale();
  const name = useId();
  const row = useRef<HTMLDivElement>(null);
  // The one chosen is in sight in the row, wherever it was chosen (a link, "back").
  // biome-ignore lint/correctness/useExhaustiveDependencies: looks again when the choice changes.
  useEffect(() => {
    const area = row.current?.getBoundingClientRect();
    const chosen = row.current?.querySelector('label:has(:checked)')?.getBoundingClientRect();
    if (!area || !chosen || (chosen.left >= area.left && chosen.right <= area.right)) return;
    row.current?.scrollBy({ left: (chosen.left + chosen.right - area.left - area.right) / 2 });
  }, [value]);
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-semibold text-ink-muted max-md:sr-only md:mb-2">
        {legend}
      </legend>
      <div
        ref={row}
        data-slides-sideways
        className={cx(
          'quiet-scroller -mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 py-1 sm:-mx-6 sm:px-6 md:mx-0 md:overflow-visible md:p-0',
          rows ? 'md:flex-col md:gap-0.5' : 'md:flex-wrap md:gap-1.5',
        )}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cx(
              'relative inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-rule bg-paper-raised px-3.5 text-sm text-ink-muted transition-colors duration-150 hover:border-accent hover:text-ink has-checked:border-accent has-checked:bg-accent-soft has-checked:font-semibold has-checked:text-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent pointer-coarse:min-h-11',
              rows
                ? 'md:shrink md:justify-between md:rounded-control md:border-transparent md:bg-transparent md:px-2.5 md:py-1.5 md:hover:border-transparent md:hover:bg-paper-sunken'
                : 'md:min-h-8 md:px-2.5 md:pointer-coarse:min-h-11',
              opened && option !== options[0] && option.value !== value && 'md:hidden',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            <span>{option.label}</span>
            {option.count !== undefined && (
              <span className="font-normal text-ink-muted">
                {formatNumber(option.count, locale)}
              </span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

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
          rows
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
                  rows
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
