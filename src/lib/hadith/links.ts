/**
 * Where a Hadith can be verified elsewhere (spec §4.12). Links only: nothing is read from these sites
 * (their terms don't allow reuse; architecture §3). HadeethEnc's own page is the source. On
 * sunnah.com a number is linked only where it was confirmed (scripts/hadith-numbers.py); otherwise,
 * and on Dorar, the link is a search for the Hadith's first words.
 */
import type { Locale } from '@/i18n/routing';
import type { ArabicHadith, Collection } from './model';

export const sourceUrl = (id: string, locale: Locale) =>
  `https://hadeethenc.com/${locale}/browse/hadith/${id}`;

export const dorarSearchUrl = (words: string) =>
  `https://dorar.net/hadith/search?q=${encodeURIComponent(words)}`;

export const sunnahSearchUrl = (words: string) =>
  `https://sunnah.com/search?q=${encodeURIComponent(words)}`;

const SUNNAH: Partial<Record<Collection, string>> = {
  bukhari: 'bukhari',
  muslim: 'muslim',
  abudawud: 'abudawud',
  tirmidhi: 'tirmidhi',
  nasai: 'nasai',
  ibnmajah: 'ibnmajah',
};

/** The confirmed numbers of a Hadith, each with its page on sunnah.com. */
export function numberLinks(hadith: Pick<ArabicHadith, 'numbers'>) {
  return hadith.numbers.flatMap(({ collection, confirmed }) => {
    const name = SUNNAH[collection];
    return name && confirmed
      ? [{ collection, number: confirmed, url: `https://sunnah.com/${name}:${confirmed}` }]
      : [];
  });
}
