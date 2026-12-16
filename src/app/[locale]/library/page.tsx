import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LibraryView } from '@/components/library/library-view';
import { requireLocale } from '@/i18n/locale';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = requireLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Library' });
  return { title: t('metaTitle'), description: t('metaDescription') };
}

/**
 * My Library (spec §4.6): what this browser keeps for the listener. The page is static; everything
 * in it is read from IndexedDB after it loads (components/library).
 */
export default async function LibraryPage({ params }: { params: Params }) {
  const locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('Library');

  return (
    <main id="main" className="mx-auto max-w-reading px-4 py-10 sm:px-6 md:py-14">
      <h1 className="text-xl font-semibold md:text-2xl">{t('title')}</h1>
      <p className="mt-3 text-ink-muted">{t('intro')}</p>
      <LibraryView />
    </main>
  );
}
