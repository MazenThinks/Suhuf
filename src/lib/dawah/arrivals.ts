import type { Arrival, DawahCatalog, Video } from './model';

/**
 * The library with what came after it was made, each in its place by date: a video it already has is
 * left as it is, and one from a channel that isn't here is left out. One on a show's own channel is
 * the show's latest too; whether it belongs to a playlist, only the next build knows.
 */
export function withArrivals(catalog: DawahCatalog, arrivals: readonly Arrival[]): DawahCatalog {
  const known = new Set(catalog.videos.map((video) => video.id));
  const whose = new Map(catalog.channels.map((channel) => [channel.id, channel.scholars]));
  const fresh = arrivals.flatMap(({ title, ...video }): Video[] => {
    const scholars = whose.get(video.channel ?? '');
    if (!scholars || known.has(video.id)) return [];
    known.add(video.id);
    return [{ ...video, title: { ar: title, en: null }, scholars, kind: null }];
  });
  if (fresh.length === 0) return catalog;
  // Before those of the same day, which were there already.
  const videos = [...fresh, ...catalog.videos].sort((a, b) => {
    const [first, second] = [a.published ?? '', b.published ?? ''];
    return first < second ? 1 : first > second ? -1 : 0;
  });
  const place = new Map(videos.map((video, at) => [video.id, at]));
  return {
    ...catalog,
    videos,
    lists: catalog.lists.map((list) => {
      const moved = list.videos.flatMap((at) => place.get(catalog.videos[at]?.id ?? '') ?? []);
      const added = fresh.flatMap((video) =>
        list.show && list.channels.some((c) => c.id === video.channel)
          ? [place.get(video.id) ?? 0]
          : [],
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
