'use client';

import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SkeletonLines } from '@/components/ui/skeleton';
import type { Locale } from '@/i18n/routing';
import { withArrivals } from '@/lib/dawah/arrivals';
import { useNewArrivals } from '@/lib/dawah/live';
import { lengthAt, rememberLength, useListFile } from '@/lib/dawah/load';
import {
  type DawahCatalog,
  type DawahList,
  listEntry,
  listHref,
  listsByVideo,
  videoEntry,
  youtubeChannel,
  youtubeList,
} from '@/lib/dawah/model';
import { formatNumber } from '@/lib/format';
import { useStartAtTop } from '@/lib/start-at-top';
import { FollowButton } from './follow-button';
import { BackLink, OutLink } from './links';
import { LoadFailed } from './load-failed';
import { plainTitle, ScholarNames, TitleText } from './titles';
import { Day, Tag, VideoRow } from './video-row';
import { useDocumentTitle } from './watch';

const PAGE = 50;

function ListView({ catalog, list }: { catalog: DawahCatalog; list: DawahList }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const lists = useMemo(() => listsByVideo(catalog), [catalog]);
  const { count, last } = listEntry(catalog, list);
  const [shown, setShown] = useState(() => lengthAt(listHref(list.id)) ?? PAGE);
  const rows = useRef<HTMLOListElement>(null);
  useDocumentTitle(plainTitle(list.title, locale));
  return (
    <>
      <Tag>{t(`kinds.${list.kind}`)}</Tag>
      <h1 className="mt-2 text-xl font-semibold leading-relaxed wrap-break-word md:text-2xl md:leading-relaxed">
        <TitleText title={list.title} />
      </h1>
      {list.book && (
        <p className="mt-1">
          {t.rich('book', { title: () => <TitleText title={list.book ?? { ar: '', en: null }} /> })}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-ink-muted pointer-coarse:gap-y-5">
        <span>
          <ScholarNames ids={list.scholars} scholars={catalog.scholars} links />
        </span>
        <span className="text-sm">
          {t('videosCount', { count, formatted: formatNumber(count, locale) })}
        </span>
        {last && (
          <span className="text-sm">{t.rich('lastVideo', { date: () => <Day day={last} /> })}</span>
        )}
        {list.channels.length > 0 && (
          <FollowButton
            ids={list.channels.map((channel) => channel.id)}
            name={plainTitle(list.title, locale)}
            channels={catalog.channels}
          />
        )}
        {!list.show && <OutLink href={youtubeList(list.id)}>{t('listOnYoutube')}</OutLink>}
        {list.channels.map((channel) => (
          <OutLink key={channel.id} href={youtubeChannel(channel.id)}>
            {t.rich('channelOnYoutube', { title: () => <bdi dir="auto">{channel.title}</bdi> })}
          </OutLink>
        ))}
      </div>
      {list.partial && <p className="mt-3 max-w-reading text-sm text-ink-muted">{t('partial')}</p>}
      <ol ref={rows} className="mt-6 border-t border-rule">
        {list.videos.slice(0, shown).flatMap((at, i) =>
          videoEntry(catalog, lists, at).map((video) => (
            <VideoRow
              key={video.id}
              video={video}
              scholars={catalog.scholars}
              list={list.id}
              // Of one scholar: named over the list, and not again in every row.
              own={list.scholars.length === 1 ? list.scholars[0] : undefined}
              number={list.show ? undefined : formatNumber(i + 1, locale)}
            />
          )),
        )}
      </ol>
      {count > shown && (
        <Button
          className="mt-6"
          onClick={() => {
            rememberLength(listHref(list.id), shown + PAGE);
            setShown(shown + PAGE);
            requestAnimationFrame(() =>
              rows.current?.children[shown]?.querySelector('a')?.focus({ preventScroll: true }),
            );
          }}
        >
          {t('more')}
        </Button>
      )}
    </>
  );
}

function ListAtAddress() {
  const t = useTranslations('Dawah');
  const id = useSearchParams().get('id') ?? '';
  const file = useListFile(id);
  useStartAtTop(id);
  // A show's latest, where it has a channel of its own.
  const { taken } = useNewArrivals();
  const catalog = useMemo(() => file.data && withArrivals(file.data, taken), [file.data, taken]);
  const list = catalog?.lists[0];
  return (
    <>
      <BackLink href="/dawah">{t('backToHub')}</BackLink>
      <div className="mt-6">
        {file.missing ? (
          <Notice kind="empty">{t('listNotFound')}</Notice>
        ) : file.failed ? (
          <LoadFailed retry={file.retry} />
        ) : !catalog || !list ? (
          <SkeletonLines label={t('loading')} />
        ) : (
          <ListView key={list.id} catalog={catalog} list={list} />
        )}
      </div>
    </>
  );
}

/** One page for every playlist and show (/dawah/list/?id=…). */
export function ListPage() {
  const t = useTranslations('Dawah');
  return (
    <Suspense fallback={<SkeletonLines label={t('loading')} />}>
      <ListAtAddress />
    </Suspense>
  );
}
