import { SurahCalligraphy } from '@/components/quran/surah-banner';

/**
 * Every row of every list (Surahs, Juz', Hizb, pages, bookmarks): at least 40px, centred on the Surah's
 * calligraphy, its focus ring drawn inside (the row is a contained box, globals.css .surah-row,
 * which would clip one drawn outside). The marked row also reads in semibold, so it never depends
 * on color alone.
 */
export const surahRowClasses =
  'flex min-h-10 items-center gap-3 rounded-control px-3 py-1.5 max-[22rem]:gap-2 max-[22rem]:px-2 max-[22rem]:text-sm transition-colors duration-150 hover:bg-paper-sunken focus-visible:-outline-offset-2 aria-[current]:bg-accent-soft aria-[current]:font-semibold aria-[current]:text-accent';

/**
 * A Surah's title in a row, as its header draws it, compact (the owner's tenth and eleventh
 * passes): the King Fahd Complex's calligraphy, after an en dash in English (the English name
 * comes first). One scheme in every list of the panel; decoration, hidden from screen readers.
 */
export function RowTitle({ surah, english }: { surah: number; english: boolean }) {
  return (
    <span aria-hidden="true" className="surah-row-title">
      {english && <span className="text-ink-muted">–</span>}
      <SurahCalligraphy surah={surah} />
    </span>
  );
}
