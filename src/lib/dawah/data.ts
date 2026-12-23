// The Dawah catalog, put together at build time from content/dawah/: what the owner wrote (scholars,
// shows, what a playlist is, what stays hidden) over what YouTube says (catalog/, written by
// scripts/dawah-import.mjs from the channels' exports). A mistake in the hand-written files fails the build, with its place.
// Server only (node:fs).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { foldText } from '@/lib/hadith/search';
import {
  type Channel,
  type DawahCatalog,
  type DawahList,
  type DawahUpdates,
  FEED_POSTS,
  HOME_VIDEOS,
  isShort,
  LATE_DAYS,
  LIST_KINDS,
  LIVE_DAYS,
  type ListEntry,
  type ListKind,
  type Live,
  listEntry,
  listHref,
  listsByVideo,
  newestPiece,
  type PackedCatalog,
  PROFILE_ROWS,
  type ProfileTab,
  packCatalog,
  type Scholar,
  type SourceChannel,
  scholarHref,
  type Titled,
  VIDEO_TYPES,
  type Video,
  type VideoEntry,
  type VideoType,
  videoEntry,
} from './model';
import { searchDawah } from './search';

type Names = { ar: string; en: string };
type MaybeNames = { ar?: string | null; en?: string | null };
type OwnedChannel = { id: string; handle: string | null };

export type DawahContent = {
  scholars: { id: string; name: Names; bio: MaybeNames; channels: OwnedChannel[] }[];
  shows: {
    id: string;
    title: { ar: string; en: string | null };
    kind: ListKind;
    hosts: string[];
    channels: OwnedChannel[];
    playlists: string[];
    /** Words that name it in the titles of its hosts' videos. */
    titles?: string[];
    book?: { ar: string; en: string | null };
  }[];
  playlists: Record<
    string,
    {
      kind?: ListKind;
      book?: { ar: string; en: string | null };
      title?: { en: string };
      scholars?: string[];
      hidden?: boolean;
    }
  >;
  videos: Record<
    string,
    { kind?: ListKind; title?: { en: string }; scholars?: string[]; hidden?: boolean }
  >;
  catalogs: SourceCatalog[];
};

export type SourceCatalog = {
  source: { type: 'channel' | 'playlist'; id: string; title: string };
  via: string;
  checked: string;
  complete?: string;
  videos: {
    id: string;
    title: string;
    /** A moment or a day; null where an export doesn't say yet. */
    published: string | null;
    added?: string;
    seconds?: number;
    vertical?: boolean;
    embeds?: boolean;
  }[];
  playlists: { id: string; title: string; videos: string[] }[];
};

