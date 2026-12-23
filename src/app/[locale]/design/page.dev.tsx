// The /design review page (roadmap Phase 2). It exists only on the development server:
// next.config.ts adds the `dev.tsx` page extension under `next dev` alone, so `next build`
// never sees this file and the static export has no /design route.
import { Bookmark, Play, SkipForward } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PlayerBar } from '@/components/player/player-bar';
import { PlayerControls } from '@/components/player/player-controls';
import { SeekSlider } from '@/components/player/seek-slider';
import { VolumeControl } from '@/components/player/volume-control';
import { QuranCredits } from '@/components/quran/ayah-block';
import { SurahRow } from '@/components/quran/surah-row';
import { Button, IconButton } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SkeletonLines } from '@/components/ui/skeleton';
import { requireLocale } from '@/i18n/locale';
import type { Locale } from '@/i18n/routing';
import { formatNumber } from '@/lib/format';
import { getSurah, getSurahText } from '@/lib/quran';
import { AyahDisplayPreview, type PreviewSurah } from './_ayah-preview';
import { playerSpecimens } from './_fixtures';
import { fetchTranslation } from './_translation';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = requireLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Design' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

const COLOR_TOKENS = [
  'paper',
  'paper-raised',
  'paper-sunken',
  'ink',
  'ink-muted',
  'ink-faint',
  'rule',
  'accent',
  'accent-soft',
  'gilt',
  'danger',
] as const;

const TYPE_SCALE = [
  { className: 'text-2xl', px: 28 },
  { className: 'text-xl', px: 22 },
  { className: 'text-lg', px: 18 },
  { className: 'text-base', px: 16 },
  { className: 'text-sm', px: 14 },
  { className: 'text-xs', px: 12 },
] as const;

const SURAH_ROW_SAMPLES = [1, 2, 18, 36, 67, 112];

/**
 * Al-Fatiha (no heading: its Ayah 1 is the Bismillah), Al-Mulk (30 Ayahs, to see the Mushaf flow
 * over many lines) and Al-Ikhlas (short, with a heading).
 */
const PREVIEW_SURAHS = [1, 67, 112];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-16">
      <h2 id={id} className="border-b border-rule pb-2 text-xl font-semibold">
        {title}
      </h2>
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Code({ children }: { children: ReactNode }) {
  return (
    <code dir="ltr" lang="en" className="text-sm text-ink-muted">
      {children}
    </code>
  );
}

type Specimen = (typeof playerSpecimens)[keyof typeof playerSpecimens];

