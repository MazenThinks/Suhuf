import { expect, type Locator, type Page, test } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { hydrated, message, savePreferences } from './helpers';
import { mockSources } from './mock-sources';

/**
 * The Quran workspace (spec §4.2, design system §5): Surahs, the text, Reciters. Columns beside the
 * text from 1440px, each collapsible and remembered, in equal outer tracks so the text never moves;
 * drawers below that.
 */

const APP_SCRIPTS = /\/_next\/static\/.+\.js(\?.*)?$/;
const surahs = (page: Page) => page.locator('#surahs-panel');
/** Waits for a drawer to finish sliding in. */
const settled = (drawer: Locator) =>
  drawer.evaluate((element) => Promise.all(element.getAnimations().map((a) => a.finished)));
const reciters = (page: Page) => page.locator('#reciters-panel');

test.describe('wide screens', () => {
  test.use({ viewport: { width: 1440, height: 800 } });

  test('three columns: the Surahs, the text, the reciters; the open Surah marked', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    // The Reciters column starts collapsed (2026-12-18): this reader opened it before.
    await savePreferences(context, { translation: null, recitersPanel: true });
    await page.goto('/en/quran/36/');
    await hydrated(page);
    await expect(surahs(page)).toBeVisible();
    await expect(reciters(page)).toBeVisible();
    // Landmarks beside the main text, not inside it.
    await expect(page.getByRole('complementary', { name: 'Surahs' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Reciters' })).toBeVisible();
    await expect(page.locator('main #surahs-panel')).toHaveCount(0);
    const current = surahs(page).locator('[aria-current="page"]');
    await expect(current).toHaveCount(1);
    await expect(current).toContainText('Yaseen');
    await expect(current).toBeInViewport();
    // Each English name is followed by " – " and the Arabic name in Thuluth (owner, 2026-12-20),
    // hidden from screen readers: the link reads once, in English.
    await expect(surahs(page).locator('[aria-hidden="true"] [lang="ar"].font-surah')).toHaveCount(
      114,
    );
    await expect(current.locator('[aria-hidden="true"] [lang="ar"]')).toHaveText('يس');
    await expect(current).toHaveAccessibleName(/^36\s*Yaseen$/);

    // Search, Makki or Madani; the Hizb list, then back to the Surahs.
    await surahs(page).getByRole('searchbox').fill('kahf');
    await expect(surahs(page).getByRole('status')).toHaveText('1 Surah');
    await surahs(page).getByRole('searchbox').fill('');
    await surahs(page).getByRole('radio', { name: 'Madani' }).check({ force: true });
    await expect(surahs(page).getByRole('status')).toHaveText('28 Surahs');
    await surahs(page).getByRole('radio', { name: 'All' }).check({ force: true });
    await surahs(page).getByRole('radio', { name: 'Hizb' }).check({ force: true });
    await expect(surahs(page).getByRole('status')).toHaveText('120 shown');
    await surahs(page).getByRole('radio', { name: 'Surahs' }).check({ force: true });

    // Moving to another Surah: the column stays (same element, same scroll), the mark moves.
    await surahs(page).evaluate((element) => {
      element.setAttribute('data-test-kept', 'yes');
    });
    await surahs(page)
      .getByRole('link', { name: /Ar-Rahmaan/ })
      .click();
    await expect(page).toHaveURL(/\/en\/quran\/55\/$/);
    await expect(surahs(page)).toHaveAttribute('data-test-kept', 'yes');
    await expect(current).toContainText('Ar-Rahmaan');
    expect(problems).toEqual([]);
  });

  test('each column collapses, focus collapses both; remembered from the first paint', async ({
    page,
  }) => {
    await page.goto('/en/quran/1/');
    await hydrated(page);
    const surahsToggle = page.getByRole('button', { name: 'Surahs', exact: true });
    const recitersToggle = page.getByRole('button', { name: 'Reciters', exact: true });
    const focus = page.getByRole('button', { name: 'Focus on the text' });
    // The Surahs beside the text; the Reciters collapsed until the reader asks for them.
    await expect(surahsToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(recitersToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(reciters(page)).toBeHidden();
    await expect(focus).toHaveAttribute('aria-pressed', 'false');

    await recitersToggle.click();
    await expect(reciters(page)).toBeVisible();
    await page.getByRole('button', { name: 'Hide the Surahs' }).click();
    await expect(surahs(page)).toBeHidden();
    await expect(reciters(page)).toBeVisible();
    await expect(surahsToggle).toHaveAttribute('aria-expanded', 'false');
    await surahsToggle.click();
    await expect(surahs(page)).toBeVisible();
    await recitersToggle.click();
    await expect(reciters(page)).toBeHidden();
    await recitersToggle.click();
    await expect(reciters(page)).toBeVisible();

    await focus.click();
    await expect(focus).toHaveAttribute('aria-pressed', 'true');
    await expect(surahs(page)).toBeHidden();
    await expect(reciters(page)).toBeHidden();

    // Without the app's scripts, only the head script runs: the columns are already collapsed.
    await page.route(APP_SCRIPTS, (route) => route.abort());
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-surahs-panel', 'closed');
    await expect(page.locator('html')).not.toHaveAttribute('data-reciters-panel', 'open');
    await expect(surahs(page)).toBeHidden();
    await expect(reciters(page)).toBeHidden();
    await page.unroute(APP_SCRIPTS);
    await page.reload();
    await hydrated(page);
    await page.getByRole('button', { name: 'Focus on the text' }).click();
    await expect(surahs(page)).toBeVisible();
    await expect(reciters(page)).toBeVisible();
  });

  test('the text stays in the middle of the window while the columns open and close', async ({
    page,
  }) => {
    await savePreferences(page.context(), { translation: null });
    await page.goto('/en/quran/67/');
    await hydrated(page);
    const middle = async (selector: string) => {
      const box = await page.locator(selector).first().boundingBox();
      return Math.round((box?.x ?? 0) + (box?.width ?? 0) / 2);
    };
    const surahsToggle = page.getByRole('button', { name: 'Surahs', exact: true });
    const recitersToggle = page.getByRole('button', { name: 'Reciters', exact: true });
    // The Mushaf page, then the Ayahs one per line: at the window's middle with the Surahs column
    // only, both columns, the Reciters only, and none.
    for (const [mode, selector] of [
      ['Mushaf flow', '[data-page]'],
      ['Ayah per line', '#ayah-67-1'],
    ] as const) {
      await page.getByRole('radio', { name: mode }).check({ force: true });
      await expect(surahs(page)).toBeVisible();
      expect(await middle(selector), `${mode}, the Surahs`).toBe(720);
      await recitersToggle.click();
      await expect(reciters(page)).toBeVisible();
      expect(await middle(selector), `${mode}, both`).toBe(720);
      await surahsToggle.click();
      await expect(surahs(page)).toBeHidden();
      expect(await middle(selector), `${mode}, the Reciters`).toBe(720);
      await recitersToggle.click();
      await expect(reciters(page)).toBeHidden();
      expect(await middle(selector), `${mode}, none`).toBe(720);
      await surahsToggle.click();
    }
  });

  test('the Surah index: the list fills the page, with the reciter beside it', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { recitersPanel: true });
    await page.goto('/en/quran/surahs/');
    await hydrated(page, 'main input[type="search"]');
    await expect(surahs(page)).toHaveCount(0);
    await expect(reciters(page)).toBeVisible();
    await expect(reciters(page).getByRole('listbox', { name: 'Reciters by name' })).toBeVisible();
    // Collapsed here, the reciter line brings the column back, at its search.
    await page.getByRole('button', { name: 'Hide the reciters' }).click();
    await expect(reciters(page)).toBeHidden();
    await page.getByRole('button', { name: 'Recited by Mishary Alafasi Change' }).click();
    await expect(reciters(page)).toBeVisible();
    await expect(reciters(page).getByRole('searchbox')).toBeFocused();
  });

  test('the reciter list is one listbox: arrows, Home and End, a letter, Enter; one Tab stop', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null, recitersPanel: true });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    const change = reciters(page).getByRole('button', { name: 'Change reciter' });
    await change.click();
    const list = reciters(page).getByRole('listbox', { name: 'Reciters by name' });
    await expect(list).toHaveAccessibleDescription(message('en', 'Reciters.listKeys'));
    // Its sections are groups, named by their headers.
    await expect(list.getByRole('group', { name: 'Featured reciters' })).toBeVisible();
    // One Tab stop: the reciter chosen now.
    await expect(list.locator('[role="option"][tabindex="0"]')).toHaveCount(1);
    const focused = list.locator('[role="option"]:focus');

    // Down from the search: into the list, at the reciter chosen now.
    await reciters(page).getByRole('searchbox').focus();
    await page.keyboard.press('ArrowDown');
    await expect(focused).toHaveAttribute('aria-selected', 'true');
    await expect(focused).toContainText('Mishary Alafasi');
    await page.keyboard.press('ArrowDown');
    await expect(focused).toContainText('Abdulbasit Abdulsamad');
    await page.keyboard.press('End');
    await expect(focused).toContainText('Zaki Daghistani');
    await page.keyboard.press('Home');
    await expect(focused).toContainText('Mishary Alafasi');
    // A letter: the next name that begins with it.
    await page.keyboard.press('s');
    await expect(focused).toContainText('Saad Al-Ghamdi');
    // Moving through the list never moves the text beside it.
    const before = await page.evaluate(() => window.scrollY);
    await page.keyboard.press('PageDown');
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(focused).toHaveCount(1);
    // Enter chooses.
    await page.keyboard.press('Home');
    await page.keyboard.press('s');
    await page.keyboard.press('Enter');
    await expect(reciters(page).getByRole('region', { name: 'Your reciter' })).toContainText(
      'Saad Al-Ghamdi',
    );
    // Chosen (one recording): the list closes, and focus is back on the button that opened it.
    await expect(list).toHaveCount(0);
    await expect(change).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(list.getByRole('option', { selected: true }).first()).toContainText(
      'Saad Al-Ghamdi',
    );
    expect(problems).toEqual([]);
  });

  test('names in the interface language; in English, each Surah name adds its Arabic in Thuluth', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null, recitersPanel: true });
    await page.goto('/ar/quran/112/');
    await hydrated(page);
    await reciters(page)
      .getByRole('button', { name: message('ar', 'Workspace.changeReciter') })
      .click();
    await expect(reciters(page).getByRole('listbox')).toContainText('مشاري العفاسي');
    await expect(reciters(page)).not.toContainText('Mishary');
    await expect(surahs(page).locator('[aria-current="page"]')).toHaveText(/الإخلاص/);
    await expect(surahs(page)).not.toContainText('Al-Ikhlaas');
    await page.goto('/en/quran/112/');
    await hydrated(page);
    await reciters(page).getByRole('button', { name: 'Change reciter' }).click();
    await expect(reciters(page).getByRole('listbox')).toContainText('Mishary Alafasi');
    await expect(reciters(page)).not.toContainText('مشاري');
    // The Arabic beside an English Surah name (owner, 2026-12-20) is calligraphy, not a second
    // label: hidden from screen readers, so the row's name is English only.
    const current = surahs(page).locator('[aria-current="page"]');
    await expect(current).toContainText('Al-Ikhlaas');
    await expect(current.locator('[aria-hidden="true"] [lang="ar"].font-surah')).toHaveText(
      'الإخلاص',
    );
    await expect(current).toHaveAccessibleName(/^112\s*Al-Ikhlaas$/);
  });

  for (const locale of ['en', 'ar'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`${locale}, ${colorScheme}: no axe violations with both columns`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await savePreferences(page.context(), { translation: null, recitersPanel: true });
        await page.goto(`/${locale}/quran/18/`);
        await hydrated(page);
        await page.evaluate((theme) => {
          document.documentElement.dataset.theme = theme;
        }, colorScheme);
        // The reciter list open too, so it is checked.
        await reciters(page)
          .getByRole('button', { name: message(locale, 'Workspace.changeReciter') })
          .click();
        await expect(reciters(page).getByRole('searchbox')).toBeVisible();
        await expect(surahs(page).getByRole('searchbox')).toBeVisible();
        await expectNoAxeViolations(page);
      });
    }
  }
});