/** Hand-written files: what is wrong in them, one line each, named by file and entry. */
export function problemsIn(content: DawahContent): string[] {
  const problems: string[] = [];
  const say = (where: string, what: string) => problems.push(`${where}: ${what}`);
  const ids = new Set<string>();
  const checkId = (file: string, id: string) => {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) say(file, `"${id}" isn't an id like "amgad-samir"`);
    if (ids.has(id)) say(file, `the id "${id}" is used twice`);
    ids.add(id);
  };
  const checkChannels = (where: string, channels: OwnedChannel[]) => {
    for (const { id, handle } of channels) {
      if (!/^UC[\w-]{22}$/.test(id))
        say(where, `"${id}" isn't a channel's id (UC and 22 characters)`);
      if (handle !== null && !/^@\S+$/.test(handle))
        say(where, `"${handle}" isn't a handle like "@name"`);
    }
  };
  const checkKind = (where: string, kind: ListKind | undefined) => {
    if (kind !== undefined && !LIST_KINDS.includes(kind))
      say(where, `kind "${kind}" isn't one of ${LIST_KINDS.join(', ')}`);
  };
  const scholars = new Set(content.scholars.map((s) => s.id));
  const checkScholars = (where: string, named: string[] = []) => {
    for (const id of named)
      if (!scholars.has(id)) say(where, `no scholar "${id}" in scholars.json`);
  };
  for (const scholar of content.scholars) {
    checkId('scholars.json', scholar.id);
    const where = `scholars.json, ${scholar.id}`;
    if (!scholar.name?.ar?.trim() || !scholar.name.en?.trim())
      say(where, 'a name in both languages');
    checkChannels(where, scholar.channels);
  }
  for (const show of content.shows) {
    checkId('shows.json', show.id);
    const where = `shows.json, ${show.id}`;
    if (!show.title?.ar?.trim()) say(where, 'a title in Arabic');
    if (show.hosts.length === 0) say(where, 'at least one host');
    if (show.channels.length + show.playlists.length + (show.titles ?? []).length === 0)
      say(where, 'a channel, a playlist or words of its titles');
    for (const words of show.titles ?? [])
      if (foldText(words).length < 6) say(where, `"${words}" would match too many titles`);
    checkKind(where, show.kind);
    checkScholars(where, show.hosts);
    checkChannels(where, show.channels);
    for (const id of show.playlists)
      if (!/^PL[\w-]{10,64}$/.test(id)) say(where, `"${id}" isn't a playlist's id (PL…)`);
  }
  for (const [file, entries] of [
    ['playlists.json', content.playlists],
    ['videos.json', content.videos],
  ] as const)
    for (const [id, entry] of Object.entries(entries)) {
      const where = `${file}, ${id}`;
      checkKind(where, entry.kind);
      checkScholars(where, entry.scholars);
      if (file === 'videos.json' && !/^[\w-]{11}$/.test(id)) say(where, "isn't a video's id");
      if (entry.title && !entry.title.en?.trim()) say(where, 'title.en is empty: leave it out');
    }
  return problems;
}

/** The address of the Worker of the live videos; null while the owner has put none there. */
const liveAddress = (
  JSON.parse(readFileSync(join(process.cwd(), 'content', 'site.json'), 'utf8')) as {
    live: string | null;
  }
).live;

/**
 * One library out of all of it. A video belongs to everyone it comes from: the scholars whose
 * channel it is on, the hosts of a show whose channel or playlist has it, and those the owner names
 * for it or for one of its playlists. A video found in two sources is one video.
 *
 * With the live videos on (`live`), a new one was there when it was published, before a catalog had
 * it: that moment is when it came, or it would be new a second time once the catalog is committed.
 */
