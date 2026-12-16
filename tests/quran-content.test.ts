import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import quran from '@content/quran-uthmani.json';
import surahFile from '@content/surahs.json';
import { describe, expect, it } from 'vitest';
import { getAyahs, getSurah, getSurahs } from '@/lib/quran';

const rawBytes = readFileSync(new URL('../content/raw/quran-uthmani.txt', import.meta.url));
const rawLines = rawBytes.toString('utf8').split('\n');
const rawAyahs = rawLines.filter((line) => /^\d+\|\d+\|/.test(line));

describe('content/quran-uthmani.json', () => {
  it('was generated from the raw Tanzil file that is in the repository', () => {
    expect(quran.source.sha256).toBe(createHash('sha256').update(rawBytes).digest('hex'));
  });

  it('has 114 Surahs and 6,236 Ayahs', () => {
    expect(quran.surahs).toHaveLength(114);
    expect(quran.surahs.flat()).toHaveLength(6236);
    expect(quran.ayahCount).toBe(6236);
  });

  it('holds every Ayah byte-for-byte as in the Tanzil file', () => {
    expect(rawAyahs).toHaveLength(6236);
    const mismatches = rawAyahs.filter((line) => {
      const [surah, ayah, ...text] = line.split('|');
      return quran.surahs[Number(surah) - 1]?.[Number(ayah) - 1] !== text.join('|');
    });
    expect(mismatches).toEqual([]);
  });

  it("embeds Tanzil's copyright block verbatim", () => {
    const block = rawLines.filter((line) => line.startsWith('#'));
    expect(block.length).toBeGreaterThan(10);
    expect(quran.tanzilCopyright).toEqual(block);
  });

  it('is what the loader serves', () => {
    expect(getAyahs(1)).toEqual(quran.surahs[0]);
    expect(getAyahs(114)).toEqual(quran.surahs[113]);
    expect(() => getAyahs(115)).toThrow();
  });
});

describe('content/surahs.json', () => {
  const surahs = getSurahs();

  it('lists 114 Surahs in order, with Ayah counts matching the text', () => {
    expect(surahs.map((s) => s.number)).toEqual(Array.from({ length: 114 }, (_, i) => i + 1));
    expect(surahs.map((s) => s.ayahCount)).toEqual(quran.surahs.map((ayahs) => ayahs.length));
  });

  it('has valid types and Juz ranges', () => {
    for (const surah of surahs) {
      expect(['Meccan', 'Medinan']).toContain(surah.type);
      expect(surah.juz[0]).toBeGreaterThanOrEqual(1);
      expect(surah.juz[1]).toBeGreaterThanOrEqual(surah.juz[0]);
      expect(surah.juz[1]).toBeLessThanOrEqual(30);
    }
    expect(getSurah(1).juz).toEqual([1, 1]);
    expect(getSurah(2).juz).toEqual([1, 3]);
    expect(getSurah(114).juz).toEqual([30, 30]);
  });

  it('was generated from the raw metadata file that is in the repository', () => {
    const raw = readFileSync(new URL('../content/raw/quran-data.xml', import.meta.url));
    expect(surahFile.tanzilMetadata.sha256).toBe(createHash('sha256').update(raw).digest('hex'));
  });
});
