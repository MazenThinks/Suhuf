import { readFileSync } from 'node:fs';
import { type BrowserContext, expect, type Locator, type Page } from '@playwright/test';

/** Helpers shared by the player and library tests. */

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
export type SurahMeta = { name: string; transliteration: string; ayahCount: number };
export const surahs = (readJson('content/surahs.json') as { surahs: SurahMeta[] }).surahs;
const messagesOf = (locale: 'en' | 'ar') => ({
  ...readJson(`src/messages/${locale}.json`),
  Share: readJson(`src/messages/share/${locale}.json`),
});
const messages = { en: messagesOf('en'), ar: messagesOf('ar') };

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
    localStorage.setItem('suhuf.preferences', JSON.stringify({ state: saved, version: 5 }));
  }, state);
}

/** The reader's toolbar ("Reading controls"). */
export const toolbar = (page: Page, locale: 'en' | 'ar' = 'en') =>
  page.getByRole('region', { name: message(locale, 'Reader.toolbar') });

export type DisplayMode = 'lines' | 'flow' | 'focus';

/** The toolbar's "Reading settings" button. */
export const settingsButton = (page: Page, locale: 'en' | 'ar' = 'en') =>
  toolbar(page, locale).getByRole('button', { name: message(locale, 'Reader.settings') });

/**
 * On a phone the reader's controls step aside as the page is read (the owner's twenty-fourth pass):
 * brings them back, as scrolling up a little does.
 */
export async function controlsBack(page: Page) {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const html = page.locator('html');
  if (width >= 640 && height >= 480) return;
  if ((await html.getAttribute('data-header-hidden')) === null) return;
  await page.mouse.wheel(0, -120);
  await expect(html).not.toHaveAttribute('data-header-hidden');
}

/**
 * Opens the reading settings (they hold the display mode since the owner's sixteenth pass) and
 * returns the panel, once its contents (loaded on demand) are there.
 */
export async function openSettings(page: Page, locale: 'en' | 'ar' = 'en') {
  const button = settingsButton(page, locale);
  await controlsBack(page);
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  const panel = page.locator(`#${await button.getAttribute('aria-controls')}`);
  await expect(panel.getByRole('radio').first()).toBeVisible();
  return panel;
}

/** A display mode's radio in the reading settings (open them first). */
export const modeRadio = (page: Page, mode: DisplayMode, locale: 'en' | 'ar' = 'en') =>
  page.getByRole('radio', { name: message(locale, `Quran.display.${mode}`), exact: true });

/** Chooses a display mode as a reader does: in the reading settings, with a click (which closes them). */
export async function chooseMode(page: Page, mode: DisplayMode, locale: 'en' | 'ar' = 'en') {
  const panel = await openSettings(page, locale);
  await panel
    .locator('label')
    .filter({ has: modeRadio(page, mode, locale) })
    .click();
  await expect(settingsButton(page, locale)).toHaveAttribute('aria-expanded', 'false');
}

/** A number as the site writes it: Eastern Arabic digits in Arabic. */
export const digits = (n: number, locale: 'en' | 'ar' = 'en') =>
  new Intl.NumberFormat(locale === 'ar' ? 'ar-u-nu-arab' : 'en-u-nu-latn').format(n);

const surahNameIn = (locale: 'en' | 'ar', surah: number) => {
  const meta = surahs[surah - 1] as SurahMeta;
  return locale === 'ar' ? meta.name : meta.transliteration;
};

/** "From Al-Mulk, Ayah 3, to Al-Mulk, Ayah 30", as the range says it (Range.span). */
export function span(
  [startSurah, startAyah]: [number, number],
  [endSurah, endAyah]: [number, number],
  locale: 'en' | 'ar' = 'en',
  key: 'span' | 'playSpan' = 'span',
) {
  return message(locale, `Range.${key}`, {
    startSurah: surahNameIn(locale, startSurah),
    startAyah: digits(startAyah, locale),
    endSurah: surahNameIn(locale, endSurah),
    endAyah: digits(endAyah, locale),
  });
}

/**
 * The bar's own play button before anything has played (idle, on a reading page): it plays the
 * range, and its name says which Ayahs (Range.playSpan).
 */
