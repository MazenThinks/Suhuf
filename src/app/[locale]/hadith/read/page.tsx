import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { HadithReader } from '@/components/hadith/hadith-reader';
import { requireLocale } from '@/i18n/locale';
import { firstIds } from '@/lib/hadith/data';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = requireLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Hadith' });
  return { title: t('readMetaTitle'), description: t('metaDescription') };
}

export default async function HadithReadPage({ params }: { params: Params }) {
  const locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('Hadith');

  return (
    <main id="main" className="mx-auto max-w-reading px-4 py-8 sm:px-6 md:py-12">
      <noscript>
        <p className="mb-6 text-ink-muted">{t('noScript')}</p>
      </noscript>
      <HadithReader firstIds={firstIds()} />
    </main>
  );
}
