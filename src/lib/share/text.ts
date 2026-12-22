import { ayahSign, type CardAyah } from './layout';

/**
 * The Ayahs as a quotation, ready to paste (the owner's twenty-first pass):
 * ﴿…﴾ [Al-Baqara: 8], or [Al-Baqara: 8-10] with each Ayah's numbered sign between it and the next.
 * The text is Tanzil's, character for character, in its Uthmani spelling; only the brackets, the
 * signs and the reference are added.
 */
export function quoteAyahs(ayahs: readonly CardAyah[], reference: string): string {
  const text = ayahs
    .map((ayah, i) => (i < ayahs.length - 1 ? `${ayah.text} ${ayahSign(ayah.number)}` : ayah.text))
    .join(' ');
  return `\ufd3f${text}\ufd3e [${reference}]`;
}
