import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { HomeLatest } from '@/components/dawah/home-latest';
import { ContinueListening } from '@/components/library/continue-listening';
import { ContinueReading } from '@/components/library/continue-reading';
import { FeaturedReciters } from '@/components/reciters/featured-reciters';
import { requireLocale } from '@/i18n/locale';
import { Link } from '@/i18n/navigation';
import { getDawah, homeOf, liveOf } from '@/lib/dawah/data';
import { LiveVideos } from '@/lib/dawah/live';
import { getFeaturedReciters, summarize } from '@/lib/reciter-library';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('Home');
  const tLibrary = await getTranslations('Library');
  const latest = homeOf(getDawah());
  // The words of a row alone: the section's own pages carry the rest.
  const { kinds, new: isNew, duration, inList } = (await getMessages()).Dawah;

  return (
    <main id="main" className="mx-auto max-w-content px-4 py-12 sm:px-6 md:py-16">
      <h1 className="max-w-reading text-xl font-semibold md:text-2xl">{t('title')}</h1>
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link
          href="/quran"
          className="inline-flex h-10 items-center rounded-control bg-accent px-4 text-sm font-semibold text-paper transition-colors duration-150 hover:bg-accent/90"
        >
          {t('readQuran')}
        </Link>
        {[
          { href: '/quran/surahs', label: t('allSurahs') },
          { href: '/hadith', label: t('hadith') },
          { href: '/dawah', label: t('dawah') },
        ].map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="inline-flex h-10 items-center text-sm font-semibold text-accent underline underline-offset-4"
          >
            {label}
          </Link>
        ))}
        <ContinueReading />
      </div>

      <FeaturedReciters
        title={t('featuredTitle')}
        reciters={getFeaturedReciters().map(summarize)}
        more={{ href: '/reciters', label: t('allReciters') }}
      />

      <ContinueListening title={tLibrary('continueTitle')} more={tLibrary('title')} />

      {latest.all.length > 0 && (
        <section aria-labelledby="home-dawah" className="mt-12">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="home-dawah" className="text-lg font-semibold">
              {t('dawahTitle')}
            </h2>
            <Link
              href="/dawah"
              className="touch-area text-sm text-accent underline underline-offset-4"
            >
              {t('allDawah')}
            </Link>
          </div>
          <LiveVideos live={liveOf()} />
          <NextIntlClientProvider messages={{ Dawah: { kinds, new: isNew, duration, inList } }}>
            <HomeLatest latest={latest} />
          </NextIntlClientProvider>
        </section>
      )}

      <section
        aria-labelledby="status-title"
        className="mt-12 max-w-reading border-t border-rule pt-6"
      >
        <h2 id="status-title" className="text-lg font-semibold">
          {t('statusTitle')}
        </h2>
        <p className="mt-2 text-ink-muted">{t('statusBody')}</p>
      </section>
    </main>
  );
}
