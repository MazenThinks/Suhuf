'use client';

import { X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type MouseEvent, type ReactNode, useId, useMemo, useSyncExternalStore } from 'react';
import { useLibraryProblem, useLibraryStatus } from '@/components/library/use-library';
import { IconButton } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { say } from '@/components/ui/toast';
import { Link } from '@/i18n/navigation';
import { type Place, unitOf } from '@/lib/divisions';
import { formatNumber, surahName } from '@/lib/format';
import { keepLastRead, lastRead, onLastRead } from '@/lib/last-read';
import type { Bookmark } from '@/lib/library/model';
import { surahs } from '@/lib/surah-list';
import { useLibrary, withLibrary } from '@/stores/library';
import { useWorkspace } from '@/stores/workspace';
import { RowTitle, surahRowClasses } from './panel-row';

/**
 * The reader's own places in the Mushaf (the owner's twenty-sixth pass), the Surahs panel's fifth
 * list: the last place read, which keeps itself (lib/last-read), then the Ayahs and Surahs
 * bookmarked, the newest first. Each goes to its place as the panel's other rows do, and says its
 * page. They are My Library's bookmarks, on this device only.
 */
export function BookmarksList({
  onNavigate,
  jump,
}: {
  onNavigate?: () => void;
  /** Goes to a place in the Mushaf that is open. */
  jump: (event: MouseEvent, hash: string) => void;
}) {
  const t = useTranslations('Bookmarks');
  const tw = useTranslations('Workspace');
  const tAyah = useTranslations('AyahMenu');
  const tLibrary = useTranslations('Library');
  const tPlayer = useTranslations('Player');
  const locale = useLocale();
  const id = useId();
  const last = useSyncExternalStore(onLastRead, lastRead, () => null);
  const status = useLibraryStatus();
  const saved = useLibrary((s) => s.bookmarks);
  const place = useWorkspace((s) => s.place);
  const problem = useLibraryProblem();
  const bookmarks = useMemo(
    () =>
      Object.values(saved)
        .filter((b): b is Bookmark & { kind: 'ayah' | 'surah' } =>
          ['ayah', 'surah'].includes(b.kind),
        )
        .sort((a, b) => b.created - a.created),
    [saved],
  );

  const row = (
    key: string,
    [surah, ayah]: Place,
    whole: boolean,
    removeLabel: (place: string) => string,
    remove: () => void,
  ) => {
    const meta = surahs[surah - 1];
    const name = meta ? surahName(meta, locale) : String(surah);
    const page = formatNumber(unitOf('page', surah, ayah), locale);
    const spoken = whole
      ? tPlayer('surahTitle', { name })
      : tAyah('one', { surah: name, from: formatNumber(ayah, locale) });
    const here = !whole && place?.surah === surah && place.ayah === ayah;
    return (
      <li key={key} className="surah-row">
        <div className="flex items-center">
          <Link
            href={whole ? `/quran/${surah}` : `/quran/${surah}#ayah-${ayah}`}
            aria-current={here ? 'location' : undefined}
            onClick={whole ? onNavigate : (event) => jump(event, `ayah-${surah}-${ayah}`)}
            className={`${surahRowClasses} min-w-0 flex-1`}
          >
            <span aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-2">
              {locale !== 'ar' && <span className="min-w-0 truncate">{meta?.transliteration}</span>}
              <RowTitle surah={surah} english={locale !== 'ar'} />
              {!whole && (
                <span className="shrink-0 text-sm text-ink-muted">
                  {formatNumber(ayah, locale)}
                </span>
              )}
            </span>
            <span aria-hidden="true" className="shrink-0 text-sm text-ink-muted tabular-nums">
              {tw('pageShort', { number: page })}
            </span>
            <span className="sr-only">
              {spoken}
              {tw('onPage', { page })}
            </span>
          </Link>
          <IconButton
            size="sm"
            label={removeLabel(spoken)}
            onClick={remove}
            icon={<X aria-hidden="true" strokeWidth={1.5} className="size-4" />}
          />
        </div>
      </li>
    );
  };
  const section = (key: string, title: string, children: ReactNode) => (
    <section aria-labelledby={`${id}-${key}`} className="mb-4">
      <h3 id={`${id}-${key}`} className="px-3 py-1 text-sm font-semibold text-accent">
        {title}
      </h3>
      {children}
    </section>
  );
  const note = (text: string) => <p className="px-3 py-1 text-sm text-ink-muted">{text}</p>;

  return (
    <>
      <div className="relative min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {section(
          'last',
          t('lastRead'),
          last ? (
            <ul>
              {row(
                'last',
                last,
                false,
                () => t('forget'),
                () => keepLastRead(null),
              )}
            </ul>
          ) : (
            note(t('lastReadEmpty'))
          ),
        )}
        {section(
          'list',
          t('list'),
          status === 'unavailable' ? (
            <Notice kind="info">{tLibrary('unavailable')}</Notice>
          ) : bookmarks.length > 0 ? (
            <ul>
              {bookmarks.map((bookmark) =>
                row(
                  bookmark.key,
                  [bookmark.surah, bookmark.kind === 'ayah' ? bookmark.ayah : 1],
                  bookmark.kind === 'surah',
                  (name) => t('remove', { place: name }),
                  () =>
                    withLibrary((library) => library.removeBookmark(bookmark.key)).then(
                      () => say(tLibrary('removed')),
                      (error: unknown) => say(problem(error)),
                    ),
                ),
              )}
            </ul>
          ) : (
            status === 'ready' && note(t('empty'))
          ),
        )}
      </div>
      <p className="border-t border-rule px-4 py-2 text-sm">
        <Link
          href="/library"
          onClick={onNavigate}
          className="touch-area inline-block text-accent underline underline-offset-4"
        >
          {t('all')}
        </Link>
      </p>
    </>
  );
}
