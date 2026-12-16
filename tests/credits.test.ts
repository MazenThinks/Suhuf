import { describe, expect, it } from 'vitest';
import { routing } from '@/i18n/routing';
import { credits } from '@/lib/credits';

const all = [...credits.sources, ...credits.typefaces];

describe('content/credits.json', () => {
  it('has unique ids', () => {
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
  });

  it.each(all.map((c) => [c.id, c] as const))('%s is complete in every language', (_, credit) => {
    for (const locale of routing.locales) {
      expect(credit.name[locale]?.trim()).toBeTruthy();
      expect(credit.provides[locale]?.trim()).toBeTruthy();
    }
    for (const url of [credit.url, credit.license?.url]) {
      if (url !== null && url !== undefined) expect(url).toMatch(/^https:\/\//);
    }
    if (credit.license) expect(credit.license.name.trim()).toBeTruthy();
  });

  it('credits every source CLAUDE.md requires', () => {
    // Tanzil's terms require the attribution; the rest are the v1 content sources.
    for (const id of ['tanzil', 'alquran-cloud', 'mp3quran', 'everyayah', 'youtube']) {
      expect(credits.sources.map((c) => c.id)).toContain(id);
    }
    expect(credits.sources.find((c) => c.id === 'tanzil')?.url).toBe('https://tanzil.net/');
  });
});
