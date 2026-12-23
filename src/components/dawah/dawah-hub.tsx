'use client';

import { SlidersHorizontal } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, useDeferredValue, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { type Choice, Choices } from '@/components/ui/choices';
import { FilterSelect } from '@/components/ui/filter-select';
import { Notice } from '@/components/ui/notice';
import { SearchField } from '@/components/ui/search-field';
import { SegmentedControl } from '@/components/ui/segmented';
import { SkeletonLines } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { frontWith, withArrivals } from '@/lib/dawah/arrivals';
import type { DawahFront } from '@/lib/dawah/data';
import { isFollowed } from '@/lib/dawah/follows';
import { useNewArrivals } from '@/lib/dawah/live';
import { lengthAt, rememberLength, useDawahCatalog } from '@/lib/dawah/load';
import {
  type DawahCatalog,
  type DawahFilters,
  hubHref,
  listEntry,
  listHref,
  listsByVideo,
  NO_FILTERS,
  readHub,
  type VideoType,
  videoEntry,
} from '@/lib/dawah/model';
import { type DawahFound, isNamed, searchDawah } from '@/lib/dawah/search';
import { choose, useDawahChoices } from '@/lib/dawah/seen';
import { formatNumber } from '@/lib/format';
import { startAtTop } from '@/lib/start-at-top';
import { useAddressSearch } from '@/lib/use-address-search';
import { Feed, OwnFeedScript, useWhose, type Whose } from './feed';
import { KeepUp } from './keep-up';
import { ListRows } from './list-row';
import { LoadFailed } from './load-failed';
import { Beside, Directory, FewPeople, FollowedRow } from './people';
import { PicturesSwitch } from './picture';
import { PLAY_NOTE } from './post';
import { TitleText } from './titles';
import { Day, VideoRow } from './video-row';

const PAGE = 30;
/** Playlists, and people, shown before the videos a search found. */
const LISTS = 4;

