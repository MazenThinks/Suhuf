import type { Metadata } from 'next';
import { Wordmark } from '@/components/wordmark';
import { localeDirection, routing } from '@/i18n/routing';
import { fontVariables } from '@/lib/fonts';
import { themeInitScript } from '@/lib/theme';
import ar from '@/messages/ar.json';
import en from '@/messages/en.json';
import './globals.css';

const messages = { ar, en };

export const metadata: Metadata = {
  title: `${ar.NotFound.title} · ${en.NotFound.title}`,
};

/**
 * The 404 page for every unmatched URL (exported as 404.html). It sits outside both root
 * layouts, and a static file can't know the visitor's language, so it speaks both.
 */
export default function GlobalNotFound() {
  return (
    <html lang="ar" dir="rtl" className={fontVariables} suppressHydrationWarning>
      <head>
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script built from our own constants, no user input.
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
      </head>
      <body>
        <main className="flex min-h-dvh flex-col items-center justify-center gap-10 px-6 py-16 text-center">
          <Wordmark arabic={ar.Brand.arabic} latin={en.Brand.latin} />
          <h1 className="flex flex-col gap-1 text-xl font-semibold">
            {routing.locales.map((locale) => (
              <span key={locale} lang={locale} dir={localeDirection[locale]}>
                {messages[locale].NotFound.title}
              </span>
            ))}
          </h1>
          <div className="flex flex-col gap-6 sm:flex-row sm:gap-12">
            {routing.locales.map((locale) => (
              <div key={locale} lang={locale} dir={localeDirection[locale]} className="max-w-64">
                <p className="text-ink-muted">{messages[locale].NotFound.body}</p>
                <a
                  href={`/${locale}/`}
                  hrefLang={locale}
                  className="mt-3 inline-flex h-10 items-center rounded-control border border-rule bg-paper-raised px-4 font-semibold text-accent transition-colors duration-150 hover:border-accent"
                >
                  {messages[locale].NotFound.home}
                </a>
              </div>
            ))}
          </div>
        </main>
      </body>
    </html>
  );
}
