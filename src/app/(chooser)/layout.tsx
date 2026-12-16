import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { localeRedirectScript } from '@/i18n/chooser-script';
import { fontVariables } from '@/lib/fonts';
import { themeInitScript } from '@/lib/theme';
import ar from '@/messages/ar.json';
import en from '@/messages/en.json';
import '../globals.css';

export const metadata: Metadata = {
  title: `${ar.Brand.arabic} · ${en.Brand.latin}`,
  description: ar.Metadata.description,
};

/**
 * Root layout of `/` only: a language chooser that redirects at once when it can.
 * Moving from here to /ar/ or /en/ is a full page load (a different root layout).
 */
export default function ChooserLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={fontVariables} suppressHydrationWarning>
      <head>
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: fixed scripts built from our own constants, no user input.
          dangerouslySetInnerHTML={{ __html: `${themeInitScript};${localeRedirectScript}` }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
