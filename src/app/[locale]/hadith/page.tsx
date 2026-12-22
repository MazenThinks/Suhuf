import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { HadithHub } from '@/components/hadith/hadith-hub';
import { requireLocale } from '@/i18n/locale';
import { formatNumber } from '@/lib/format';
import { getHadithFacets } from '@/lib/hadith/data';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = requireLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Hadith' });
  return { title: t('metaTitle'), description: t('metaDescription') };
}

export default async function HadithPage({ params }: { params: Params }) {
  const locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('Hadith');
  const facets = getHadithFacets(locale);
  const english = getHadithFacets('en').own;

  return (
    <main id="main" className="mx-auto max-w-content px-4 py-10 sm:px-6 md:py-14">
      <h1 className="text-xl font-semibold md:text-2xl">{t('title')}</h1>
      <p className="mt-3 max-w-reading text-ink-muted">
        {t('intro', {
          total: formatNumber(facets.total, locale),
          own: formatNumber(english, locale),
        })}
      </p>
      <noscript>
        <p className="mt-4 text-ink-muted">{t('noScript')}</p>
      </noscript>
      <HadithHub facets={facets} />
    </main>
  );
}
