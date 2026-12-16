import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * Smoke checks against the real sources (e2e/smoke/): every recording offered plays through the
 * app. Not part of `pnpm test:e2e`, since they download audio from mp3quran.net and EveryAyah.
 * Four at a time keeps well inside mp3quran's 600 requests a minute.
 */
export default defineConfig({
  ...base,
  testDir: 'e2e/smoke',
  testIgnore: undefined,
  workers: 4,
  retries: 1,
});
