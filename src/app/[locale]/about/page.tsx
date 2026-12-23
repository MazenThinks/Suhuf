import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireLocale } from '@/i18n/locale';
import type { Locale } from '@/i18n/routing';
import { type Credit, credits } from '@/lib/credits';
import { liveOf } from '@/lib/dawah/data';
import { translationLanguages, translations } from '@/lib/translations';

type Params = Promise<{ locale: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = requireLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'About' });
  return { title: t('metaTitle') };
}

async function CreditList({ items, locale }: { items: Credit[]; locale: Locale }) {
  const t = await getTranslations('About');
  return (
    <ul className="mt-4 divide-y divide-rule border-y border-rule">
      {items.map((credit) => (
        <li key={credit.id} className="py-4">
          <p className="font-semibold">
            {credit.url ? (
              <a
                href={credit.url}
                className="touch-area inline-block text-accent underline underline-offset-4"
              >
                {credit.name[locale]}
              </a>
            ) : (
              credit.name[locale]
            )}
          </p>
          <p className="mt-1 text-ink-muted">{credit.provides[locale]}</p>
          {credit.license && (
            <p className="mt-1 text-sm text-ink-muted">
              {t('license')}{' '}
              <a
                href={credit.license.url}
                lang="en"
                className="touch-area inline-block text-accent underline underline-offset-4"
              >
                {credit.license.name}
              </a>
            </p>
          )}
          {credit.terms && (
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm pointer-coarse:mt-4 pointer-coarse:gap-y-5">
              {credit.terms.map((terms) => (
                <a
                  key={terms.url}
                  href={terms.url}
                  className="touch-area inline-block text-accent underline underline-offset-4"
                >
                  {terms.name[locale]}
                </a>
              ))}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

export default async function AboutPage({ params }: { params: Params }) {
  const locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('About');

  return (
    <main id="main" className="mx-auto max-w-reading px-4 py-12 sm:px-6 md:py-16">
      <h1 className="text-xl font-semibold md:text-2xl">{t('title')}</h1>
      <p className="mt-4">{t('intro')}</p>
      <p className="mt-3 text-ink-muted">{t('status')}</p>

      <section aria-labelledby="sources" className="mt-12">
        <h2 id="sources" className="text-lg font-semibold">
          {t('sourcesTitle')}
        </h2>
        <p className="mt-2 text-ink-muted">{t('sourcesIntro')}</p>
        <CreditList items={credits.sources} locale={locale} />
      </section>

      <section aria-labelledby="typefaces" className="mt-12">
        <h2 id="typefaces" className="text-lg font-semibold">
          {t('typefacesTitle')}
        </h2>
        <CreditList items={credits.typefaces} locale={locale} />
      </section>

      <section aria-labelledby="translations" className="mt-12">
        <h2 id="translations" className="text-lg font-semibold">
          {t('translationsTitle')}
        </h2>
        <p className="mt-2 text-ink-muted">{t('translationsIntro')}</p>
        <dl className="mt-4 divide-y divide-rule border-y border-rule">
          {translationLanguages.map((language) => (
            <div key={language.code} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
              <dt className="font-semibold">{language.name[locale]}</dt>
              <dd className="text-ink-muted">
                <ul>
                  {translations
                    .filter((edition) => edition.language === language.code)
                    .map((edition) => (
                      <li key={edition.id}>
                        <bdi lang="en">{edition.translator}</bdi>
                      </li>
                    ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="privacy" className="mt-12">
        <h2 id="privacy" className="text-lg font-semibold">
          {t('privacyTitle')}
        </h2>
        <p className="mt-2 text-ink-muted">{t('privacy')}</p>
        <p className="mt-3 text-ink-muted">{t('privacyPictures')}</p>
        {liveOf() && <p className="mt-3 text-ink-muted">{t('privacyLive')}</p>}
      </section>
    </main>
  );
}
