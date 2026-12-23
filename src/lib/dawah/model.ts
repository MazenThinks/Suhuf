/**
 * The Dawah section (spec §4.8): what the pages know about scholars, playlists, shows and videos,
 * and how it travels to the browser. Titles are the channels' own, never rewritten or translated;
 * an English one exists only where the owner wrote it (content/dawah/).
 */
import type { Locale } from '@/i18n/routing';

/** What a playlist is. The first two only where the owner says so (content/dawah/playlists.json). */
export const LIST_KINDS = ['book-explanation', 'podcast', 'playlist'] as const;
export type ListKind = (typeof LIST_KINDS)[number];

/** The hub's "type" filter: videos in a list of that kind, or Shorts (`isShort`). */
export const VIDEO_TYPES = [...LIST_KINDS, 'short'] as const;
export type VideoType = (typeof VIDEO_TYPES)[number];

/** A name in the interface's language; `en` is null where nobody has written one. */
export type Titled = { ar: string; en: string | null };

export type Channel = { id: string; title: string };
/** A channel, and whose its videos are: its scholars, or the hosts of the show it is. */
export type SourceChannel = Channel & { scholars: string[] };

export type Scholar = {
  id: string;
  name: { ar: string; en: string };
  bio: { ar: string | null; en: string | null };
  channels: Channel[];
  /** Not all the videos of at least one of their channels are here yet. */
  partial: boolean;
  /** The day the oldest reading of their channels was made; null before the first. */
  checked: string | null;
  /** Theirs alone or shared with others. */
  videos: number;
  lists: number;
};

/** A YouTube playlist, or a show, which has a name of its own and may span channels and playlists. */
export type DawahList = {
  id: string;
  show: boolean;
  kind: ListKind;
  title: Titled;
  /** The book explained, where the owner names it. */
  book: Titled | null;
  scholars: string[];
  /** A show's own channels, where it has some; `partial` as a scholar's. */
  channels: Channel[];
  partial: boolean;
  /** Positions in `videos`: a playlist's own order, a show's newest first. */
  videos: number[];
};

export type Video = {
  id: string;
  title: Titled;
  /** The day YouTube says it was published (YYYY-MM-DD); null where that isn't known. */
  published: string | null;
  /**
   * When it came to Suhuf, as an instant that sorts as text; what "new" is measured by. Empty for
   * one whose day isn't known.
   */
  added: string;
  /** Null where it isn't known yet. */
  seconds: number | null;
  /** Taller than wide, as far as YouTube has said (see `isShort`): its player is drawn so. */
  vertical: boolean;
  /** False where the channel doesn't let other sites play it. */
  embeds: boolean;
  scholars: string[];
  /** The channel it was put on; null for one known from a playlist alone. */
  channel: string | null;
  /** A kind the owner gave this one video (otherwise its lists say). */
  kind: ListKind | null;
};

export type DawahCatalog = {
  scholars: Scholar[];
  /** Everyone's and every show's: all of them, in a piece of the library too. */
  channels: SourceChannel[];
  lists: DawahList[];
  /** Newest first. */
  videos: Video[];
  /** The oldest of the days the channels were last read (YYYY-MM-DD); null before the first. */
  checked: string | null;
};

/**
 * One video on the wire; scholars and its channel as positions (-1: none), no day as an empty one,
 * trailing values left out where they are the usual.
 */
type PackedVideo = [
  id: string,
  title: string,
  published: string,
  scholars: number[],
  seconds: number | 0,
  channel: number,
  extra?: { en?: string; added?: string; vertical?: 1; noEmbed?: 1; kind?: ListKind },
];
type PackedList = [
  id: string,
  title: string,
  kind: number,
  scholars: number[],
  videos: number[],
  extra?: { en?: string; show?: 1; book?: Titled; channels?: Channel[]; partial?: 1 },
];
export type PackedCatalog = {
  scholars: Scholar[];
  channels: SourceChannel[];
  lists: PackedList[];
  videos: PackedVideo[];
  checked: string | null;
};

const isEmpty = (value: object) => Object.keys(value).length === 0;

