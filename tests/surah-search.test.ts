import { describe, expect, it } from 'vitest';
import { getHizbStarts, getJuzStarts, getSurahs } from '@/lib/quran';
import {
  groupSurahs,
  matchesSurah,
  normalizeArabic,
  normalizeLatin,
  parseSurahQuery,
  westernDigits,
} from '@/lib/surah-search';

const surahs = getSurahs();

/** The numbers of the Surahs a query finds. */
function find(query: string): number[] {
  const parsed = parseSurahQuery(query);
  return surahs.filter((surah) => matchesSurah(surah, parsed)).map((surah) => surah.number);
}

describe('normalizing names for matching', () => {
  it('ignores Arabic marks, tatweel, letter variants and a leading "سورة"', () => {
    expect(normalizeArabic('الفَاتِحَة')).toBe('الفاتحه');
    expect(normalizeArabic('سورة الملك')).toBe('الملك');
    expect(normalizeArabic('آل عمران')).toBe('ال عمران');
    expect(normalizeArabic('الإسراء')).toBe('الاسراء');
    expect(normalizeArabic('طـه')).toBe('طه');
  });

  it('folds common Latin spellings together', () => {
    expect(normalizeLatin('Al-Baqara')).toBe(normalizeLatin('albaqarah'));
    expect(normalizeLatin('Yaseen')).toBe(normalizeLatin('Yasin'));
    expect(normalizeLatin('Al-Muzzammil')).toBe(normalizeLatin('al muzammil'));
    expect(normalizeLatin('Surah Al-Faatiha')).toBe(normalizeLatin('alfatihah'));
    expect(normalizeLatin('Ar-Room')).toBe(normalizeLatin('ar-rum'));
  });

  it('reads Eastern Arabic digits', () => {
    expect(westernDigits('٢:٢٥٥')).toBe('2:255');
    expect(westernDigits('۱۱۴')).toBe('114');
  });
});

describe('parsing a search', () => {
  it('tells numbers, references and names apart', () => {
    expect(parseSurahQuery('  ')).toEqual({ kind: 'all' });
    expect(parseSurahQuery('67')).toEqual({ kind: 'number', surah: 67, ayah: null });
    expect(parseSurahQuery('2:255')).toEqual({ kind: 'number', surah: 2, ayah: 255 });
    expect(parseSurahQuery('٢:٢٥٥')).toEqual({ kind: 'number', surah: 2, ayah: 255 });
    expect(parseSurahQuery('2 255')).toEqual({ kind: 'number', surah: 2, ayah: 255 });
    expect(parseSurahQuery('mulk').kind).toBe('text');
  });
});

describe('finding Surahs', () => {
  it('by number and by reference, only when the Ayah exists', () => {
    expect(find('67')).toEqual([67]);
    expect(find('2:255')).toEqual([2]);
    expect(find('2:287')).toEqual([]);
    expect(find('115')).toEqual([]);
    expect(find('0')).toEqual([]);
  });

  it('by Arabic name, with or without marks', () => {
    expect(find('الملك')).toEqual([67]);
    expect(find('سورة الفاتحة')).toEqual([1]);
    expect(find('عمران')).toEqual([3]);
    expect(find('يس')).toContain(36);
  });

  it('by transliteration in common spellings, and by meaning', () => {
    expect(find('fatiha')).toEqual([1]);
    expect(find('Baqarah')).toEqual([2]);
    expect(find('yasin')).toEqual([36]);
    expect(find('ikhlas')).toEqual([112]);
    expect(find('the cow')).toEqual([2]);
    expect(find('qwxv')).toEqual([]);
  });
});

describe('grouping by Juz’', () => {
  const groups = groupSurahs(surahs, getJuzStarts(), 'juz');

  it('has the 30 Juz’ in order, each starting where Tanzil says', () => {
    expect(groups.map((g) => g.start.number)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(groups[0]?.start).toEqual({ number: 1, surah: 1, ayah: 1 });
    expect(groups[1]?.start).toEqual({ number: 2, surah: 2, ayah: 142 });
    expect(groups[29]?.start).toEqual({ number: 30, surah: 78, ayah: 1 });
  });

  it('lists a Surah under every Juz’ it spans', () => {
    const numbers = (juz: number) => groups[juz - 1]?.surahs.map((s) => s.number);
    expect(numbers(1)).toEqual([1, 2]);
    expect(numbers(2)).toEqual([2]);
    expect(numbers(30)).toEqual(Array.from({ length: 37 }, (_, i) => 78 + i));
    const listed = new Set(groups.flatMap((g) => g.surahs.map((s) => s.number)));
    expect(listed.size).toBe(114);
  });

  it('keeps only the Surahs given', () => {
    const one = groupSurahs([surahs[66]!], getJuzStarts(), 'juz');
    expect(one.filter((g) => g.surahs.length > 0).map((g) => g.start.number)).toEqual([29]);
  });
});

describe('grouping by Hizb', () => {
  const starts = getHizbStarts();
  const groups = groupSurahs(surahs, starts, 'hizb');
  const numbers = (hizb: number) => groups[hizb - 1]?.surahs.map((s) => s.number);

  it('has the 60 Hizb in order, two to a Juz’', () => {
    expect(groups.map((g) => g.start.number)).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
    expect(starts[1]).toEqual({ number: 2, surah: 2, ayah: 75 });
    const juz = getJuzStarts();
    for (const [i, start] of starts.entries()) {
      if (i % 2 === 0)
        expect([start.surah, start.ayah]).toEqual([juz[i / 2]?.surah, juz[i / 2]?.ayah]);
    }
  });

  it('lists a Surah under every Hizb it spans', () => {
    expect(numbers(1)).toEqual([1, 2]);
    expect(surahs[1]?.hizb).toEqual([1, 5]);
    expect(numbers(60)).toEqual(Array.from({ length: 28 }, (_, i) => 87 + i));
    const listed = new Set(groups.flatMap((g) => g.surahs.map((s) => s.number)));
    expect(listed.size).toBe(114);
  });
});
