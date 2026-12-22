'use client';

import { BookOpen, Check, ListMusic, ListPlus, Pause, Play } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useLibraryStatus } from '@/components/library/use-library';
import { Button, IconButton } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented';
import { say } from '@/components/ui/toast';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatNumber, surahName } from '@/lib/format';
import { coverageOf, followingOf } from '@/lib/reciter-follow';
import type { Recitation } from '@/lib/reciters';
import { currentItem, loadEngine, usePlayer, withEngine } from '@/stores/player';
import { usePreferences } from '@/stores/preferences';
import { followingKey } from './reciter-row';

const PlaylistDialog = dynamic(() => import('@/components/library/playlist-dialog'), {
  ssr: false,
});

export type ListedSurah = {
  number: number;
  name: string;
  transliteration: string;
  ayahCount: number;
};

/**
 * A reciter's page (spec §4.3): their recordings (a switch when there is more than one), how each
 * can be followed, "Play all" and "Open in the Quran" (the workspace, with this recording chosen),
 * then every Surah the recording covers, each with Play, Add to queue, Add to a playlist and its
 * name, which opens it in the Quran with this recording. The static HTML shows the first
 * recording; a listener who already chose another of this reciter's recordings sees that one.
 */
export function ReciterRecordings({
  recordings,
  surahs,
}: {
  recordings: Recitation[];
  surahs: ListedSurah[];
}) {
  const t = useTranslations('Reciters');
  const tStyles = useTranslations('Reader.styles');
  const tLibrary = useTranslations('Library');
  const libraryStatus = useLibraryStatus();
  const [adding, setAdding] = useState<ListedSurah | null>(null);
  const locale = useLocale() as Locale;
  const { hydrated, saved, update } = usePreferences(
    useShallow((s) => ({ hydrated: s.hydrated, saved: s.recitation, update: s.update })),
  );
  const [chosenCode, setChosenCode] = useState<string | null>(null);
  const fallback = (hydrated && recordings.find((r) => r.code === saved)) || recordings[0];
  const recording = recordings.find((r) => r.code === chosenCode) ?? fallback;
  const player = usePlayer(
    useShallow((s) => ({ item: currentItem(s), status: s.status, queued: s.queue.length })),
  );

  // The engine loads after the page, so a press of Play finds it ready.
  useEffect(() => {
    void loadEngine();
  }, []);

  if (!recording) return null;
  const { surahs: covered, followed } = coverageOf(recording);
  const coveredSet = new Set(covered);
  const listed = surahs.filter((s) => coveredSet.has(s.number));
  const following = followingOf(recording);
  const inReader = hydrated && saved === recording.code;

  const sameStyle = (r: Recitation) => recordings.filter((other) => other.style === r.style);
  const recordingLabel = (r: Recitation) => {
    const twins = sameStyle(r);
    return twins.length > 1
      ? t('recordingNumbered', {
          style: tStyles(r.style),
          number: formatNumber(twins.indexOf(r) + 1, locale),
        })
      : tStyles(r.style);
  };

  const isPlaying = (surah: number) =>
    player.item?.recitation.code === recording.code &&
    player.item.surah === surah &&
    (player.status === 'playing' || player.status === 'loading');
  const isLoaded = (surah: number) =>
    player.item?.recitation.code === recording.code &&
    player.item.surah === surah &&
    player.status !== 'idle';

  const playSurah = (surah: number) => {
    if (isPlaying(surah)) return withEngine((engine) => engine.pause());
    if (isLoaded(surah)) return withEngine((engine) => engine.resume());
    withEngine((engine) => engine.play({ recitation: recording, surah }));
  };
  const queueSurah = (surah: ListedSurah) => {
    withEngine((engine) => engine.enqueue({ recitation: recording, surah: surah.number }));
    say(t('added', { name: surahName(surah, locale) }));
  };
  // Opening the Quran from here: this recording is the one the reader hears there.
  const chooseThisRecording = () => update({ recitation: recording.code });
  const playAll = () =>
    withEngine((engine) =>
      engine.playItems(listed.map((s) => ({ recitation: recording, surah: s.number }))),
    );

  return (
    <>
      <section aria-labelledby="recording-title" className="mt-8">
        <h2 id="recording-title" className="sr-only">
          {t('recordingTitle')}
        </h2>
        {recordings.length > 1 && (
          <SegmentedControl<string>
            legend={t('recordingLegend')}
            showLegend
            name="recording"
            value={recording.code}
            onChange={setChosenCode}
            options={recordings.map((r) => ({ value: r.code, label: recordingLabel(r) }))}
          />
        )}
        <p className="mt-4 text-ink-muted">
          {recordings.length === 1 && <>{tStyles(recording.style)} · </>}
          {covered.length === 114
            ? t('allSurahs')
            : t('surahCount', {
                count: covered.length,
                formatted: formatNumber(covered.length, locale),
              })}
          {' · '}
          {following === 'some'
            ? t('followingCount', {
                count: followed,
                formatted: formatNumber(followed, locale),
              })
            : t(followingKey(following))}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={playAll}>
            <Play aria-hidden="true" strokeWidth={1.5} className="size-4" />
            {t('playAll')}
          </Button>
          <Link
            href="/quran"
            onClick={chooseThisRecording}
            className="inline-flex h-10 items-center gap-2 rounded-control border border-rule px-4 text-sm font-semibold transition-colors duration-150 hover:border-accent hover:text-accent"
          >
            <BookOpen aria-hidden="true" strokeWidth={1.5} className="size-4" />
            {t('openInQuran')}
          </Link>
          {inReader && (
            <p className="inline-flex items-center gap-2 text-sm text-ink-muted">
              <Check aria-hidden="true" strokeWidth={1.5} className="size-4 text-accent" />
              {t('inReader')}
            </p>
          )}
        </div>
      </section>

      <section aria-labelledby="surahs-title" className="mt-10">
        <h2 id="surahs-title" className="text-lg font-semibold">
          {t('surahsTitle')}
        </h2>
        <p id="surahs-hint" className="mt-1 border-b border-rule pb-2 text-sm text-ink-muted">
          {t('surahLinksHint')}
        </p>
        <ul>
          {listed.map((surah) => {
            const name = surahName(surah, locale);
            const playing = isPlaying(surah.number);
            return (
              <li
                key={surah.number}
                aria-current={isLoaded(surah.number) ? 'true' : undefined}
                className="flex items-center gap-3 border-b border-rule px-2 py-2 aria-[current=true]:bg-accent-soft"
              >
                <span className="w-8 shrink-0 text-center text-sm text-ink-muted">
                  {formatNumber(surah.number, locale)}
                </span>
                <Link
                  href={`/quran/${surah.number}`}
                  onClick={chooseThisRecording}
                  aria-describedby="surahs-hint"
                  className="touch-area min-w-0 flex-1 rounded-control py-1 hover:text-accent"
                >
                  {locale === 'ar' ? (
                    <span className="font-surah text-xl leading-normal">{surah.name}</span>
                  ) : (
                    surah.transliteration
                  )}
                </Link>
                {libraryStatus !== 'unavailable' && (
                  <IconButton
                    size="sm"
                    label={tLibrary('addSurahToPlaylist', { name })}
                    icon={<ListMusic aria-hidden="true" strokeWidth={1.5} className="size-5" />}
                    onClick={() => setAdding(surah)}
                  />
                )}
                <IconButton
                  size="sm"
                  label={t('queueSurah', { name })}
                  icon={<ListPlus aria-hidden="true" strokeWidth={1.5} className="size-5" />}
                  onClick={() => queueSurah(surah)}
                />
                <IconButton
                  size="sm"
                  variant={playing ? 'primary' : 'ghost'}
                  label={playing ? t('pauseSurah', { name }) : t('playSurah', { name })}
                  icon={
                    playing ? (
                      <Pause aria-hidden="true" strokeWidth={1.5} className="size-5" />
                    ) : (
                      <Play aria-hidden="true" strokeWidth={1.5} className="size-5" />
                    )
                  }
                  onClick={() => playSurah(surah.number)}
                />
              </li>
            );
          })}
        </ul>
      </section>

      {adding && (
        <PlaylistDialog
          items={[{ recitation: recording.code, surah: adding.number }]}
          title={tLibrary('dialogAdd')}
          subject={`${surahName(adding, locale)} · ${recording.reciter[locale]}`}
          onClose={() => setAdding(null)}
        />
      )}
    </>
  );
}
