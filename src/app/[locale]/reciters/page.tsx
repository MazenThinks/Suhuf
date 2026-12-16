import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { FeaturedReciters } from '@/components/reciters/featured-reciters';
import { ReciterIndex } from '@/components/reciters/reciter-index';
import { requireLocale } from '@/i18n/locale';
import { getFeaturedReciters, getReciters, summarize } from '@/lib/reciter-library';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = requireLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Reciters' });
  return { title: t('metaTitle'), description: t('metaDescription') };
}

export default async function RecitersPage({ params }: { params: Params }) {
  const locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('Reciters');
  const tHome = await getTranslations('Home');

  return (
    <main id="main" className="mx-auto max-w-content px-4 py-10 sm:px-6 md:py-14">
      <h1 className="text-xl font-semibold md:text-2xl">{t('title')}</h1>
      <p className="mt-3 max-w-reading text-ink-muted">{t('intro')}</p>
      <FeaturedReciters
        title={tHome('featuredTitle')}
        reciters={getFeaturedReciters().map(summarize)}
      />
      <ReciterIndex reciters={getReciters().map(summarize)} />
    </main>
  );
}
