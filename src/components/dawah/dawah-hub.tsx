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
import { FilterSelect } from '@/components/ui/filter-select';
import { Monogram } from '@/components/ui/monogram';
import { Notice } from '@/components/ui/notice';
import { SearchField } from '@/components/ui/search-field';
import { SkeletonLines } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import type { DawahFront } from '@/lib/dawah/data';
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
  scholarHref,
  type VideoType,
  videoEntry,
} from '@/lib/dawah/model';
import { type DawahFound, searchDawah } from '@/lib/dawah/search';
import { useSeenBefore } from '@/lib/dawah/seen';
import { formatNumber } from '@/lib/format';
import { startAtTop } from '@/lib/start-at-top';
import { useAddressSearch } from '@/lib/use-address-search';
import { Follow } from './follow';
import { ListCards } from './list-card';
import { PicturesSwitch } from './picture';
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

/** The way in without a search: the latest, the scholars, then each kind of playlist. */
function Front({ front }: { front: DawahFront }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const before = useSeenBefore(front.latest);
  const arrived = before === null ? 0 : front.arrivals.filter((added) => added > before).length;
  const number = (value: number) => formatNumber(value, locale);
  return (
    <>
      {front.total === 0 ? (
        <div className="mt-8">
          <Notice kind="empty">{t('emptyLibrary')}</Notice>
        </div>
      ) : (
        <Part
          title={t('latest')}
          more={
            front.total > front.recent.length && {
              href: hubHref('', { scholar: null, type: 'all' }),
              label: t('allVideos'),
            }
          }
        >
          {arrived > 0 && (
            <p className="mt-1 text-sm text-accent">
              {t('newSince', {
                formatted: `${number(arrived)}${arrived === front.arrivals.length ? '+' : ''}`,
              })}
            </p>
          )}
          <ul className="mt-3 border-t border-rule">
            {front.recent.map((video) => (
              <VideoRow
                key={video.id}
                video={video}
                scholars={front.scholars}
                isNew={before !== null && video.added > before}
              />
            ))}
          </ul>
        </Part>
      )}

      <Part title={t('scholars')}>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {front.scholars.map((scholar) => {
            const name = locale === 'ar' ? scholar.name.ar : scholar.name.en;
            return (
              <li key={scholar.id}>
                <Link
                  href={scholarHref(scholar.id)}
                  className="flex h-full items-center gap-3 rounded-sheet border border-rule bg-paper-raised p-4 transition-colors duration-150 hover:border-accent"
                >
                  <Monogram name={name} />
                  <span className="min-w-0">
                    <span className="block font-semibold wrap-break-word">{name}</span>
                    <span className="flex flex-wrap gap-x-3 text-sm text-ink-muted">
                      <span>
                        {t('videosCount', {
                          count: scholar.videos,
                          formatted: number(scholar.videos),
                        })}
                      </span>
                      {scholar.lists > 0 && (
                        <span>
                          {t('listsCount', {
                            count: scholar.lists,
                            formatted: number(scholar.lists),
                          })}
                        </span>
                      )}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Part>

      {front.lists.map(({ kind, total, first }) => (
        <Part
          key={kind}
          title={t(groupTitle[kind])}
          more={
            total > first.length && {
              href: hubHref('', { scholar: null, type: kind }),
              label: t('allOf', { count: number(total) }),
            }
          }
        >
          <ListCards lists={first} scholars={front.scholars} />
        </Part>
      ))}
    </>
  );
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

function Hub({ front, params }: { front: DawahFront; params: URLSearchParams | null }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const input = useRef<HTMLInputElement>(null);
  const search = useAddressSearch<DawahFilters>(params, readHub, hubHref);
  const { filters } = search;
  const asked = useDeferredValue(search.asked);
  const active = asked !== '' || filters.scholar !== null || filters.type !== null;
  const [touched, setTouched] = useState(false);
  const catalog = useDawahCatalog(active || touched);
  const found = useMemo(
    () => (active && catalog.data ? searchDawah(catalog.data, asked, filters) : null),
    [active, catalog.data, asked, filters],
  );
  const clear = () => {
    search.clear(NO_FILTERS);
    input.current?.focus();
  };
  const option = (label: string, count: number) =>
    t('option', { name: label, count: formatNumber(count, locale) });
  const total = found?.videos.length ?? 0;
  const address = hubHref(asked, filters);

  return (
    <>
      {front.total > 0 && (
        <div className="mt-8">
          <SearchField
            ref={input}
            label={t('searchLabel')}
            placeholder={t('searchPlaceholder')}
            hint={t('searchHint')}
            value={search.query}
            onChange={search.setQuery}
            onFocus={() => setTouched(true)}
          />
          <fieldset
            className="mt-4 grid max-w-reading grid-cols-2 gap-3"
            onFocus={() => setTouched(true)}
          >
            <legend className="sr-only">{t('filtersLegend')}</legend>
            <FilterSelect
              label={t('scholar')}
              any={t('anyScholar')}
              value={filters.scholar}
              onChange={(scholar) => search.set({ scholar })}
              options={front.scholars.map((s) => ({
                value: s.id,
                label: option(locale === 'ar' ? s.name.ar : s.name.en, s.videos),
              }))}
            />
            <FilterSelect<VideoType>
              label={t('type')}
              any={t('anyType')}
              value={filters.type === 'all' ? null : filters.type}
              onChange={(type) => search.set({ type })}
              options={front.types.map(({ value, count }) => ({
                value,
                label: option(t(`types.${value}`), count),
              }))}
            />
          </fieldset>
          <div className="mt-5">
            <PicturesSwitch />
          </div>
        </div>
      )}

      {!active ? (
        <Front front={front} />
      ) : (
        <>
          <div className="mt-6 flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p role="status" className="text-sm text-ink-muted">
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
            {(found === null || total > 0) && (
              <Button size="sm" variant="ghost" onClick={clear}>
                {t('clear')}
              </Button>
            )}
          </div>
          {catalog.failed ? (
            <Notice
              kind="error"
              action={
                <Button size="sm" onClick={catalog.retry}>
                  {t('retry')}
                </Button>
              }
            >
              {t('loadFailed')}
            </Notice>
          ) : !found || !catalog.data ? (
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
            <Found key={address} catalog={catalog.data} found={found} address={address} />
          )}
        </>
      )}

      <Follow
        feed="/feeds/dawah.xml"
        channels={front.scholars.flatMap((scholar) => scholar.channels)}
        checked={front.checked}
        partial={front.scholars.some((scholar) => scholar.partial)}
      />
    </>
  );
}

function HubAtAddress({ front }: { front: DawahFront }) {
  return <Hub front={front} params={useSearchParams()} />;
}

/**
 * The Dawah section (spec §4.8): search and filters held in the address, the latest videos, the
 * scholars and their playlists. The page itself holds what is seen first; the whole library loads
 * when it is first needed.
 */
export function DawahHub({ front }: { front: DawahFront }) {
  return (
    <Suspense fallback={<Hub front={front} params={null} />}>
      <HubAtAddress front={front} />
    </Suspense>
  );
}
