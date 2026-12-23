'use client';

import { Download, Play, Upload, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useId, useMemo, useRef, useState } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SkeletonLines } from '@/components/ui/skeleton';
import { say } from '@/components/ui/toast';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatNumber, surahName } from '@/lib/format';
import { BACKUP_MAX_BYTES, type BackupProblem, type Bookmark } from '@/lib/library/model';
import { type Catalog, useCatalog } from '@/lib/use-catalog';
import { useLibrary, withLibrary } from '@/stores/library';
import { withEngine } from '@/stores/player';
import { ContinueReading } from './continue-reading';
import { HistoryList, SurahLabel, surahMetas } from './history-list';
import { Playlists } from './playlists';
import { useLibraryProblem, useLibraryStatus } from './use-library';

function Section({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * My Library (spec §4.6): continue listening, playlists, bookmarks and the backup, all read from
 * this browser's IndexedDB. The static page holds only the frame; the library and the recitation
 * catalog load after it.
 */
export function LibraryView() {
  const t = useTranslations('Library');
  const id = useId();
  const status = useLibraryStatus();
  const catalog = useCatalog();
  const history = useLibrary((s) => s.history);
  const problem = useLibraryProblem();

  if (status === 'unavailable') {
    return (
      <div className="mt-8">
        <Notice kind="info">{t('unavailable')}</Notice>
      </div>
    );
  }
  if (status !== 'ready') {
    return (
      <div className="mt-8">
        <SkeletonLines label={t('loading')} widths={['40%', '100%', '90%', '60%']} />
      </div>
    );
  }

  return (
    <>
      {/* The last place read in the Quran, if there is one. */}
      <div className="mt-6 empty:hidden">
        <ContinueReading />
      </div>
      <Section
        id={`${id}-history`}
        title={t('continueTitle')}
        action={
          history.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                if (!window.confirm(t('clearHistoryConfirm'))) return;
                withLibrary((library) => library.clearHistory()).then(
                  () => say(t('historyCleared')),
                  (error: unknown) => say(problem(error)),
                );
              }}
            >
              {t('clearHistory')}
            </Button>
          )
        }
      >
        {history.length === 0 ? (
          <p className="mt-4 text-ink-muted">{t('continueEmpty')}</p>
        ) : (
          <HistoryList entries={history} catalog={catalog} />
        )}
      </Section>

      <Section id={`${id}-playlists`} title={t('playlistsTitle')}>
        <Playlists catalog={catalog} />
      </Section>

      <Section id={`${id}-bookmarks`} title={t('bookmarksTitle')}>
        <Bookmarks catalog={catalog} />
      </Section>

      <Section id={`${id}-backup`} title={t('backupTitle')}>
        <BackupControls />
      </Section>
    </>
  );
}

const byPlace = (a: Bookmark, b: Bookmark) => {
  const surah = (x: Bookmark) => ('surah' in x ? x.surah : 0);
  const ayah = (x: Bookmark) => (x.kind === 'ayah' ? x.ayah : 0);
  return surah(a) - surah(b) || ayah(a) - ayah(b) || a.created - b.created;
};

