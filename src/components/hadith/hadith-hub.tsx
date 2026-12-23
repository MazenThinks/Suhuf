'use client';

import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  type ReactNode,
  type RefObject,
  Suspense,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SearchField } from '@/components/ui/search-field';
import { SkeletonLines } from '@/components/ui/skeleton';
import type { Locale } from '@/i18n/routing';
import { formatNumber } from '@/lib/format';
import type { HadithFacets } from '@/lib/hadith/data';
import {
  lastResults,
  rememberResults,
  useHadithCards,
  useHadithList,
  useHadithTexts,
} from '@/lib/hadith/load';
import {
  type HadithCards,
  type HadithFilters,
  hubHref,
  NO_FILTERS,
  readHub,
} from '@/lib/hadith/model';
import { parseHadithQuery, searchHadiths, textsFor } from '@/lib/hadith/search';
import { useAddressSearch } from '@/lib/use-address-search';
import { Card } from './hadith-card';
import { Filters, MoreFilters } from './hadith-filters';

/** Hadiths shown at first, which the page's own HTML has, and with each press of "Show more". */
const FIRST = 10;
const MORE = 20;
/** As many as it takes to show this many: the first ones, and whole presses. */
const upTo = (count: number) => FIRST + Math.ceil(Math.max(0, count - FIRST) / MORE) * MORE;

/** Some of the Hadiths, once all of them are here, so that they come at once and nothing jumps. */
function Batch({
  ranks,
  first,
  onOpen,
  onHere,
  focus,
}: {
  ranks: readonly number[];
  first: HadithCards;
  onOpen: (id: string) => void;
  /** They are on the page. */
  onHere: () => void;
  /** The first of them takes the focus when it comes: "Show more" was pressed. */
  focus: RefObject<boolean>;
}) {
  const t = useTranslations('Hadith');
  const locale = useLocale() as Locale;
  const { cards, failed, retry } = useHadithCards(locale, ranks, first);
  const start = useRef<HTMLLIElement>(null);
  const here = cards !== null;
  const arrived = useEffectEvent(onHere);
  useEffect(() => {
    if (!here) return;
    arrived();
    if (!focus.current || !start.current) return;
    focus.current = false;
    start.current.querySelector('a')?.focus({ preventScroll: true });
  }, [here, focus]);
  if (failed) {
    return (
      <li>
        <LoadFailed retry={retry} />
      </li>
    );
  }
  if (!cards) {
    return (
      <li>
        <SkeletonLines label={t('loading')} />
      </li>
    );
  }
  return cards.map((card, i) => (
    <li key={card.id} ref={i === 0 ? start : undefined}>
      <Card card={card} onOpen={() => onOpen(card.id)} />
    </li>
  ));
}

