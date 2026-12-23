'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { type RefObject, Suspense, useEffect, useMemo, useRef } from 'react';
import { Notice } from '@/components/ui/notice';
import { SkeletonLines } from '@/components/ui/skeleton';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { withArrivals } from '@/lib/dawah/arrivals';
import { askLive, useLive, useNewArrivals } from '@/lib/dawah/live';
import { useListFile, useRecentVideos, useVideoFile } from '@/lib/dawah/load';
import {
  AROUND,
  type DawahCatalog,
  type DawahList,
  hubHref,
  kindOf,
  listHref,
  listsByVideo,
  videoEntry,
  watchHref,
  youtubeVideo,
} from '@/lib/dawah/model';
import { useArrivals } from '@/lib/dawah/seen';
import { formatDuration, formatNumber } from '@/lib/format';
import { startAtTop, useStartAtTop } from '@/lib/start-at-top';
import { FollowButton } from './follow-button';
import { BackLink, OutLink } from './links';
import { LoadFailed } from './load-failed';
import { plainTitle, ScholarNames, TitleText } from './titles';
import { VideoFrame } from './video-frame';
import { Day, Tag, VideoRow } from './video-row';

/** The page's title, while it is this page. */
export function useDocumentTitle(title: string | null) {
  const t = useTranslations('Dawah');
  useEffect(() => {
    if (!title) return;
    const before = document.title;
    document.title = t('documentTitle', { title });
    return () => {
      document.title = before;
    };
  }, [t, title]);
}

/** Previous and next in the list it is watched in, in that list's own order. */
function Steps({ catalog, list, at }: { catalog: DawahCatalog; list: DawahList; at: number }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const place = list.videos.indexOf(at);
  const icon = 'size-5 shrink-0 rtl:-scale-x-100';
  const step = (to: number | undefined, next: boolean) => {
    const video = to === undefined ? undefined : catalog.videos[to];
    if (!video) return <span />;
    return (
      <Link
        href={watchHref(video.id, list.id)}
        {...startAtTop}
        prefetch={false}
        rel={next ? 'next' : 'prev'}
        className="inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-sm font-semibold text-accent hover:bg-paper-raised"
      >
        {!next && <ChevronLeft aria-hidden="true" strokeWidth={1.5} className={icon} />}
        {next ? t('next') : t('previous')}
        {next && <ChevronRight aria-hidden="true" strokeWidth={1.5} className={icon} />}
      </Link>
    );
  };
  return (
    <nav
      aria-label={t('stepsLabel')}
      className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2"
    >
      {step(list.videos[place - 1], false)}
      <p className="text-sm text-ink-muted">
        {/* A show is gathered from what is here, maybe not from its first: no numbers for it. */}
        {!list.show &&
          t('position', {
            n: formatNumber(place + 1, locale),
            total: formatNumber(list.videos.length, locale),
          })}
      </p>
      <div className="text-end">{step(list.videos[place + 1], true)}</div>
    </nav>
  );
}

/** The list it is watched in, once its file is here. */
function InList({ list, video }: { list: DawahList; video: string }) {
  const t = useTranslations('Dawah');
  const file = useListFile(list.id);
  const { taken } = useNewArrivals();
  const catalog = useMemo(() => file.data && withArrivals(file.data, taken), [file.data, taken]);
  const [whole] = catalog?.lists ?? [];
  return (
    <section aria-labelledby="in-list" className="mt-10">
      <h2 id="in-list" className="text-lg font-semibold leading-relaxed">
        <Link
          href={listHref(list.id)}
          {...startAtTop}
          className="text-accent underline underline-offset-4"
        >
          <TitleText title={list.title} />
        </Link>
      </h2>
      {catalog && whole ? (
        <Around
          catalog={catalog}
          list={whole}
          at={catalog.videos.findIndex((v) => v.id === video)}
        />
      ) : (
        <div className="mt-4">
          {file.failed ? <LoadFailed retry={file.retry} /> : <SkeletonLines label={t('loading')} />}
        </div>
      )}
    </section>
  );
}

