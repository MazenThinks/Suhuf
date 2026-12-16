import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MushafReader } from '@/components/quran/mushaf-reader';
import { requireLocale } from '@/i18n/locale';
import { getMushafPages } from '@/lib/quran';

type Params = Promise<{ locale: string }>;

/** The Mushaf opens at its first pages; the reader adds the rest as it goes (lib/mushaf.ts). */
const OPENING_PAGES = 3;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = requireLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Mushaf' });
  return { title: t('metaTitle'), description: t('metaDescription') };
}

/** The Quran tab: the whole Mushaf from page 1 (spec §4.2). */
export default async function MushafPage({ params }: { params: Params }) {
  const locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('Mushaf');
  return (
    <main id="main" className="mx-auto max-w-reading px-4 pb-8 sm:px-6">
      <h1 className="sr-only">{t('title')}</h1>
      <MushafReader initial={getMushafPages(1, OPENING_PAGES)} start={{ page: 1 }} />
    </main>
  );
}
