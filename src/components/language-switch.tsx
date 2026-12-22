'use client';

import { useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
import { Suspense } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { LOCALE_STORAGE_KEY, type Locale, localeName, routing } from '@/i18n/routing';

function rememberLocale(locale: Locale) {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Not remembered; the switch itself still works.
  }
}

function Switch({ search }: { search: string }) {
  const locale = useLocale();
  const pathname = usePathname();

  return routing.locales
    .filter((other) => other !== locale)
    .map((other) => (
      <Link
        key={other}
        href={search ? `${pathname}?${search}` : pathname}
        locale={other}
        lang={other}
        hrefLang={other}
        onClick={() => rememberLocale(other)}
        className="inline-flex h-10 items-center rounded-control px-3 text-sm text-ink-muted transition-colors duration-150 hover:bg-paper-sunken hover:text-ink"
      >
        {localeName[other]}
      </Link>
    ));
}

/** What the address asks for (a Hadith, a video, a search) goes along to the other language. */
function SwitchAtAddress() {
  return <Switch search={useSearchParams().toString()} />;
}

/**
 * Links to the current page in the other language(s). Client-side navigation,
 * so anything playing keeps playing (the audio engine lives outside React).
 * Only the Hadith and Dawah pages say more in the address than their path; reading it draws the
 * link a second time once the page is up, which the other pages are spared.
 */
export function LanguageSwitch() {
  const pathname = usePathname();
  if (!pathname.startsWith('/hadith') && !pathname.startsWith('/dawah'))
    return <Switch search="" />;
  return (
    <Suspense fallback={<Switch search="" />}>
      <SwitchAtAddress />
    </Suspense>
  );
}
