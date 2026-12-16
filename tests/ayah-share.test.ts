import { describe, expect, it } from 'vitest';
import { ayahCopyText, ayahFromHash, ayahPath, pageFromHash } from '@/lib/ayah-share';

describe('links to an Ayah', () => {
  it('point at the reader page with the Ayah in the hash', () => {
    expect(ayahPath('en', 2, 255)).toBe('/en/quran/2/#ayah-255');
    expect(ayahPath('ar', 67, 1)).toBe('/ar/quran/67/#ayah-1');
  });

  it('are read back only when the Ayah is in the Surah', () => {
    expect(ayahFromHash('#ayah-255', 286)).toBe(255);
    expect(ayahFromHash('#ayah-1', 7)).toBe(1);
    expect(ayahFromHash('#ayah-8', 7)).toBeNull();
    expect(ayahFromHash('#ayah-0', 7)).toBeNull();
    expect(ayahFromHash('#ayah-3a', 7)).toBeNull();
    expect(ayahFromHash('#bismillah', 7)).toBeNull();
    expect(ayahFromHash('', 7)).toBeNull();
  });
});

describe('copied text', () => {
  const text = 'تَبَٰرَكَ ٱلَّذِى بِيَدِهِ ٱلْمُلْكُ وَهُوَ عَلَىٰ كُلِّ شَىْءٍ قَدِيرٌ';

  it('is the Ayah unchanged, then the reference', () => {
    expect(ayahCopyText({ text, reference: 'Al-Mulk 67:1' })).toBe(`${text}\nAl-Mulk 67:1`);
  });

  it('adds the translation with its translator when one is shown', () => {
    expect(
      ayahCopyText({
        text,
        translation: { text: 'Blessed is He…', translator: 'Saheeh International' },
        reference: 'Al-Mulk 67:1',
      }),
    ).toBe(`${text}\nBlessed is He… (Saheeh International)\nAl-Mulk 67:1`);
  });
});

describe('links to a Mushaf page', () => {
  it('are read from "#page-42", for pages 1 to 604 only', () => {
    expect(pageFromHash('#page-42')).toBe(42);
    expect(pageFromHash('#page-604')).toBe(604);
    for (const hash of ['#page-0', '#page-605', '#page-', '#ayah-42', 'page-42', '#page-4a']) {
      expect(pageFromHash(hash)).toBeNull();
    }
  });
});
