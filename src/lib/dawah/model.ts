/**
 * The Dawah section (spec §4.8): what the pages know about scholars, playlists, shows and videos,
 * and how it travels to the browser. Titles are the channels' own, never rewritten or translated;
 * an English one exists only where the owner wrote it (content/dawah/).
 */
import type { Locale } from '@/i18n/routing';

/** What a playlist is. The first two only where the owner says so (content/dawah/playlists.json). */
export const LIST_KINDS = ['book-explanation', 'podcast', 'playlist'] as const;
export type ListKind = (typeof LIST_KINDS)[number];

/** The hub's "type" filter: videos in a list of that kind, or vertical ones. */
export const VIDEO_TYPES = [...LIST_KINDS, 'short'] as const;
export type VideoType = (typeof VIDEO_TYPES)[number];

/** A name in the interface's language; `en` is null where nobody has written one. */
export type Titled = { ar: string; en: string | null };

export type Channel = { id: string; title: string };

export type Scholar = {
  id: string;
  name: { ar: string; en: string };
  bio: { ar: string | null; en: string | null };
  channels: Channel[];
  /** Only the latest videos of at least one of their channels are here (scripts/dawah-refresh.mjs). */
  partial: boolean;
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
  /** Positions in `videos`: a playlist's own order, a show's newest first. */
  videos: number[];
};

export type Video = {
  id: string;
  title: Titled;
  /** The day YouTube says it was published (YYYY-MM-DD). */
  published: string;
  /** When it came to Suhuf, as an instant that sorts as text; what "new" is measured by. */
  added: string;
  seconds: number | null;
  vertical: boolean;
  /** False where the channel doesn't let other sites play it. */
  embeds: boolean;
  scholars: string[];
  /** A kind the owner gave this one video (otherwise its lists say). */
  kind: ListKind | null;
};

export type DawahCatalog = {
  scholars: Scholar[];
  lists: DawahList[];
  /** Newest first. */
  videos: Video[];
  /** The day the channels were last read (YYYY-MM-DD); null before the first time. */
  checked: string | null;
};

/** One video on the wire; scholars as positions, trailing values left out where they are the usual. */
type PackedVideo = [
  id: string,
  title: string,
  published: string,
  scholars: number[],
  seconds: number | 0,
  extra?: { en?: string; added?: string; vertical?: 1; noEmbed?: 1; kind?: ListKind },
];
type PackedList = [
  id: string,
  title: string,
  kind: number,
  scholars: number[],
  videos: number[],
  extra?: { en?: string; show?: 1; book?: Titled },
];
export type PackedCatalog = {
  scholars: Scholar[];
  lists: PackedList[];
  videos: PackedVideo[];
  checked: string | null;
};

const isEmpty = (value: object) => Object.keys(value).length === 0;

export function packCatalog(catalog: DawahCatalog): PackedCatalog {
  const position = new Map(catalog.scholars.map((s, i) => [s.id, i]));
  const at = (ids: string[]) => ids.flatMap((id) => position.get(id) ?? []);
  return {
    scholars: catalog.scholars,
    checked: catalog.checked,
    videos: catalog.videos.map((v) => {
      const extra = {
        ...(v.title.en !== null && { en: v.title.en }),
        ...(v.added !== v.published && { added: v.added }),
        ...(v.vertical && { vertical: 1 as const }),
        ...(!v.embeds && { noEmbed: 1 as const }),
        ...(v.kind && { kind: v.kind }),
      };
      const row: PackedVideo = [v.id, v.title.ar, v.published, at(v.scholars), v.seconds ?? 0];
      if (!isEmpty(extra)) row.push(extra);
      return row;
    }),
    lists: catalog.lists.map((l) => {
      const extra = {
        ...(l.title.en !== null && { en: l.title.en }),
        ...(l.show && { show: 1 as const }),
        ...(l.book && { book: l.book }),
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
    checked: packed.checked,
    videos: packed.videos.map(([id, title, published, scholars, seconds, extra = {}]) => ({
      id,
      title: { ar: title, en: extra.en ?? null },
      published,
      added: extra.added ?? published,
      seconds: seconds || null,
      vertical: extra.vertical === 1,
      embeds: extra.noEmbed !== 1,
      scholars: ids(scholars),
      kind: extra.kind ?? null,
    })),
    lists: packed.lists.map(([id, title, kind, scholars, videos, extra = {}]) => ({
      id,
      show: extra.show === 1,
      kind: LIST_KINDS[kind] ?? 'playlist',
      title: { ar: title, en: extra.en ?? null },
      book: extra.book ?? null,
      scholars: ids(scholars),
      videos,
    })),
  };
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
/** A list as a card shows it: how many videos, and the day of the newest. */
export type ListEntry = Omit<DawahList, 'videos'> & { count: number; last: string };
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

export const listEntry = (catalog: DawahCatalog, { videos, ...list }: DawahList): ListEntry => ({
  ...list,
  count: videos.length,
  last: catalog.videos[Math.min(...videos)]?.published ?? '',
});

/** What a video or a list is, for its label: a Short, or its list's kind where that says something. */
export const kindOf = (video: VideoEntry): VideoType | null =>
  video.kind ??
  (video.list && video.list.kind !== 'playlist'
    ? video.list.kind
    : video.vertical
      ? 'short'
      : null);

// Addresses: one page for every video, one for every list (architecture §12: files).

/** `all`: every video, which is a list of its own only while nothing is searched for. */
export type DawahFilters = { scholar: string | null; type: VideoType | 'all' | null };
export const NO_FILTERS: DawahFilters = { scholar: null, type: null };

export function hubHref(query: string, { scholar, type }: DawahFilters): string {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (scholar) params.set('scholar', scholar);
  if (type && !(type === 'all' && (query.trim() || scholar))) params.set('type', type);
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

/** The recent uploads as the site publishes them (/data/dawah/updates.json) and the header reads. */
export type DawahUpdates = {
  /** The newest `added` of all: what a visitor has seen is compared with it. */
  latest: string;
  videos: { id: string; title: string; scholars: string[]; published: string; added: string }[];
};
