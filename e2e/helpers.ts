import { readFileSync } from 'node:fs';
import { type BrowserContext, expect, type Page } from '@playwright/test';

/** Helpers shared by the player and library tests. */

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
export type SurahMeta = { name: string; transliteration: string; ayahCount: number };
export const surahs = (readJson('content/surahs.json') as { surahs: SurahMeta[] }).surahs;
const messages = { en: readJson('src/messages/en.json'), ar: readJson('src/messages/ar.json') };

/** A message as the site shows it, with simple {placeholders} filled in (no plurals). */
export function message(locale: 'en' | 'ar', path: string, values: Record<string, string> = {}) {
  const template = path.split('.').reduce((node, key) => node[key], messages[locale]) as string;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '');
}

export const surahTitle = (locale: 'en' | 'ar', surah: number) => {
  const meta = surahs[surah - 1] as SurahMeta;
  return message(locale, 'Player.surahTitle', {
    name: locale === 'ar' ? meta.name : meta.transliteration,
  });
};

export async function savePreferences(context: BrowserContext, state: Record<string, unknown>) {
  await context.addInitScript((saved) => {
    localStorage.setItem('suhuf.preferences', JSON.stringify({ state: saved, version: 3 }));
  }, state);
}

export const READER_READY = 'button[aria-controls$="-settings"]';

/** Waits until React has hydrated the element (its handlers are attached). */
export async function hydrated(page: Page, selector = READER_READY) {
  await page.waitForFunction((s) => {
    const element = document.querySelector(s);
    return element !== null && Object.keys(element).some((key) => key.startsWith('__reactProps'));
  }, selector);
}

export const bar = (page: Page) => page.locator('[data-player-docked]');

export const mediaState = (page: Page) =>
  page.evaluate(() => ({
    state: navigator.mediaSession.playbackState,
    title: navigator.mediaSession.metadata?.title ?? null,
  }));

/** Opens the full player from the docked bar and returns it. */
export async function openPlayer(page: Page, locale: 'en' | 'ar' = 'en') {
  await bar(page)
    .getByRole('button', { name: new RegExp(`^${message(locale, 'Player.open')}`) })
    .click();
  const panel = page.getByRole('dialog');
  await expect(panel).toBeVisible();
  return panel;
}
