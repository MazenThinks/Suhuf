import { readFileSync } from 'node:fs';
import { test as base } from '@playwright/test';

const { live } = JSON.parse(readFileSync('content/site.json', 'utf8')) as { live: string | null };

/**
 * Playwright's `test`, off the real network: where the owner has put the address of the live videos'
 * Worker (content/site.json), it has nothing new here. A test that wants some has `mockLive`.
 */
export const test = base.extend({
  context: async ({ context }, use) => {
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