export function resolveDawah(content: DawahContent, live = liveAddress !== null): DawahCatalog {
  const problems = problemsIn(content);
  if (problems.length > 0) throw new Error(`content/dawah:\n  ${problems.join('\n  ')}`);

  const people = new Map<string, Set<string>>();
  const credit = (video: string, scholars: readonly string[] = []) => {
    const known = people.get(video);
    if (known) for (const id of scholars) known.add(id);
    else people.set(video, new Set(scholars));
  };
  // In the order of scholars.json, whatever order they were found in.
  const inOrder = (ids: Iterable<string>) => {
    const wanted = new Set(ids);
    return content.scholars.flatMap(({ id }) => (wanted.has(id) ? [id] : []));
  };

  const found = new Map<string, SourceCatalog['videos'][number]>();
  const on = new Map<string, string>();
  const playlists = new Map<
    string,
    { title: string; videos: string[]; owners: string[]; channel: string }
  >();
  const uploads = new Map<string, string[]>();
  for (const { source, videos, playlists: lists } of content.catalogs) {
    const owners = [
      ...content.scholars.filter((s) => s.channels.some((c) => c.id === source.id)),
    ].map((s) => s.id);
    const shows = content.shows.filter(
      (s) => s.channels.some((c) => c.id === source.id) || s.playlists.includes(source.id),
    );
    if (owners.length + shows.length === 0) continue; // a channel the owner took out
    const all = [...owners, ...shows.flatMap((s) => s.hosts)];
    uploads.set(
      source.id,
      videos.map((v) => v.id),
    );
    for (const video of videos) {
      if (content.videos[video.id]?.hidden) continue;
      // `added` where any source has it: seen first in one, later in another.
      const known = found.get(video.id);
      found.set(video.id, { ...known, ...video, ...(known?.added && { added: known.added }) });
      credit(video.id, all);
      if (source.type === 'channel' && !on.has(video.id)) on.set(video.id, source.id);
    }
    for (const list of lists) playlists.set(list.id, { ...list, owners: all, channel: source.id });
  }
  for (const [id, entry] of Object.entries(content.videos))
    if (found.has(id)) credit(id, entry.scholars);

  // Newest first; those without a date last. On one day, as their channel has them.
  const order = [...found.values()].sort((a, b) => {
    const [first, second] = [a.published ?? '', b.published ?? ''];
    return first < second ? 1 : first > second ? -1 : 0;
  });
  const position = new Map(order.map((video, at) => [video.id, at]));
  const at = (ids: Iterable<string>) => [...new Set(ids)].flatMap((id) => position.get(id) ?? []);

  // Named in the titles of its hosts' videos and playlists, whatever the spelling of the letters.
  const folded = new Map(order.map((video) => [video.id, foldText(video.title)]));
  /** Playlists a show gathered by its titles has whole: not shown a second time by themselves. */
  const inShow = new Set<string>();
  const named = ({ hosts, titles = [] }: DawahContent['shows'][number]) => {
    const words = titles.map(foldText);
    const has = (title = '') => words.some((each) => title.includes(each));
    const theirs = content.scholars.filter((s) => hosts.includes(s.id)).flatMap((s) => s.channels);
    const lists = [...playlists].filter(
      ([id, list]) =>
        // One the owner says something about stands for itself.
        !content.playlists[id] &&
        theirs.some((channel) => channel.id === list.channel) &&
        has(foldText(list.title)),
    );
    for (const [id] of lists) inShow.add(id);
    return [
      ...theirs
        .flatMap((channel) => uploads.get(channel.id) ?? [])
        .filter((id) => has(folded.get(id))),
      ...lists.flatMap(([, list]) => list.videos),
    ];
  };

  // Read from the feeds, or from an export that stopped halfway: not all of it.
  const partial = new Set(content.catalogs.flatMap((c) => (c.complete ? [] : [c.source.id])));
  const titles = new Map(content.catalogs.map((c) => [c.source.id, c.source.title]));
  /** Before a channel is read its name isn't known: its handle stands for it, or its owner's name. */
  const channelsOf = (owner: { channels: OwnedChannel[] }, name: string): Channel[] =>
    owner.channels.map(({ id, handle }) => ({ id, title: titles.get(id) || handle || name }));
  const isPartial = (channels: OwnedChannel[]) => channels.some((c) => partial.has(c.id));
  const oldest = (channels: OwnedChannel[]) =>
    content.catalogs
      .filter((c) => channels.some(({ id }) => id === c.source.id))
      .map((c) => c.checked)
      .sort()
      .at(0) ?? null;

  const lists: DawahList[] = [];
  for (const show of content.shows) {
    const episodes = new Set([
      ...show.channels.flatMap((c) => uploads.get(c.id) ?? []),
      ...show.playlists.flatMap((id) => playlists.get(id)?.videos ?? []),
      ...named(show),
    ]);
    for (const id of episodes) if (found.has(id)) credit(id, show.hosts);
    if (at(episodes).length === 0) continue; // nothing of it has been read yet
    lists.push({
      id: show.id,
      show: true,
      kind: show.kind,
      title: { ar: show.title.ar, en: show.title.en },
      book: show.book ?? null,
      scholars: inOrder(show.hosts),
      channels: channelsOf(show, show.title.ar),
      partial: isPartial(show.channels),
      // A book from its first lesson on; a podcast from its latest episode back.
      videos: at(episodes).sort((a, b) => (show.kind === 'book-explanation' ? b - a : a - b)),
    });
  }
  for (const [id, list] of playlists) {
    const said = content.playlists[id] ?? {};
    const show = content.shows.find((s) => s.playlists.includes(id));
    const videos = at(list.videos);
    if (said.hidden || videos.length === 0) continue;
    for (const video of list.videos) if (found.has(video)) credit(video, said.scholars);
    // A show whose one playlist this is has it whole: once is enough.
    if (inShow.has(id) || (show && show.playlists.length === 1 && show.channels.length === 0))
      continue;
    lists.push({
      id,
      show: false,
      kind: said.kind ?? show?.kind ?? 'playlist',
      title: { ar: list.title, en: said.title?.en ?? null },
      book: said.book ?? null,
      scholars: inOrder([...list.owners, ...(show?.hosts ?? []), ...(said.scholars ?? [])]),
      channels: [],
      partial: false,
      videos,
    });
  }
  // Those with the newest video first.
  const newest = (list: DawahList) => list.videos.reduce((a, b) => Math.min(a, b), order.length);
  lists.sort((a, b) => newest(a) - newest(b));

  const videos = order.map((video): Video => {
    const said = content.videos[video.id];
    const published = video.published?.slice(0, 10) ?? null;
    const title: Titled = { ar: video.title, en: said?.title?.en ?? null };
    return {
      id: video.id,
      title,
      published,
      added: (live && video.added ? video.published : video.added) ?? published ?? '',
      seconds: video.seconds ?? null,
      vertical: video.vertical ?? false,
      embeds: video.embeds ?? true,
      scholars: inOrder(people.get(video.id) ?? []),
      channel: on.get(video.id) ?? null,
      kind: said?.kind ?? null,
    };
  });

  // One channel may be several scholars', or a show's with several hosts.
  const channels = new Map<string, SourceChannel>();
  for (const { channels: own, ids } of [
    ...content.scholars.map((s) => ({ channels: channelsOf(s, s.name.ar), ids: [s.id] })),
    ...content.shows.map((s) => ({ channels: channelsOf(s, s.title.ar), ids: s.hosts })),
  ])
    for (const each of own)
      channels.set(each.id, {
        ...each,
        scholars: inOrder([...(channels.get(each.id)?.scholars ?? []), ...ids]),
      });

  return {
    channels: [...channels.values()],
    scholars: content.scholars.map((s) => ({
      id: s.id,
      name: s.name,
      bio: { ar: s.bio?.ar ?? null, en: s.bio?.en ?? null },
      channels: channelsOf(s, s.name.ar),
      partial: isPartial(s.channels),
      checked: oldest(s.channels),
      videos: videos.filter((v) => v.scholars.includes(s.id)).length,
      lists: lists.filter((l) => l.scholars.includes(s.id)).length,
    })),
    lists,
    videos,
    checked: oldest([...content.scholars, ...content.shows].flatMap((owner) => owner.channels)),
  };
}

