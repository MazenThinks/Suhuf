import { readFileSync } from 'node:fs';
import { test as base } from '@playwright/test';

const { live } = JSON.parse(readFileSync('content/site.json', 'utf8')) as { live: string | null };

/** A video's picture as YouTube would send it, as wide as `width` (its missing ones are 120). */
export const picture = (width = 480, status = 200) => ({
  status,
  contentType: 'image/svg+xml',
  body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${(width * 3) / 4}"><rect width="100%" height="100%" fill="#456"/></svg>`,
});

/**
 * Playwright's `test`, off the real network: the videos' pictures are made here, and where the owner has put the address of the live videos'
 * Worker (content/site.json), it has nothing new here. A test that wants some has `mockLive`.
 */
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route('https://i.ytimg.com/**', (route) => route.fulfill(picture()));
    if (live)
      await context.route(`${live}/**`, (route) =>
        route.fulfill({
          json: { latest: '', videos: [] },
          headers: { 'access-control-allow-origin': '*' },
        }),
      );
    await use(context);
  },
});
export { expect } from '@playwright/test';
