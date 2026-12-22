import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { type ListEntry, listHref, type ScholarName } from '@/lib/dawah/model';
import { formatNumber } from '@/lib/format';
import { startAtTop } from '@/lib/start-at-top';
import { ScholarNames, TitleText } from './titles';
import { Day, Tag } from './video-row';

/** A playlist, a book's explanation, a podcast or a show: a card that opens its videos. */
export function ListCards({
  lists,
  scholars,
  mixed = false,
}: {
  lists: readonly ListEntry[];
  scholars: readonly ScholarName[];
  /** Of several kinds together: each says its own. */
  mixed?: boolean;
}) {
  const t = useTranslations('Dawah');
  const locale = useLocale() as Locale;
  return (
    <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3">
      {lists.map((list) => (
        <li key={list.id}>
          <Link
            href={listHref(list.id)}
            {...startAtTop}
            prefetch={false}
            className="group flex h-full flex-col items-start gap-2 rounded-sheet border border-rule bg-paper-raised p-4 transition-colors duration-150 hover:border-accent"
          >
            {mixed && <Tag>{t(`kinds.${list.kind}`)}</Tag>}
            <span className="block max-w-full font-semibold leading-relaxed wrap-break-word group-hover:text-accent">
              <TitleText title={list.title} />
            </span>
            {list.book && (
              <span className="text-sm">
                {t.rich('book', {
                  title: () => <TitleText title={list.book ?? { ar: '', en: null }} />,
                })}
              </span>
            )}
            <span className="mt-auto flex flex-wrap gap-x-3 text-sm text-ink-muted">
              <span>
                <ScholarNames ids={list.scholars} scholars={scholars} />
              </span>
              <span>
                {t('videosCount', {
                  count: list.count,
                  formatted: formatNumber(list.count, locale),
                })}
              </span>
              {list.last && (
                <span>{t.rich('lastVideo', { date: () => <Day day={list.last ?? ''} /> })}</span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
