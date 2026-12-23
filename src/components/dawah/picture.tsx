'use client';

import { ListVideo, Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { cx } from '@/lib/cx';
import { choose, useDawahChoices } from '@/lib/dawah/seen';

/**
 * A video's own picture, from YouTube (spec §4.8): on until the visitor turns pictures off (the
 * owner, 2026-12-23), asked for as it nears the screen and never by the page's HTML, which doesn't
 * know what they chose. YouTube has the same picture in two sizes; where one is missing it sends a
 * small grey one (120 pixels wide) that looks like an answer, so the other is tried, and then the
 * ground it lies on stays. Beside the title, so it has no text of its own.
 */
export function Picture({
  video,
  card = false,
  className,
}: {
  video: string;
  /** Over a whole card; else a small one in a row. */
  card?: boolean;
  className?: string;
}) {
  const { pictures } = useDawahChoices();
  const [failed, setFailed] = useState(0);
  // The larger one is 4:3, a wide video between two black bars, which the box cuts off.
  const name = (card ? ['hqdefault', 'mqdefault'] : ['mqdefault', 'hqdefault'])[failed];
  if (!pictures || !name) return null;
  return (
    // biome-ignore lint/performance/noImgElement: YouTube's own file, shown as it is
    <img
      key={name}
      src={`https://i.ytimg.com/vi/${video}/${name}.jpg`}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(failed + 1)}
      onLoad={(event) => {
        if (event.currentTarget.naturalWidth <= 120) setFailed(failed + 1);
      }}
      className={cx('absolute inset-0 size-full object-cover', className)}
    />
  );
}

/** Whether rows have pictures beside them: until a visitor's choice is known, room is kept. */
export const usePictures = () => useDawahChoices().pictures !== false;

/** Words over the corner of a picture: a length, or how many videos. */
export function Corner({ children }: { children: ReactNode }) {
  return (
    <span className="pointer-events-none absolute end-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-control bg-ink px-1.5 text-xs leading-5 font-semibold text-paper">
      {children}
    </span>
  );
}

/**
 * The picture beside a row's words, for a video or a list (its newest video's). The ground under it
 * is what shows until it comes, or where YouTube has none: stars, and what the row opens.
 */
export function Thumb({
  video,
  list = false,
  children,
}: {
  video: string | null;
  list?: boolean;
  /** What stands in its corner. */
  children?: ReactNode;
}) {
  const Icon = list ? ListVideo : Play;
  return (
    <span className="star-ground relative flex aspect-video w-32 shrink-0 items-center justify-center self-start overflow-hidden rounded-control bg-paper-sunken sm:w-44">
      <Icon aria-hidden="true" strokeWidth={1.5} className="relative size-6 text-ink-faint" />
      {video && <Picture video={video} />}
      {children}
    </span>
  );
}

/** Beside words that say where they come from (the hub's `feedNote`). */
export function PicturesSwitch() {
  const t = useTranslations('Dawah');
  const { pictures } = useDawahChoices();
  return (
    <Switch checked={pictures !== false} onChange={(on) => choose({ pictures: on })}>
      {t('pictures')}
    </Switch>
  );
}
