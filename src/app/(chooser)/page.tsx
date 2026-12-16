import { localeDirection, localeName, routing } from '@/i18n/routing';
import ar from '@/messages/ar.json';
import en from '@/messages/en.json';

const messages = { ar, en };

export default function ChooserPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-10 px-6 py-16 text-center">
      <h1 className="flex flex-col items-center gap-1">
        <span className="font-wordmark text-[2.5rem] leading-normal">{ar.Brand.arabic}</span>
        <span lang="en" className="text-sm text-ink-muted">
          {en.Brand.latin}
        </span>
      </h1>

      <div className="flex flex-col items-center gap-4">
        <p className="flex flex-wrap justify-center gap-x-3 text-ink-muted">
          {routing.locales.map((locale) => (
            <span key={locale} lang={locale} dir={localeDirection[locale]}>
              {messages[locale].Chooser.prompt}
            </span>
          ))}
        </p>
        <ul className="flex flex-wrap justify-center gap-3">
          {routing.locales.map((locale) => (
            <li key={locale}>
              <a
                href={`/${locale}/`}
                lang={locale}
                hrefLang={locale}
                className="inline-flex min-w-36 justify-center rounded-control border border-rule bg-paper-raised px-6 py-3 text-lg font-semibold text-accent transition-colors duration-150 hover:border-accent"
              >
                {localeName[locale]}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
