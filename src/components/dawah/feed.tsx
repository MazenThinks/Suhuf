'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SegmentedControl } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { frontWith, withArrivals } from '@/lib/dawah/arrivals';
import type { DawahFront } from '@/lib/dawah/data';
import { followsVideo, isFollowed } from '@/lib/dawah/follows';
import { useNewArrivals } from '@/lib/dawah/live';
import { lengthAt, rememberLength, useDawahCatalog, useRecentVideos } from '@/lib/dawah/load';
import {
  type DawahCatalog,
  FEED_POSTS,
  hubHref,
  isShort,
  listsByVideo,
  unpackCatalog,
  videoEntry,
} from '@/lib/dawah/model';
import {
  choose,
  current,
  DAWAH_KEY,
  sawArrivals,
  useDawahChoices,
  useSeenBefore,
} from '@/lib/dawah/seen';
import { formatNumber } from '@/lib/format';
import { startAtTop } from '@/lib/start-at-top';
import { LoadFailed } from './load-failed';
import { People } from './people';
import { PicturesSwitch } from './picture';
import { PLAY_NOTE, Post } from './post';

type Mode = 'following' | 'all';
/** What was chosen last in this visit: "back" from a video returns to it. */
let chosen: Mode | null = null;

/** Posts before the people to discover, where these stand in the feed. */
const BEFORE = 3;

const never = () => () => {};
/**
 * For someone whose feed isn't the one in the page's HTML (they follow someone, or hide Shorts): it
 * isn't shown while the page starts, so that nobody else's videos flash by first. Runs before the
 * page is painted, and only in the server's HTML; `[data-feed-first]` in globals.css.
 */
