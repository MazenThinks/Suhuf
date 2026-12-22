'use client';

import { ChevronRight, Search } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  type ReactNode,
  Suspense,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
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
import { startAtTop, useStartAtTop } from '@/lib/hadith/start-at-top';

const PAGE = 30;

const fieldClasses =
  'h-10 w-full min-w-0 rounded-control border border-rule bg-paper-raised px-2 text-sm text-ink pointer-coarse:h-11';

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

function Filter<T extends string>({
  label,
  any,
  value,
  onChange,
  options,
}: {
  label: string;
  any: string;
  value: T | null;
  onChange: (value: T | null) => void;
  options: { value: T; label: string; count: number }[];
}) {
  const t = useTranslations('Hadith');
  const locale = useLocale();
  return (
    <label className="block min-w-0 text-sm text-ink-muted">
      {label}
      <select
        value={value ?? ''}
        onChange={(event) =>
          onChange(options.find((option) => option.value === event.target.value)?.value ?? null)
        }
        className={cx(fieldClasses, 'mt-1')}
      >
        <option value="">{any}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {t('option', { name: option.label, count: formatNumber(option.count, locale) })}
          </option>
        ))}
      </select>
    </label>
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
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const address = params?.toString() ?? '';
  useStartAtTop(address);
  const { query: asked, filters } = useMemo(() => readHub(new URLSearchParams(address)), [address]);
  const [query, setQuery] = useState(asked);
  const [touched, setTouched] = useState(false);

  // The address holds the search and the filters: a result can be shared, and "back" returns to it.
  const written = useRef(asked);
  const go = (nextQuery: string, next: HadithFilters) => {
    written.current = nextQuery.trim();
    const search = hubHref(nextQuery, next).split('?')[1];
    window.history.replaceState(null, '', search ? `?${search}` : window.location.pathname);
  };
  // Typing reaches the address after a pause; an address that changed by itself reaches the field.
  const latest = useRef(go);
  latest.current = go;
  useEffect(() => {
    if (query.trim() === asked) return;
    const timer = setTimeout(() => latest.current(query, filters), 250);
    return () => clearTimeout(timer);
  }, [query, asked, filters]);
  useEffect(() => {
    if (asked === written.current) return;
    written.current = asked;
    setQuery(asked);
  }, [asked]);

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
    setQuery('');
    go('', NO_FILTERS);
    inputRef.current?.focus();
  };
  const set = (change: Partial<HadithFilters>) => go(query, { ...filters, ...change });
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
      <div className="relative max-w-reading">
        <label htmlFor={`${id}-q`} className="sr-only">
          {t('searchLabel')}
        </label>
        <Search
          aria-hidden="true"
          strokeWidth={1.5}
          className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
        />
        <input
          ref={inputRef}
          id={`${id}-q`}
          type="search"
          value={query}
          onFocus={() => setTouched(true)}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-describedby={`${id}-hint`}
          autoComplete="off"
          spellCheck={false}
          // The direction of what is typed; the placeholder keeps the page's.
          dir={query ? 'auto' : undefined}
          className="h-12 w-full rounded-sheet border border-rule bg-paper-raised ps-11 pe-3 text-ink placeholder:text-ink-muted"
        />
        <p id={`${id}-hint`} className="sr-only">
          {t('searchHint')}
        </p>
      </div>

      <fieldset
        className="mt-4 grid max-w-reading grid-cols-2 gap-3 sm:grid-cols-3"
        onFocus={() => setTouched(true)}
      >
        <legend className="sr-only">{t('filtersLegend')}</legend>
        <Filter
          label={t('collection')}
          any={t('anyCollection')}
          value={filters.collection}
          onChange={(collection) => set({ collection })}
          options={facets.collections.map((c) => ({ ...c, label: t(`compilers.${c.value}`) }))}
        />
        <Filter
          label={t('grade')}
          any={t('anyGrade')}
          value={filters.grade}
          onChange={(grade) => set({ grade })}
          options={facets.grades.map((g) => ({ ...g, label: t(`grades.${g.value}`) }))}
        />
        <div className="max-sm:col-span-2">
          <Filter
            label={t('narrator')}
            any={t('anyNarrator')}
            value={filters.narrator}
            onChange={(narrator) => set({ narrator })}
            options={narrators}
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
