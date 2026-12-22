import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { BookmarkButton } from '@/components/library/bookmark-button';
import { ReciterAvatar } from '@/components/reciters/reciter-avatar';
import { ReciterRecordings } from '@/components/reciters/reciter-recordings';
import { requireLocale } from '@/i18n/locale';
import { Link } from '@/i18n/navigation';
import { getSurahs } from '@/lib/quran';
import { getReciter, getReciters, type ReciterEntry } from '@/lib/reciter-library';
import { reciterName } from '@/lib/reciter-search';

type Params = Promise<{ locale: string; reciter: string }>;

export const dynamicParams = false;

export function generateStaticParams() {
  return getReciters().map((entry) => ({ reciter: entry.code }));
}

function reciterFromParam(param: string): ReciterEntry {
  const entry = getReciter(param);
  if (!entry) notFound();
  return entry;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale: raw, reciter: param } = await params;
  const locale = requireLocale(raw);
  const entry = reciterFromParam(param);
  const t = await getTranslations({ locale, namespace: 'Reciters' });
  const name = reciterName(entry, locale);
  return {
    title: t('metaReciter', { name }),
    description: t('metaReciterDescription', { name }),
  };
}

export default async function ReciterPage({ params }: { params: Params }) {
  const { locale: raw, reciter: param } = await params;
  const locale = requireLocale(raw);
  setRequestLocale(locale);
  const entry = reciterFromParam(param);
  const t = await getTranslations('Reciters');
  const tLibrary = await getTranslations('Library');
  const surahs = getSurahs().map(({ number, name, transliteration, ayahCount }) => ({
    number,
    name,
    transliteration,
    ayahCount,
  }));

  return (
    <main id="main" className="mx-auto max-w-reading px-4 py-8 sm:px-6 md:py-10">
      <Link
        href="/reciters"
        className="touch-area inline-flex items-center gap-2 text-sm text-accent underline underline-offset-4"
      >
        <ArrowLeft aria-hidden="true" strokeWidth={1.5} className="size-4 rtl:rotate-180" />
        {t('allReciters')}
      </Link>

      <header className="mt-6 flex flex-wrap items-center gap-4">
        <ReciterAvatar code={entry.code} name={locale === 'ar' ? entry.ar : entry.en} size="xl" />
        {/* Its own row's width first: on a phone the button goes under it, never into the name. */}
        <div className="min-w-0 flex-1 basis-40">
          <h1 className="text-xl font-semibold md:text-2xl">
            {locale === 'ar' ? entry.ar : <bdi lang="en">{entry.en}</bdi>}
          </h1>
          <p className="text-ink-muted">{t('riwayah')}</p>
        </div>
        <BookmarkButton
          target={{ kind: 'reciter', reciter: entry.code }}
          label={tLibrary('favorite')}
          heart
          withText
        />
      </header>

      <ReciterRecordings recordings={entry.recordings} surahs={surahs} />
    </main>
  );
}
