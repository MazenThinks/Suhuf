import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import manifest from '@content/reciter-photos.json';
import catalog from '@content/reciters.json';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getReciter } from '@/lib/reciter-library';
import { reciterPhoto } from '@/lib/reciter-photos';
import crops from '../assets/reciter-photos/crops.json';

/**
 * Reciters' photos (the owner's eighteenth pass; scripts/reciter-photos.py): the owner's own files
 * in assets/reciter-photos/, written at two sizes into public/reciter-photos/ exactly as the
 * manifest says. A reciter without one has the monogram.
 */
const entries = (manifest as { photos: Record<string, { focus: string; size: number; v: string }> })
  .photos;
const served = 'public/reciter-photos';
const folder = 'assets/reciter-photos';
const names = new Map(catalog.recitations.map(({ reciter }) => [reciter.code, reciter]));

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
  it("lists every reciter's file name in the folder's README, exactly as the catalogue has them", () => {
    const rows = [
      ...readFileSync(`${folder}/README.md`, 'utf8').matchAll(
        /^\| `(.+)\.jpg` \| (.+) \| (.+) \|$/gm,
      ),
    ].map(([, code, en, ar]) => ({ code, en, ar }));
    // Out of date after a change to the catalogue? python3 -I scripts/reciter-photos.py --list
    expect(rows).toEqual(
      [...names.values()]
        .map(({ code, en, ar }) => ({ code, en, ar }))
        .sort((a, b) => (a.code < b.code ? -1 : 1)),
    );
    expect(readFileSync(`${folder}/README.md`, 'utf8')).toContain(`The ${names.size} file names`);
  });

  it('never shows one picture for two reciters', () => {
    // The same file twice; the same photo cropped or retouched differently needs an eye.
    const versions = Object.values(entries).map(({ v }) => v);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it("serves a photo for every file in the folder, each named by a reciter's code or English name", () => {
    const byName = new Map([...names.values()].map(({ code, en }) => [en.toLowerCase(), code]));
    const codes = readdirSync(folder)
      .filter((file) => !file.startsWith('.') && file !== 'README.md' && file !== 'crops.json')
      .map((file) => {
        const name = file.replace(/\.(jpe?g|png|webp|avif)$/i, '').toLowerCase();
        return byName.get(name) ?? (names.has(name) ? name : `${file}: no reciter's name`);
      });
    // A photo added, removed or renamed since the last run of scripts/reciter-photos.py shows here.
    expect(codes.sort()).toEqual(Object.keys(entries));
    for (const code of Object.keys(crops)) expect(codes, 'crops.json').toContain(code);
  });

  it('serves each at its two sizes, as the manifest says, and nothing else', () => {
    const files = Object.keys(entries).flatMap((code) => [`${code}.webp`, `${code}-160.webp`]);
    expect(existsSync(served) ? readdirSync(served).sort() : []).toEqual(files.sort());
    for (const [code, entry] of Object.entries(entries)) {
      expect(getReciter(code), code).not.toBeNull();
      const large = readFileSync(`${served}/${code}.webp`);
      expect(webpSize(large), code).toEqual([entry.size, entry.size]);
      // However small the original (the owner's nineteenth pass), and never enlarged.
      expect(entry.size, code).toBeGreaterThan(0);
      expect(entry.size, code).toBeLessThanOrEqual(640);
      const small = Math.min(160, entry.size);
      expect(webpSize(readFileSync(`${served}/${code}-160.webp`)), code).toEqual([small, small]);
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

/** The drawing, with a manifest of its own: it must be ready before the first real photo is. */
describe("a reciter's avatar", () => {
  afterEach(() => {
    vi.doUnmock('@content/reciter-photos.json');
    vi.resetModules();
  });
  const render = async (props: {
    code: string;
    size?: 'md' | 'xl';
    fallback?: 'space' | 'none';
  }) => {
    vi.resetModules();
    vi.doMock('@content/reciter-photos.json', () => ({
      default: { photos: { 'with-photo': { focus: '50% 35%', size: 640, v: 'abcd1234' } } },
    }));
    const { ReciterAvatar } = await import('@/components/reciters/reciter-avatar');
    return renderToStaticMarkup(createElement(ReciterAvatar, { name: 'Mishary', ...props }));
  };

  it('is the photo where there is one: small in lists, large on a page, with no text of its own', async () => {
    const small = await render({ code: 'with-photo' });
    expect(small).toContain('src="/reciter-photos/with-photo-160.webp?v=abcd1234"');
    expect(small).toContain('alt=""');
    expect(await render({ code: 'with-photo', size: 'xl' })).toContain(
      'src="/reciter-photos/with-photo.webp?v=abcd1234"',
    );
  });

  it('is the monogram where there is none, or the space or nothing a control asks for', async () => {
    const monogram = await render({ code: 'without' });
    expect(monogram).not.toContain('<img');
    expect(monogram).toMatch(/aria-hidden="true".*>M</);
    expect(await render({ code: 'without', fallback: 'space' })).toMatch(/^<span[^>]*><\/span>$/);
    expect(await render({ code: 'without', fallback: 'none' })).toBe('');
  });
});