const folder = join(process.cwd(), 'content', 'dawah');
const read = <T>(name: string): T =>
  JSON.parse(readFileSync(join(folder, `${name}.json`), 'utf8')) as T;

export const readContent = (): DawahContent => ({
  scholars: read<Pick<DawahContent, 'scholars'>>('scholars').scholars,
  shows: read<Pick<DawahContent, 'shows'>>('shows').shows,
  playlists: read<Pick<DawahContent, 'playlists'>>('playlists').playlists,
  videos: read<Pick<DawahContent, 'videos'>>('videos').videos,
  catalogs: readdirSync(join(folder, 'catalog'))
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => read<SourceCatalog>(`catalog/${name.slice(0, -5)}`)),
});

let library: DawahCatalog | null = null;
export function getDawah(): DawahCatalog {
  library ??= resolveDawah(readContent());
  return library;
}

const DAY = 86_400_000;
const dayBefore = (day: string, days: number) =>
  new Date(Date.parse(day) - days * DAY).toISOString().slice(0, 10);

/** What the pages ask the live videos' Worker with; null where there is none. */
export function liveOf(content = readContent(), url = liveAddress): Live | null {
  if (url === null) return null;
  if (!/^(https:\/\/[\w.-]+|http:\/\/localhost:\d+)$/.test(url))
    throw new Error(
      `content/site.json: "live" is an address like "https://suhuf-live.name.workers.dev", with nothing after it, not "${url}"`,
    );
  // From the channel read longest ago, as far back as the Worker goes.
  const read = content.catalogs.map((catalog) => catalog.checked.slice(0, 10)).sort();
  const last = read.at(-1) ?? '2026-12-22';
  const reach = dayBefore(last, LIVE_DAYS);
  const since = read[0] && read[0] > reach ? read[0] : reach;
  // The Worker may have found one some days after it was published. Where a catalog has no day for a
  // video, its place says how new it may be.
  const from = dayBefore(since, LATE_DAYS + 1);
  const recent = content.catalogs.flatMap((catalog) =>
    catalog.videos.filter(({ published }, at) => (published ? published >= from : at < 200)),
  );
  const hidden = Object.entries(content.videos).flatMap(([id, said]) => (said.hidden ? [id] : []));
  return { url, since, skip: [...new Set([...recent.map((video) => video.id), ...hidden])] };
}

