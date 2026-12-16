/**
 * The reciters library (spec §4.3), built from content/reciters.json and content/featured.json.
 * Server code (pages, at build time) only: it imports the whole catalog. Client components get the
 * small summaries and recordings they need as props.
 */
import featuredFile from '@content/featured.json';
import catalogFile from '@content/reciters.json';
import { FOLLOWING_RANK, type Following, followingOf } from '@/lib/reciter-follow';
import { parseRanges, type Recitation, type RecitationStyle } from '@/lib/reciters';

export { coverageOf, type Following, followingOf } from '@/lib/reciter-follow';

export type ReciterEntry = {
  /** mp3quran's reciter code, e.g. "mishary-alafasy": the page's address. */
  code: string;
  ar: string;
  en: string;
  /** In mp3quran's order (r1, r2, …): the first is the reciter's main recording. */
  recordings: Recitation[];
};

/** What the index shows for a reciter (small enough to send to the browser for 220 of them). */
export type ReciterSummary = {
  code: string;
  ar: string;
  en: string;
  styles: RecitationStyle[];
  /** The best any of the reciter's recordings offers. */
  following: Following;
  /** The most Surahs any one recording covers. */
  surahCount: number;
  /** How many recordings the reciter has (chosen between on their page). */
  recordings: number;
};

const catalog = catalogFile as unknown as { recitations: Recitation[] };
const featured = featuredFile as { reciters: string[] };

const recordingNumber = (r: Recitation) => Number(r.code.split('/r')[1]);

const entries: ReciterEntry[] = (() => {
  const byCode = new Map<string, ReciterEntry>();
  for (const r of catalog.recitations) {
    const entry = byCode.get(r.reciter.code);
    if (entry) entry.recordings.push(r);
    else
      byCode.set(r.reciter.code, {
        code: r.reciter.code,
        ar: r.reciter.ar,
        en: r.reciter.en,
        recordings: [r],
      });
  }
  for (const entry of byCode.values()) {
    entry.recordings.sort((a, b) => recordingNumber(a) - recordingNumber(b));
  }
  return [...byCode.values()];
})();

const byCode = new Map(entries.map((entry) => [entry.code, entry]));

/** Every reciter, in the catalog's order. */
export const getReciters = (): readonly ReciterEntry[] => entries;

export const getReciter = (code: string): ReciterEntry | null => byCode.get(code) ?? null;

/** The owner's featured reciters, in their order. A code not in the catalog fails the build. */
export function getFeaturedReciters(): ReciterEntry[] {
  return featured.reciters.map((code) => {
    const entry = byCode.get(code);
    if (!entry) throw new Error(`content/featured.json: no reciter "${code}" in reciters.json`);
    return entry;
  });
}

export function summarize(entry: ReciterEntry): ReciterSummary {
  const following = entry.recordings
    .map(followingOf)
    .reduce(
      (best, f) => (FOLLOWING_RANK[f] > FOLLOWING_RANK[best] ? f : best),
      'none' as Following,
    );
  return {
    code: entry.code,
    ar: entry.ar,
    en: entry.en,
    styles: [...new Set(entry.recordings.map((r) => r.style))],
    following,
    surahCount: Math.max(...entry.recordings.map((r) => parseRanges(r.surahs).size)),
    recordings: entry.recordings.length,
  };
}
