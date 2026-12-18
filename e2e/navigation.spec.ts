import { expect, type Page, test } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { hydrated, message, savePreferences } from './helpers';
import { mockSources } from './mock-sources';

/**
 * Getting around while reading (design system §4, Navigation; §5, Quran workspace): the header is
 * pinned to the top of the window, with the volume once something plays; the reader's toolbar and
 * the workspace's columns stick below it; the columns sit against the window's edges; the panels'
 * buttons say what they open.
 */

const header = (page: Page) => page.locator('body > header');
const toolbar = (page: Page, locale: 'en' | 'ar' = 'en') =>
  page.getByRole('region', { name: message(locale, 'Reader.toolbar') });
const box = async (locator: ReturnType<Page['locator']>) => {
  const b = await locator.boundingBox();
  if (!b) throw new Error('not on screen');
  return b;
};

test.describe('wide screens', () => {
  test.use({ viewport: { width: 1920, height: 1000 } });

  test('the header stays at the top while the Mushaf scrolls; the toolbar and columns stick below it, at the edges', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/2/');
    await hydrated(page);
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 1500);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(5000);

    const top = await box(header(page));
    expect(top.y).toBe(0);
    await expect(
      header(page).getByRole('navigation', { name: message('en', 'Header.nav') }),
    ).toBeInViewport();
    const below = top.y + top.height;
    expect(Math.abs((await box(toolbar(page))).y - below)).toBeLessThan(1);

    // The columns: flush with the window's edges, from the header down.
    const start = await box(page.locator('#surahs-panel'));
    const end = await box(page.locator('#reciters-panel'));
    expect(start.x).toBe(0);
    expect(Math.abs(end.x + end.width - 1920)).toBeLessThan(1);
    expect(Math.abs(start.y - below)).toBeLessThan(1);
    expect(Math.abs(end.y - below)).toBeLessThan(1);
    expect(problems).toEqual([]);
  });

  test('in Arabic the Surahs are at the right edge and the Reciters at the left', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/ar/quran/18/');
    await hydrated(page);
    const start = await box(page.locator('#surahs-panel'));
    const end = await box(page.locator('#reciters-panel'));
    expect(Math.abs(start.x + start.width - 1920)).toBeLessThan(1);
    expect(end.x).toBe(0);
    // The toolbar's buttons sit at their panel's side, named.
    const surahsButton = toolbar(page, 'ar').getByRole('button', { name: 'السور' });
    const recitersButton = toolbar(page, 'ar').getByRole('button', { name: 'القرّاء' });
    await expect(surahsButton).toHaveText('السور');
    await expect(recitersButton).toHaveText('القرّاء');
    expect((await box(surahsButton)).x).toBeGreaterThan((await box(recitersButton)).x);
  });

  test('the volume appears once something plays, and sets the player’s volume', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    const volume = header(page).getByRole('group', { name: 'Volume' });
    // Nothing to play yet: no control that would do nothing.
    await expect(volume).toHaveCount(0);

    await page.getByRole('button', { name: 'Listen to Surah Al-Ikhlaas' }).click();
    await expect(volume).toBeVisible();
    const slider = volume.getByRole('slider', { name: 'Volume' });
    await slider.fill('30');
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('suhuf.player') ?? '{}')))
      .toMatchObject({ volume: 0.3, muted: false });
    await volume.getByRole('button', { name: 'Mute' }).click();
    await expect(volume.getByRole('button', { name: 'Unmute' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(slider).toHaveValue('0');
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('suhuf.player') ?? '{}')))
      .toMatchObject({ volume: 0.3, muted: true });
    await volume.getByRole('button', { name: 'Unmute' }).click();
    await expect(slider).toHaveValue('30');
    await expectNoAxeViolations(page);
    expect(problems).toEqual([]);
  });
});

test.describe('tablets and phones', () => {
  test('the panel buttons are named on screen; the volume stays with the full player', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.setViewportSize({ width: 768, height: 1000 });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    await expect(toolbar(page).getByRole('button', { name: 'Surahs' })).toHaveText('Surahs');
    await expect(toolbar(page).getByRole('button', { name: 'Reciters' })).toHaveText('Reciters');
    await page.getByRole('button', { name: 'Listen to Surah Al-Ikhlaas' }).click();
    await expect(page.locator('[data-player-docked]')).toBeVisible();
    // Below 900px the header has no volume: phones keep their own buttons.
    await expect(header(page).getByRole('group', { name: 'Volume' })).toBeHidden();

    // A phone: the name under the icon; the smallest phones keep it for screen readers only.
    await page.setViewportSize({ width: 390, height: 800 });
    const surahsButton = toolbar(page).getByRole('button', { name: 'Surahs' });
    await expect(surahsButton.getByText('Surahs')).toBeVisible();
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(surahsButton).toBeVisible();
    // Screen-reader only: a 1px box, not a name on screen.
    expect((await box(surahsButton.getByText('Surahs'))).width).toBeLessThanOrEqual(1);
    // Still in one row, stuck below the pinned header once the text scrolls.
    await page.evaluate(() => window.scrollBy(0, 1200));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(600);
    const bar = await box(toolbar(page));
    expect(bar.height).toBeLessThan(80);
    const top = await box(header(page));
    expect(Math.abs(bar.y - (top.y + top.height))).toBeLessThan(1);
    await surahsButton.click();
    await expect(page.getByRole('dialog', { name: 'Surahs' })).toBeVisible();
  });
});