/** Someone to follow: a scholar, or a show with a channel of its own. */
export type Source = {
  /** The scholar's or the show's own. */
  id: string;
  /** What a show is, and whose; null and nobody for a scholar. */
  kind: ListKind | null;
  hosts: string[];
  /** The scholar's id; for a show, its channels', which are what is followed. */
  follow: string[];
  name: Titled;
  href: string;
  videos: number;
  /** The day of the newest. */
  latest: string | null;
};

/** What the hub draws before anything is searched for (the page itself carries it). */
export type DawahFront = {
  total: number;
  checked: string | null;
  /** The newest arrival: what "new since your last visit" goes by. */
  latest: string;
  scholars: Pick<Scholar, 'id' | 'name' | 'videos'>[];
  channels: SourceChannel[];
  /** Those who posted last first; everyone chosen, whether or not their channel was read yet. */
  sources: Source[];
  /** Not all of the channels' videos are here. */
  partial: boolean;
  /** The newest videos, enough for the feed's first look. */
  first: PackedCatalog;
  lists: { kind: ListKind; total: number; first: ListEntry[] }[];
  types: VideoType[];
};

export const LIST_CARDS = 6;

/** Of videos in the catalog's order, or a list's. */
const newestDay = (catalog: DawahCatalog, videos: number[]) =>
  catalog.videos[videos.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY)]?.published ??
  null;
const videosOf = (catalog: DawahCatalog, wanted: (video: Video) => boolean) =>
  catalog.videos.flatMap((video, at) => (wanted(video) ? [at] : []));

export function frontOf(catalog: DawahCatalog): DawahFront {
  const sources: Source[] = [
    ...catalog.scholars.map((scholar) => ({
      id: scholar.id,
      kind: null,
      hosts: [],
      follow: [scholar.id],
      name: scholar.name,
      href: scholarHref(scholar.id),
      videos: scholar.videos,
      latest: newestDay(
        catalog,
        videosOf(catalog, (v) => v.scholars.includes(scholar.id)),
      ),
    })),
    ...catalog.lists
      .filter((list) => list.channels.length > 0)
      .map((show) => ({
        id: show.id,
        kind: show.kind,
        hosts: show.scholars,
        follow: show.channels.map((channel) => channel.id),
        name: show.title,
        href: listHref(show.id),
        videos: show.videos.length,
        latest: newestDay(catalog, show.videos),
      })),
  ];
  return {
    total: catalog.videos.length,
    checked: catalog.checked,
    latest: updatesOf(catalog).latest,
    scholars: catalog.scholars.map(({ id, name, videos }) => ({ id, name, videos })),
    channels: catalog.channels,
    // One whose channel hasn't been read yet comes last, and says so.
    sources: sources.sort((a, b) => (b.latest ?? '').localeCompare(a.latest ?? '')),
    partial: [...catalog.scholars, ...catalog.lists].some((owner) => owner.partial),
    first: packCatalog(newestPiece(catalog, FEED_POSTS)),
    lists: LIST_KINDS.map((kind) => {
      const all = catalog.lists.filter((list) => list.kind === kind);
      return {
        kind,
        total: all.length,
        first: all.slice(0, LIST_CARDS).map((list) => listEntry(catalog, list)),
      };
    }).filter((group) => group.total > 0),
    types: VIDEO_TYPES.filter(
      (type) => searchDawah(catalog, '', { scholar: null, type }).videos.length > 0,
    ),
  };
}

