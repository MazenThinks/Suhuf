import file from '@content/reciters.json';
import type { Locale } from '@/i18n/routing';
import { unplayableSegments } from '@/lib/audio/scope';
import type { Segment } from '@/lib/divisions';
import { canFindAyah, coversSurah, hasTimings, type Recitation } from '@/lib/reciters';

/**
 * The recitation catalog (content/reciters.json, ~80 KB). Client code imports this module with
 * `import()` only, so it loads when the reader first needs it, never with a page.
 */
const data = file as unknown as { default: string; recitations: Recitation[] };

export const recitations: readonly Recitation[] = data.recitations;

const byCode = new Map(recitations.map((r) => [r.code, r]));

export const defaultRecitation: Recitation = (() => {
  const found = byCode.get(data.default);
  if (!found) throw new Error(`content/reciters.json has no ${data.default}`);
  return found;
})();

/** The recitation with this code, if it is still offered. */
export const findRecitation = (code: string): Recitation | null => byCode.get(code) ?? null;

/** The saved recitation if it is still offered, else the default (Alafasy). */
export const resolveRecitation = (code: string | null | undefined): Recitation =>
  (code && byCode.get(code)) || defaultRecitation;

/**
 * The recording the reader hears in a Surah: the saved one if it has that Surah, else the default
 * (which has all 114). Without a Surah (the Surah index), the saved one.
 */
export function recitationFor(code: string | null, surah: number | null): Recitation {
  const chosen = resolveRecitation(code);
  return surah === null || coversSurah(chosen, surah) ? chosen : defaultRecitation;
}

/** Recitations covering a Surah, sorted by reciter name in the interface language. */
export function recitationsFor(surah: number, locale: Locale): Recitation[] {
  const collator = new Intl.Collator(locale);
  return recitations
    .filter((r) => coversSurah(r, surah))
    .sort(
      (a, b) =>
        collator.compare(a.reciter[locale], b.reciter[locale]) || a.code.localeCompare(b.code),
    );
}

/**
 * Spec §4.5: a recording of the same Surah that can be followed verse by verse, wherever the
 * listener is in it, for one that can't (no timings, or a VBR file after a seek). The same
 * reciter's other recording first, else the default recitation.
 */
export function followableAlternative(current: Recitation, surah: number): Recitation | null {
  const same = recitations.find(
    (r) =>
      r.code !== current.code &&
      r.reciter.code === current.reciter.code &&
      hasTimings(r, surah) &&
      canFindAyah(r, surah),
  );
  if (same) return same;
  return defaultRecitation.code !== current.code && canFindAyah(defaultRecitation, surah)
    ? defaultRecitation
    : null;
}

/**
 * The recording to play a selection with (spec §4.4): the chosen one if it can play every part of
 * it exactly, else the same reciter's other recording that can, else the default recitation if it
 * can; null if none can.
 */
export function recitationForSelection(
  chosen: Recitation,
  segments: readonly Segment[],
): Recitation | null {
  const fits = (r: Recitation) => unplayableSegments(r, segments).length === 0;
  if (fits(chosen)) return chosen;
  const same = recitations.find(
    (r) => r.code !== chosen.code && r.reciter.code === chosen.reciter.code && fits(r),
  );
  if (same) return same;
  return fits(defaultRecitation) ? defaultRecitation : null;
}