/** Where a video stands in its list, and those around it. */
function Around({ catalog, list, at }: { catalog: DawahCatalog; list: DawahList; at: number }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const lists = useMemo(() => listsByVideo(catalog), [catalog]);
  const place = list.videos.indexOf(at);
  const from = Math.max(0, Math.min(place - 1, list.videos.length - AROUND));
  return (
    <>
      <Steps catalog={catalog} list={list} at={at} />
      <ol className="mt-2 border-t border-rule">
        {list.videos
          .slice(from, from + AROUND)
          .flatMap((video, i) =>
            videoEntry(catalog, lists, video).map((entry) => (
              <VideoRow
                key={entry.id}
                video={entry}
                scholars={catalog.scholars}
                list={list.id}
                own={list.scholars.length === 1 ? list.scholars[0] : undefined}
                number={list.show ? undefined : formatNumber(from + i + 1, locale)}
                current={video === at}
              />
            )),
          )}
      </ol>
      {list.videos.length > AROUND && (
        <p className="mt-4">
          <Link
            href={listHref(list.id)}
            {...startAtTop}
            className="touch-area text-sm text-accent underline underline-offset-4"
          >
            {t('allOf', { count: formatNumber(list.videos.length, locale) })}
          </Link>
        </p>
      )}
    </>
  );
}

function VideoPage({
  catalog,
  at,
  listId,
  shown,
}: {
  catalog: DawahCatalog;
  at: number;
  listId: string | null;
  /** The video this page showed last. */
  shown: RefObject<string | null>;
}) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const lists = useMemo(() => listsByVideo(catalog), [catalog]);
  const [video] = videoEntry(catalog, lists, at);
  const inLists = lists.get(at) ?? [];
  // The list asked for, or the one that says most about it.
  const list = inLists.find((l) => l.id === (listId ?? video?.list?.id)) ?? null;
  const heading = useRef<HTMLHeadingElement>(null);
  const title = video ? plainTitle(video.title, locale) : null;
  useDocumentTitle(title);
  // Reached from another video of this page: the focus goes to this one.
  useEffect(() => {
    const before = shown.current;
    shown.current = video?.id ?? null;
    if (before && before !== video?.id) heading.current?.focus({ preventScroll: true });
  }, [video?.id, shown]);
  if (!video || !title) return null;

  const kind = kindOf(video);
  const others = inLists.filter((l) => l !== list);
  const [scholar] = catalog.scholars.filter((s) => video.scholars.includes(s.id));
  const more = list
    ? []
    : catalog.videos
        .flatMap((v, i) => (i !== at && scholar && v.scholars.includes(scholar.id) ? [i] : []))
        .slice(0, AROUND);
  return (
    <>
      {video.embeds ? (
        <VideoFrame key={video.id} video={video} title={title} />
      ) : (
        <Notice kind="info">{t('noEmbed')}</Notice>
      )}
      <h1
        ref={heading}
        tabIndex={-1}
        className="mt-5 scroll-mt-24 text-lg font-semibold leading-relaxed outline-none wrap-break-word sm:text-xl sm:leading-relaxed"
      >
        <TitleText title={video.title} />
      </h1>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-ink-muted pointer-coarse:gap-y-5">
        {kind && <Tag>{t(`kinds.${kind}`)}</Tag>}
        <span>
          <ScholarNames ids={video.scholars} scholars={catalog.scholars} links />
        </span>
        {scholar && video.scholars.length === 1 && (
          <FollowButton
            ids={[scholar.id]}
            name={scholar.name[locale]}
            channels={catalog.channels}
          />
        )}
        {video.published && (
          <span className="text-sm">
            {t.rich('published', { date: () => <Day day={video.published ?? ''} /> })}
          </span>
        )}
        {video.seconds !== null && (
          <span className="text-sm">
            <span className="sr-only">{t('duration')} </span>
            {formatDuration(video.seconds, locale)}
          </span>
        )}
        <OutLink href={youtubeVideo(video.id)}>{t('onYoutube')}</OutLink>
      </div>
      {list?.book && (
        <p className="mt-3">
          {t.rich('book', { title: () => <TitleText title={list.book ?? { ar: '', en: null }} /> })}
        </p>
      )}

      {list && <InList list={list} video={video.id} />}

      {others.length > 0 && (
        <section aria-labelledby="part-of" className="mt-10">
          <h2 id="part-of" className="text-lg font-semibold">
            {list ? t('alsoIn') : t('partOf')}
          </h2>
          <ul className="mt-3 space-y-3 pointer-coarse:space-y-5">
            {others.map((other) => (
              <li key={other.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Link
                  href={watchHref(video.id, other.id)}
                  prefetch={false}
                  className="touch-area inline-block text-accent underline underline-offset-4"
                >
                  <TitleText title={other.title} />
                </Link>
                <Tag>{t(`kinds.${other.kind}`)}</Tag>
              </li>
            ))}
          </ul>
        </section>
      )}

      {more.length > 0 && scholar && (
        <section aria-labelledby="more-from" className="mt-10">
          <h2 id="more-from" className="text-lg font-semibold">
            {t('moreFrom', { name: scholar.name[locale] })}
          </h2>
          <ul className="mt-3 border-t border-rule">
            {more.flatMap((i) =>
              videoEntry(catalog, lists, i).map((entry) => (
                <VideoRow key={entry.id} video={entry} scholars={catalog.scholars} />
              )),
            )}
          </ul>
        </section>
      )}
    </>
  );
}

