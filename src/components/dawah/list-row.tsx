import { ListVideo } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { type ListEntry, listHref, type ScholarName } from '@/lib/dawah/model';
import { formatNumber } from '@/lib/format';
import { startAtTop } from '@/lib/start-at-top';
import { Corner, Thumb, usePictures } from './picture';
import { ScholarNames, TitleText } from './titles';
import { Day, ROW, ROW_TITLE } from './video-row';

/**
 * Playlists, books explained and shows, as rows like the videos' own: the newest video's picture
 * and how many there are, the title, the book, whose it is and the day of the latest.
 */
export function ListRows({
  lists,
  scholars,
  own,
  mixed = false,
}: {
  lists: readonly ListEntry[];
  scholars: readonly ScholarName[];
  /** On this scholar's page: they are named only beside others. */
  own?: string;
  /** Of several kinds together: each says its own. */
  mixed?: boolean;
}) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  const pictured = usePictures();
  return (
    <ul className="border-t border-rule">
      {lists.map((list) => {
        const count = t('videosCount', {
          count: list.count,
          formatted: formatNumber(list.count, locale),
        });
        return (
          <li key={list.id} className="border-b border-rule">
            <Link href={listHref(list.id)} {...startAtTop} prefetch={false} className={ROW}>
              {pictured && (
                <Thumb list video={list.cover}>
                  <Corner>
                    <ListVideo aria-hidden="true" strokeWidth={2} className="size-3.5" />
                    {/* The words say how many. */}
                    <span aria-hidden="true">{formatNumber(list.count, locale)}</span>
                  </Corner>
                </Thumb>
              )}
              <span className="min-w-0 flex-1">
                <span className={ROW_TITLE}>
                  <TitleText title={list.title} />
                </span>
                {list.book && (
                  <span className="block text-sm">
                    {t.rich('book', {
                      title: () => <TitleText title={list.book ?? { ar: '', en: null }} />,
                    })}
                  </span>
                )}
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
                  {mixed && (
                    <span className="font-semibold text-accent">{t(`kinds.${list.kind}`)}</span>
                  )}
                  {(list.scholars.length !== 1 || list.scholars[0] !== own) && (
                    <span>
                      <ScholarNames ids={list.scholars} scholars={scholars} />
                    </span>
                  )}
                  <span>{count}</span>
                  {list.last && (
                    <span>
                      {t.rich('lastVideo', { date: () => <Day day={list.last ?? ''} /> })}
                    </span>
                  )}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