export function packCatalog(catalog: DawahCatalog): PackedCatalog {
  const position = new Map(catalog.scholars.map((s, i) => [s.id, i]));
  const at = (ids: string[]) => ids.flatMap((id) => position.get(id) ?? []);
  const channels = new Map(catalog.channels.map((c, i) => [c.id, i]));
  return {
    scholars: catalog.scholars,
    channels: catalog.channels,
    checked: catalog.checked,
    videos: catalog.videos.map((v) => {
      const extra = {
        ...(v.title.en !== null && { en: v.title.en }),
        ...(v.added !== (v.published ?? '') && { added: v.added }),
        ...(v.vertical && { vertical: 1 as const }),
        ...(!v.embeds && { noEmbed: 1 as const }),
        ...(v.kind && { kind: v.kind }),
      };
      const row: PackedVideo = [
        v.id,
        v.title.ar,
        v.published ?? '',
        at(v.scholars),
        v.seconds ?? 0,
        channels.get(v.channel ?? '') ?? -1,
      ];
      if (!isEmpty(extra)) row.push(extra);
      return row;
    }),
    lists: catalog.lists.map((l) => {
      const extra = {
        ...(l.title.en !== null && { en: l.title.en }),
        ...(l.show && { show: 1 as const }),
        ...(l.book && { book: l.book }),
        ...(l.channels.length > 0 && { channels: l.channels }),
        ...(l.partial && { partial: 1 as const }),
      };
      const row: PackedList = [
        l.id,
        l.title.ar,
        LIST_KINDS.indexOf(l.kind),
        at(l.scholars),
        l.videos,
      ];
      if (!isEmpty(extra)) row.push(extra);
      return row;
    }),
  };
}

export function unpackCatalog(packed: PackedCatalog): DawahCatalog {
  const ids = (positions: number[]) => positions.flatMap((i) => packed.scholars[i]?.id ?? []);
  return {
    scholars: packed.scholars,
    channels: packed.channels,
    checked: packed.checked,
    videos: packed.videos.map(([id, title, published, scholars, seconds, channel, extra = {}]) => ({
      id,
      title: { ar: title, en: extra.en ?? null },
      published: published || null,
      added: extra.added ?? published,
      seconds: seconds || null,
      vertical: extra.vertical === 1,
      embeds: extra.noEmbed !== 1,
      scholars: ids(scholars),
      channel: packed.channels[channel]?.id ?? null,
      kind: extra.kind ?? null,
    })),
    lists: packed.lists.map(([id, title, kind, scholars, videos, extra = {}]) => ({
      id,
      show: extra.show === 1,
      kind: LIST_KINDS[kind] ?? 'playlist',
      title: { ar: title, en: extra.en ?? null },
      book: extra.book ?? null,
      scholars: ids(scholars),
      channels: extra.channels ?? [],
      partial: extra.partial === 1,
      videos,
    })),
  };
}

/** The longest a Short can be: YouTube's own limit, for a square or vertical video. */
const SHORT = 180;
/** So short that it is one here whatever its shape (the owner's rule, 2026-12-22). */
const BRIEF = 60;

/**
 * Whether a video is a Short, for the "Shorts" switch, filter and label. By its length where that is
 * known: a minute or less is one, over three minutes is none. In between, or before its length is
 * known, by what YouTube said of it (its address was /shorts/, it stood in the channel's Shorts tab,
 * or its player is taller than wide: `vertical`) or by "#shorts" in its title. With none of these it
 * is an ordinary video until its length comes.
 */
export function isShort({
  title,
  seconds,
  vertical,
}: Pick<Video, 'title' | 'seconds' | 'vertical'>) {
  if (seconds !== null && seconds <= BRIEF) return true;
  if (seconds !== null && seconds > SHORT) return false;
  return vertical || /#shorts?(?![\p{L}\p{N}_])/iu.test(title.ar);
}

// Pieces of the library, so that a page needn't load all of it: the newest videos for the feed
// (/data/dawah/recent.json), one file for each scholar and each list, and the videos spread over a
// fixed number of files by their ids (/scholars/, /lists/, /videos/).

/** These videos and those lists as a catalog of their own, in the same order. */
function pieceOf(catalog: DawahCatalog, videos: Iterable<number>, lists: readonly DawahList[]) {
  const wanted = [...new Set(videos)].sort((a, b) => a - b);
  const place = new Map(wanted.map((at, i) => [at, i]));
  const piece = {
    checked: catalog.checked,
    channels: catalog.channels,
    videos: wanted.flatMap((at) => catalog.videos[at] ?? []),
    lists: lists.map((l) => ({ ...l, videos: l.videos.flatMap((at) => place.get(at) ?? []) })),
  };
  const named = new Set([...piece.videos, ...piece.lists].flatMap((item) => item.scholars));
  return { ...piece, scholars: catalog.scholars.filter((s) => named.has(s.id)) };
}

/** A list and all its videos. */
export const listPiece = (catalog: DawahCatalog, list: DawahList): DawahCatalog =>
  pieceOf(catalog, list.videos, [list]);

/**
 * The newest videos, and of each list the ones among them: enough to name it, not to count it. Being
 * the library's own beginning, any choice out of it is in the right order with nothing left out.
 * Every scholar and every show with a channel is here, for a video that comes later (`withArrivals`).
 */
export function newestPiece(catalog: DawahCatalog, count: number): DawahCatalog {
  const lists = catalog.lists.filter(
    (list) => list.channels.length > 0 || list.videos.some((at) => at < count),
  );
  const newest = catalog.videos.slice(0, count).map((_, at) => at);
  return { ...pieceOf(catalog, newest, lists), scholars: catalog.scholars };
}

