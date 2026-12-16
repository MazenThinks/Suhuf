import { defineConfig, devices } from '@playwright/test';

const port = 4173;
// Set E2E_BASE_URL to test a server that is already running (e.g. `pnpm dev` on :3000).
const externalBaseURL = process.env.E2E_BASE_URL;

/**
 * End-to-end tests run against the static export (`pnpm build` first), served
 * the way Cloudflare Pages serves it. Edge is driven through its installed
 * channel, so no browser download is needed.
 */
export default defineConfig({
  testDir: 'e2e',
  // e2e/smoke/ uses the real network: run it with `pnpm smoke:reciters` (playwright.smoke.config.ts).
  testIgnore: ['smoke/**'],
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: externalBaseURL ?? `http://localhost:${port}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'edge', use: { ...devices['Desktop Edge'], channel: 'msedge' } }],
  webServer: externalBaseURL
    ? undefined
    : {
        command: 'node scripts/serve-out.mjs',
        url: `http://localhost:${port}/`,
        env: { PORT: String(port) },
        reuseExistingServer: !process.env.CI,
      },
});
