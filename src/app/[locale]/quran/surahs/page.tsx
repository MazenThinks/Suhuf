import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SurahIndex } from '@/components/quran/surah-index';
import { IndexReciterChip } from '@/components/workspace/panel-toggle';
import { requireLocale } from '@/i18n/locale';
import { getHizbStarts, getJuzStarts, getSurahs } from '@/lib/quran';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = requireLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'QuranIndex' });
  return { title: t('metaTitle'), description: t('metaDescription') };
}

/** Every Surah, as a list or grid (the Surahs panel offers the same beside the Mushaf). */
export default async function SurahIndexPage({ params }: { params: Params }) {
  const locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('QuranIndex');

  return (
    <main id="main" className="mx-auto max-w-content px-4 py-10 sm:px-6 md:py-14">
      <h1 className="text-xl font-semibold md:text-2xl">{t('title')}</h1>
      <p className="mt-3 max-w-reading text-ink-muted">{t('intro')}</p>
      <div className="mt-3">
        <IndexReciterChip />
      </div>
      <SurahIndex surahs={getSurahs()} juzStarts={getJuzStarts()} hizbStarts={getHizbStarts()} />
    </main>
  );
}
