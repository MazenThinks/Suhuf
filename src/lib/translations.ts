import file from '@content/translations.json';
import type { Locale } from '@/i18n/routing';
import { DEFAULT_TRANSLATION } from '@/lib/preferences';

/** A translation or Tafsir edition from Al-Quran Cloud (content/translations.json). */
export type Edition = {
  /** Al-Quran Cloud edition id, e.g. "en.sahih". */
  id: string;
  /** ISO 639 code of the edition's language. */
  language: string;
  /** Translator (or publisher) as Al-Quran Cloud names them: credited under the text. */
  translator: string;
  direction: 'ltr' | 'rtl';
};

export type EditionLanguage = { code: string; name: Record<Locale, string> };

const data = file as unknown as {
  defaultTranslation: string;
  languages: EditionLanguage[];
  translations: Edition[];
  tafsir: Edition[];
};

/** Every translation the reader offers, English first, then by language. */
export const translations: readonly Edition[] = data.translations;
export const translationLanguages: readonly EditionLanguage[] = data.languages;

/** v1 has one Tafsir: al-Muyassar (King Fahd Complex), in Arabic. */
export const tafsirEdition: Edition = (() => {
  const muyassar = data.tafsir.find((t) => t.id === 'ar.muyassar');
  if (!muyassar) throw new Error('content/translations.json has no ar.muyassar');
  return muyassar;
})();

const byId = new Map(translations.map((t) => [t.id, t]));

/**
 * The edition the reader reads: their saved choice if it is still offered, otherwise the
 * default; null when they chose to read without a translation.
 */
export function resolveTranslation(saved: string | null): Edition | null {
  if (saved === null) return null;
  return byId.get(saved) ?? byId.get(DEFAULT_TRANSLATION) ?? null;
}