function OwnFeedScript() {
  const inBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  if (inBrowser) return null;
  const script = `(function(){try{var c=JSON.parse(localStorage.getItem(${JSON.stringify(DAWAH_KEY)})||"{}");if((c.follows||[]).length||c.shorts===false)document.documentElement.setAttribute("data-own-feed","")}catch(e){}})()`;
  // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script, no user input.
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

/**
 * The videos to choose from: those the page came with, then the newest few hundred, then all of
 * them, each only when what is chosen from the last isn't enough.
 */
function useVideos(
  front: DawahFront,
  ready: boolean,
  enough: (catalog: DawahCatalog) => boolean,
): { catalog: DawahCatalog; whole: boolean; failed: boolean; retry: () => void } {
  const first = useMemo(() => unpackCatalog(front.first), [front.first]);
  const lacks = (catalog: DawahCatalog) =>
    ready && catalog.videos.length < front.total && !enough(catalog);
  const recent = useRecentVideos(lacks(first));
  const all = useDawahCatalog(recent.data !== null && lacks(recent.data));
  const catalog = all.data ?? recent.data ?? first;
  return {
    catalog,
    whole: catalog === all.data || catalog.videos.length >= front.total,
    failed: recent.failed || all.failed,
    retry: recent.failed ? recent.retry : all.retry,
  };
}

function PostSkeleton() {
  return (
    <div aria-hidden="true" className="rounded-sheet border border-rule bg-paper-raised pb-6">
      <div className="flex items-center gap-3 p-4">
        <div className="size-11 rounded-full bg-paper-sunken" />
        <div className="h-4 w-40 rounded-control bg-paper-sunken" />
      </div>
      <div className="aspect-video w-full bg-paper-sunken" />
    </div>
  );
}

/**
 * The section's front: the latest videos as posts, newest first, from those the visitor follows, or
 * from everyone until they follow someone. Beside or among them, others to discover.
 */
export function Feed({ front }: { front: DawahFront }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const { follows, shorts } = useDawahChoices();
  const before = useSeenBefore(front.latest);
  const root = useRef<HTMLDivElement>(null);

  // How it opens, settled before the first paint: following someone while reading moves nothing.
  const [opened, setOpened] = useState<{ following: boolean } | null>(null);
  const [mode, setMode] = useState<Mode>('all');
  useLayoutEffect(() => {
    const following = current().follows.length > 0;
    setOpened({ following });
    setMode(chosen ?? (following ? 'following' : 'all'));
  }, []);

  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const place = `feed/${mode}/${shorts}`;
  const shown = lengthAt(place) ?? FEED_POSTS;
  const pick = (catalog: DawahCatalog) =>
    catalog.videos.flatMap((video, at) =>
      (mode === 'all' || followsVideo(follows, video)) && (shorts || !isShort(video)) ? [at] : [],
    );
  const videos = useVideos(front, opened !== null, (catalog) => pick(catalog).length >= shown);

  // What came while the page stood open waits for a press, so that nothing moves under the reader.
  const { arrivals, taken, take } = useNewArrivals();
  useEffect(() => {
    if (taken.length > 0) sawArrivals();
  }, [taken]);
  const catalog = useMemo(() => withArrivals(videos.catalog, taken), [videos.catalog, taken]);
  const waiting =
    arrivals === taken ? 0 : pick(withArrivals(catalog, arrivals)).length - pick(catalog).length;

  const lists = useMemo(() => listsByVideo(catalog), [catalog]);
  const picked = pick(catalog);
  const posts = picked.slice(0, shown).flatMap((at) => videoEntry(catalog, lists, at));
  const isNew = (added: string) => before !== null && added > before;
  const fresh = picked.filter((at) => isNew(catalog.videos[at]?.added ?? '')).length;
  const loading = picked.length < shown && !videos.whole && !videos.failed;
  const none = mode === 'following' && follows.length === 0;

  const change = (to: Mode) => {
    chosen = to;
    setMode(to);
  };
  const showMore = () => {
    rememberLength(place, shown + FEED_POSTS);
    next.current = shown;
    redraw();
  };
  // On to the first of the new ones, once they are here and drawn.
  const next = useRef<number | null>(null);
  useEffect(() => {
    if (next.current === null || posts.length <= next.current) return;
    root.current
      ?.querySelectorAll<HTMLElement>('article h3 a')
      [next.current]?.focus({ preventScroll: true });
    next.current = null;
  }, [posts.length]);

  const isMine = (ids: string[]) => ids.every((id) => isFollowed(follows, id, front.channels));
  const { sources } = useMemo(() => frontWith(front, taken), [front, taken]);
  const mine = sources.filter((source) => isMine(source.follow));
  const others = sources.filter((source) => !isMine(source.follow));

  const column = 'mx-auto w-full max-w-160 min-w-0 rails:col-start-2';
  const rail =
    'relative mx-auto w-full max-w-160 rails:sticky rails:top-20 rails:row-start-1 rails:row-span-2 rails:max-h-[calc(100dvh-7rem)] rails:self-start rails:overflow-y-auto';
  const list = (some: typeof posts) => (
    <ul className="space-y-6">
      {some.map((video) => (
        <li key={video.id}>
          <Post
            video={video}
            catalog={{ scholars: catalog.scholars, channels: front.channels }}
            isNew={isNew(video.added)}
            follow={mode === 'all'}
          />
        </li>
      ))}
    </ul>
  );

  // After the first few posts; beside them where there is room.
  const discover = others.length > 0 && (
    <People
      title={t('discover')}
      note={t('discoverNote')}
      sources={others}
      channels={front.channels}
      className={`${rail} rails:col-start-3`}
    />
  );
  return (
    <div
      ref={root}
      data-feed-first={opened ? undefined : ''}
      className="mt-8 grid gap-y-8 rails:grid-cols-[minmax(0,1fr)_40rem_minmax(0,1fr)] rails:gap-x-10"
    >
      <OwnFeedScript />
      {mine.length > 0 && opened?.following && (
        <People
          title={t('mine')}
          sources={mine}
          channels={front.channels}
          quiet
          className={`${rail} rails:col-start-1`}
        />
      )}
      <section aria-labelledby="dawah-feed" className={`${column} rails:row-start-1`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <h2 id="dawah-feed" className="text-lg font-semibold">
            {t('latest')}
          </h2>
          <SegmentedControl<Mode>
            legend={t('feedOf')}
            name="dawah-feed"
            value={mode}
            onChange={change}
            options={[
              { value: 'following', label: t('modes.following') },
              { value: 'all', label: t('modes.all') },
            ]}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 pointer-coarse:gap-y-5">
          <Switch checked={shorts} onChange={(on) => choose({ shorts: on })}>
            {t('showShorts')}
          </Switch>
          <PicturesSwitch />
        </div>
        <p id={PLAY_NOTE} className="mt-3 text-sm text-ink-muted">
          {t('feedNote')}
        </p>
        <div role="status">
          {fresh > 0 && (
            <p className="mt-2 text-sm text-accent">
              {t('newSince', {
                formatted: `${formatNumber(fresh, locale)}${fresh === picked.length && !videos.whole ? '+' : ''}`,
              })}
            </p>
          )}
        </div>
        {waiting > 0 && (
          <Button variant="primary" className="mt-4 w-full" onClick={take}>
            {t('showArrivals', { count: waiting, formatted: formatNumber(waiting, locale) })}
          </Button>
        )}
        <div className="mt-5">
          {none ? (
            <Notice
              kind="info"
              action={
                <Button size="sm" onClick={() => change('all')}>
                  {t('showEveryone')}
                </Button>
              }
            >
              {t('followNobody')}
            </Notice>
          ) : posts.length > 0 ? (
            list(posts.slice(0, BEFORE))
          ) : loading ? (
            <PostSkeleton />
          ) : (
            !videos.failed && <Notice kind="empty">{t('feedEmpty')}</Notice>
          )}
        </div>
      </section>
      {discover}
      {!none && (
        <div className={`${column} space-y-6 rails:row-start-2`}>
          {posts.length > BEFORE && list(posts.slice(BEFORE))}
          {loading && posts.length > 0 && <PostSkeleton />}
          {videos.failed && <LoadFailed retry={videos.retry} />}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pointer-coarse:gap-y-5">
            {(picked.length > shown || (!videos.whole && picked.length >= shown)) && (
              <Button onClick={showMore}>{t('more')}</Button>
            )}
            <Link
              href={hubHref('', { scholar: null, type: 'all' })}
              {...startAtTop}
              className="touch-area text-sm text-accent underline underline-offset-4"
            >
              {t('allVideos')}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
