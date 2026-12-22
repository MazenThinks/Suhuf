'use client';

import { ChevronRight } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  type ReactNode,
  Suspense,
  useDeferredValue,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Button } from '@/components/ui/button';
import { FilterSelect } from '@/components/ui/filter-select';
import { Notice } from '@/components/ui/notice';
import { SearchField } from '@/components/ui/search-field';
import { SkeletonLines } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { formatNumber } from '@/lib/format';
import type { HadithFacets } from '@/lib/hadith/data';
import { lastResults, rememberResults, useHadithList, useHadithTexts } from '@/lib/hadith/load';
import {
  type HadithFilters,
  type HadithLine,
  type HadithList,
  hubHref,
  NO_FILTERS,
  readerHref,
  readHub,
  type Topic,
} from '@/lib/hadith/model';
import { parseHadithQuery, searchHadiths, textsFor } from '@/lib/hadith/search';
import { startAtTop } from '@/lib/start-at-top';
import { useAddressSearch } from '@/lib/use-address-search';

const PAGE = 30;

/** A name in the interface's language, or in Arabic where the source has no other. */
function Name({ children, arabicOnly }: { children: string; arabicOnly: boolean }) {
  return arabicOnly ? (
    <bdi lang="ar" dir="rtl">
      {children}
    </bdi>
  ) : (
    children
  );
}

