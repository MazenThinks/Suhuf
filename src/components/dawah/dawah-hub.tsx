'use client';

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
import { type Chip, Chips } from '@/components/ui/chips';
import { FilterSelect } from '@/components/ui/filter-select';
import { Notice } from '@/components/ui/notice';
import { SearchField } from '@/components/ui/search-field';
import { SkeletonLines } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { frontWith, withArrivals } from '@/lib/dawah/arrivals';
import type { DawahFront } from '@/lib/dawah/data';
import { useNewArrivals } from '@/lib/dawah/live';
import { lengthAt, rememberLength, useDawahCatalog } from '@/lib/dawah/load';
import {
  type DawahCatalog,
  type DawahFilters,
  hubHref,
  type ListKind,
  listEntry,
  listsByVideo,
  NO_FILTERS,
  readHub,
  type VideoType,
  videoEntry,
} from '@/lib/dawah/model';
import { type DawahFound, searchDawah } from '@/lib/dawah/search';
import { formatNumber } from '@/lib/format';
import { startAtTop } from '@/lib/start-at-top';
import { useAddressSearch } from '@/lib/use-address-search';
import { Feed } from './feed';
import { KeepUp } from './keep-up';
import { ListCards } from './list-card';
import { LoadFailed } from './load-failed';
import { VideoRow } from './video-row';

const PAGE = 30;
/** Playlists shown before "show more" among the results. */
const LISTS = 6;

const groupTitle = {
  'book-explanation': 'book-explanations',
  podcast: 'podcasts',
  playlist: 'playlists',
} as const satisfies Record<ListKind, string>;

