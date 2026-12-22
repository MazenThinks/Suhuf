'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Monogram } from '@/components/ui/monogram';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import type { Source } from '@/lib/dawah/data';
import type { SourceChannel } from '@/lib/dawah/model';
import { formatNumber } from '@/lib/format';
import { startAtTop } from '@/lib/start-at-top';
import { FollowButton } from './follow-button';
import { plainTitle, TitleText } from './titles';

/** Shown before "show all": the feed goes on under them on a phone. */
const FIRST = 8;

/**
 * Scholars and shows, each with its Follow button: rows among the posts, or a column beside them
 * where the window has room for one (`rails`).
 */
export function People({
  title,
  note,
  sources,
  channels,
  quiet = false,
  className,
}: {
  title: string;
  note?: string;
  sources: readonly Source[];
  channels: readonly SourceChannel[];
  /** Those already followed: among the posts only the way to each, as small as can be. */
  quiet?: boolean;
  className?: string;
}) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const id = useId();
  const [all, setAll] = useState(false);
  const shown = quiet || all ? sources : sources.slice(0, FIRST);
  return (
    <section aria-labelledby={id} className={cx('min-w-0', className)}>
      <h2 id={id} className="font-semibold">
        {title}
      </h2>
      {note && <p className="mt-0.5 text-sm text-ink-muted">{note}</p>}
      <ul
        className={
          quiet
            ? 'mt-3 flex flex-wrap gap-2 rails:mt-1 rails:block'
            : 'mt-1 grid gap-x-8 sm:grid-cols-2 rails:grid-cols-1'
        }
      >
        {shown.map((source) => {
          const name = plainTitle(source.name, locale);
          return (
            <li
              key={source.href}
              className={cx(
                'relative flex min-w-0 items-center',
                quiet
                  ? 'gap-2 rounded-full border border-rule bg-paper-raised p-1 pe-4 hover:border-accent rails:gap-3 rails:rounded-none rails:border-0 rails:border-b rails:bg-transparent rails:px-0 rails:py-3'
                  : 'gap-3 border-b border-rule py-3',
              )}
            >
              <Monogram name={name} size="sm" />
              <div className="min-w-0 flex-1">
                <Link
                  href={source.href}
                  {...startAtTop}
                  prefetch={false}
                  className={cx(
                    'block text-sm font-semibold wrap-break-word hover:text-accent',
                    // The whole pill is the link.
                    quiet
                      ? 'max-rails:after:absolute max-rails:after:inset-0 rails:-my-3 rails:py-3'
                      : 'touch-area',
                  )}
                >
                  <TitleText title={source.name} />
                </Link>
                <p className={cx('text-xs text-ink-muted', quiet && 'max-rails:hidden')}>
                  {t('videosCount', {
                    count: source.videos,
                    formatted: formatNumber(source.videos, locale),
                  })}
                </p>
              </div>
              <FollowButton
                ids={source.follow}
                name={name}
                channels={channels}
                className={cx(quiet && 'max-rails:hidden')}
              />
            </li>
          );
        })}
      </ul>
      {shown.length < sources.length && (
        <Button size="sm" className="mt-3" onClick={() => setAll(true)}>
          {t('allOf', { count: formatNumber(sources.length, locale) })}
        </Button>
      )}
    </section>
  );
}