/** The source's main topics, each with the topics under it: the way in without a search. */
function Topics({ topics }: { topics: HadithFacets['topics'] }) {
  const t = useTranslations('Hadith');
  const locale = useLocale();
  const id = useId();
  const link = (topic: string) => hubHref('', { ...NO_FILTERS, topic });
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="text-lg font-semibold">
        {t('topics')}
      </h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {topics.map((topic) => (
          <li key={topic.id} className="rounded-sheet border border-rule bg-paper-raised p-4">
            <h3 className="font-semibold">
              <Link
                href={link(topic.id)}
                {...startAtTop}
                className="touch-area inline-block text-accent hover:underline hover:underline-offset-4"
              >
                <Name arabicOnly={topic.arabicOnly}>{topic.title}</Name>
              </Link>
            </h3>
            <p className="text-sm text-ink-muted">
              {t('topicCount', {
                count: topic.count,
                formatted: formatNumber(topic.count, locale),
              })}
            </p>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 pointer-coarse:mt-5 pointer-coarse:gap-y-5">
              {topic.children.map((child) => (
                <li key={child.id} className="min-w-0">
                  <Link
                    href={link(child.id)}
                    {...startAtTop}
                    className="touch-area inline-block text-sm text-ink-muted underline decoration-rule underline-offset-4 hover:text-ink hover:decoration-ink"
                  >
                    <Name arabicOnly={child.arabicOnly}>{child.title}</Name>
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The chosen topic: the way up to it, and the topics within it. */
function TopicPath({
  list,
  filters,
  query,
}: {
  list: HadithList;
  filters: HadithFilters;
  query: string;
}) {
  const t = useTranslations('Hadith');
  const locale = useLocale();
  const byId = new Map(list.topics.map((topic) => [topic.id, topic]));
  const path: Topic[] = [];
  for (let at = byId.get(filters.topic ?? ''); at; at = byId.get(at.parent ?? '')) path.unshift(at);
  const within = list.topics
    .filter((topic) => topic.parent === filters.topic)
    .sort((a, b) => b.count - a.count);
  if (path.length === 0) return null;
  const href = (topic: string | null) => hubHref(query, { ...filters, topic });
  return (
    <div className="mt-6">
      <nav aria-label={t('topicPath')}>
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm pointer-coarse:gap-y-5">
          <li>
            <Link
              href={href(null)}
              {...startAtTop}
              className="touch-area inline-block text-accent underline underline-offset-4"
            >
              {t('allTopics')}
            </Link>
          </li>
          {path.map((topic, i) => (
            <li key={topic.id} className="flex min-w-0 items-center gap-1">
              <ChevronRight
                aria-hidden="true"
                strokeWidth={1.5}
                className="size-4 shrink-0 text-ink-muted rtl:-scale-x-100"
              />
              {i === path.length - 1 ? (
                <span aria-current="true" className="font-semibold">
                  <Name arabicOnly={topic.arabicOnly}>{topic.title}</Name>
                </span>
              ) : (
                <Link
                  href={href(topic.id)}
                  {...startAtTop}
                  className="touch-area inline-block text-accent underline underline-offset-4"
                >
                  <Name arabicOnly={topic.arabicOnly}>{topic.title}</Name>
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
      {within.length > 0 && (
        <ul aria-label={t('subtopics')} className="mt-3 flex flex-wrap gap-2 pointer-coarse:mt-5">
          {within.map((topic) => (
            <li key={topic.id} className="max-w-full">
              <Link
                href={href(topic.id)}
                {...startAtTop}
                className="touch-area inline-flex min-h-8 items-center gap-2 rounded-control border border-rule bg-paper-raised px-3 py-1 text-sm hover:border-accent"
              >
                <Name arabicOnly={topic.arabicOnly}>{topic.title}</Name>
                <span className="text-ink-muted">{formatNumber(topic.count, locale)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ line, list, onOpen }: { line: HadithLine; list: HadithList; onOpen: () => void }) {
  const t = useTranslations('Hadith');
  const locale = useLocale();
  const arabic = locale === 'ar' || !line.own;
  const narrators = line.narrators.flatMap((n) => list.narrators[n] ?? []);
  const compilers = line.collections.map((name) => t(`compilers.${name}`));
  return (
    <li className="border-b border-rule">
      <Link
        href={readerHref(line.id)}
        prefetch={false}
        onClick={onOpen}
        className="group -mx-2 block rounded-control px-2 py-4 hover:bg-paper-raised"
      >
        <span
          lang={arabic ? 'ar' : undefined}
          dir={arabic ? 'rtl' : undefined}
          className={cx(
            'line-clamp-3 group-hover:text-accent',
            arabic ? 'font-hadith text-xl leading-[1.8]' : 'text-lg leading-relaxed',
          )}
        >
          {line.title}
        </span>
        <span className="mt-1 flex flex-wrap items-baseline gap-x-3 text-sm text-ink-muted">
          {narrators.length > 0 && (
            <span>
              {narrators.map((narrator, i) => (
                <span key={narrator.key}>
                  {i > 0 && (locale === 'ar' ? '، ' : ', ')}
                  <Name arabicOnly={narrator.arabicOnly}>{narrator.label}</Name>
                </span>
              ))}
            </span>
          )}
          <span>{compilers.join(locale === 'ar' ? '، ' : ', ')}</span>
          <span>{t(`grades.${line.grade}`)}</span>
          {!line.own && <span className="text-gilt">{t('arabicOnly')}</span>}
        </span>
      </Link>
    </li>
  );
}

function Results({
  list,
  found,
  href,
}: {
  list: HadithList;
  found: readonly number[];
  href: string;
}) {
  const t = useTranslations('Hadith');
  // Back from a Hadith: as many as were shown when it was opened.
  const [shown, setShown] = useState(() => {
    const last = lastResults();
    return last?.href === href ? last.shown : PAGE;
  });
  const listRef = useRef<HTMLUListElement>(null);
  const open = () =>
    rememberResults({ href, ids: found.map((at) => list.hadiths[at]?.id ?? ''), shown });
  return (
    <>
      <ul ref={listRef} className="mt-2 border-t border-rule">
        {found.slice(0, shown).map((at) => {
          const line = list.hadiths[at];
          return line && <Row key={line.id} line={line} list={list} onOpen={open} />;
        })}
      </ul>
      {found.length > shown && (
        <Button
          className="mt-6"
          onClick={() => {
            setShown(shown + PAGE);
            // On to the first of the new ones, once they are drawn.
            requestAnimationFrame(() =>
              listRef.current?.children[shown]?.querySelector('a')?.focus({ preventScroll: true }),
            );
          }}
        >
          {t('more')}
        </Button>
      )}
    </>
  );
}

/** The section's page for one address: the search and the filters it holds, and what they find. */
function Hub({ facets, params }: { facets: HadithFacets; params: URLSearchParams | null }) {
  const t = useTranslations('Hadith');
  const locale = useLocale() as Locale;
  const inputRef = useRef<HTMLInputElement>(null);
  const {
    query,
    setQuery,
    asked,
    filters,
    set,
    clear: clearAll,
  } = useAddressSearch<HadithFilters>(params, readHub, hubHref);
  const [touched, setTouched] = useState(false);

  const search = useDeferredValue(asked);
  const parsed = useMemo(() => parseHadithQuery(search), [search]);
  const active = parsed !== null || Object.values(filters).some((value) => value !== null);
  const needs = textsFor(parsed);
  const list = useHadithList(locale, active || touched);
  const ar = useHadithTexts('ar', needs.ar);
  const en = useHadithTexts('en', needs.en);
  const ready = list.data && (!needs.ar || ar.data) && (!needs.en || en.data);
  const failed = [list, ar, en].filter((file) => file.failed);

  const listed = list.data;
  const arabicTexts = ar.data?.texts ?? null;
  const englishTexts = en.data?.texts ?? null;
  const found = useMemo(
    () =>
      active && ready && listed
        ? searchHadiths(listed, { ar: arabicTexts, en: englishTexts }, parsed, filters)
        : null,
    [active, ready, listed, arabicTexts, englishTexts, parsed, filters],
  );

  const clear = () => {
    clearAll(NO_FILTERS);
    inputRef.current?.focus();
  };
  const option = <T extends string>(choice: { value: T; label: string; count: number }) => ({
    value: choice.value,
    label: t('option', { name: choice.label, count: formatNumber(choice.count, locale) }),
  });
  const narrators = facets.narrators.map((n) => ({ value: n.key, label: n.label, count: n.count }));
  const chosen = listed?.narrators.findIndex((n) => n.key === filters.narrator) ?? -1;
  if (listed && chosen >= 0 && !narrators.some((n) => n.value === filters.narrator)) {
    // Named in one Hadith only, so not among the choices: a link from that Hadith led here.
    const one = listed.narrators[chosen];
    if (one) {
      const count = listed.hadiths.filter((h) => h.narrators.includes(chosen)).length;
      narrators.unshift({ value: one.key, label: one.label, count });
    }
  }

  return (
    <div className="mt-8">
      <SearchField
        ref={inputRef}
        label={t('searchLabel')}
        placeholder={t('searchPlaceholder')}
        hint={t('searchHint')}
        value={query}
        onChange={setQuery}
        onFocus={() => setTouched(true)}
      />

      <fieldset
        className="mt-4 grid max-w-reading grid-cols-2 gap-3 sm:grid-cols-3"
        onFocus={() => setTouched(true)}
      >
        <legend className="sr-only">{t('filtersLegend')}</legend>
        <FilterSelect
          label={t('collection')}
          any={t('anyCollection')}
          value={filters.collection}
          onChange={(collection) => set({ collection })}
          options={facets.collections.map((c) =>
            option({ ...c, label: t(`compilers.${c.value}`) }),
          )}
        />
        <FilterSelect
          label={t('grade')}
          any={t('anyGrade')}
          value={filters.grade}
          onChange={(grade) => set({ grade })}
          options={facets.grades.map((g) => option({ ...g, label: t(`grades.${g.value}`) }))}
        />
        <div className="max-sm:col-span-2">
          <FilterSelect
            label={t('narrator')}
            any={t('anyNarrator')}
            value={filters.narrator}
            onChange={(narrator) => set({ narrator })}
            options={narrators.map(option)}
          />
        </div>
      </fieldset>

      {!active ? (
        <Topics topics={facets.topics} />
      ) : (
        <>
          {listed && filters.topic && <TopicPath list={listed} filters={filters} query={asked} />}
          <div className="mt-6 flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p role="status" className="text-sm text-ink-muted">
              {/* While it searches, the lines in the results' place say so. */}
              {found &&
                t('count', { count: found.length, formatted: formatNumber(found.length, locale) })}
            </p>
            {(found === null || found.length > 0) && (
              <Button size="sm" variant="ghost" onClick={clear}>
                {t('clear')}
              </Button>
            )}
          </div>
          <ResultsArea
            failed={failed.length > 0}
            retry={() => {
              for (const file of failed) file.retry();
            }}
            clear={clear}
            empty={found?.length === 0}
          >
            {found && listed && (
              <Results
                key={hubHref(search, filters)}
                list={listed}
                found={found}
                href={hubHref(search, filters)}
              />
            )}
          </ResultsArea>
        </>
      )}
    </div>
  );
}

function ResultsArea({
  failed,
  empty,
  retry,
  clear,
  children,
}: {
  failed: boolean;
  empty: boolean;
  retry: () => void;
  clear: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('Hadith');
  if (failed) {
    return (
      <Notice
        kind="error"
        action={
          <Button size="sm" onClick={retry}>
            {t('retry')}
          </Button>
        }
      >
        {t('loadFailed')}
      </Notice>
    );
  }
  if (empty) {
    return (
      <Notice
        kind="empty"
        action={
          <Button size="sm" onClick={clear}>
            {t('clear')}
          </Button>
        }
      >
        {t('empty')}
      </Notice>
    );
  }
  return children || <SkeletonLines label={t('searching')} />;
}

function HubAtAddress({ facets }: { facets: HadithFacets }) {
  return <Hub facets={facets} params={useSearchParams()} />;
}

/**
 * The Hadith section (spec §4.12): search, filters by collection, grading and narrator, and the
 * source's topics. What is asked for is in the address. The page itself holds the topics and the
 * filters' choices; the list of Hadiths loads when it is first needed, and the texts to search when
 * something is searched (lib/hadith/model.ts).
 */
export function HadithHub({ facets }: { facets: HadithFacets }) {
  return (
    <Suspense fallback={<Hub facets={facets} params={null} />}>
      <HubAtAddress facets={facets} />
    </Suspense>
  );
}
