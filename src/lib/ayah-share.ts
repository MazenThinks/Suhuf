import { ayahCountOf } from '@/lib/divisions';

/**
 * What "Copy" and "Share link" put on the clipboard (spec §4.2). The Ayah's text is copied exactly
 * as the reader shows it; the reference and the translator's credit are added on their own lines.
 */

/** Path of an Ayah in the reader, e.g. "/en/quran/2/#ayah-255". */
export function ayahPath(locale: string, surah: number, ayah: number): string {
  return `/${locale}/quran/${surah}/#ayah-${ayah}`;
}

/** The Ayah a URL hash points to ("#ayah-255"), if it is in the Surah. */
export function ayahFromHash(hash: string, ayahCount: number): number | null {
  const match = /^#ayah-(\d{1,3})$/.exec(hash);
  if (!match) return null;
  const ayah = Number(match[1]);
  return ayah >= 1 && ayah <= ayahCount ? ayah : null;
}

/** The Mushaf page a URL hash points to ("#page-42"). */
export function pageFromHash(hash: string): number | null {
  const match = /^#page-(\d{1,3})$/.exec(hash);
  const page = match ? Number(match[1]) : 0;
  return page >= 1 && page <= 604 ? page : null;
}

/** A place in the Mushaf the reader can go to. */
export type ReaderTarget =
  | { kind: 'page'; page: number }
  | { kind: 'surah'; surah: number }
  | { kind: 'ayah'; surah: number; ayah: number };

/**
 * Where a URL hash points in the reader: "#page-42", "#surah-18", "#ayah-2-255", or, on a Surah's
 * route, "#ayah-255" (links to an Ayah keep that short form). Null for anything else.
 */
export function targetFromHash(hash: string, routeSurah: number | null): ReaderTarget | null {
  const page = pageFromHash(hash);
  if (page !== null) return { kind: 'page', page };
  const surahMatch = /^#surah-(\d{1,3})$/.exec(hash);
  if (surahMatch) {
    const surah = Number(surahMatch[1]);
    return surah >= 1 && surah <= 114 ? { kind: 'surah', surah } : null;
  }
  const full = /^#ayah-(\d{1,3})-(\d{1,3})$/.exec(hash);
  if (full) {
    const surah = Number(full[1]);
    const ayah = Number(full[2]);
    return surah >= 1 && surah <= 114 && ayah >= 1 && ayah <= ayahCountOf(surah)
      ? { kind: 'ayah', surah, ayah }
      : null;
  }
  if (routeSurah === null) return null;
  const ayah = ayahFromHash(hash, ayahCountOf(routeSurah));
  return ayah === null ? null : { kind: 'ayah', surah: routeSurah, ayah };
}

export function ayahCopyText({
  text,
  translation,
  reference,
}: {
  text: string;
  translation?: { text: string; translator: string } | null;
  /** E.g. "Al-Mulk 67:3" or "سورة الملك، الآية ٣", in the interface language. */
  reference: string;
}): string {
  const lines = [text];
  if (translation) lines.push(`${translation.text} (${translation.translator})`);
  lines.push(reference);
  return lines.join('\n');
}
