import layout from '@content/mushaf-lines.json';
import divisions from '@content/quran-divisions.json';
import quran from '@content/quran-uthmani.json';
import { describe, expect, it } from 'vitest';
import { splitBismillah } from '@/lib/bismillah';
import { wordGroups } from '@/lib/line-breaks';
import { MUSHAF_PAGES } from '@/lib/mushaf';
import { getMushafPage } from '@/lib/quran';

/**
 * The printed Mushaf's lines (content/mushaf-lines.json, written by scripts/mushaf-layout.mjs from
 * the King Fahd Complex's QPC2 layout; the owner's twelfth pass), checked against Tanzil's text as
 * the reader shows it: every line begins at a word that exists, in reading order, each Surah's
 * title, Basmala and first line where they belong, and each page where the divisions begin it.
 */
type Line = 'title' | 'basmala' | [number, number, number];
const pages = layout.pages as Line[][];

/** An Ayah's words as the reader groups them: Ayah 1 after its Bismillah heading. */
function wordsOf(surah: number, ayah: number): number {
  const text = quran.surahs[surah - 1]?.[ayah - 1] ?? '';
  const parts = ayah === 1 ? splitBismillah(surah, text) : null;
  return wordGroups(parts ? parts.rest : text).length;
}

const before = (a: readonly number[], b: readonly number[]) =>
  (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0) || (a[2] ?? 0) - (b[2] ?? 0);

describe('the printed Mushaf’s lines', () => {
  it('names its source, pinned', () => {
    expect(layout.source.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(layout.source.url).toContain(layout.source.commit);
    expect(layout.source.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('has 604 pages of 15 lines, 8 on pages 1 and 2', () => {
    expect(pages).toHaveLength(MUSHAF_PAGES);
    pages.forEach((lines, i) => {
      expect(lines, `page ${i + 1}`).toHaveLength(i < 2 ? 8 : 15);
    });
  });

  it('begins every line at a word of Tanzil’s text, in reading order', () => {
    let previous: readonly number[] = [0, 0, 0];
    let count = 0;
    for (const [i, lines] of pages.entries()) {
      for (const line of lines) {
        if (!Array.isArray(line)) continue;
        const [surah, ayah, word] = line;
        const where = `page ${i + 1}, ${surah}:${ayah} word ${word}`;
        expect(ayah, where).toBeGreaterThanOrEqual(1);
        expect(ayah, where).toBeLessThanOrEqual(quran.surahs[surah - 1]?.length ?? 0);
        expect(word, where).toBeGreaterThanOrEqual(0);
        // A word equal to the count: the line begins with the Ayah's end-of-Ayah sign.
        expect(word, where).toBeLessThanOrEqual(wordsOf(surah, ayah));
        expect(before(line, previous), where).toBeGreaterThan(0);
        previous = line;
        count++;
      }
    }
    expect(count).toBe(8820);
  });

  it('puts each Surah’s title, then its Basmala (not in Surahs 1 and 9), then its first Ayah', () => {
    const lines = pages.flat();
    let titles = 0;
    lines.forEach((line, i) => {
      if (line !== 'title') return;
      titles++;
      const next = lines[i + 1];
      const text = next === 'basmala' ? lines[i + 2] : next;
      expect(Array.isArray(text)).toBe(true);
      const [surah, ayah, word] = text as [number, number, number];
      expect([ayah, word]).toEqual([1, 0]);
      expect(next === 'basmala').toBe(surah !== 1 && surah !== 9);
    });
    expect(titles).toBe(114);
    // And every Surah's text begins a line.
    for (let surah = 1; surah <= 114; surah++) {
      expect(
        lines.some((l) => Array.isArray(l) && l[0] === surah && l[1] === 1 && l[2] === 0),
      ).toBe(true);
    }
  });

  it('begins each page where the divisions do, at an Ayah’s first word', () => {
    pages.forEach((lines, i) => {
      const first = lines.find((line) => Array.isArray(line));
      expect(first, `page ${i + 1}`).toEqual([...(divisions.pages[i] ?? []), 0]);
    });
  });

  it('gives each page’s segments exactly its lines', () => {
    for (let page = 1; page <= MUSHAF_PAGES; page++) {
      const { segments } = getMushafPage(page);
      const text = pages[page - 1]?.filter((line) => Array.isArray(line)) ?? [];
      expect(
        segments.reduce((n, s) => n + 1 + (s.breaks?.length ?? 0), 0),
        `page ${page}`,
      ).toBe(text.length);
    }
  });
});
