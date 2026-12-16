import { describe, expect, it } from 'vitest';
import { splitBismillah } from '@/lib/bismillah';
import { getAyahs, getSurahText } from '@/lib/quran';

const fatihaOne = getAyahs(1)[0]!;
const split = Array.from({ length: 114 }, (_, i) => {
  const surah = i + 1;
  const ayahOne = getAyahs(surah)[0]!;
  return { surah, ayahOne, parts: splitBismillah(surah, ayahOne) };
});

describe('splitBismillah', () => {
  it('gives no heading for Surah 1 (Ayah 1 is the Bismillah) and Surah 9', () => {
    expect(split.filter((s) => s.parts === null).map((s) => s.surah)).toEqual([1, 9]);
  });

  it('always rebuilds the exact original Ayah 1', () => {
    for (const { ayahOne, parts } of split) {
      if (parts) expect(`${parts.bismillah} ${parts.rest}`).toBe(ayahOne);
    }
  });

  it("uses each Surah's own text: only 95 and 97 differ from Al-Fatiha's Bismillah", () => {
    const differing = split.filter((s) => s.parts && s.parts.bismillah !== fatihaOne);
    expect(differing.map((s) => s.surah)).toEqual([95, 97]);
    // They differ only by a shadda on the first letter.
    for (const { parts } of differing) expect(parts!.bismillah.replace('ّ', '')).toBe(fatihaOne);
  });

  it('leaves a non-empty rest of Ayah 1', () => {
    for (const { parts } of split) if (parts) expect(parts.rest.trim().length).toBeGreaterThan(0);
  });
});

describe('getSurahText (the text every display mode renders)', () => {
  it('keeps every Ayah of every Surah exactly, with the heading split off Ayah 1 only', () => {
    for (let surah = 1; surah <= 114; surah += 1) {
      const original = getAyahs(surah);
      const text = getSurahText(surah);
      expect(text.ayahs.length).toBe(original.length);
      const rebuilt = text.bismillah
        ? [`${text.bismillah} ${text.ayahs[0]}`, ...text.ayahs.slice(1)]
        : text.ayahs;
      expect(rebuilt).toEqual(original);
      expect(text.bismillah === null).toBe(surah === 1 || surah === 9);
    }
  });
});
