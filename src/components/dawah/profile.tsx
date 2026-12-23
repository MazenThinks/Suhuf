'use client';

import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, useDeferredValue, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Chips } from '@/components/ui/chips';
import { FilterSelect } from '@/components/ui/filter-select';
import { Notice } from '@/components/ui/notice';
import { SearchField } from '@/components/ui/search-field';
import { SkeletonLines } from '@/components/ui/skeleton';
import type { Locale } from '@/i18n/routing';
import { profileWith, withArrivals } from '@/lib/dawah/arrivals';
import type { ProfileFront } from '@/lib/dawah/data';
import { useNewArrivals } from '@/lib/dawah/live';
import { lengthAt, rememberLength, useScholarFile } from '@/lib/dawah/load';
import {
  type Arrival,
  isShort,
  LIST_KINDS,
  listEntry,
  listsByVideo,
  NO_PROFILE_FILTERS,
  PROFILE_ROWS,
  type ProfileFilters,
  profileHref,
  readProfile,
  videoEntry,
  youtubeChannel,
} from '@/lib/dawah/model';
import { searchDawah } from '@/lib/dawah/search';
import { formatNumber } from '@/lib/format';
import { useAddressSearch } from '@/lib/use-address-search';
import { FollowButton } from './follow-button';
import { OutLink } from './links';
import { ListCards } from './list-card';
import { LoadFailed } from './load-failed';
import { Day, VideoRow } from './video-row';

