'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useId } from 'react';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import type { Source } from '@/lib/dawah/data';
import { hubHref, type ScholarName, type SourceChannel } from '@/lib/dawah/model';
import { formatNumber } from '@/lib/format';
import { startAtTop } from '@/lib/start-at-top';
import { Avatar } from './avatar';
import { FollowButton } from './follow-button';
import { plainTitle, ScholarNames, TitleText } from './titles';
import { Day } from './video-row';

/** The day of their latest, or that nothing of theirs has been read yet. */
function Latest({ source }: { source: Source }) {
  const t = useTranslations('Dawah');
  return source.latest
    ? t.rich('lastVideo', { date: () => <Day day={source.latest ?? ''} /> })
    : t('noneYet');
}

/**
 * Everyone chosen for Suhuf, or those a search names: a row each with what they are, how much there
 * is of theirs, their latest, and Follow. Nobody leaves the list for being followed, so nothing
 * moves under the finger.
 */
export function Directory({
  sources,
  scholars,
  channels,
}: {
  sources: readonly Source[];
  scholars: readonly ScholarName[];
  channels: readonly SourceChannel[];
}) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  return (
    <ul className="border-t border-rule">
      {sources.map((source) => {
        const name = plainTitle(source.name, locale);
        return (
          <li
            key={source.id}
            className="flex items-center gap-3 border-b border-rule py-3 sm:gap-4"
          >
            <Avatar id={source.id} name={name} />
            <div className="min-w-0 flex-1">
              <Link
                href={source.href}
                {...startAtTop}
                prefetch={false}
                className="touch-area relative z-1 inline-block font-semibold wrap-break-word hover:text-accent"
              >
                <TitleText title={source.name} />
              </Link>
              <p className="dotted-list flex flex-wrap text-sm text-ink-muted">
                {source.kind && (
                  <span>
                    {t.rich('showBy', {
                      kind: t(`kinds.${source.kind}`),
                      names: () => <ScholarNames ids={source.hosts} scholars={scholars} />,
                    })}
                  </span>
                )}
                {source.videos > 0 && (
                  <span>
                    {t('videosCount', {
                      count: source.videos,
                      formatted: formatNumber(source.videos, locale),
                    })}
                  </span>
                )}
                <span>
                  <Latest source={source} />
                </span>
              </p>
            </div>
            <FollowButton ids={source.follow} name={name} channels={channels} />
          </li>
        );
      })}
    </ul>
  );
}

/** A heading in a column beside the feed, with the way to all of what it begins. */
export function Beside({
  title,
  more,
  className,
  children,
}: {
  title: string;
  more?: { href: string; label: string } | false;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cx('min-w-0', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="font-semibold">
          {title}
        </h2>
        {more && (
          <Link
            href={more.href}
            {...startAtTop}
            className="touch-area text-sm text-accent underline underline-offset-4"
          >
            {more.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Shown beside the feed: few enough that the column never needs to scroll by itself. */
const FEW = 5;

/** Some of them beside the feed: who they are, their latest, and Follow where it is a suggestion. */
export function FewPeople({
  title,
  sources,
  channels,
  suggest = false,
  more,
  className,
}: {
  title: string;
  sources: readonly Source[];
  channels: readonly SourceChannel[];
  suggest?: boolean;
  /** Words of the link to everyone. */
  more: string;
  className?: string;
}) {
  const locale = useLocale() as Locale;
  return (
    <Beside
      title={title}
      more={{ href: hubHref('', { view: 'discover' }), label: more }}
      className={className}
    >
      <ul className="mt-1">
        {sources.slice(0, FEW).map((source) => {
          const name = plainTitle(source.name, locale);
          return (
            <li
              key={source.id}
              className="flex min-h-14 items-center gap-3 border-b border-rule py-2 last:border-0"
            >
              <Avatar id={source.id} name={name} size="sm" />
              <div className="min-w-0 flex-1">
                <Link
                  href={source.href}
                  {...startAtTop}
                  prefetch={false}
                  className="touch-area inline-block text-sm font-semibold wrap-break-word hover:text-accent"
                >
                  <TitleText title={source.name} />
                </Link>
                <p className="text-xs text-ink-muted">
                  <Latest source={source} />
                </p>
              </div>
              {suggest && (
                <FollowButton ids={source.follow} name={name} channels={channels} look="icon" />
              )}
            </li>
          );
        })}
      </ul>
    </Beside>
  );
}

/** Those followed, over their videos where there is no column beside them: a press away, in a row. */
export function FollowedRow({ sources }: { sources: readonly Source[] }) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  return (
    <section aria-label={t('mine')} className="rails:hidden">
      <ul
        data-slides-sideways
        className="quiet-scroller -mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 py-1 sm:-mx-6 sm:px-6"
      >
        {sources.map((source) => {
          const name = plainTitle(source.name, locale);
          return (
            <li key={source.id} className="shrink-0">
              <Link
                href={source.href}
                {...startAtTop}
                prefetch={false}
                className="flex min-h-11 items-center gap-2 rounded-full bg-paper-sunken py-1 ps-1.5 pe-4 text-sm font-semibold hover:text-accent"
              >
                <Avatar id={source.id} name={name} size="sm" />
                <TitleText title={source.name} />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
