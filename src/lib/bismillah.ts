const BISMILLAH_WORDS = 4;

export type AyahOneParts = {
  /** The Bismillah, as written in this Surah's own Ayah 1. */
  bismillah: string;
  /** The rest of Ayah 1. */
  rest: string;
};

/**
 * Splits the Bismillah off a Surah's own Ayah 1 so the reader can show it as a heading.
 * It never substitutes a shared Bismillah string: Surahs 95 and 97 begin with "بِّسْمِ"
 * (with shadda), and a shared string would silently change their text.
 *
 * Returns null for Surah 1, whose Ayah 1 is the Bismillah, and Surah 9, which has none.
 * `bismillah + " " + rest` is always exactly the original text.
 */
export function splitBismillah(surah: number, ayahOne: string): AyahOneParts | null {
  if (surah === 1 || surah === 9) return null;
  let end = -1;
  for (let word = 0; word < BISMILLAH_WORDS; word += 1) {
    end = ayahOne.indexOf(' ', end + 1);
    if (end < 0) throw new Error(`Surah ${surah}: Ayah 1 is shorter than the Bismillah`);
  }
  return { bismillah: ayahOne.slice(0, end), rest: ayahOne.slice(end + 1) };
}
