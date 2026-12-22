import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { NewMark } from '@/components/dawah/new-mark';
import { PlayerHost } from '@/components/player/player-host';
import { PreferencesScript, PreferencesSync } from '@/components/preferences-sync';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { TabBar } from '@/components/tab-bar';
import { ThemeScript } from '@/components/theme-script';
import { ToastRegion } from '@/components/ui/toast';
import { requireLocale } from '@/i18n/locale';
import { localeDirection, routing } from '@/i18n/routing';
import { getDawah, updatesOf } from '@/lib/dawah/data';
import { fontVariables } from '@/lib/fonts';
import '../globals.css';

type Params = Promise<{ locale: string }>;

export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = requireLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  return {
    title: { default: t('title'), template: t('titleTemplate') },
    description: t('description'),
  };
}

/** Root layout of every public page. It owns <html lang dir>. */
export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Params;
}) {
  const locale = requireLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('Layout');
  const tHeader = await getTranslations('Header');
  const { latest } = updatesOf(getDawah());
  // The Hadith and Dawah sections' words go to their own pages (their layout.tsx), not to every page.
  const { Hadith: _h, Dawah: _d, ...messages } = await getMessages();

  return (
    <html
      lang={locale}
      dir={localeDirection[locale]}
      className={fontVariables}
      // The theme script sets data-theme before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
        <PreferencesScript />
      </head>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-paper-raised focus:px-4 focus:py-2"
        >
          {t('skipToContent')}
        </a>
        <NextIntlClientProvider messages={messages}>
          <PreferencesSync />
          <SiteHeader latest={latest} />
          <div className="flex-1">{children}</div>
          <SiteFooter />
          <PlayerHost />
          <ToastRegion />
          <TabBar
            label={tHeader('nav')}
            home={tHeader('homeTab')}
            quran={tHeader('quranTab')}
            hadith={tHeader('hadith')}
            reciters={tHeader('reciters')}
            dawah={tHeader('dawah')}
            library={tHeader('libraryTab')}
            dawahNew={
              <NewMark
                latest={latest}
                label={tHeader('dawahNew')}
                className="absolute start-full top-0"
              />
            }
          />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
