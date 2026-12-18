import { readFileSync } from 'node:fs';
import { type BrowserContext, expect, type Locator, type Page } from '@playwright/test';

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
    localStorage.setItem('suhuf.preferences', JSON.stringify({ state: saved, version: 4 }));
  }, state);
}

/** The reader's toolbar ("Reading controls"). */
export const toolbar = (page: Page, locale: 'en' | 'ar' = 'en') =>
  page.getByRole('region', { name: message(locale, 'Reader.toolbar') });

/**
 * Opens the Reciters column from the reader's toolbar (it starts collapsed since 2026-12-18) and
 * returns it. Wide screens (1440px and up) only; below them the same button opens a drawer.
 */
export async function showReciters(page: Page, locale: 'en' | 'ar' = 'en') {
  const button = toolbar(page, locale).getByRole('button', {
    name: message(locale, 'Workspace.recitersTitle'),
  });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  const column = page.locator('#reciters-panel');
  await expect(column).toBeVisible();
  return column;
}

/**
 * Plays a Surah from its first Ayah, as a reader does in the default Mushaf flow (whose Ayahs have
 * no actions, and whose Surah titles have no Listen button since 2026-12-18): the Reciters panel's
 * "Play from Ayah 1", in its column on wide screens or its drawer below them (which it closes). The
 * reader must be at the Surah's start (its route opens there). The playback scope (the Quran by
 * default) decides what follows; the Surah itself plays whole, as Listen played it.
 */
export async function playSurah(page: Page, surah: number, locale: 'en' | 'ar' = 'en') {
  const wide = await page.evaluate(() => window.matchMedia('(width >= 90rem)').matches);
  let panel: Locator;
  if (wide) panel = await showReciters(page, locale);
  else {
    await toolbar(page, locale)
      .getByRole('button', { name: message(locale, 'Workspace.recitersTitle') })
      .click();
    panel = page.getByRole('dialog', { name: message(locale, 'Workspace.recitersTitle') });
  }
  const meta = surahs[surah - 1] as SurahMeta;
  const playback = panel.getByRole('region', { name: message(locale, 'Workspace.playback') });
  await expect(playback).toContainText(locale === 'ar' ? meta.name : meta.transliteration);
  await playback
    .getByRole('button', {
      name: message(locale, 'Workspace.playFrom', { ayah: locale === 'ar' ? '١' : '1' }),
    })
    .click();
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

/** The docked bar's title button: it names the bar's controls and expands them. */
export const playerTitle = (page: Page, locale: 'en' | 'ar' = 'en') =>
  bar(page).getByRole('button', { name: new RegExp(`^${message(locale, 'Player.controls')}`) });

/** The further controls the docked bar reveals when it expands (design system §5). */
export const moreControls = (page: Page, locale: 'en' | 'ar' = 'en') =>
  bar(page).getByRole('group', { name: message(locale, 'Player.moreControls') });

/**
 * Expands the docked bar as a press on its title does (it then stays open, wherever the pointer
 * goes, until a press elsewhere or Escape) and returns its further controls.
 */
export async function openPlayer(page: Page, locale: 'en' | 'ar' = 'en') {
  const title = playerTitle(page, locale);
  await title.click();
  // Already open by a press, that press folded it: one more opens it again.
  if ((await title.getAttribute('aria-expanded')) !== 'true') await title.click();
  await expect(title).toHaveAttribute('aria-expanded', 'true');
  const panel = moreControls(page, locale);
  await expect(panel).toBeVisible();
  return panel;
}

/**
 * Waits for the recordings catalog: "Play from here" has joined the Ayah's actions (they won't move
 * under the pointer after this). The default recording, timed, can start at every Ayah.
 */
export async function catalogReady(page: Page, surah: number, ayah: number) {
  await expect(
    page.locator(`#ayah-${surah}-${ayah}`).getByRole('button', { name: 'Play from here' }),
  ).toBeAttached();
}

/** Goes to a reciter's page within the site (no reload, so the player plays on). */
export async function openReciterPage(page: Page, name: string) {
  await page.locator('body > header').getByRole('link', { name: 'Reciters' }).click();
  await expect(page).toHaveURL(/\/en\/reciters\/$/);
  await page.getByRole('link', { name }).first().click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}
