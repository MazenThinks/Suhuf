import quran from '@content/quran-uthmani.json';
import { describe, expect, it } from 'vitest';
import { targetFromHash } from '@/lib/ayah-share';
import { splitBismillah } from '@/lib/bismillah';
import {
  ayahId,
  ayahOnPage,
  CHUNK_COUNT,
  chunkOf,
  chunkPages,
  comparePlaces,
  MUSHAF_PAGES,
  nextPlace,
  pageOf,
  placeOfId,
  previousPlace,
} from '@/lib/mushaf';
import { getAyahs, getMushafChunk, getMushafPage, getMushafPages } from '@/lib/quran';

const texts = (quran as { surahs: string[][] }).surahs;

describe('the Mushaf, page by page', () => {
  it('splits page 1 and page 602 by Surah, as Tanzil divides them', () => {
    const one = getMushafPage(1);
    expect(one).toMatchObject({ page: 1, juz: 1, hizb: 1 });
    expect(one.segments).toHaveLength(1);
    expect(one.segments[0]).toMatchObject({ surah: 1, from: 1, to: 7, bismillah: null });
    expect(one.segments[0]?.ayahs[0]).toBe(texts[0]?.[0]);

    const shared = getMushafPage(602);
    expect(shared.segments.map((s) => [s.surah, s.from, s.to])).toEqual([
      [106, 1, 4],
      [107, 1, 7],
      [108, 1, 3],
    ]);
    expect(shared).toMatchObject({ juz: 30, hizb: 60 });
  });

  it('shows the Bismillah as a heading split from each Surah’s own Ayah 1, and nothing else changes', () => {
    for (const segment of getMushafPage(2).segments) {
      expect(segment.surah).toBe(2);
      expect(`${segment.bismillah} ${segment.ayahs[0]}`).toBe(texts[1]?.[0]);
    }
    // Surah 95's Bismillah carries a shadda Al-Fatiha's lacks: its own text, never a shared string.
    const tin = getMushafPage(pageOf(95, 1)).segments.find((s) => s.surah === 95);
    expect(tin?.bismillah).toBe(splitBismillah(95, getAyahs(95)[0] ?? '')?.bismillah);
    expect(tin?.bismillah).not.toBe(getAyahs(1)[0]);
    expect(getMushafPage(pageOf(9, 1)).segments.find((s) => s.surah === 9)?.bismillah).toBeNull();
  });

  it('puts every Ayah on exactly one of the 604 pages, unchanged, in order', () => {
    const seen: string[] = [];
    for (const page of getMushafPages(1, MUSHAF_PAGES)) {
      for (const segment of page.segments) {
        segment.ayahs.forEach((text, i) => {
          const ayah = segment.from + i;
          const full = ayah === 1 && segment.bismillah ? `${segment.bismillah} ${text}` : text;
          expect(full).toBe(texts[segment.surah - 1]?.[ayah - 1]);
          seen.push(`${segment.surah}:${ayah}`);
        });
      }
    }
    expect(seen).toHaveLength(6236);
    expect(new Set(seen).size).toBe(6236);
    expect(seen[0]).toBe('1:1');
    expect(seen.at(-1)).toBe('114:6');
  });

  it('cuts the pages into 61 chunks of ten, each with Tanzil’s copyright block', () => {
    expect(CHUNK_COUNT).toBe(61);
    expect(chunkOf(1)).toBe(1);
    expect(chunkOf(10)).toBe(1);
    expect(chunkOf(11)).toBe(2);
    expect(chunkOf(604)).toBe(61);
    expect(chunkPages(61)).toEqual([601, 604]);
    const last = getMushafChunk(61);
    expect(last.pages.map((p) => p.page)).toEqual([601, 602, 603, 604]);
    expect(last.tanzilCopyright).toEqual((quran as { tanzilCopyright: string[] }).tanzilCopyright);
  });

  it('finds an Ayah’s text on its page', () => {
    const page = getMushafPage(pageOf(2, 255));
    expect(page.page).toBe(42);
    expect(ayahOnPage(page, 2, 255)?.text).toBe(texts[1]?.[254]);
    expect(ayahOnPage(page, 2, 1)).toBeNull();
    expect(ayahOnPage(getMushafPage(2), 2, 1)?.bismillah).not.toBeNull();
  });
});

describe('moving through the Mushaf', () => {
  it('steps across Surahs, and stops at either end', () => {
    expect(nextPlace([1, 7])).toEqual([2, 1]);
    expect(previousPlace([2, 1])).toEqual([1, 7]);
    expect(nextPlace([2, 5])).toEqual([2, 6]);
    expect(previousPlace([1, 1])).toBeNull();
    expect(nextPlace([114, 6])).toBeNull();
    expect(comparePlaces([2, 1], [1, 7])).toBeGreaterThan(0);
  });

  it('names each Ayah with its Surah, so ids never repeat across Surahs', () => {
    expect(ayahId(2, 255)).toBe('ayah-2-255');
    expect(placeOfId('ayah-2-255')).toEqual([2, 255]);
    expect(placeOfId('ayah-2-287')).toBeNull();
    expect(placeOfId('ayah-255')).toBeNull();
    expect(placeOfId('page-42')).toBeNull();
  });

  it('reads the places a link can point to', () => {
    expect(targetFromHash('#page-42', null)).toEqual({ kind: 'page', page: 42 });
    expect(targetFromHash('#surah-18', null)).toEqual({ kind: 'surah', surah: 18 });
    expect(targetFromHash('#ayah-2-255', null)).toEqual({ kind: 'ayah', surah: 2, ayah: 255 });
    // The short form is an Ayah of the Surah the route opened.
    expect(targetFromHash('#ayah-255', 2)).toEqual({ kind: 'ayah', surah: 2, ayah: 255 });
    expect(targetFromHash('#ayah-255', null)).toBeNull();
    expect(targetFromHash('#ayah-8', 1)).toBeNull();
    expect(targetFromHash('#ayah-2-0', null)).toBeNull();
    expect(targetFromHash('#surah-115', null)).toBeNull();
    expect(targetFromHash('#page-605', null)).toBeNull();
    expect(targetFromHash('', 2)).toBeNull();
  });
});
