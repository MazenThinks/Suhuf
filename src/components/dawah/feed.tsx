'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { withArrivals } from '@/lib/dawah/arrivals';
import type { DawahFront } from '@/lib/dawah/data';
import { type Follows, followsChannel, followsVideo } from '@/lib/dawah/follows';
import type { useNewArrivals } from '@/lib/dawah/live';
import { lengthAt, rememberLength, useDawahCatalog, useRecentVideos } from '@/lib/dawah/load';
import {
  type Arrival,
  type DawahCatalog,
  FEED_POSTS,
  hubHref,
  isOfType,
  isShort,
  type ListEntry,
  type ListKind,
  listEntry,
  listsByVideo,
  unpackCatalog,
  type VideoType,
  videoEntry,
} from '@/lib/dawah/model';
import { current, DAWAH_KEY, sawArrivals, useDawahChoices, useSeenBefore } from '@/lib/dawah/seen';
import { formatNumber } from '@/lib/format';
import { startAtTop } from '@/lib/start-at-top';
import { ListRows } from './list-row';
import { LoadFailed } from './load-failed';
import { Post } from './post';

export type Whose = 'following' | 'all';
/** What was chosen last in this visit: "back" from a video returns to it. */
let chosen: Whose | null = null;

/**
 * Whose videos the section shows, and whom they followed as it opened: settled before the first
 * paint, so that following someone while reading moves nothing. `opened` is null until then.
 */
export function useWhose() {
  const [opened, setOpened] = useState<Follows | null>(null);
  const [whose, setWhose] = useState<Whose>('all');
  useLayoutEffect(() => {
    const { follows } = current();
    setOpened(follows);
    setWhose(chosen ?? (follows.length > 0 ? 'following' : 'all'));
  }, []);
  const choose = (next: Whose) => {
    chosen = next;
    setWhose(next);
  };
  return { opened, whose, choose };
}

const never = () => () => {};
/**
 * For someone whose page isn't the one in the HTML (they follow someone, hide Shorts, or the address
 * asks for something): it isn't shown while the page starts, so that nothing they didn't ask for
 * flashes by first. Runs before the page is painted, and only in the server's HTML;
 * `[data-feed-first]` in globals.css.
 */
export function OwnFeedScript() {
  const inBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  if (inBrowser) return null;
  const script = `(function(){try{var c=JSON.parse(localStorage.getItem(${JSON.stringify(DAWAH_KEY)})||"{}");if(location.search.length>1||(c.follows||[]).length||c.shorts===false)document.documentElement.setAttribute("data-own-feed","")}catch(e){}})()`;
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
  /** The newest few hundred are about to be needed. */
  soon: boolean,
  enough: (catalog: DawahCatalog) => boolean,
): { catalog: DawahCatalog; whole: boolean; failed: boolean; retry: () => void } {
  const first = useMemo(() => unpackCatalog(front.first), [front.first]);
  const lacks = (catalog: DawahCatalog) =>
    ready && catalog.videos.length < front.total && !enough(catalog);
  const recent = useRecentVideos(soon || lacks(first));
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
    <div aria-hidden="true" className="rounded-sheet border border-rule bg-paper-raised">
      <div className="flex items-center gap-3 px-4 pt-3.5">
        <div className="size-11 rounded-full bg-paper-sunken" />
        <div className="h-4 w-40 rounded-control bg-paper-sunken" />
      </div>
      <div className="mx-4 mt-4 mb-4 h-5 w-3/5 rounded-control bg-paper-sunken" />
      <div className="aspect-video w-full bg-paper-sunken" />
    </div>
  );
}

const groupTitle = {
  'book-explanation': 'book-explanations',
  podcast: 'podcasts',
  playlist: 'playlists',
} as const satisfies Record<ListKind, string>;

/** Lists of one kind shown over its videos, before "show all". */
const LISTS = 4;

/** The books, podcasts or playlists themselves, over their latest videos. */
function ListsOf({
  kind,
  front,
  taken,
  following,
}: {
  kind: ListKind;
  front: DawahFront;
  taken: readonly Arrival[];
  /** Only those of the people followed. */
  following: boolean;
}) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const { follows } = useDawahChoices();
  const id = useId();
  const place = `lists/${kind}`;
  const [all, setAll] = useState(() => lengthAt(place) !== undefined);
  const group = front.lists.find((each) => each.kind === kind);
  const more = group !== undefined && group.total > group.first.length;
  const library = useDawahCatalog(more && (all || following));
  const entries = useMemo((): readonly ListEntry[] => {
    if (!library.data) return group?.first ?? [];
    const whole = withArrivals(library.data, taken);
    return whole.lists.filter((list) => list.kind === kind).map((list) => listEntry(whole, list));
  }, [library.data, group, taken, kind]);
  const theirs = following
    ? entries.filter((list) =>
        followsChannel(follows, { id: list.on ?? '', scholars: list.scholars }),
      )
    : entries;
  const total = following || library.data ? theirs.length : (group?.total ?? 0);
  if (theirs.length === 0) return null;
  const rows = all ? theirs : theirs.slice(0, LISTS);
  return (
    <section aria-labelledby={id} className="mb-8">
      <h2 id={id} className="mb-3 text-lg font-semibold">
        {t(groupTitle[kind])}
      </h2>
      <ListRows lists={rows} scholars={front.scholars} />
      {rows.length < total && (
        <Button
          size="sm"
          className="mt-3"
          onClick={() => {
            rememberLength(place, total);
            setAll(true);
          }}
        >
          {t('allOf', { count: formatNumber(total, locale) })}
        </Button>
      )}
      {library.failed && all && (
        <div className="mt-3">
          <LoadFailed retry={library.retry} />
        </div>
      )}
    </section>
  );
}

