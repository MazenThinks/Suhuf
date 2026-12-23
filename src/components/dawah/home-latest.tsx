'use client';

import { rowsWith } from '@/lib/dawah/arrivals';
import type { HomeVideos } from '@/lib/dawah/data';
import { useNewArrivals } from '@/lib/dawah/live';
import { HOME_VIDEOS, isShort } from '@/lib/dawah/model';
import { useDawahChoices } from '@/lib/dawah/seen';
import { VideoRow } from './video-row';

/**
 * The home page's latest videos, with or without Shorts, as the visitor chose in the section. In
 * words alone: the home page asks nothing of YouTube.
 */
export function HomeLatest({ latest }: { latest: HomeVideos }) {
  const { shorts } = useDawahChoices();
  const { taken } = useNewArrivals();
  const rows = rowsWith(
    shorts ? latest.all : latest.noShorts,
    shorts
      ? taken
      : taken.filter((video) => !isShort({ ...video, title: { ar: video.title, en: null } })),
    latest.channels,
    latest.shows,
  );
  return (
    <ul className="mt-3 border-t border-rule">
      {rows.slice(0, HOME_VIDEOS).map((video) => (
        <VideoRow key={video.id} video={video} scholars={latest.scholars} pictures={false} />
      ))}
    </ul>
  );
}