test.describe('laptops', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('below 1440px the panels open as drawers over the text, which stays where it is', async ({
    page,
  }) => {
    await savePreferences(page.context(), { translation: null });
    await page.goto('/en/quran/67/');
    await hydrated(page);
    const sheet = page.locator('[data-page]').first();
    const middle = async () => {
      const box = await sheet.boundingBox();
      return Math.round((box?.x ?? 0) + (box?.width ?? 0) / 2);
    };
    // No columns beside the text, and no "Focus on the text" (there is nothing to fold away).
    await expect(surahs(page)).toBeHidden();
    await expect(reciters(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Focus on the text' })).toBeHidden();
    expect(await middle()).toBe(640);
    for (const [name, title] of [
      ['Surahs', 'Surahs'],
      ['Reciters', 'Reciters'],
    ] as const) {
      await page.getByRole('button', { name, exact: true }).click();
      const drawer = page.getByRole('dialog', { name: title });
      await expect(drawer).toBeVisible();
      await settled(drawer);
      expect(await middle(), `with the ${name} drawer`).toBe(640);
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      expect(await middle()).toBe(640);
    }
  });
});

test.describe('phones and tablets', () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test('the Surahs open as a drawer; a Surah picked closes it', async ({ page }) => {
    const problems = watchConsole(page);
    await savePreferences(page.context(), { translation: null });
    await page.goto('/ar/quran/2/');
    await hydrated(page);
    // No columns beside the text.
    await expect(surahs(page)).toBeHidden();
    await expect(reciters(page)).toBeHidden();
    const trigger = page.getByRole('button', { name: 'السور', exact: true });
    await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    await trigger.click();
    const drawer = page.getByRole('dialog', { name: 'السور' });
    await expect(drawer).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    // Along the start edge: the right one in Arabic.
    await settled(drawer);
    const box = await drawer.boundingBox();
    expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(390);
    // The phone's keyboard stays down: the search is not focused for the reader.
    await expect(drawer.getByRole('searchbox')).not.toBeFocused();
    await expect(drawer.locator('[aria-current="page"]')).toContainText('البقرة');
    await expectNoAxeViolations(page);

    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await drawer.getByRole('link', { name: /يس/ }).first().click();
    await expect(page).toHaveURL(/\/ar\/quran\/36\/$/);
    await expect(drawer).toBeHidden();
    expect(problems).toEqual([]);
  });

  test('the reciters open as a drawer; a Sheikh with several recordings offers them', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    const toggle = page.getByRole('button', { name: 'Reciters', exact: true });
    await expect(toggle).toHaveAttribute('aria-haspopup', 'dialog');
    await toggle.click();
    const drawer = page.getByRole('dialog', { name: 'Reciters' });
    await expect(drawer).toBeVisible();
    const yourReciter = drawer.getByRole('region', { name: 'Your reciter' });
    await expect(yourReciter).toContainText('Mishary Alafasi');
    // Along the end edge: the right one in English.
    await settled(drawer);
    const box = await drawer.boundingBox();
    expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(390);

    // One recording: chosen, and the drawer closes.
    const change = drawer.getByRole('button', { name: 'Change reciter' });
    await change.click();
    await drawer.getByRole('searchbox').fill('saad');
    await drawer.getByRole('option', { name: /Saad Al-Ghamdi/ }).click();
    await expect(drawer).toBeHidden();

    // Several: the drawer stays, at the choice between them.
    await toggle.click();
    await expect(yourReciter).toContainText('Saad Al-Ghamdi');
    await change.click();
    await drawer.getByRole('searchbox').fill('minshawi');
    await drawer.getByRole('option', { name: /Minshawi/ }).click();
    await expect(drawer).toBeVisible();
    const recording = drawer.getByRole('group', { name: 'Recording' });
    await expect(recording.getByRole('radio', { name: 'Murattal' })).toBeFocused();
    await recording.getByRole('radio', { name: 'Mujawwad' }).check({ force: true });
    await expectNoAxeViolations(page);
    await drawer.getByRole('button', { name: 'Close' }).click();
    await expect(drawer).toBeHidden();
    await expect(toggle).toBeFocused();
    await toggle.click();
    await expect(yourReciter).toContainText('Mohammed Siddiq Al-Minshawi');
  });

  for (const mode of ['flow', 'lines'] as const) {
    test(`the toolbar keeps one row on a 320px phone (${mode}, with the translation switch in lines)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await savePreferences(page.context(), { ayahDisplay: mode });
      await page.goto('/ar/quran/2/');
      await hydrated(page);
      const toolbar = page.getByRole('region', { name: message('ar', 'Reader.toolbar') });
      await expect(
        toolbar.getByRole('button', { name: message('ar', 'Reader.showTranslation') }),
      ).toHaveCount(mode === 'lines' ? 1 : 0);
      const box = await toolbar.boundingBox();
      expect(box?.height ?? 0).toBeLessThan(70);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    });
  }
});