function Bookmarks({ catalog }: { catalog: Catalog | null }) {
  const t = useTranslations('Library');
  const tReader = useTranslations('Reader');
  const tStates = useTranslations('States');
  const locale = useLocale() as Locale;
  const id = useId();
  const saved = useLibrary((s) => s.bookmarks);
  const problem = useLibraryProblem();
  const all = useMemo(() => Object.values(saved).sort(byPlace), [saved]);
  const reciters = useMemo(() => {
    const names = new Map<string, { ar: string; en: string }>();
    for (const r of catalog?.recitations ?? []) names.set(r.reciter.code, r.reciter);
    return names;
  }, [catalog]);

  if (all.length === 0) {
    return (
      <div className="mt-4">
        <Notice
          kind="empty"
          action={
            <Link
              href="/quran"
              className="inline-flex h-10 items-center rounded-control border border-rule bg-paper-raised px-4 text-sm font-semibold hover:border-accent"
            >
              {tStates('emptyAction')}
            </Link>
          }
        >
          {tStates('empty')}
        </Notice>
      </div>
    );
  }

  const surahOf = (n: number) => {
    const meta = surahMetas[n - 1];
    return meta ? surahName(meta, locale) : String(n);
  };
  const remove = (bookmark: Bookmark, title: string) => (
    <IconButton
      size="sm"
      label={t('remove', { title })}
      icon={<X aria-hidden="true" strokeWidth={1.5} className="size-4" />}
      onClick={() =>
        withLibrary((library) => library.removeBookmark(bookmark.key)).then(
          () => say(t('removed')),
          (error: unknown) => say(problem(error)),
        )
      }
    />
  );
  const rowClasses = 'flex items-center gap-3 border-b border-rule px-2 py-2';
  const linkClasses = 'min-w-0 flex-1 rounded-control py-1 hover:text-accent';

  const groups: { key: Bookmark['kind']; title: string; rows: ReactNode[] }[] = [
    {
      key: 'ayah',
      title: t('ayahs'),
      rows: all.flatMap((b) => {
        if (b.kind !== 'ayah') return [];
        const title = tReader('copyReference', {
          surah: surahOf(b.surah),
          number: formatNumber(b.surah, locale),
          ayah: formatNumber(b.ayah, locale),
        });
        return [
          <li key={b.key} className={rowClasses}>
            <Link href={`/quran/${b.surah}#ayah-${b.ayah}`} className={linkClasses}>
              {title}
            </Link>
            {remove(b, title)}
          </li>,
        ];
      }),
    },
    {
      key: 'surah',
      title: t('surahs'),
      rows: all.flatMap((b) => {
        if (b.kind !== 'surah') return [];
        return [
          <li key={b.key} className={rowClasses}>
            <Link href={`/quran/${b.surah}`} className={linkClasses}>
              <SurahLabel surah={b.surah} />
            </Link>
            {remove(b, surahOf(b.surah))}
          </li>,
        ];
      }),
    },
    {
      key: 'reciter',
      title: t('reciters'),
      rows: all.flatMap((b) => {
        if (b.kind !== 'reciter') return [];
        const reciter = reciters.get(b.reciter);
        const name = reciter ? reciter[locale] : b.reciter;
        return [
          <li key={b.key} className={rowClasses}>
            {reciter || !catalog ? (
              <Link href={`/reciters/${b.reciter}`} className={linkClasses}>
                {name}
              </Link>
            ) : (
              <span className="min-w-0 flex-1 py-1">
                {name} <span className="text-sm text-ink-muted">· {t('notOffered')}</span>
              </span>
            )}
            {remove(b, name)}
          </li>,
        ];
      }),
    },
    {
      key: 'recitation',
      title: t('recitations'),
      rows: all.flatMap((b) => {
        if (b.kind !== 'recitation') return [];
        const recitation = catalog?.findRecitation(b.recitation) ?? null;
        const surah = surahOf(b.surah);
        const reciter = recitation?.reciter[locale] ?? '';
        const title = reciter ? `${surah} · ${reciter}` : surah;
        return [
          <li key={b.key} className={rowClasses}>
            <span className="min-w-0 flex-1 py-1">
              <Link href={`/quran/${b.surah}`} className="rounded-control hover:text-accent">
                <SurahLabel surah={b.surah} />
              </Link>
              <span className="block text-sm text-ink-muted">
                {recitation ? reciter : catalog ? t('notOffered') : ' '}
              </span>
            </span>
            {recitation && (
              <IconButton
                size="sm"
                label={t('continueLabel', { surah, reciter })}
                icon={<Play aria-hidden="true" strokeWidth={1.5} className="size-4" />}
                onClick={() => withEngine((engine) => engine.play({ recitation, surah: b.surah }))}
              />
            )}
            {remove(b, title)}
          </li>,
        ];
      }),
    },
  ];

  return (
    <div className="mt-2">
      {groups
        .filter((group) => group.rows.length > 0)
        .map((group) => (
          <section key={group.key} aria-labelledby={`${id}-${group.key}`} className="mt-4">
            <h3 id={`${id}-${group.key}`} className="text-sm font-semibold text-accent">
              {group.title}
            </h3>
            <ul>{group.rows}</ul>
          </section>
        ))}
    </div>
  );
}

type Outcome = { ok: true; text: string } | { ok: false; text: string } | null;

function BackupControls() {
  const t = useTranslations('Library');
  const locale = useLocale() as Locale;
  const input = useRef<HTMLInputElement>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const problemText = (key: BackupProblem | 'read-failed') => t(`problems.${key}`);

  const save = () =>
    withLibrary((library) => library.exportBackup()).then((backup) => {
      const blob = new Blob([`${JSON.stringify(backup, null, 2)}\n`], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `suhuf-library-${backup.exported.slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      say(t('exported'));
    });

  const load = async (file: File) => {
    if (file.size > BACKUP_MAX_BYTES) {
      setOutcome({ ok: false, text: problemText('too-large') });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setOutcome({ ok: false, text: problemText('read-failed') });
      return;
    }
    try {
      const result = await withLibrary((library) => library.importBackup(text));
      setOutcome(
        result.ok
          ? {
              ok: true,
              text: t('imported', {
                bookmarks: formatNumber(result.bookmarks, locale),
                highlights: formatNumber(result.highlights, locale),
                playlists: formatNumber(result.playlists, locale),
              }),
            }
          : { ok: false, text: problemText(result.problem) },
      );
    } catch {
      setOutcome({ ok: false, text: t('failed') });
    }
  };

  return (
    <div className="mt-4">
      <p className="max-w-reading text-ink-muted">{t('backupBody')}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button onClick={() => void save()}>
          <Download aria-hidden="true" strokeWidth={1.5} className="size-4" />
          {t('export')}
        </Button>
        <Button onClick={() => input.current?.click()}>
          <Upload aria-hidden="true" strokeWidth={1.5} className="size-4" />
          {t('import')}
        </Button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          hidden
          aria-hidden="true"
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void load(file);
          }}
        />
      </div>
      <div role="status" className="mt-4 empty:hidden">
        {outcome &&
          (outcome.ok ? (
            <Notice kind="info">{outcome.text}</Notice>
          ) : (
            <Notice kind="error">{outcome.text}</Notice>
          ))}
      </div>
    </div>
  );
}
