import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { HadithHub } from '@/components/hadith/hadith-hub';
import { requireLocale } from '@/i18n/locale';
import { getCards, getHadithFacets } from '@/lib/hadith/data';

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
  const first = getCards(locale, 1);
  const [one = '', two] = first.sources.map(({ version }, i) =>
    t(locale === 'ar' || i === 1 ? 'versionAr' : 'versionEn', { version }),
  );

  return (
    <main id="main" className="mx-auto max-w-content px-4 py-6 sm:px-6 md:py-12">
      <h1 className="text-xl font-semibold md:text-2xl">{t('title')}</h1>
      <p className="mt-2 max-w-reading text-ink-muted max-sm:text-sm">
        {t.rich('intro', {
          link: (chunks) => (
            <a
              href="https://hadeethenc.com"
              className="touch-area inline-block text-accent underline underline-offset-4"
            >
              {chunks}
            </a>
          ),
          versions: two ? t('and', { one, two }) : one,
        })}
      </p>
      <noscript>
        <p className="mt-4 text-ink-muted">{t('noScript')}</p>
      </noscript>
      <HadithHub facets={facets} first={first} />
    </main>
  );
}