/** Everything of a scholar's: their videos, and the lists they are in or host, whole. */
export function scholarPiece(catalog: DawahCatalog, id: string): DawahCatalog {
  const lists = catalog.lists.filter((list) => list.scholars.includes(id));
  const videos = catalog.videos.flatMap((video, at) => (video.scholars.includes(id) ? [at] : []));
  return pieceOf(catalog, [...videos, ...lists.flatMap((list) => list.videos)], lists);
}

/** Videos on the home page. */
export const HOME_VIDEOS = 4;
/** Posts in the feed before "show more", and with each press of it. */
export const FEED_POSTS = 10;
/** Videos of a scholar's page, in its HTML and at every "show more". */
export const PROFILE_ROWS = 20;

/** How many of a list's or a scholar's videos stand below a video. */
export const AROUND = 6;
export const VIDEO_FILES = 64;
/** Which of the files a video is in. */
export const videoFile = (id: string) =>
  Array.from(id).reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 65521, 0) %
  VIDEO_FILES;

/**
 * The videos of each file, with the lists they are in (which videos of theirs are here, not all),
 * and the latest of a scholar who has a video here that is in no list: shown below it.
 */
export function videoPieces(catalog: DawahCatalog): DawahCatalog[] {
  const lists = listsByVideo(catalog);
  const latest = new Map(
    catalog.scholars.map(({ id }) => [
      id,
      catalog.videos
        .flatMap((video, at) => (video.scholars.includes(id) ? [at] : []))
        .slice(0, AROUND + 1),
    ]),
  );
  const files = Array.from({ length: VIDEO_FILES }, () => new Set<number>());
  catalog.videos.forEach((video, at) => {
    files[videoFile(video.id)]?.add(at);
  });
  return files.map((own) => {
    const all = new Set(own);
    for (const at of own)
      if (!lists.has(at))
        for (const more of latest.get(catalog.videos[at]?.scholars[0] ?? '') ?? []) all.add(more);
    const named = new Set([...all].flatMap((at) => lists.get(at) ?? []));
    // In the catalog's order, which settles the list a video is named with (`mainList`).
    return pieceOf(
      catalog,
      all,
      catalog.lists.filter((list) => named.has(list)),
    );
  });
}

/** For each video (by position), the lists it is in, in the catalog's order. */
export function listsByVideo(catalog: DawahCatalog): Map<number, DawahList[]> {
  const found = new Map<number, DawahList[]>();
  for (const list of catalog.lists)
    for (const at of list.videos) {
      const lists = found.get(at);
      if (lists) lists.push(list);
      else found.set(at, [list]);
    }
  return found;
}

/**
 * The list a video is shown with where only one fits: a show or a book's explanation tells more
 * than a playlist does.
 */
export const mainList = (lists: readonly DawahList[] = []): DawahList | null =>
  lists.reduce<DawahList | null>(
    (best, list) =>
      !best || LIST_KINDS.indexOf(list.kind) < LIST_KINDS.indexOf(best.kind) ? list : best,
    null,
  );

/** A video as a row shows it: with the one list it is named with. */
export type VideoEntry = Video & { list: Pick<DawahList, 'id' | 'kind' | 'title'> | null };
/**
 * A list as a row shows it: how many videos, and of the newest its day, itself (`cover`: its picture
 * stands for the list) and the channel it is on.
 */
export type ListEntry = Omit<DawahList, 'videos'> & {
  count: number;
  last: string | null;
  cover: string | null;
  on: string | null;
};
export type ScholarName = Pick<Scholar, 'id' | 'name'>;

export function videoEntry(
  catalog: DawahCatalog,
  lists: Map<number, DawahList[]>,
  at: number,
): VideoEntry[] {
  const video = catalog.videos[at];
  if (!video) return [];
  const list = mainList(lists.get(at));
  return [{ ...video, list: list && { id: list.id, kind: list.kind, title: list.title } }];
}

export function listEntry(catalog: DawahCatalog, { videos, ...list }: DawahList): ListEntry {
  // Not Math.min(...videos): a show may have more episodes than a call takes arguments.
  const newest = catalog.videos[videos.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY)];
  return {
    ...list,
    count: videos.length,
    last: newest?.published ?? null,
    cover: newest?.id ?? null,
    on: newest?.channel ?? null,
  };
}

/** Whether a video is of this type: by its own kind, a list it is in, or as a Short. */
export const isOfType = (video: Video, lists: readonly DawahList[] = [], type: VideoType) =>
  type === 'short'
    ? isShort(video)
    : video.kind === type || lists.some((list) => list.kind === type);