export const rangePlay = (page: Page, locale: 'en' | 'ar' = 'en') =>
  bar(page)
    .locator('[data-player-main]')
    .getByRole('button', {
      name: new RegExp(`^${message(locale, 'Range.playSpan', { startSurah: '{' }).split('{')[0]}`),
    });

/**
 * Plays a Surah whole, as a reader does at its start: the reader's place is its first Ayah, so the
 * player's range (until the listener sets one) is the Surah, and the idle bar's play button plays
 * it. The reader must be at the Surah's start (its route opens there). At its end the player stops
 * (Repeat range 1, the default), and the bar's Next Surah plays what follows.
 */
export async function playSurah(page: Page, surah: number, locale: 'en' | 'ar' = 'en') {
  const count = (surahs[surah - 1] as SurahMeta).ayahCount;
  const button = rangePlay(page, locale);
  await expect(button).toHaveAccessibleName(span([surah, 1], [surah, count], locale, 'playSpan'));
  await button.click();
  // A pointer resting on the bar expands it: leave it folded, as after a press anywhere else.
  await page.mouse.move(5, 5);
}

/** The range in the expanded bar (Range.heading). */
export const rangeSection = (page: Page, locale: 'en' | 'ar' = 'en') =>
  bar(page).getByRole('region', { name: message(locale, 'Range.heading') });

/**
 * Repeat range or Repeat verse (the owner's twelfth pass): a switch, off by default; its count
 * (1–9, ∞) shows beside it once it is on.
 */
export const repeatSwitch = (page: Page, kind: 'range' | 'verse', locale: 'en' | 'ar' = 'en') =>
  rangeSection(page, locale).getByRole('switch', {
    name: message(locale, kind === 'range' ? 'Range.repeatRange' : 'Range.repeatVerse'),
  });

/** The count beside a repeat switch (there only while the switch is on). */
export const repeatTimes = (page: Page, kind: 'range' | 'verse', locale: 'en' | 'ar' = 'en') =>
  rangeSection(page, locale).getByLabel(
    message(locale, kind === 'range' ? 'Range.repeatRangeTimes' : 'Range.repeatVerseTimes'),
  );

/** Turns a repeat switch on (if it is off) and returns its count. */
export async function repeatOn(page: Page, kind: 'range' | 'verse', locale: 'en' | 'ar' = 'en') {
  const toggle = repeatSwitch(page, kind, locale);
  if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  return repeatTimes(page, kind, locale);
}

/** The range's one Division (Ayah, Surah, page, Juz', Hizb or half Hizb), for both its ends. */
export const rangeDivision = (page: Page, locale: 'en' | 'ar' = 'en') =>
  rangeSection(page, locale).getByLabel(message(locale, 'Range.kindLabel'), { exact: true });

/** One end of the range: "From" or "To". */
export const rangeEnd = (page: Page, side: 'from' | 'to', locale: 'en' | 'ar' = 'en') =>
  rangeSection(page, locale).getByRole('group', { name: message(locale, `Range.${side}`) });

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
 * The reciter picker in the expanded player bar (ReciterPicker; the owner's ninth pass, in place of
 * the Reciters column): expands the bar as a press on its title does and returns its "Your
 * reciter" section.
 */
export async function reciterPicker(page: Page, locale: 'en' | 'ar' = 'en') {
  const more = await openPlayer(page, locale);
  const section = more.getByRole('region', { name: message(locale, 'Workspace.currentReciter') });
  await expect(section).toBeVisible();
  return section;
}

/**
 * The reciter dropdown's button in the picker (the owner's eleventh pass, in place of "Change
 * reciter"): it shows the Sheikh chosen, and is named "Your reciter" and that name.
 */
export const reciterDropdown = (picker: Locator, locale: 'en' | 'ar' = 'en') =>
  picker.getByRole('button', {
    name: new RegExp(`^${message(locale, 'Workspace.currentReciter')}`),
  });

/** Goes to a reciter's page within the site (no reload, so the player plays on). */
export async function openReciterPage(page: Page, name: string) {
  // Focused first: scrolled down, the header has stepped aside, and focus brings it back.
  const link = page.locator('body > header').getByRole('link', { name: 'Reciters' });
  await link.focus();
  await link.click();
  await expect(page).toHaveURL(/\/en\/reciters\/$/);
  await page.getByRole('link', { name }).first().click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}
