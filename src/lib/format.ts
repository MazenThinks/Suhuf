import type { Locale } from '@/i18n/routing';

/**
 * Digits per interface language: Eastern Arabic (٠١٢) in Arabic, Western (012) in English.
 * Set explicitly, because the default numbering system for "ar" differs between browsers.
 */
const numberingSystem: Record<Locale, string> = { ar: 'arab', en: 'latn' };

function formatter(locale: Locale, options?: Intl.NumberFormatOptions): Intl.NumberFormat {
  return new Intl.NumberFormat(`${locale}-u-nu-${numberingSystem[locale]}`, options);
}

export function formatNumber(value: number, locale: Locale): string {
  return formatter(locale).format(value);
}

/**
 * A Surah's name in running text: the Arabic name in Arabic, the transliteration in English
 * (both from Tanzil's metadata).
 */
export function surahName(surah: { name: string; transliteration: string }, locale: Locale) {
  return locale === 'ar' ? surah.name : surah.transliteration;
}

/** Ayah numbers inside Quran text always use Eastern Arabic digits, as in a Mushaf. */
export function mushafNumber(value: number): string {
  return formatter('ar', { useGrouping: false }).format(value);
}

/** "4:05" or "1:02:09", with the interface language's digits. */
export function formatDuration(totalSeconds: number, locale: Locale): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const plain = formatter(locale, { useGrouping: false });
  const twoDigits = formatter(locale, { useGrouping: false, minimumIntegerDigits: 2 });
  return h > 0
    ? `${plain.format(h)}:${twoDigits.format(m)}:${twoDigits.format(s)}`
    : `${plain.format(m)}:${twoDigits.format(s)}`;
}