/**
 * The home page's latest videos: with Shorts among them, and for those who hide them; and what a
 * video that comes later is named by.
 */
export type HomeVideos = ReturnType<typeof homeOf>;
export function homeOf(catalog: DawahCatalog) {
  const lists = listsByVideo(catalog);
  const rows = (wanted: (video: Video) => boolean) =>
    videosOf(catalog, wanted)
      .slice(0, HOME_VIDEOS)
      .flatMap((at) => videoEntry(catalog, lists, at));
  return {
    all: rows(() => true),
    noShorts: rows((video) => !isShort(video)),
    scholars: catalog.scholars.map(({ id, name }) => ({ id, name })),
    channels: catalog.channels,
    shows: catalog.lists
      .filter((list) => list.channels.length > 0)
      .map(({ id, kind, title, channels }) => ({ id, kind, title, channels })),
  };
}

/** A scholar's page before anything is asked of it: the rest is in their own file. */
export type ProfileFront = {
  id: string;
  name: Scholar['name'];
  /** Every channel their videos come from, a show's own included. */
  channels: (Channel & { videos: number })[];
  all: SourceChannel[];
  /** The tabs that have something, and how much. */
  tabs: { tab: ProfileTab; count: number }[];
  /** Their newest videos, and the first of their lists of each kind. */
  videos: VideoEntry[];
  lists: ListEntry[];
  /** All their videos, and all their lists. */
  total: number;
  listTotal: number;
  latest: string | null;
  /** Not all the videos of their channels are here. */
  partial: boolean;
};

export const PROFILE_CARDS = 12;

export function profileOf(catalog: DawahCatalog, id: string): ProfileFront | null {
  const scholar = catalog.scholars.find((s) => s.id === id);
  if (!scholar) return null;
  const byVideo = listsByVideo(catalog);
  const theirs = videosOf(catalog, (video) => video.scholars.includes(id));
  const short = (at: number) => isShort(catalog.videos[at] as Video);
  const videos = theirs.filter((at) => !short(at));
  const lists = LIST_KINDS.map((kind) =>
    catalog.lists.filter((list) => list.kind === kind && list.scholars.includes(id)),
  );
  return {
    id,
    name: scholar.name,
    channels: catalog.channels
      .filter((channel) => channel.scholars.includes(id))
      .map((channel) => ({
        id: channel.id,
        title: channel.title,
        videos: videosOf(catalog, (video) => video.channel === channel.id).length,
      })),
    all: catalog.channels,
    tabs: [
      { tab: 'videos' as const, count: videos.length },
      { tab: 'short' as const, count: theirs.length - videos.length },
      ...LIST_KINDS.map((tab, i) => ({ tab, count: lists[i]?.length ?? 0 })),
    ].filter(({ count }) => count > 0),
    videos: videos.slice(0, PROFILE_ROWS).flatMap((at) => videoEntry(catalog, byVideo, at)),
    lists: lists.flatMap((group) =>
      group.slice(0, PROFILE_CARDS).map((list) => listEntry(catalog, list)),
    ),
    total: scholar.videos,
    listTotal: scholar.lists,
    latest: newestDay(catalog, theirs),
    partial: scholar.partial && scholar.videos > 0,
  };
}

/** How many of the newest videos the feed has in a small file, before it needs the whole library. */
export const RECENT_VIDEOS = 300;
const UPDATES = 30;

/** The newest arrivals: new uploads first seen lately, then the latest published. */
export function updatesOf({ videos }: DawahCatalog): DawahUpdates {
  const recent = [...videos]
    .sort((a, b) => (a.added < b.added ? 1 : a.added > b.added ? -1 : 0))
    .slice(0, UPDATES);
  return {
    latest: recent[0]?.added ?? '',
    videos: recent.map(({ title, scholars: _s, kind: _k, ...video }) => ({
      ...video,
      title: title.ar,
    })),
  };
}
