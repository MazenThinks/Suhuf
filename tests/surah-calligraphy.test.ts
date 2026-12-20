import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import calligraphy from '@content/surah-calligraphy.json';
import { describe, expect, it } from 'vitest';

/**
 * The Surah titles' calligraphy (public/surah-names, written by scripts/surah-calligraphy.py from
 * the King Fahd Complex's Surah-header font): one file per Surah, each exactly as written, each as
 * wide as the manifest says (the reader sizes a title from it before the file has loaded).
 */
const dir = 'public/surah-names';
const file = (n: number) => `${String(n).padStart(3, '0')}.svg`;
const sums = new Map(
  readFileSync('content/surah-calligraphy.sha256', 'utf8')
    .trim()
    .split('\n')
    .map((line) => {
      const [sum, path] = line.split(/\s+/);
      return [path, sum] as const;
    }),
);

describe('the Surah titles in calligraphy', () => {
  it('has one file for each of the 114 Surahs, and nothing else', () => {
    expect(readdirSync(dir).sort()).toEqual(Array.from({ length: 114 }, (_, i) => file(i + 1)));
    expect(calligraphy.widths).toHaveLength(114);
    expect(sums.size).toBe(114);
  });

  it('names the font it was drawn from', () => {
    expect(calligraphy.source.sha256).toBe(
      '5ecd75d72ad54df78f3d3bb402c82cd294e769f7a8b3110b2548685327726345',
    );
    expect(calligraphy.source.codepoints).toBe('U+F100-U+F171');
  });

  it.each(Array.from({ length: 114 }, (_, i) => i + 1))(
    'Surah %i: unchanged since it was written, one path, the size the manifest gives',
    (n) => {
      const bytes = readFileSync(`${dir}/${file(n)}`);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(sums.get(`${dir}/${file(n)}`));
      const svg = bytes.toString('utf8');
      const width = calligraphy.widths[n - 1];
      expect(svg).toMatch(
        new RegExp(
          `^<svg xmlns="http://www\\.w3\\.org/2000/svg" viewBox="0 0 ${width} ${calligraphy.height}"><path d="[mlhvqtz0-9 .-]+"/></svg>\\n$`,
        ),
      );
    },
  );
});