/**
 * The latest videos as posts, newest first: from those the visitor follows or from everyone, of
 * every kind or of one, which then has its books or playlists over them.
 */
export function Feed({
  front,
  whose,
  type,
  opened,
  soon,
  arriving: { arrivals, taken, take },
  onEveryone,
  onDiscover,
  children,
}: {
  front: DawahFront;
  whose: Whose;
  type: VideoType | null;
  /** Whose videos these are is settled (`useWhose`). */
  opened: boolean;
  /** A choice is about to be made. */
  soon: boolean;
  arriving: ReturnType<typeof useNewArrivals>;
  onEveryone: () => void;
  onDiscover: () => void;
  /** Over the posts. */
  children?: ReactNode;
}) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const { follows, shorts } = useDawahChoices();
  const before = useSeenBefore(front.latest);
  const root = useRef<HTMLDivElement>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const place = `feed/${whose}/${type}/${shorts}`;
  const shown = lengthAt(place) ?? FEED_POSTS;
  const following = whose === 'following';

  const pick = useCallback(
    (catalog: DawahCatalog) => {
      const lists = type && type !== 'short' ? listsByVideo(catalog) : null;
      return catalog.videos.flatMap((video, at) =>
        (!following || followsVideo(follows, video)) &&
        // Asked for by name, Shorts are shown whatever the switch says.
        (shorts || type === 'short' || !isShort(video)) &&
        (type === null || isOfType(video, lists?.get(at), type))
          ? [at]
          : [],
      );
    },
    [following, follows, shorts, type],
  );
  const videos = useVideos(front, opened, soon, (catalog) => pick(catalog).length >= shown);

  // What came while the page stood open waits for a press, so that nothing moves under the reader.
  useEffect(() => {
    if (taken.length > 0) sawArrivals();
  }, [taken]);
  const catalog = useMemo(() => withArrivals(videos.catalog, taken), [videos.catalog, taken]);
  const lists = useMemo(() => listsByVideo(catalog), [catalog]);
  const picked = useMemo(() => pick(catalog), [pick, catalog]);
  const waiting = useMemo(
    () => (arrivals === taken ? 0 : pick(withArrivals(catalog, arrivals)).length - picked.length),
    [arrivals, taken, pick, catalog, picked],
  );
  const posts = picked.slice(0, shown).flatMap((at) => videoEntry(catalog, lists, at));
  const isNew = (added: string) => before !== null && added > before;
  const fresh = picked.filter((at) => isNew(catalog.videos[at]?.added ?? '')).length;
  const loading = picked.length < shown && !videos.whole && !videos.failed;

  // On to the first of the new ones, once they are here and drawn.
  const next = useRef<number | null>(null);
  useEffect(() => {
    if (next.current === null || posts.length <= next.current) return;
    root.current
      ?.querySelectorAll<HTMLElement>('article h3 a')
      [next.current]?.focus({ preventScroll: true });
    next.current = null;
  }, [posts.length]);
  const showMore = () => {
    rememberLength(place, shown + FEED_POSTS);
    next.current = shown;
    redraw();
  };

  if (following && follows.length === 0) {
    return (
      <Notice
        kind="info"
        action={
          <span className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onDiscover}>
              {t('discover')}
            </Button>
            <Button size="sm" variant="ghost" onClick={onEveryone}>
              {t('showEveryone')}
            </Button>
          </span>
        }
      >
        {t('followNobody')}
      </Notice>
    );
  }
  return (
    <div ref={root}>
      {children}
      {type && type !== 'short' && (
        <ListsOf key={type} kind={type} front={front} taken={taken} following={following} />
      )}
      <section aria-labelledby="dawah-feed">
        <h2
          id="dawah-feed"
          className={type && type !== 'short' ? 'mb-3 text-lg font-semibold' : 'sr-only'}
        >
          {t('latest')}
        </h2>
        <div role="status">
          {fresh > 0 && (
            <p className="mb-3 text-sm text-accent">
              {t('newSince', {
                formatted: `${formatNumber(fresh, locale)}${fresh === picked.length && !videos.whole ? '+' : ''}`,
              })}
            </p>
          )}
        </div>
        {waiting > 0 && (
          <Button variant="primary" className="mb-4 w-full" onClick={take}>
            {t('showArrivals', { count: waiting, formatted: formatNumber(waiting, locale) })}
          </Button>
        )}
        <ul className="space-y-5">
          {posts.map((video) => (
            <li key={video.id}>
              <Post
                video={video}
                catalog={{ scholars: catalog.scholars, channels: front.channels }}
                isNew={isNew(video.added)}
                follow={!following}
              />
            </li>
          ))}
          {loading && (
            <li>
              <PostSkeleton />
            </li>
          )}
        </ul>
        {posts.length === 0 && !loading && !videos.failed && (
          <Notice
            kind="empty"
            action={
              following && (
                <Button size="sm" onClick={onEveryone}>
                  {t('showEveryone')}
                </Button>
              )
            }
          >
            {t('feedEmpty')}
          </Notice>
        )}
        {videos.failed && (
          <div className="mt-5">
            <LoadFailed retry={videos.retry} />
          </div>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 pointer-coarse:gap-y-5">
          {(picked.length > shown || (!videos.whole && picked.length >= shown)) && (
            <Button onClick={showMore}>{t('more')}</Button>
          )}
          <Link
            href={hubHref('', { type: 'all' })}
            {...startAtTop}
            className="touch-area text-sm text-accent underline underline-offset-4"
          >
            {t('allVideos')}
          </Link>
        </div>
      </section>
    </div>
  );
}
