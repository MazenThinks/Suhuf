import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import {
  type DawahCatalog,
  scholarHref,
  type VideoEntry,
  watchHref,
  youtubeVideo,
} from '@/lib/dawah/model';
import { startAtTop } from '@/lib/start-at-top';
import { Avatar } from './avatar';
import { FollowButton } from './follow-button';
import { OutLink } from './links';
import { PartOf, plainTitle, ScholarNames, TitleText } from './titles';
import { VideoFrame } from './video-frame';
import { Day, Length, Tag } from './video-row';

/** Says once, for all the posts of a page, where a video plays from. */
export const PLAY_NOTE = 'dawah-play-note';

/**
 * One video in the feed, read from the top: whose it is, on which channel and when; the playlist,
 * book or show it is part of; its title as the channel wrote it; and the video, with its length in
 * the corner. It plays where it is; the name opens the scholar's page, the title the video's.
 */
export function Post({
  video,
  catalog,
  isNew = false,
  follow = false,
}: {
  video: VideoEntry;
  catalog: Pick<DawahCatalog, 'scholars' | 'channels'>;
  isNew?: boolean;
  /** With a button to follow whose it is. */
  follow?: boolean;
}) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const id = useId();
  const scholars = catalog.scholars.filter((s) => video.scholars.includes(s.id));
  const [first] = scholars;
  const name = first ? first.name[locale] : '';
  const channel = catalog.channels.find((c) => c.id === video.channel);
  // Not where it would say the name again.
  const named = channel && !scholars.some((s) => Object.values(s.name).includes(channel.title));
  return (
    <article
      aria-labelledby={id}
      className="overflow-hidden rounded-sheet border border-rule bg-paper-raised"
    >
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 pt-3.5">
        <div className="row-span-2">
          <Avatar id={first?.id} name={name} />
        </div>
        {/* What is pressed in the first line reaches over the second, for a finger. */}
        <p className="relative z-1 min-w-0 self-end font-semibold wrap-break-word">
          {first && scholars.length === 1 ? (
            <Link
              href={scholarHref(first.id)}
              {...startAtTop}
              prefetch={false}
              // The circle before the name is part of the link.
              className="touch-area relative inline-block before:absolute before:-start-14 before:top-0 before:size-11 before:rounded-full hover:text-accent"
            >
              {name}
            </Link>
          ) : (
            <ScholarNames ids={video.scholars} scholars={scholars} links="quiet" />
          )}
        </p>
        <div className="relative z-1 -me-2">
          {follow && first && scholars.length === 1 && (
            <FollowButton ids={[first.id]} name={name} channels={catalog.channels} look="quiet" />
          )}
        </div>
        <div className="col-span-2 flex flex-wrap items-center gap-x-3 self-start text-sm text-ink-muted">
          <p className="dotted-list flex flex-wrap items-center">
            {named && (
              <span>
                <bdi dir="auto">{channel.title}</bdi>
              </span>
            )}
            {video.published && (
              <span>
                <Day day={video.published} />
              </span>
            )}
            {/* Otherwise it is in the picture's corner. */}
            {!video.embeds && video.seconds !== null && <Length seconds={video.seconds} />}
          </p>
          {isNew && <Tag accent>{t('new')}</Tag>}
        </div>
      </header>
      <div className="px-4 pt-2.5 pb-3.5">
        <PartOf video={video} link />
        <h3 id={id} className="text-lg leading-relaxed font-semibold wrap-break-word">
          <Link
            href={watchHref(video.id, video.list?.id)}
            {...startAtTop}
            prefetch={false}
            className="hover:text-accent"
          >
            <TitleText title={video.title} />
          </Link>
        </h3>
      </div>
      {video.embeds ? (
        <div className="star-ground relative bg-paper-sunken">
          <VideoFrame video={video} title={plainTitle(video.title, locale)} note={PLAY_NOTE} />
        </div>
      ) : (
        <div className="border-t border-rule px-4 py-3 text-ink-muted">
          <p>{t('noEmbed')}</p>
          <p className="mt-2">
            <OutLink href={youtubeVideo(video.id)}>{t('onYoutube')}</OutLink>
          </p>
        </div>
      )}
    </article>
  );
}
