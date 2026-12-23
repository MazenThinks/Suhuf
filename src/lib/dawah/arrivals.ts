import type { DawahFront, ProfileFront } from './data';
import {
  type Arrival,
  type DawahCatalog,
  type DawahList,
  isShort,
  type ListEntry,
  PROFILE_ROWS,
  type SourceChannel,
  type Video,
  type VideoEntry,
} from './model';

/*
 * What came after the pages were made, joined to what they have: the library, or the part of it a
 * page brought along. Whose a video is and which show it is of follow from its channel; whether it
 * belongs to a playlist, only the next build knows. One from a channel that isn't here is left out.
 */

const newestFirst = (a: Pick<Video, 'published'>, b: Pick<Video, 'published'>) => {
  const [first, second] = [a.published ?? '', b.published ?? ''];
  return first < second ? 1 : first > second ? -1 : 0;
};

function videosOf(arrivals: readonly Arrival[], channels: readonly SourceChannel[]): Video[] {
  const whose = new Map(channels.map((channel) => [channel.id, channel.scholars]));
  return arrivals.flatMap(({ title, ...video }) => {
    const scholars = whose.get(video.channel ?? '');
    return scholars ? [{ ...video, title: { ar: title, en: null }, scholars, kind: null }] : [];
  });
}

const isOn = (channels: readonly { id: string }[], video: Pick<Video, 'channel'>) =>
  channels.some((channel) => channel.id === video.channel);

/**
 * The library with them, each in its place by date: a video it already has is left as it is. One on
 * a show's own channel is the show's latest too.
 */
export function withArrivals(catalog: DawahCatalog, arrivals: readonly Arrival[]): DawahCatalog {
  const known = new Set(catalog.videos.map((video) => video.id));
  const fresh = videosOf(arrivals, catalog.channels).filter(
    ({ id }) => !known.has(id) && known.add(id),
  );
  if (fresh.length === 0) return catalog;
  // Before those of the same day, which were there already.
  const videos = [...fresh, ...catalog.videos].sort(newestFirst);
  const place = new Map(videos.map((video, at) => [video.id, at]));
  return {
    ...catalog,
    videos,
    lists: catalog.lists.map((list) => {
      const moved = list.videos.flatMap((at) => place.get(catalog.videos[at]?.id ?? '') ?? []);
      const added = fresh.flatMap((video) =>
        list.show && isOn(list.channels, video) ? [place.get(video.id) ?? 0] : [],
      );
      if (added.length === 0) return { ...list, videos: moved };
      return {
        ...list,
        // A book from its first lesson on; a podcast from its latest episode back.
        videos: [...moved, ...added].sort((a, b) =>
          list.kind === 'book-explanation' ? b - a : a - b,
        ),
      };
    }),
  };
}

/** Some rows with them among them, newest first, each named with its show. */
export function rowsWith(
  rows: readonly VideoEntry[],
  arrivals: readonly Arrival[],
  channels: readonly SourceChannel[],
  shows: readonly Pick<DawahList, 'id' | 'kind' | 'title' | 'channels'>[],
): VideoEntry[] {
  const known = new Set(rows.map((row) => row.id));
  const fresh = videosOf(arrivals, channels)
    .filter((video) => !known.has(video.id))
    .map((video): VideoEntry => {
      const show = shows.find((each) => isOn(each.channels, video));
      return { ...video, list: show ? { id: show.id, kind: show.kind, title: show.title } : null };
    });
  return [...fresh, ...rows].sort(newestFirst);
}

const later = (day: string | null, videos: readonly Video[]) =>
  [day, ...videos.map((video) => video.published)]
    .filter((each) => each !== null)
    .sort()
    .at(-1) ?? null;

const cardWith = (list: ListEntry, fresh: readonly Video[]): ListEntry => {
  const own = fresh.filter((video) => isOn(list.channels, video)).sort(newestFirst);
  const last = later(list.last, own);
  const [newest] = own;
  return {
    ...list,
    count: list.count + own.length,
    last,
    // The newest stands for the list.
    ...(newest && newest.published === last && { cover: newest.id, on: newest.channel }),
  };
};

/** The hub's numbers and days with them; its videos go through `withArrivals`. */
export function frontWith(front: DawahFront, arrivals: readonly Arrival[]): DawahFront {
  const fresh = videosOf(arrivals, front.channels);
  if (fresh.length === 0) return front;
  return {
    ...front,
    scholars: front.scholars.map((scholar) => ({
      ...scholar,
      videos: scholar.videos + fresh.filter((v) => v.scholars.includes(scholar.id)).length,
    })),
    sources: front.sources.map((source) => {
      const own = fresh.filter((v) =>
        source.follow.some((id) => id === v.channel || v.scholars.includes(id)),
      );
      return { ...source, videos: source.videos + own.length, latest: later(source.latest, own) };
    }),
    lists: front.lists.map((group) => ({
      ...group,
      first: group.first.map((list) => cardWith(list, fresh)),
    })),
  };
}

/** A scholar's page with theirs: the newest rows, how many of what, and the day of the last. */
export function profileWith(front: ProfileFront, arrivals: readonly Arrival[]): ProfileFront {
  const fresh = videosOf(arrivals, front.all).filter((v) => v.scholars.includes(front.id));
  if (fresh.length === 0) return front;
  const counts = new Map(front.tabs.map(({ tab, count }) => [tab, count]));
  for (const video of fresh) {
    const tab = isShort(video) ? 'short' : 'videos';
    counts.set(tab, (counts.get(tab) ?? 0) + 1);
  }
  return {
    ...front,
    channels: front.channels.map((channel) => ({
      ...channel,
      videos: channel.videos + fresh.filter((v) => v.channel === channel.id).length,
    })),
    tabs: (['videos', 'short', 'book-explanation', 'podcast', 'playlist'] as const).flatMap(
      (tab) => {
        const count = counts.get(tab);
        return count ? [{ tab, count }] : [];
      },
    ),
    videos: rowsWith(
      front.videos,
      arrivals.filter((video) => fresh.some((own) => own.id === video.id && !isShort(own))),
      front.all,
      front.lists,
    ).slice(0, PROFILE_ROWS),
    lists: front.lists.map((list) => cardWith(list, fresh)),
    total: front.total + fresh.length,
    latest: later(front.latest, fresh),
  };
}
