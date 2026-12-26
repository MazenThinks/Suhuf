import type { Locale } from '@/i18n/routing';
import type messages from './messages/en.json';
import type share from './messages/share/en.json';

declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    // The share dialog brings its own words (components/quran/share-dialog.tsx).
    Messages: typeof messages & { Share: typeof share };
  }
}
