import { defineRouting } from 'next-intl/routing';

/**
 * Supported locales. To add a language: add it here, add its direction below,
 * and add `src/messages/{locale}.json` with the same keys as the others.
 */
export const routing = defineRouting({
  locales: ['ar', 'en'],
  defaultLocale: 'ar',
  localePrefix: 'always',
});

export type Locale = (typeof routing.locales)[number];

export const localeDirection: Record<Locale, 'rtl' | 'ltr'> = {
  ar: 'rtl',
  en: 'ltr',
};

/** Each language's name in that language, shown in language switches. */
export const localeName: Record<Locale, string> = {
  ar: 'العربية',
  en: 'English',
};

/** localStorage key for the language the visitor chose; read by the `/` chooser. */
export const LOCALE_STORAGE_KEY = 'suhuf.locale';