function LoadFailed({ retry }: { retry: () => void }) {
  const t = useTranslations('Hadith');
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

/** The Hadiths found, or all of them (`found` null): `ranks` are their places in the card files. */
function Results({
  total,
  found,
  href,
  first,
}: {
  total: number;
  found: { ids: string[]; ranks: number[] } | null;
  href: string;
  first: HadithCards;
}) {
  const t = useTranslations('Hadith');
  // Back from a Hadith: as many as were shown when it was opened, and as far as it.
  const [back] = useState(() => {
    const last = lastResults();
    return last?.href === href ? last : null;
  });
  const [shown, setShown] = useState(() => upTo(back?.shown ?? 0));
  const focus = useRef(false);
  const goTo = useRef(back?.at);
  const onHere = () => {
    const card = goTo.current && document.getElementById(`hadith-${goTo.current}`);
    if (!back || !card) return;
    goTo.current = undefined;
    rememberResults({ ...back, at: '' });
    // After Next's own scroll to the top. The browser's "back" has the place already.
    requestAnimationFrame(() => {
      const { top, bottom } = card.getBoundingClientRect();
      if (bottom < 0 || top > window.innerHeight)
        card.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
  };

  const batches: [from: number, to: number][] = [];
  for (let from = 0; from < Math.min(shown, total); ) {
    const to = from === 0 ? FIRST : from + MORE;
    batches.push([from, Math.min(to, total)]);
    from = to;
  }
  return (
    <>
      <ul className="mt-3 space-y-4">
        {batches.map(([from, to]) => (
          <Batch
            key={from}
            ranks={
              found
                ? found.ranks.slice(from, to)
                : Array.from({ length: to - from }, (_, n) => from + n)
            }
            first={first}
            onOpen={(id) => rememberResults({ href, ids: found?.ids ?? null, shown, at: id })}
            onHere={onHere}
            focus={focus}
          />
        ))}
      </ul>
      {total > shown && (
        <Button
          className="mt-6"
          onClick={() => {
            focus.current = true;
            setShown(shown + MORE);
          }}
        >
          {t('more')}
        </Button>
      )}
    </>
  );
}

const subscribeNever = () => () => {};

/**
 * Before the page's scripts arrive, an address that asks for something ("?topic=5") hides the ten
 * Hadiths the page came with, which aren't its answer. Only in the page's own HTML.
 */
function AskedScript() {
  const inBrowser = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  if (inBrowser) return null;
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script of our own.
      dangerouslySetInnerHTML={{
        __html:
          "if(location.search.length>1)document.currentScript.parentElement.style.visibility='hidden'",
      }}
    />
  );
}

type HubProps = { facets: HadithFacets; first: HadithCards };

/** The section's page for one address: the search and the filters it holds, and what they find. */
function Hub({ facets, first, params }: HubProps & { params: URLSearchParams | null }) {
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
  const reach = () => setTouched(true);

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
  const found = useMemo(() => {
    if (!active || !ready || !listed) return null;
    const lines = searchHadiths(
      listed,
      { ar: arabicTexts, en: englishTexts },
      parsed,
      filters,
    ).flatMap((at) => listed.hadiths[at] ?? []);
    return { ids: lines.map((line) => line.id), ranks: lines.map((line) => line.rank) };
  }, [active, ready, listed, arabicTexts, englishTexts, parsed, filters]);
  const total = active ? (found?.ids.length ?? null) : facets.total;
  const href = hubHref(search, filters);

  // Another choice made from beside the Hadiths, far down the page: they begin again at its top.
  const top = useRef<HTMLDivElement>(null);
  const before = useRef(href);
  useLayoutEffect(() => {
    if (before.current === href) return;
    before.current = href;
    if ((top.current?.getBoundingClientRect().top ?? 0) < 0)
      top.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [href]);

  const clear = () => {
    clearAll(NO_FILTERS);
    inputRef.current?.focus();
  };

  return (
    <div className="mt-5 md:mt-8 md:grid md:grid-cols-[15.5rem_minmax(0,1fr)] md:gap-x-8">
      <div className="md:col-start-2">
        <SearchField
          ref={inputRef}
          label={t('searchLabel')}
          placeholder={t('searchPlaceholder')}
          hint={t('searchHint')}
          value={query}
          onChange={setQuery}
          onFocus={reach}
          wide
        />
      </div>
      <div className="hadith-side follows-header max-md:mt-3 md:col-start-1 md:row-span-2 md:row-start-1">
        <Filters facets={facets} list={listed} filters={filters} set={set} onReach={reach} />
      </div>

      <div ref={top} className="min-w-0 scroll-mt-20 max-md:mt-1 md:col-start-2 md:mt-4">
        <h2 className="sr-only">{t('listLabel')}</h2>
        <search aria-label={t('moreFilters')} onFocus={reach} onPointerEnter={reach}>
          <MoreFilters
            facets={facets}
            list={listed}
            filters={filters}
            set={set}
            count={
              <div className="flex flex-wrap items-center gap-x-3">
                <p role="status" className="text-sm font-semibold">
                  {/* While it searches, the lines in the results' place say so. */}
                  {total !== null &&
                    t('count', { count: total, formatted: formatNumber(total, locale) })}
                </p>
                {active && total !== 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t('clear')}
                    onClick={clear}
                    className="-ms-3 text-accent"
                  >
                    {t('clearShort')}
                  </Button>
                )}
              </div>
            }
          />
        </search>
        <Shown
          failed={failed.length > 0}
          retry={() => {
            for (const file of failed) file.retry();
          }}
          clear={clear}
          empty={total === 0}
        >
          {total !== null && (
            <Results key={href} total={total} found={found} href={href} first={first} />
          )}
        </Shown>
      </div>
    </div>
  );
}

function Shown({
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
      <div className="mt-4">
        <LoadFailed retry={retry} />
      </div>
    );
  }
  if (empty) {
    return (
      <div className="mt-4">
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
      </div>
    );
  }
  return children ? (
    <div>
      <AskedScript />
      {children}
    </div>
  ) : (
    <div className="mt-4">
      <SkeletonLines label={t('searching')} />
    </div>
  );
}

function HubAtAddress(props: HubProps) {
  return <Hub {...props} params={useSearchParams()} />;
}

/**
 * The Hadith section's main screen (spec §4.12; redesigned in the owner's thirtieth pass): the
 * Hadiths themselves, to read where they stand, with the search above them and the topics,
 * collections, gradings and narrators beside them (a row each on a phone). What is asked for is in
 * the address. The page itself holds the first ten; more come ten to a file, the list the filters
 * need when one is reached for, and the texts to search when something is searched
 * (lib/hadith/model.ts).
 */
export function HadithHub(props: HubProps) {
  return (
    <Suspense fallback={<Hub {...props} params={null} />}>
      <HubAtAddress {...props} />
    </Suspense>
  );
}
