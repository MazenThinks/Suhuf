import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ContinueListening } from '@/components/library/continue-listening';
import { FeaturedReciters } from '@/components/reciters/featured-reciters';
import { requireLocale } from '@/i18n/locale';
import { Link } from '@/i18n/navigation';
import { getFeaturedReciters, summarize } from '@/lib/reciter-library';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('Home');
  const tLibrary = await getTranslations('Library');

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
        ].map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="inline-flex h-10 items-center text-sm font-semibold text-accent underline underline-offset-4"
          >
            {label}
          </Link>
        ))}
      </div>

      <FeaturedReciters
        title={t('featuredTitle')}
        reciters={getFeaturedReciters().map(summarize)}
        more={{ href: '/reciters', label: t('allReciters') }}
      />

      <ContinueListening title={tLibrary('continueTitle')} more={tLibrary('title')} />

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
