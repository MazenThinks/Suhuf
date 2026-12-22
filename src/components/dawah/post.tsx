import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';
import { Monogram } from '@/components/ui/monogram';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import {
  type DawahCatalog,
  kindOf,
  listHref,
  type VideoEntry,
  watchHref,
  youtubeVideo,
} from '@/lib/dawah/model';
import { formatDuration } from '@/lib/format';
import { startAtTop } from '@/lib/start-at-top';
import { FollowButton } from './follow-button';
import { OutLink } from './links';
import { plainTitle, ScholarNames, TitleText } from './titles';
import { VideoFrame } from './video-frame';
import { Day, Tag } from './video-row';

/** Says once, for all the posts of a page, where a video plays from. */
export const PLAY_NOTE = 'dawah-play-note';

/**
 * One video in the feed: whose it is and when, its title as the channel wrote it, the video itself,
 * and what it is part of. It plays where it is; the title opens its own page.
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
  // Named only for someone with several: otherwise it says the name again.
  const several =
    first !== undefined && catalog.channels.filter((c) => c.scholars.includes(first.id)).length > 1;
  const kind = kindOf(video);
  return (
    <article
      aria-labelledby={id}
      className="overflow-hidden rounded-sheet border border-rule bg-paper-raised"
    >
      {/* On a phone the channel and the day have a line of their own, under the name and the button. */}
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-4 pt-4 max-sm:gap-y-2">
        <div className="sm:row-span-2">
          <Monogram name={name} />
        </div>
        <p className="font-semibold wrap-break-word sm:self-end">
          <ScholarNames ids={video.scholars} scholars={scholars} links="quiet" />
        </p>
        <div className="sm:row-span-2">
          {follow && first && scholars.length === 1 && (
            <FollowButton ids={[first.id]} name={name} channels={catalog.channels} />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 text-sm text-ink-muted max-sm:col-span-3 sm:col-start-2 sm:self-start">
          <p className="dotted-list flex flex-wrap items-center">
            {several && channel && (
              <span>
                <bdi dir="auto">{channel.title}</bdi>
              </span>
            )}
            {video.published && (
              <span>
                <Day day={video.published} />
              </span>
            )}
            {video.seconds !== null && (
              <span>
                <span className="sr-only">{t('duration')} </span>
                {formatDuration(video.seconds, locale)}
              </span>
            )}
          </p>
          {isNew && <Tag accent>{t('new')}</Tag>}
        </div>
      </header>
      <h3
        id={id}
        className="px-4 pt-3 pb-3.5 text-lg leading-relaxed font-semibold wrap-break-word"
      >
        <Link
          href={watchHref(video.id, video.list?.id)}
          {...startAtTop}
          prefetch={false}
          className="hover:text-accent"
        >
          <TitleText title={video.title} />
        </Link>
      </h3>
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
      {(kind || video.list) && (
        <footer className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm text-ink-muted pointer-coarse:py-4">
          {kind && <Tag accent={kind !== 'short'}>{t(`kinds.${kind}`)}</Tag>}
          {video.list && (
            <span className="min-w-0 wrap-break-word">
              {t.rich('inList', {
                list: () => (
                  <Link
                    href={listHref(video.list?.id ?? '')}
                    {...startAtTop}
                    prefetch={false}
                    className="touch-area text-accent underline underline-offset-4"
                  >
                    <TitleText title={video.list?.title ?? { ar: '', en: null }} />
                  </Link>
                ),
              })}
            </span>
          )}
        </footer>
      )}
    </article>
  );
}
