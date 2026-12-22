import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ListPage } from '@/components/dawah/list-page';
import { requireLocale } from '@/i18n/locale';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = requireLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Dawah' });
  return { title: t('listMetaTitle'), description: t('metaDescription') };
}

export default async function Page({ params }: { params: Params }) {
  setRequestLocale(requireLocale((await params).locale));
  const t = await getTranslations('Dawah');
  return (
    <main id="main" className="mx-auto max-w-reading px-4 py-8 sm:px-6 md:py-10">
      <noscript>
        <p className="mb-6 text-ink-muted">{t('noScript')}</p>
      </noscript>
      <ListPage />
    </main>
  );
}
