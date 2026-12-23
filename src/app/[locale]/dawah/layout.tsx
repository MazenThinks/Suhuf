import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { requireLocale } from '@/i18n/locale';
import { liveOf } from '@/lib/dawah/data';
import { LiveVideos } from '@/lib/dawah/live';

/**
 * The section's words, which only its own pages carry (the locale layout leaves them out), and what
 * came since they were built.
 */
export default async function DawahLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  setRequestLocale(requireLocale((await params).locale));
  const { Dawah } = await getMessages();
  return (
    <NextIntlClientProvider messages={{ Dawah }}>
      <LiveVideos live={liveOf()} />
      {children}
    </NextIntlClientProvider>
  );
}
