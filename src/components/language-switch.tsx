'use client';

import { useLocale } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { LOCALE_STORAGE_KEY, type Locale, localeName, routing } from '@/i18n/routing';

function rememberLocale(locale: Locale) {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Not remembered; the switch itself still works.
  }
}

/**
 * Links to the current page in the other language(s). Client-side navigation,
 * so anything playing keeps playing (the audio engine lives outside React).
 */
export function LanguageSwitch() {
  const locale = useLocale();
  const pathname = usePathname();

  return routing.locales
    .filter((other) => other !== locale)
    .map((other) => (
      <Link
        key={other}
        href={pathname}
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