/** Where their videos come from: each channel on YouTube, and to follow by itself if there are more. */
function Channels({ front }: { front: ProfileFront }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  return (
    <section aria-labelledby="channels" className="min-w-0">
      <h2 id="channels" className="font-semibold">
        {t('channels')}
      </h2>
      <ul className="mt-2 divide-y divide-rule border-y border-rule">
        {front.channels.map((channel) => (
          <li
            key={channel.id}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3"
          >
            <div className="min-w-0 flex-1 basis-40">
              <OutLink href={youtubeChannel(channel.id)}>
                {t.rich('channelOnYoutube', { title: () => <bdi dir="auto">{channel.title}</bdi> })}
              </OutLink>
              <p className="mt-0.5 text-xs text-ink-muted">
                {t('videosCount', {
                  count: channel.videos,
                  formatted: formatNumber(channel.videos, locale),
                })}
              </p>
            </div>
            {front.channels.length > 1 && (
              <FollowButton ids={[channel.id]} name={channel.title} channels={front.all} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** How much there is of theirs, and the day of the latest: beside their name. */
export function ProfileFacts({ front: built }: { front: ProfileFront }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const { taken } = useNewArrivals();
  const { total, listTotal, latest } = profileWith(built, taken);
  return (
    <p className="dotted-list mt-0.5 flex flex-wrap text-ink-muted">
      <span>{t('videosCount', { count: total, formatted: formatNumber(total, locale) })}</span>
      {listTotal > 0 && (
        <span>
          {t('listsCount', { count: listTotal, formatted: formatNumber(listTotal, locale) })}
        </span>
      )}
      {latest && <span>{t.rich('lastVideo', { date: () => <Day day={latest} /> })}</span>}
    </p>
  );
}

type ShelfProps = {
  front: ProfileFront;
  /** What came since the page was built. */
  taken: readonly Arrival[];
};

function Shelf({ front, taken, params }: ShelfProps & { params: URLSearchParams | null }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const write = useMemo(
    () => (query: string, filters: ProfileFilters) => profileHref(front.id, query, filters),
    [front.id],
  );
  const search = useAddressSearch<ProfileFilters>(params, readProfile, write);
  const asked = useDeferredValue(search.asked);
  const { tab, channel, oldest } = search.filters;
  const input = useRef<HTMLInputElement>(null);
  const rows = useRef<HTMLUListElement>(null);
  const [touched, setTouched] = useState(false);

  const address = profileHref(front.id, asked, search.filters);
  const [lengths, setLengths] = useState<Record<string, number>>({});
  const shown = lengths[address] ?? lengthAt(address) ?? PROFILE_ROWS;
  const kind = LIST_KINDS.find((each) => each === tab) ?? null;
  const total = front.tabs.find((each) => each.tab === tab)?.count ?? 0;
  const inPage = kind
    ? front.lists.filter((list) => list.kind === kind)
    : tab === 'videos'
      ? front.videos
      : [];
  // What the page came with is enough until something is asked of it.
  const plain = !asked && !channel && !oldest;
  const file = useScholarFile(
    front.id,
    touched || !plain || inPage.length < Math.min(total, shown),
  );
  const catalog = useMemo(() => file.data && withArrivals(file.data, taken), [file.data, taken]);
  const found = useMemo(() => {
    if (!catalog) return null;
    const result = searchDawah(catalog, asked, { scholar: front.id, type: kind });
    if (kind) return { lists: result.lists.filter((list) => list.kind === kind), videos: [] };
    const videos = result.videos.filter((at) => {
      const video = catalog.videos[at];
      return (
        video !== undefined &&
        isShort(video) === (tab === 'short') &&
        (channel === null || video.channel === channel)
      );
    });
    // Those whose day isn't known stay last, whichever way.
    const dated = (at: number) => (catalog.videos[at]?.published ? 1 : 0);
    if (oldest) videos.sort((a, b) => dated(b) - dated(a) || b - a);
    return { lists: [], videos };
  }, [catalog, asked, front.id, kind, tab, channel, oldest]);
  const byVideo = useMemo(() => (catalog ? listsByVideo(catalog) : null), [catalog]);

  const count = found ? (kind ? found.lists.length : found.videos.length) : plain ? total : null;
  const lists =
    found && catalog
      ? found.lists.map((list) => listEntry(catalog, list))
      : front.lists.filter((list) => list.kind === kind);
  const videos =
    found && catalog && byVideo
      ? found.videos.slice(0, shown).flatMap((at) => videoEntry(catalog, byVideo, at))
      : tab === 'videos'
        ? front.videos
        : [];
  const drawn = kind ? lists.length : videos.length;
  const waiting = !found && !(plain && drawn > 0);
  const scholars = catalog?.scholars ?? [front];
  const clear = () => {
    search.clear({ ...NO_PROFILE_FILTERS, tab });
    input.current?.focus();
  };

  return (
    <div className="min-w-0">
      <Chips
        legend={t('tabsLegend')}
        name="dawah-tab"
        value={tab}
        onChange={(next) => search.set({ tab: next, channel: null })}
        options={front.tabs.map((each) => ({
          value: each.tab,
          label: t(`tabs.${each.tab}`),
          count: formatNumber(each.count, locale),
        }))}
      />
      <div className="mt-4">
        <SearchField
          ref={input}
          label={t('profileSearch', { name: front.name[locale] })}
          placeholder={t('profileSearch', { name: front.name[locale] })}
          hint={t('searchHint')}
          value={search.query}
          onChange={search.setQuery}
          onFocus={() => setTouched(true)}
        />
      </div>
      {!kind && (
        <div className="mt-3 grid max-w-reading grid-cols-2 gap-3">
          <FilterSelect<'oldest'>
            label={t('order')}
            any={t('newestFirst')}
            value={oldest ? 'oldest' : null}
            onChange={(order) => search.set({ oldest: order !== null })}
            options={[{ value: 'oldest', label: t('oldestFirst') }]}
          />
          {front.channels.length > 1 && (
            <FilterSelect
              label={t('channel')}
              any={t('anyScholar')}
              value={channel}
              onChange={(next) => search.set({ channel: next })}
              options={front.channels.map(({ id, title }) => ({ value: id, label: title }))}
            />
          )}
        </div>
      )}
      <div className="mt-4 flex min-h-8 flex-wrap items-center justify-between gap-x-4">
        <p role="status" className="text-sm text-ink-muted">
          {count !== null &&
            t(kind ? 'listsCount' : 'found', { count, formatted: formatNumber(count, locale) })}
        </p>
        {(!plain || search.query) && count !== 0 && (
          <Button size="sm" variant="ghost" onClick={clear}>
            {t('clear')}
          </Button>
        )}
      </div>
      {waiting ? (
        file.failed ? (
          <LoadFailed retry={file.retry} />
        ) : (
          <SkeletonLines label={t('loading')} />
        )
      ) : count === 0 ? (
        <Notice
          kind="empty"
          action={
            <Button size="sm" onClick={clear}>
              {t('clear')}
            </Button>
          }
        >
          {t('profileEmpty')}
        </Notice>
      ) : kind ? (
        <ListCards lists={lists} scholars={scholars} />
      ) : (
        <ul ref={rows} className="mt-1 border-t border-rule">
          {videos.map((video) => (
            <VideoRow key={video.id} video={video} scholars={scholars} own={front.id} />
          ))}
        </ul>
      )}
      {!waiting && file.failed && (
        <div className="mt-4">
          <LoadFailed retry={file.retry} />
        </div>
      )}
      {!waiting && !kind && found && found.videos.length > shown && (
        <Button
          className="mt-6"
          onClick={() => {
            rememberLength(address, shown + PROFILE_ROWS);
            setLengths({ ...lengths, [address]: shown + PROFILE_ROWS });
            requestAnimationFrame(() =>
              rows.current?.children[shown]?.querySelector('a')?.focus({ preventScroll: true }),
            );
          }}
        >
          {t('more')}
        </Button>
      )}
    </div>
  );
}

function ShelfAtAddress(props: ShelfProps) {
  return <Shelf {...props} params={useSearchParams()} />;
}

/**
 * A scholar's page under its heading: their videos from every channel, their Shorts, and the lists
 * and shows they are in, each in a tab; searched, narrowed to a channel and turned around, all of it
 * in the address. The page holds the latest; the rest comes from the scholar's own file.
 */
export function Profile({ front: built }: { front: ProfileFront }) {
  const { taken } = useNewArrivals();
  const front = useMemo(() => profileWith(built, taken), [built, taken]);
  return (
    <div className="mt-8 grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,42.5rem)_19rem] lg:justify-between">
      <Suspense fallback={<Shelf front={front} taken={taken} params={null} />}>
        <ShelfAtAddress front={front} taken={taken} />
      </Suspense>
      <Channels front={front} />
    </div>
  );
}