/** What a video or a list is, for its label: a Short, or its list's kind where that says something. */
export const kindOf = (video: VideoEntry): VideoType | null =>
  video.kind ??
  (video.list && video.list.kind !== 'playlist'
    ? video.list.kind
    : isShort(video)
      ? 'short'
      : null);

// Addresses: one page for every video, one for every list (architecture §12: files).

/**
 * `all`: every video, which is a list of its own only while nothing is searched for. `view`: who
 * there is to follow in place of the videos, for as long as nothing else is asked for.
 */
export type DawahFilters = {
  scholar: string | null;
  type: VideoType | 'all' | null;
  view: 'discover' | null;
};
export const NO_FILTERS: DawahFilters = { scholar: null, type: null, view: null };

export function hubHref(query: string, { scholar, type, view }: Partial<DawahFilters>): string {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (scholar) params.set('scholar', scholar);
  if (type && !(type === 'all' && (query.trim() || scholar))) params.set('type', type);
  if (view && !params.toString()) params.set('view', view);
  const search = params.toString();
  return search ? `/dawah/?${search}` : '/dawah/';
}

export function readHub(params: URLSearchParams): { query: string; filters: DawahFilters } {
  const type = params.get('type');
  return {
    query: params.get('q')?.trim() ?? '',
    filters: {
      scholar: params.get('scholar') || null,
      type: type === 'all' ? type : (VIDEO_TYPES.find((t) => t === type) ?? null),
      view: params.get('view') === 'discover' ? 'discover' : null,
    },
  };
}

export const scholarHref = (id: string) => `/dawah/scholars/${id}/`;
export const listHref = (id: string) => `/dawah/list/?id=${encodeURIComponent(id)}`;
export const watchHref = (video: string, list?: string | null) =>
  `/dawah/watch/?v=${encodeURIComponent(video)}${list ? `&list=${encodeURIComponent(list)}` : ''}`;

export const youtubeVideo = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const youtubeList = (id: string) => `https://www.youtube.com/playlist?list=${id}`;
export const youtubeChannel = (id: string) => `https://www.youtube.com/channel/${id}`;

/** The player's address: YouTube's privacy-enhanced host, asked for only once Play is pressed. */
export function embedUrl(video: string, locale: Locale, origin: string): string {
  const params = new URLSearchParams({
    autoplay: '1',
    playsinline: '1',
    rel: '0',
    hl: locale,
    // So that a recitation started meanwhile can pause the video (components/dawah/video-frame).
    enablejsapi: '1',
    origin,
  });
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video)}?${params}`;
}

/** One of a scholar's page's tabs: their videos, their Shorts, or their lists of one kind. */
export const PROFILE_TABS = ['videos', 'short', 'book-explanation', 'podcast', 'playlist'] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];
export type ProfileFilters = { tab: ProfileTab; channel: string | null; oldest: boolean };
export const NO_PROFILE_FILTERS: ProfileFilters = { tab: 'videos', channel: null, oldest: false };

export function profileHref(
  scholar: string,
  query: string,
  { tab, channel, oldest }: ProfileFilters,
): string {
  const params = new URLSearchParams();
  if (tab !== 'videos') params.set('tab', tab);
  if (query.trim()) params.set('q', query.trim());
  if (channel) params.set('channel', channel);
  if (oldest) params.set('sort', 'oldest');
  const search = params.toString();
  return `${scholarHref(scholar)}${search ? `?${search}` : ''}`;
}

export function readProfile(params: URLSearchParams): { query: string; filters: ProfileFilters } {
  return {
    query: params.get('q')?.trim() ?? '',
    filters: {
      tab: PROFILE_TABS.find((tab) => tab === params.get('tab')) ?? 'videos',
      channel: params.get('channel') || null,
      oldest: params.get('sort') === 'oldest',
    },
  };
}

/**
 * A video that came after a page or its files were made. By its channel alone, which is all that
 * YouTube's own notice of an upload says: whose it is follows from the library's channels.
 */
export type Arrival = Pick<
  Video,
  'id' | 'published' | 'added' | 'seconds' | 'vertical' | 'embeds' | 'channel'
> & { title: string };

/** The recent uploads as the site publishes them (/data/dawah/updates.json). */
export type DawahUpdates = {
  /** The newest `added` of all: what a visitor has seen is compared with it. */
  latest: string;
  videos: Arrival[];
};

/** What the pages ask the Worker of the live videos with (content/site.json, lib/dawah/live.ts). */
export type Live = {
  url: string;
  /** The day the site's own library goes to: what was added since is asked for. */
  since: string;
  /** Those of that time the library has, and those the owner hides. */
  skip: string[];
};
/** How long the Worker keeps a video: by then the site's own library must have it. */
export const LIVE_DAYS = 60;
/** Published this long before the last look, a video that turns up is an old one found late. */
export const LATE_DAYS = 7;