function Part({
  title,
  more,
  children,
}: {
  title: string;
  more?: { href: string; label: string } | false;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {more && (
          <Link
            href={more.href}
            {...startAtTop}
            className="touch-area text-sm text-accent underline underline-offset-4"
          >
            {more.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Each kind of playlist, under the feed. */
function Collections({ front }: { front: DawahFront }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  return front.lists.map(({ kind, total, first }) => (
    <Part
      key={kind}
      title={t(groupTitle[kind])}
      more={
        total > first.length && {
          href: hubHref('', { scholar: null, type: kind }),
          label: t('allOf', { count: formatNumber(total, locale) }),
        }
      }
    >
      <ListCards lists={first} scholars={front.scholars} />
    </Part>
  ));
}

/** What a search found: the playlists, then the videos, a page at a time. */
function Found({
  catalog,
  found,
  address,
}: {
  catalog: DawahCatalog;
  found: DawahFound;
  address: string;
}) {
  const t = useTranslations('Dawah');
  const lists = useMemo(() => listsByVideo(catalog), [catalog]);
  // Back from a video: as long as it was when it was left.
  const [shown, setShown] = useState(() => lengthAt(address) ?? PAGE);
  const [allLists, setAllLists] = useState(() => lengthAt(`${address}#lists`) !== undefined);
  const rows = useRef<HTMLUListElement>(null);
  const cards = allLists ? found.lists : found.lists.slice(0, LISTS);
  return (
    <>
      {found.lists.length > 0 && (
        <section aria-label={t('foundLists')}>
          <ListCards
            lists={cards.map((list) => listEntry(catalog, list))}
            scholars={catalog.scholars}
            mixed
          />
          {cards.length < found.lists.length && (
            <Button
              className="mt-4"
              onClick={() => {
                rememberLength(`${address}#lists`, found.lists.length);
                setAllLists(true);
              }}
            >
              {t('moreLists')}
            </Button>
          )}
        </section>
      )}
      {found.videos.length > 0 && (
        <section aria-label={t('foundVideos')} className="mt-6">
          <ul ref={rows} className="border-t border-rule">
            {found.videos
              .slice(0, shown)
              .flatMap((at) =>
                videoEntry(catalog, lists, at).map((video) => (
                  <VideoRow key={video.id} video={video} scholars={catalog.scholars} />
                )),
              )}
          </ul>
          {found.videos.length > shown && (
            <Button
              className="mt-6"
              onClick={() => {
                rememberLength(address, shown + PAGE);
                setShown(shown + PAGE);
                // On to the first of the new ones, once they are drawn.
                requestAnimationFrame(() =>
                  rows.current?.children[shown]?.querySelector('a')?.focus({ preventScroll: true }),
                );
              }}
            >
              {t('more')}
            </Button>
          )}
        </section>
      )}
    </>
  );
}

type HubProps = {
  front: DawahFront;
  /** The live videos are on: new ones come by themselves. */
  live: boolean;
};

function Hub({ front, live, params }: HubProps & { params: URLSearchParams | null }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const input = useRef<HTMLInputElement>(null);
  const search = useAddressSearch<DawahFilters>(params, readHub, hubHref);
  const { filters } = search;
  const asked = useDeferredValue(search.asked);
  const active = asked !== '' || filters.scholar !== null || filters.type !== null;
  const [touched, setTouched] = useState(false);
  const catalog = useDawahCatalog(active || touched);
  const { taken } = useNewArrivals();
  const library = useMemo(
    () => catalog.data && withArrivals(catalog.data, taken),
    [catalog.data, taken],
  );
  const now = useMemo(() => frontWith(front, taken), [front, taken]);
  const found = useMemo(
    () => (active && library ? searchDawah(library, asked, filters) : null),
    [active, library, asked, filters],
  );
  const clear = () => {
    search.clear(NO_FILTERS);
    input.current?.focus();
  };
  const total = found?.videos.length ?? 0;
  const address = hubHref(asked, filters);
  const types: Chip<VideoType | 'any'>[] = [
    { value: 'any', label: t('anyType') },
    ...front.types.map((value) => ({ value, label: t(`types.${value}`) })),
  ];
  // One column for the feed and for what a search finds, in the middle of the page.
  const column = 'mx-auto w-full max-w-160';

  return (
    <>
      {front.total > 0 && (
        <div className={`${column} mt-6 space-y-4`}>
          <SearchField
            ref={input}
            label={t('searchLabel')}
            placeholder={t('searchPlaceholder')}
            hint={t('searchHint')}
            value={search.query}
            onChange={search.setQuery}
            onFocus={() => setTouched(true)}
          />
          <Chips
            legend={t('type')}
            name="dawah-type"
            value={filters.type === null || filters.type === 'all' ? 'any' : filters.type}
            onChange={(type) => search.set({ type: type === 'any' ? null : type })}
            options={types}
          />
        </div>
      )}

      {front.total === 0 ? (
        <div className={`${column} mt-8`}>
          <Notice kind="empty">{t('emptyLibrary')}</Notice>
        </div>
      ) : !active ? (
        <>
          <Feed front={front} />
          <Collections front={now} />
        </>
      ) : (
        <div className={column}>
          <div className="mt-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
            <div className="w-full max-w-72">
              <FilterSelect
                label={t('scholar')}
                any={t('anyScholar')}
                value={filters.scholar}
                onChange={(scholar) => search.set({ scholar })}
                options={now.scholars.map((s) => ({
                  value: s.id,
                  label: t('option', {
                    name: s.name[locale],
                    count: formatNumber(s.videos, locale),
                  }),
                }))}
              />
            </div>
            {(found === null || total > 0) && (
              <Button size="sm" variant="ghost" onClick={clear}>
                {t('clear')}
              </Button>
            )}
          </div>
          <p role="status" className="mt-3 mb-3 min-h-5 text-sm text-ink-muted">
            {/* While it searches, the lines in the results' place say so. */}
            {found && (
              <>
                {t('found', { count: total, formatted: formatNumber(total, locale) })}
                {found.lists.length > 0 &&
                  `${locale === 'ar' ? '، ' : ', '}${t('listsCount', {
                    count: found.lists.length,
                    formatted: formatNumber(found.lists.length, locale),
                  })}`}
              </>
            )}
          </p>
          {catalog.failed ? (
            <LoadFailed retry={catalog.retry} />
          ) : !found || !library ? (
            <SkeletonLines label={t('searching')} />
          ) : total === 0 ? (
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
          ) : (
            <Found key={address} catalog={library} found={found} address={address} />
          )}
        </div>
      )}

      <div className={column}>
        <KeepUp
          feed="/feeds/dawah.xml"
          channels={front.channels}
          checked={front.checked}
          each
          partial={front.partial}
          live={live}
        />
      </div>
    </>
  );
}

function HubAtAddress(props: HubProps) {
  return <Hub {...props} params={useSearchParams()} />;
}

/**
 * The Dawah section (spec §4.8): search and filters held in the address, the feed, who else there is
 * to follow, and the playlists. The page itself holds what is seen first; the whole library loads
 * when it is first needed.
 */
export function DawahHub(props: HubProps) {
  return (
    <Suspense fallback={<Hub {...props} params={null} />}>
      <HubAtAddress {...props} />
    </Suspense>
  );
}
