import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { isShort, type ScholarName, type VideoEntry, watchHref } from '@/lib/dawah/model';
import { formatDay, formatDuration } from '@/lib/format';
import { startAtTop } from '@/lib/start-at-top';
import { Corner, Thumb, usePictures } from './picture';
import { PartOf, ScholarNames, TitleText } from './titles';

/** A day in words. Browsers may write it a little differently from the build: that isn't an error. */
export function Day({ day }: { day: string }) {
  const locale = useLocale() as Locale;
  return (
    <time dateTime={day.slice(0, 10)} suppressHydrationWarning>
      {formatDay(day, locale)}
    </time>
  );
}

export function Tag({ children, accent = false }: { children: ReactNode; accent?: boolean }) {
  return (
    <span
      className={cx(
        'inline-block rounded-control border px-1.5 text-xs leading-5 font-semibold',
        accent ? 'border-accent text-accent' : 'border-rule text-ink-muted',
      )}
    >
      {children}
    </span>
  );
}

/** How long a video is, where that is known. */
export function Length({ seconds }: { seconds: number }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  return (
    <span>
      <span className="sr-only">{t('duration')} </span>
      {formatDuration(seconds, locale)}
    </span>
  );
}

/** A row that opens a video or a list: the whole of it is the link. */
export const ROW =
  'group -mx-2 flex gap-3 rounded-control px-2 py-3 hover:bg-paper-raised aria-[current=true]:bg-paper-raised sm:gap-4';
export const ROW_TITLE =
  'block font-semibold leading-relaxed wrap-break-word group-hover:text-accent max-sm:text-sm max-sm:leading-6';

/**
 * One video in a list: its picture and length, its title, whose it is and when, and what it is part
 * of. The same everywhere: results, a playlist, a scholar's page, under a video and at home.
 */
export function VideoRow({
  video,
  scholars,
  list,
  number,
  isNew = false,
  current = false,
  own,
  pictures = true,
}: {
  video: VideoEntry;
  scholars: readonly ScholarName[];
  /** The list it is shown in: goes along to the video's page, and isn't named again here. */
  list?: string;
  /** Its place in that list. */
  number?: string;
  isNew?: boolean;
  /** It is the video being shown. */
  current?: boolean;
  /** Shown on this scholar's page: they are named only beside others. */
  own?: string;
  /** False outside the section: a page that isn't about videos asks nothing of YouTube. */
  pictures?: boolean;
}) {
  const t = useTranslations('Dawah');
  const wanted = usePictures();
  const pictured = pictures && wanted;
  const length = video.seconds !== null && <Length seconds={video.seconds} />;
  return (
    <li className="border-b border-rule">
      <Link
        href={watchHref(video.id, list ?? video.list?.id)}
        {...startAtTop}
        prefetch={false}
        aria-current={current ? 'true' : undefined}
        className={ROW}
      >
        {number && (
          <span className="w-6 shrink-0 pt-0.5 text-end text-sm text-ink-muted">{number}</span>
        )}
        {pictured && <Thumb video={video.id}>{length && <Corner>{length}</Corner>}</Thumb>}
        <span className="min-w-0 flex-1">
          <span className={ROW_TITLE}>
            <TitleText title={video.title} />
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
            {isNew && <Tag accent>{t('new')}</Tag>}
            {(video.scholars.length !== 1 || video.scholars[0] !== own) && (
              <span>
                <ScholarNames ids={video.scholars} scholars={scholars} />
              </span>
            )}
            {video.published && <Day day={video.published} />}
            {!pictured && length}
          </span>
          {list ? (
            isShort(video) && <PartOf video={{ ...video, list: null }} className="mt-0.5" />
          ) : (
            <PartOf video={video} className="mt-0.5" />
          )}
        </span>
      </Link>
    </li>
  );
}
