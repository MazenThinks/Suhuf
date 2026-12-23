import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import manifest from '@content/dawah-photos.json';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readContent } from '@/lib/dawah/data';
import { webpSize } from './webp';

/**
 * Photos of the Dawah section's scholars and shows, if the owner puts any in assets/dawah-photos/
 * (the thirty-second pass; scripts/reciter-photos.py --dawah). None is needed: whoever has none has
 * the monogram.
 */
const entries = (manifest as { photos: Record<string, { size: number; v: string }> }).photos;
const served = 'public/dawah-photos';
const { scholars, shows } = readContent();
const people = [
  ...scholars.map(({ id, name }) => ({ id, en: name.en ?? name.ar, ar: name.ar })),
  ...shows
    .filter((show) => show.channels.length > 0)
    .map(({ id, title }) => ({ id, en: title.en ?? title.ar, ar: title.ar })),
].sort((a, b) => (a.id < b.id ? -1 : 1));

describe("the scholars' and shows' photos", () => {
  it("names no one in the folder's README who isn't there, and them as they are named", () => {
    const rows = readFileSync('assets/dawah-photos/README.md', 'utf8').matchAll(
      /^\| `(.+)\.jpg` \| (.+) \| (.+) \|$/gm,
    );
    // Out of date? python3 -I scripts/reciter-photos.py --dawah --list. Someone new may be missing.
    const listed = [...rows].map(([, id, en, ar]) => ({ id, en, ar }));
    expect(listed.length).toBeGreaterThan(0);
    for (const row of listed) expect(people).toContainEqual(row);
  });

  it('serves exactly what the manifest says, a square each, and never one picture for two', () => {
    const files = existsSync(served) ? readdirSync(served).sort() : [];
    expect(files).toEqual(
      Object.keys(entries)
        .map((id) => `${id}.webp`)
        .sort(),
    );
    for (const [id, { size, v }] of Object.entries(entries)) {
      expect(people.map((person) => person.id)).toContain(id);
      const bytes = readFileSync(`${served}/${id}.webp`);
      expect(webpSize(bytes), id).toEqual([size, size]);
      expect(size).toBeLessThanOrEqual(192);
      expect(createHash('sha256').update(bytes).digest('hex').startsWith(v), id).toBe(true);
    }
    const versions = Object.values(entries).map(({ v }) => v);
    expect(new Set(versions).size).toBe(versions.length);
  });

  describe('beside a name', () => {
    afterEach(() => {
      vi.doUnmock('@content/dawah-photos.json');
      vi.resetModules();
    });
    const drawn = async (photos: typeof entries) => {
      vi.resetModules();
      vi.doMock('@content/dawah-photos.json', () => ({ default: { photos } }));
      const { Avatar } = await import('@/components/dawah/avatar');
      return renderToStaticMarkup(createElement(Avatar, { id: 'someone', name: 'Someone' }));
    };
    it('is the photo, its version in the address, where there is one', async () => {
      const html = await drawn({ someone: { size: 192, v: 'abc123' } });
      expect(html).toContain('src="/dawah-photos/someone.webp?v=abc123"');
      expect(html).toContain('alt=""');
    });
    it('is the monogram where there is none', async () => {
      const html = await drawn({});
      expect(html).not.toContain('<img');
      expect(html).toContain('>S<');
    });
  });
});
