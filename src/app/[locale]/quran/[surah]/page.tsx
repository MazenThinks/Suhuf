import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MushafReader } from '@/components/quran/mushaf-reader';
import { requireLocale } from '@/i18n/locale';
import { surahPages } from '@/lib/divisions';
import { surahName } from '@/lib/format';
import { getMushafPages, getSurah, getSurahs, type Surah } from '@/lib/quran';

type Params = Promise<{ locale: string; surah: string }>;

export const dynamicParams = false;

export function generateStaticParams() {
  return getSurahs().map((surah) => ({ surah: String(surah.number) }));
}

/** The Surah a URL names: "1" to "114" exactly, else the page does not exist. */
function surahFromParam(param: string): Surah {
  const number = /^[1-9]\d{0,2}$/.test(param) ? Number(param) : 0;
  if (number < 1 || number > getSurahs().length) notFound();
  return getSurah(number);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale: raw, surah: param } = await params;
  const locale = requireLocale(raw);
  const surah = surahFromParam(param);
  const t = await getTranslations({ locale, namespace: 'Reader' });
  const name = surahName(surah, locale);
  return {
    title: t('metaTitle', { name }),
    description: t('metaDescription', { name, meaning: surah.meaning }),
  };
}

export default async function SurahPage({ params }: { params: Params }) {
  const { locale: raw, surah: param } = await params;
  const locale = requireLocale(raw);
  setRequestLocale(locale);
  const surah = surahFromParam(param);
  const t = await getTranslations('Reader');
  const pages = surahPages(surah.number);
  const first = pages[0]?.page ?? 1;
  const last = pages.at(-1)?.page ?? first;

  // The Mushaf, opened at this Surah: its pages, whole (with the end of the Surah before or the
  // start of the one after where a page holds them); the reader adds the pages around them.
  return (
    <main id="main" className="mx-auto max-w-reading px-4 pb-8 sm:px-6">
      <h1 className="sr-only">{t('heading', { name: surahName(surah, locale) })}</h1>
      <MushafReader initial={getMushafPages(first, last)} start={{ surah: surah.number }} />
    </main>
  );
}
