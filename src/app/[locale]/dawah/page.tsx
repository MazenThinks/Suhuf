import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { DawahHub } from '@/components/dawah/dawah-hub';
import { requireLocale } from '@/i18n/locale';
import { frontOf, getDawah, liveOf } from '@/lib/dawah/data';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = requireLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Dawah' });
  return { title: t('metaTitle'), description: t('metaDescription') };
}

export default async function DawahPage({ params }: { params: Params }) {
  const locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('Dawah');

  return (
    <main id="main" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 md:py-10">
      <link
        rel="alternate"
        type="application/atom+xml"
        href="/feeds/dawah.xml"
        title={t('feedTitle')}
      />
      <div className="mx-auto max-w-160">
        <h1 className="text-xl font-semibold md:text-2xl">{t('title')}</h1>
        <p className="mt-1.5 text-ink-muted">{t('intro')}</p>
        <noscript>
          <p className="mt-4 text-ink-muted">{t('noScript')}</p>
        </noscript>
      </div>
      <DawahHub front={frontOf(getDawah())} live={liveOf() !== null} />
    </main>
  );
}
