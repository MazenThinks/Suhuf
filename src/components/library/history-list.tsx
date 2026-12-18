'use client';

import surahFile from '@content/surahs.json';
import { Play, RotateCcw, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, IconButton } from '@/components/ui/button';
import { say } from '@/components/ui/toast';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatDuration, formatNumber, surahName } from '@/lib/format';
import type { HistoryEntry } from '@/lib/library/model';
import type { Catalog } from '@/lib/use-catalog';
import { withLibrary } from '@/stores/library';
import { withEngine } from '@/stores/player';
import { useLibraryProblem } from './use-library';

type SurahMeta = { number: number; name: string; transliteration: string; ayahCount: number };
export const surahMetas = (surahFile as { surahs: SurahMeta[] }).surahs;

/** A Surah as lists name it, in the interface language only: the Arabic name, or its transliteration. */
export function SurahLabel({ surah }: { surah: number }) {
  const locale = useLocale();
  const meta = surahMetas[surah - 1];
  if (!meta) return null;
  return locale === 'ar' ? (
    <span className="font-surah text-lg leading-normal">{meta.name}</span>
  ) : (
    <span>{meta.transliteration}</span>
  );
}

/**
 * "Continue listening" (spec §4.6): the Surahs listened to most recently, each with its recording
 * and where it stopped. Continue plays it from there (an approximate place in a VBR file, which the
 * player then says it can't follow until the file starts over); a Surah that played to its end
 * plays again from its start. A recording no longer offered says so and offers nothing to play.
 */
export function HistoryList({
  entries,
  catalog,
  removable = true,
}: {
  entries: readonly HistoryEntry[];
  /** null while the catalog loads: Continue waits for it. */
  catalog: Catalog | null;
  removable?: boolean;
}) {
  const t = useTranslations('Library');
  const locale = useLocale() as Locale;
  const problem = useLibraryProblem();

  return (
    <ul>
      {entries.map((entry) => {
        const meta = surahMetas[entry.surah - 1];
        const surah = meta ? surahName(meta, locale) : String(entry.surah);
        const recitation = catalog?.findRecitation(entry.recitation) ?? null;
        const offered = !catalog || recitation !== null;
        const reciter = recitation?.reciter[locale] ?? '';
        const where = entry.finished
          ? t('finished')
          : entry.ayah !== undefined && entry.ayah > 0
            ? t('stoppedAtAyah', { ayah: formatNumber(entry.ayah, locale) })
            : t('stoppedAt', { time: formatDuration(entry.position, locale) });
        const play = () => {
          if (!recitation) return;
          const item = { recitation, surah: entry.surah };
          withEngine((engine) =>
            entry.finished
              ? engine.play(item)
              : engine.playFrom(item, { position: entry.position, ayah: entry.ayah }),
          );
        };
        return (
          <li
            key={entry.key}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-rule px-2 py-3"
          >
            <div className="min-w-0 flex-1">
              <Link href={`/quran/${entry.surah}`} className="rounded-control hover:text-accent">
                <SurahLabel surah={entry.surah} />
              </Link>
              <p className="text-sm text-ink-muted">
                {offered ? (
                  <>
                    {reciter && <>{reciter} · </>}
                    {where}
                  </>
                ) : (
                  t('notOffered')
                )}
              </p>
            </div>
            {recitation && (
              <Button
                size="sm"
                variant={entry.finished ? 'secondary' : 'primary'}
                onClick={play}
                aria-label={
                  entry.finished
                    ? t('playAgainLabel', { surah, reciter })
                    : t('continueLabel', { surah, reciter })
                }
              >
                {entry.finished ? (
                  <RotateCcw aria-hidden="true" strokeWidth={1.5} className="size-4" />
                ) : (
                  <Play aria-hidden="true" strokeWidth={1.5} className="size-4" />
                )}
                {entry.finished ? t('playAgain') : t('continue')}
              </Button>
            )}
            {removable && (
              <IconButton
                size="sm"
                label={t('removeHistory', { surah, reciter: reciter || entry.recitation })}
                icon={<X aria-hidden="true" strokeWidth={1.5} className="size-4" />}
                onClick={() =>
                  withLibrary((library) => library.removeHistoryEntry(entry.key)).catch(
                    (error: unknown) => say(problem(error)),
                  )
                }
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