function Watch() {
  const t = useTranslations('Dawah');
  const params = useSearchParams();
  const id = params.get('v') ?? '';
  const file = useVideoFile(id);
  const shown = useRef<string | null>(null);
  useStartAtTop(params.toString());
  // One that came since the site was built is in no file yet: it stands among the newest.
  const live = useLive();
  const arrivals = useArrivals();
  const isNew = arrivals.some((video) => video.id === id);
  const newest = useRecentVideos(isNew);
  const known = file.data?.videos.some((video) => video.id === id) ?? false;
  const catalog = useMemo(
    () => (known || !isNew ? file.data : newest.data && withArrivals(newest.data, arrivals)),
    [known, isNew, file.data, newest.data, arrivals],
  );
  const at = catalog?.videos.findIndex((video) => video.id === id) ?? -1;
  const failed = known || !isNew ? file : newest;
  return (
    <>
      <BackLink href={hubHref('', {})}>{t('backToHub')}</BackLink>
      <div className="mt-5">
        {failed.failed ? (
          <LoadFailed retry={failed.retry} />
        ) : !catalog || (at < 0 && live === 'asking') ? (
          <Waiting />
        ) : at < 0 && live === 'failed' ? (
          // It may be a new one: only the answer would say.
          <LoadFailed retry={askLive} />
        ) : at < 0 ? (
          <Notice kind="empty">{t('notFound')}</Notice>
        ) : (
          <VideoPage catalog={catalog} at={at} listId={params.get('list')} shown={shown} />
        )}
      </div>
    </>
  );
}

function Waiting() {
  const t = useTranslations('Dawah');
  return (
    <>
      <div className={cx('mb-6 aspect-video min-h-50 w-full rounded-sheet bg-paper-sunken')} />
      <SkeletonLines label={t('loading')} widths={['80%', '45%']} />
    </>
  );
}

/** One page for every video (/dawah/watch/?v=…): a page each would pass the hosting's file limit. */
export function WatchPage() {
  return (
    <Suspense fallback={<Waiting />}>
      <Watch />
    </Suspense>
  );
}
