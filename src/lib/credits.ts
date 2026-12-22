import creditFile from '@content/credits.json';
import type { Locale } from '@/i18n/routing';

type Localized = Record<Locale, string>;

export type Credit = {
  id: string;
  name: Localized;
  url: string | null;
  provides: Localized;
  license: { name: string; url: string } | null;
  /** The source's own terms, where they ask for a link. */
  terms?: { name: Localized; url: string }[];
};

/** Credits shown on the About page (content/credits.json). */
export const credits = creditFile as { sources: Credit[]; typefaces: Credit[] };