/** The newest books, podcasts and playlists beside the feed. */
function Series({ front, className }: { front: DawahFront; className?: string }) {
  const t = useTranslations('Dawah');
  const newest = front.lists
    .flatMap((group) => group.first)
    .sort((a, b) => ((a.last ?? '') < (b.last ?? '') ? 1 : -1))
    .slice(0, 4);
  if (newest.length === 0) return null;
  return (
    <Beside title={t('series')} className={className}>
      <ul className="dawah-series mt-1">
        {newest.map((list) => (
          <li key={list.id} className="border-b border-rule last:border-0">
            <Link
              href={listHref(list.id)}
              {...startAtTop}
              prefetch={false}
              className="group block min-h-11 py-2.5"
            >
              <span className="line-clamp-2 text-sm font-semibold group-hover:text-accent">
                <TitleText title={list.title} />
              </span>
              <span className="dotted-list mt-0.5 flex flex-wrap text-xs text-ink-muted">
                <span>{t(`kinds.${list.kind}`)}</span>
                {list.last && (
                  <span>
                    <Day day={list.last} />
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Beside>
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
  const locale = useLocale() as Locale;
  const lists = useMemo(() => listsByVideo(catalog), [catalog]);
  // Back from a video: as long as it was when it was left.
  const [shown, setShown] = useState(() => lengthAt(address) ?? PAGE);
  const [allLists, setAllLists] = useState(() => lengthAt(`${address}#lists`) !== undefined);
  const rows = useRef<HTMLUListElement>(null);
  const some = allLists ? found.lists : found.lists.slice(0, LISTS);
  return (
    <>
      {some.length > 0 && (
        <section aria-label={t('foundLists')}>
          <ListRows
            lists={some.map((list) => listEntry(catalog, list))}
            scholars={catalog.scholars}
            mixed
          />
          {some.length < found.lists.length && (
            <Button
              size="sm"
              className="my-3"
              onClick={() => {
                rememberLength(`${address}#lists`, found.lists.length);
                setAllLists(true);
              }}
            >
              {t('allLists', { count: formatNumber(found.lists.length, locale) })}
            </Button>
          )}
        </section>
      )}
      <section aria-label={t('foundVideos')}>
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
    </>
  );
}

type HubProps = {
  front: DawahFront;
  /** The live videos are on: new ones come by themselves. */
  live: boolean;
};

const OPTIONS = 'dawah-options';

function Hub({ front, live, params }: HubProps & { params: URLSearchParams | null }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const input = useRef<HTMLInputElement>(null);
  const search = useAddressSearch<DawahFilters>(params, readHub, hubHref);
  const { filters } = search;
  const asked = useDeferredValue(search.asked);
  const searching = asked !== '' || filters.scholar !== null || filters.type === 'all';
  const view = searching ? 'found' : (filters.view ?? 'feed');
  const type = filters.type === 'all' ? null : filters.type;

  const { opened, whose, choose: chooseWhose } = useWhose();
  const { follows, shorts } = useDawahChoices();
  const [options, setOptions] = useState(false);
  const [soon, setSoon] = useState(false);
  const [touched, setTouched] = useState(false);

  const arriving = useNewArrivals();
  const { taken } = arriving;
  const now = useMemo(() => frontWith(front, taken), [front, taken]);
  const catalog = useDawahCatalog(searching || touched);
  const library = useMemo(
    () => catalog.data && withArrivals(catalog.data, taken),
    [catalog.data, taken],
  );
  const found = useMemo(
    () => (searching && library ? searchDawah(library, asked, filters) : null),
    [searching, library, asked, filters],
  );
  const total = found?.videos.length ?? 0;
  const people = type || filters.scholar ? [] : now.sources.filter((s) => isNamed(s.name, asked));
  const address = hubHref(asked, filters);
  const clear = () => {
    search.clear(NO_FILTERS);
    input.current?.focus();
  };
  const showWhose = (next: Whose | 'discover') => {
    if (next !== 'discover') chooseWhose(next);
    search.set(next === 'discover' ? { view: next, type: null } : { view: null });
  };

  const types: Choice<VideoType | 'any'>[] = [
    { value: 'any', label: t('anyType') },
    ...front.types.map((value) => ({ value, label: t(`types.${value}`) })),
  ];
  const follow = (ids: readonly string[], by: readonly string[]) =>
    ids.every((id) => isFollowed(by, id, front.channels));
  const mine = now.sources.filter((source) => follow(source.follow, follows));
  // Suggested as the page opened; one followed since then stays where it is, and says so.
  const others = now.sources.filter((source) => !follow(source.follow, opened ?? []));

  // Not theirs yet: hidden from the first paint for someone whose page is another (OwnFeedScript).
  const own = { 'data-feed-first': opened ? undefined : '' };
  // The feed in the middle of the window; from 1280px a quiet column on each side.
  const column = 'mx-auto w-full max-w-160 min-w-0 rails:col-start-2';
  const beside = cx(
    'mx-auto w-full max-w-160 min-w-0 space-y-8 dawah-side follows-header rails:row-start-1',
    view !== 'feed' && 'max-rails:hidden',
  );

  if (front.total === 0) {
    return (
      <div className={`${column} mt-8`}>
        <Notice kind="empty">{t('emptyLibrary')}</Notice>
      </div>
    );
  }
  return (
    <div className="mt-5 grid gap-y-10 rails:grid-cols-[minmax(0,1fr)_40rem_minmax(0,1fr)] rails:gap-x-10">
      <OwnFeedScript />
      <div className={column}>
        <SearchField
          ref={input}
          label={t('searchLabel')}
          placeholder={t('searchPlaceholder')}
          hint={t('searchHint')}
          value={search.query}
          onChange={search.setQuery}
          onFocus={() => setTouched(true)}
          wide
        />
        <div {...own}>
          <div className="mt-3 flex min-h-11 items-center gap-3 sm:gap-4">
            {view === 'found' ? (
              <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <div className="flex flex-wrap items-center gap-x-3">
                  <p role="status" className="text-sm font-semibold">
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
                  {(found === null || total > 0 || people.length > 0) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={t('clear')}
                      onClick={clear}
                      className="-ms-3"
                    >
                      {t('clearShort')}
                    </Button>
                  )}
                </div>
                <div className="w-full sm:w-52">
                  <FilterSelect
                    quiet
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
              </div>
            ) : (
              <SegmentedControl<Whose | 'discover'>
                fill="phone"
                legend={t('feedOf')}
                name="dawah-feed"
                value={view === 'discover' ? view : whose}
                onChange={showWhose}
                options={(['following', 'all', 'discover'] as const).map((value) => ({
                  value,
                  label: t(`modes.${value}`),
                }))}
              />
            )}
            {view === 'feed' && type !== 'short' && (
              <Switch
                checked={shorts}
                onChange={(on) => choose({ shorts: on })}
                className="ms-auto max-sm:hidden"
              >
                {t('showShorts')}
              </Switch>
            )}
            {view !== 'discover' && (
              <Button
                variant="ghost"
                title={t('options')}
                aria-label={t('options')}
                aria-expanded={options}
                aria-controls={OPTIONS}
                onClick={() => setOptions(!options)}
                className={cx(
                  '-me-2 size-10 shrink-0 px-0! aria-expanded:text-accent',
                  (view !== 'feed' || type === 'short') && 'ms-auto',
                )}
              >
                <SlidersHorizontal aria-hidden="true" strokeWidth={1.5} className="size-5" />
              </Button>
            )}
          </div>
          <div
            id={OPTIONS}
            hidden={!options || view === 'discover'}
            className="mt-2 rounded-sheet border border-rule bg-paper-raised p-4"
          >
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pointer-coarse:gap-y-5">
              {view === 'feed' && type !== 'short' && (
                <Switch
                  checked={shorts}
                  onChange={(on) => choose({ shorts: on })}
                  className="sm:hidden"
                >
                  {t('showShorts')}
                </Switch>
              )}
              <PicturesSwitch />
            </div>
            <p id={PLAY_NOTE} className="mt-3 text-sm text-ink-muted">
              {t('feedNote')}
            </p>
          </div>
          {view !== 'discover' && (
            <search
              aria-label={t('type')}
              className="mt-2 block md:mt-3"
              onPointerEnter={() => setSoon(true)}
              onFocus={() => setSoon(true)}
            >
              <Choices
                legend={t('type')}
                name="dawah-type"
                value={type ?? 'any'}
                onChange={(next) => search.set({ type: next === 'any' ? null : next })}
                options={types}
              />
            </search>
          )}

          <div className="mt-4">
            {view === 'discover' ? (
              <section aria-labelledby="dawah-discover">
                <h2 id="dawah-discover" className="sr-only">
                  {t('discover')}
                </h2>
                <p className="mb-3 text-sm text-ink-muted">{t('discoverNote')}</p>
                <Directory
                  sources={now.sources}
                  scholars={front.scholars}
                  channels={front.channels}
                />
              </section>
            ) : view === 'feed' ? (
              <Feed
                front={now}
                whose={whose}
                type={type}
                opened={opened !== null}
                soon={soon}
                arriving={arriving}
                onEveryone={() => showWhose('all')}
                onDiscover={() => showWhose('discover')}
              >
                {whose === 'following' && (
                  <div className="mb-4">
                    <FollowedRow sources={mine} />
                  </div>
                )}
              </Feed>
            ) : (
              // One list, from who to what: the rule under a group is the one over the next.
              <div className="*:not-first:-mt-px">
                {people.length > 0 && (
                  <section aria-label={t('foundPeople')}>
                    <Directory
                      sources={people.slice(0, LISTS)}
                      scholars={front.scholars}
                      channels={front.channels}
                    />
                  </section>
                )}
                {catalog.failed ? (
                  <LoadFailed retry={catalog.retry} />
                ) : !found || !library ? (
                  <SkeletonLines label={t('searching')} />
                ) : total === 0 && people.length === 0 ? (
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
                  total > 0 && (
                    <Found key={address} catalog={library} found={found} address={address} />
                  )
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div {...own} className={cx(beside, 'rails:col-start-3')}>
        {others.length > 0 && (
          <FewPeople
            suggest
            title={t('discover')}
            sources={others}
            channels={front.channels}
            more={t('seeAll')}
            className={view === 'discover' ? 'rails:hidden' : undefined}
          />
        )}
      </div>
      <div {...own} className={cx(beside, 'rails:col-start-1')}>
        {opened && mine.length > 0 && (
          <FewPeople
            title={t('mine')}
            sources={mine}
            channels={front.channels}
            more={t('manage')}
            className="max-rails:hidden"
          />
        )}
        <Series front={now} />
      </div>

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
    </div>
  );
}

function HubAtAddress(props: HubProps) {
  return <Hub {...props} params={useSearchParams()} />;
}

/**
 * The Dawah section's one screen (spec §4.8; the owner's thirty-second pass): the latest videos as
 * posts in the middle, from those followed or from everyone, narrowed in place to a kind; who there
 * is to follow; and what a search finds. All that is asked for is in the address. The page itself
 * holds what is seen first; the whole library loads when it is first needed.
 */
export function DawahHub(props: HubProps) {
  return (
    <Suspense fallback={<Hub {...props} params={null} />}>
      <HubAtAddress {...props} />
    </Suspense>
  );
}
