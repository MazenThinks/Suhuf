import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import sources from '@content/reciter-photo-sources.json';
import manifest from '@content/reciter-photos.json';
import { describe, expect, it } from 'vitest';
import { getReciter } from '@/lib/reciter-library';
import { reciterPhoto } from '@/lib/reciter-photos';

/**
 * Reciters' photos (the owner's seventeenth pass; scripts/reciter-photos.py): each one a freely
 * licensed file on Wikimedia Commons, credited on the About page, and written at two sizes into
 * public/reciter-photos/ exactly as the manifest says.
 */
type Source = {
  reciter: string;
  file: string;
  page: string;
  original: string;
  sha256: string;
  author: string;
  license: { name: string; url: string | null };
  wikidata: string | null;
  crop: [number, number, number];
  focus: string;
  review?: string;
};
const photos = sources.photos as Source[];
const entries = (manifest as { photos: Record<string, { focus: string; size: number; v: string }> })
  .photos;
const dir = 'public/reciter-photos';
const FREE = /^(CC0|Public domain( \(Egypt\))?|CC BY(-SA)? [34]\.0|GODL-India)$/;

/** A WebP file's width and height (its VP8, VP8L or VP8X header). */
function webpSize(bytes: Buffer): [number, number] {
  expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
  expect(bytes.toString('ascii', 8, 12)).toBe('WEBP');
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  if (chunk === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
  }
  expect(chunk).toBe('VP8X');
  return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
}

describe("the reciters' photos", () => {
  it('has a source for every photo, and a photo for every source', () => {
    expect(Object.keys(entries).sort()).toEqual(photos.map((photo) => photo.reciter).sort());
    expect(new Set(photos.map((photo) => photo.reciter)).size).toBe(photos.length);
  });

  it('credits a free licence, a photographer and the file on Commons for each', () => {
    for (const photo of photos) {
      expect(getReciter(photo.reciter), photo.reciter).not.toBeNull();
      expect(photo.license.name, photo.reciter).toMatch(FREE);
      expect(photo.author.trim().length, photo.reciter).toBeGreaterThan(0);
      const prefix = 'https://commons.wikimedia.org/wiki/File:';
      expect(photo.page.startsWith(prefix)).toBe(true);
      expect(decodeURIComponent(photo.page.slice(prefix.length)).replace(/_/g, ' ')).toBe(
        photo.file,
      );
      expect(photo.original).toMatch(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\//);
      expect(photo.sha256).toMatch(/^[0-9a-f]{64}$/);
      if (photo.wikidata !== null) expect(photo.wikidata).toMatch(/^Q\d+$/);
      // Never enlarged, and never under 320px (scripts/reciter-photos.py).
      expect(photo.crop[2], photo.reciter).toBeGreaterThanOrEqual(320);
    }
  });

  it('writes each at its two sizes, as the manifest says, and nothing else', () => {
    const files = photos.flatMap((photo) => [`${photo.reciter}.webp`, `${photo.reciter}-160.webp`]);
    expect(readdirSync(dir).sort()).toEqual(files.sort());
    for (const [code, entry] of Object.entries(entries)) {
      const large = readFileSync(`${dir}/${code}.webp`);
      expect(webpSize(large), code).toEqual([entry.size, entry.size]);
      expect(entry.size).toBe(Math.min(640, photos.find((p) => p.reciter === code)?.crop[2] ?? 0));
      expect(webpSize(readFileSync(`${dir}/${code}-160.webp`)), code).toEqual([160, 160]);
      expect(createHash('sha256').update(large).digest('hex').slice(0, 8)).toBe(entry.v);
      // Small enough to stay quiet on the network.
      expect(large.length, code).toBeLessThan(90_000);
    }
  });

  it('gives the site each photo by its code, and nothing for a reciter without one', () => {
    for (const [code, entry] of Object.entries(entries))
      expect(reciterPhoto(code)).toEqual({
        small: `/reciter-photos/${code}-160.webp?v=${entry.v}`,
        large: `/reciter-photos/${code}.webp?v=${entry.v}`,
        focus: entry.focus,
      });
    expect(reciterPhoto('no-such-reciter')).toBeNull();
    expect(reciterPhoto(null)).toBeNull();
  });
});