export default async function DesignPage({ params }: { params: Params }) {
  const locale: Locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('Design');
  const tHome = await getTranslations('Home');
  const tPlayer = await getTranslations('Player');
  const tActions = await getTranslations('Quran.actions');
  const tStates = await getTranslations('States');

  const loaded = await Promise.all(
    PREVIEW_SURAHS.map(async (number) => {
      const text = getSurahText(number);
      return {
        text,
        surah: getSurah(number),
        fetched: await fetchTranslation(number, text.ayahs.length),
      };
    }),
  );
  const previews: PreviewSurah[] = loaded.map(({ text, surah, fetched }) => ({
    text,
    label: locale === 'ar' ? surah.name : surah.transliteration,
    translation: fetched ? { texts: fetched.texts, lang: 'en', dir: 'ltr' } : null,
  }));
  const translator = loaded.find(({ fetched }) => fetched)?.fetched?.edition;
  const translationFailed = loaded.some(({ fetched }) => !fetched);

  const playerText = (specimen: Specimen) => {
    const surah = getSurah(specimen.surah);
    return {
      title: tPlayer('surahTitle', { name: locale === 'ar' ? surah.name : surah.transliteration }),
      subtitle: `${specimen.reciter[locale]} · ${specimen.riwayah[locale]}`,
      mini: {
        form: 'pill' as const,
        code: specimen.recitation.split('/')[0] ?? '',
        reciter: specimen.reciter[locale],
        surah: locale === 'ar' ? surah.name : surah.transliteration,
        range: tPlayer('ayahRange', {
          count: surah.ayahCount,
          from: formatNumber(1, locale),
          to: formatNumber(surah.ayahCount, locale),
        }),
        seek: <SeekSlider position={specimen.position} duration={specimen.duration} />,
      },
      volume: <VolumeControl volume={0.8} muted={false} className="flex" sliderClassName="w-18" />,
    };
  };
  const synced = playerSpecimens.withTimings;
  const unsynced = playerSpecimens.withoutTimings;

  return (
    <>
      <main id="main" className="mx-auto max-w-content px-4 py-12 sm:px-6 md:py-16">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <div className="mt-4 max-w-reading space-y-2 text-ink-muted">
          <p>{t('intro')}</p>
          <p>{t('howTo')}</p>
          <p>{t('static')}</p>
        </div>

        <Section id="colors" title={t('colors')}>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {COLOR_TOKENS.map((token) => (
              <li key={token} className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="size-12 shrink-0 rounded-control border border-rule"
                  style={{ backgroundColor: `var(--${token})` }}
                />
                <Code>--{token}</Code>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="typography" title={t('typography')}>
          <h3 className="text-lg font-semibold">{t('faces')}</h3>
          <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
            <dt className="text-ink-muted">{t('quranFace')}</dt>
            <dd lang="en">DigitalKhatt New Madina · Scheherazade New · Amiri Quran</dd>
            <dt className="text-ink-muted">{t('uiFace')}</dt>
            <dd lang="en">IBM Plex Sans Arabic · IBM Plex Sans</dd>
          </dl>

          <h3 className="mt-8 text-lg font-semibold">{t('typeScale')}</h3>
          <ul className="mt-3 divide-y divide-rule">
            {TYPE_SCALE.map((size) => (
              <li key={size.className} className="grid gap-x-6 py-3 sm:grid-cols-[8rem_1fr]">
                <Code>
                  {size.className} · {size.px}px
                </Code>
                <p className={size.className}>{tHome('title')}</p>
              </li>
            ))}
            <li className="grid gap-x-6 py-3 sm:grid-cols-[8rem_1fr]">
              <Code>font-semibold · 600</Code>
              <p className="font-semibold">{tHome('title')}</p>
            </li>
          </ul>
        </Section>

        <Section id="controls" title={t('controls')}>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary">{t('primary')}</Button>
            <Button>{t('secondary')}</Button>
            <Button variant="ghost">{t('ghost')}</Button>
            <Button size="sm">{t('secondary')}</Button>
            <Button variant="primary" disabled>
              {t('disabled')}
            </Button>
            <Button disabled>{t('disabled')}</Button>
          </div>
          <h3 className="mt-8 text-lg font-semibold">{t('iconButtons')}</h3>
          <div dir="ltr" className="mt-3 flex flex-wrap items-center gap-3">
            <IconButton
              size="lg"
              variant="primary"
              label={tPlayer('play')}
              icon={<Play aria-hidden="true" strokeWidth={1.5} className="size-7" />}
            />
            <IconButton
              variant="primary"
              label={tPlayer('play')}
              icon={<Play aria-hidden="true" strokeWidth={1.5} className="size-5" />}
            />
            <IconButton
              label={tPlayer('next')}
              icon={<SkipForward aria-hidden="true" strokeWidth={1.5} className="size-6" />}
            />
            <IconButton
              size="sm"
              label={tActions('bookmark')}
              icon={<Bookmark aria-hidden="true" strokeWidth={1.5} className="size-5" />}
            />
            <IconButton
              disabled
              label={tPlayer('next')}
              icon={<SkipForward aria-hidden="true" strokeWidth={1.5} className="size-6" />}
            />
          </div>
        </Section>

        <Section id="surah-rows" title={t('surahRows')}>
          <ul className="max-w-reading border-t border-rule">
            {SURAH_ROW_SAMPLES.map((number) => (
              <SurahRow key={number} surah={getSurah(number)} />
            ))}
          </ul>
        </Section>

        <Section id="display-modes" title={t('display')}>
          {translationFailed && (
            <div className="mb-4 max-w-reading">
              <Notice kind="error">{t('translationError')}</Notice>
            </div>
          )}
          <AyahDisplayPreview surahs={previews} />
          <div className="mt-6 max-w-reading">
            <QuranCredits />
            {translator && (
              <p className="text-sm text-ink-muted">
                <bdi lang="en">{translator}</bdi>
              </p>
            )}
          </div>
        </Section>

        <Section id="player" title={t('player')}>
          <p className="text-ink-muted">{t('playerNote')}</p>

          <h3 className="mt-8 text-lg font-semibold">{t('playerBar')}</h3>
          <div className="mt-3 space-y-6">
            <figure>
              <figcaption className="mb-2 text-sm text-ink-muted">
                {t('playing')} · {t('withSync')}
              </figcaption>
              <div className="overflow-hidden rounded-sheet border border-rule">
                <PlayerBar {...playerText(synced)} playing />
              </div>
            </figure>
            <figure>
              <figcaption className="mb-2 text-sm text-ink-muted">
                {t('paused')} · {t('withoutSync')}
              </figcaption>
              <div className="overflow-hidden rounded-sheet border border-rule">
                <PlayerBar {...playerText(unsynced)} playing={false} />
              </div>
            </figure>
          </div>

          <h3 className="mt-10 text-lg font-semibold">{t('playerPanel')}</h3>
          <div className="mt-3 grid gap-6 md:grid-cols-2">
            <figure>
              <figcaption className="mb-2 text-sm text-ink-muted">
                {t('playing')} · {t('withSync')}
              </figcaption>
              <PlayerBar
                {...playerText(synced)}
                playing
                open
                more={
                  <PlayerControls
                    position={synced.position}
                    duration={synced.duration}
                    sync="available"
                  />
                }
              />
            </figure>
            <figure>
              <figcaption className="mb-2 text-sm text-ink-muted">
                {t('paused')} · {t('withoutSync')}
              </figcaption>
              <PlayerBar
                {...playerText(unsynced)}
                playing={false}
                open
                more={
                  <PlayerControls
                    position={unsynced.position}
                    duration={unsynced.duration}
                    sync="unavailable"
                  />
                }
              />
            </figure>
          </div>
          <p className="mt-6 text-ink-muted">{t('docked')}</p>
        </Section>

        <Section id="states" title={t('states')}>
          <div className="max-w-reading space-y-6">
            <SkeletonLines label={tStates('loading')} />
            <Notice kind="empty" action={<Button>{tStates('emptyAction')}</Button>}>
              {tStates('empty')}
            </Notice>
            <Notice kind="error" action={<Button>{tStates('retry')}</Button>}>
              {tStates('error')}
            </Notice>
            <Notice kind="offline">{tStates('offline')}</Notice>
          </div>
        </Section>
      </main>

      <PlayerBar {...playerText(synced)} playing docked />
    </>
  );
}
