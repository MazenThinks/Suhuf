import type { Locator, Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import {
  bar,
  chooseMode,
  hydrated,
  message,
  reciterDropdown,
  reciterPicker,
  savePreferences,
  toolbar,
} from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

/**
 * The Quran workspace (spec §4.2, design system §5): the Surahs and the text. The column beside the
 * text from 1440px, collapsible and remembered, in equal outer tracks so the text never moves; a
 * drawer below that. Who recites is chosen in the player bar (the owner's ninth pass, 2026-12-20,
 * in place of a Reciters column).
 */

const APP_SCRIPTS = /\/_next\/static\/.+\.js(\?.*)?$/;
const surahs = (page: Page) => page.locator('#surahs-panel');
/** Waits for a drawer to finish sliding in. */
const settled = (drawer: Locator) =>
  drawer.evaluate((element) => Promise.all(element.getAnimations().map((a) => a.finished)));

test.describe('wide screens', () => {
  test.use({ viewport: { width: 1440, height: 800 } });

  test('the Surahs beside the text, the open Surah marked; no Reciters column', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/36/');
    await hydrated(page);
    await expect(surahs(page)).toBeVisible();
    // A landmark beside the main text, not inside it; the reciter is chosen in the player bar.
    await expect(page.getByRole('complementary', { name: 'Surahs' })).toBeVisible();
    await expect(page.getByRole('complementary')).toHaveCount(1);
    await expect(toolbar(page).getByRole('button', { name: 'Reciters' })).toHaveCount(0);
    await expect(page.locator('main #surahs-panel')).toHaveCount(0);
    const current = surahs(page).locator('[aria-current="page"]');
    await expect(current).toHaveCount(1);
    await expect(current).toContainText('Yaseen');
    await expect(current).toBeInViewport();
    // Each English name is followed by " – " and the Surah's title as its header draws it (the
    // owner's tenth pass), hidden from screen readers: the link reads once, in English.
    await expect(surahs(page).locator('[aria-hidden="true"] .surah-calligraphy')).toHaveCount(114);
    await expect(current.locator('[aria-hidden="true"] .surah-calligraphy')).toHaveCSS(
      'mask-image',
      /\/surah-names\/036\.svg/,
    );
    await expect(current).toHaveAccessibleName(/^36\s*Yaseen$/);
    // Compact: the rows keep one height, the calligraphy inside its row.
    const heights = await surahs(page)
      .locator('li.surah-row')
      .evaluateAll((rows) => [
        ...new Set(rows.slice(0, 20).map((r) => r.getBoundingClientRect().height)),
      ]);
    expect(heights).toHaveLength(1);

    // Search, Makki or Madani; the Hizb list, then back to the Surahs.
    await surahs(page).getByRole('searchbox').fill('kahf');
    await expect(surahs(page).getByRole('status')).toHaveText('1 Surah');
    await surahs(page).getByRole('searchbox').fill('');
    await surahs(page).getByRole('radio', { name: 'Madani' }).check({ force: true });
    await expect(surahs(page).getByRole('status')).toHaveText('28 Surahs');
    await surahs(page).getByRole('radio', { name: 'All' }).check({ force: true });
    await surahs(page).getByRole('radio', { name: 'Hizb' }).check({ force: true });
    await expect(surahs(page).getByRole('status')).toHaveText('120 shown');
    // Every list draws its Surahs one way (the owner's eleventh pass): the header's calligraphy,
    // the same size in every row, never a font.
    const hizb = surahs(page).locator('li.surah-row');
    await expect(hizb.first().locator('[aria-hidden="true"] .surah-calligraphy')).toHaveCSS(
      'mask-image',
      /\/surah-names\/001\.svg/,
    );
    await expect(hizb.first()).toContainText('Al-Faatiha');
    await expect(surahs(page).locator('.font-surah')).toHaveCount(0);
    const titleHeights = await surahs(page)
      .locator('.surah-calligraphy')
      .evaluateAll((titles) => [
        ...new Set(titles.slice(0, 8).map((title) => title.getBoundingClientRect().height)),
      ]);
    expect(titleHeights).toHaveLength(1);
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

  test('the Surahs column collapses; remembered from the first paint', async ({ page }) => {
    await page.goto('/en/quran/1/');
    await hydrated(page);
    const surahsToggle = page.getByRole('button', { name: 'Surahs', exact: true });
    await expect(surahsToggle).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('button', { name: 'Hide the Surahs' }).click();
    await expect(surahs(page)).toBeHidden();
    await expect(surahsToggle).toHaveAttribute('aria-expanded', 'false');
    await surahsToggle.click();
    await expect(surahs(page)).toBeVisible();
    await surahsToggle.click();
    await expect(surahs(page)).toBeHidden();

    // Without the app's scripts, only the head script runs: the column is already collapsed.
    await page.route(APP_SCRIPTS, (route) => route.abort());
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-surahs-panel', 'closed');
    await expect(surahs(page)).toBeHidden();
    await page.unroute(APP_SCRIPTS);
    await page.reload();
    await hydrated(page);
    await surahsToggle.click();
    await expect(surahs(page)).toBeVisible();
  });

  test('the text stays in the middle of the window while the column opens and closes', async ({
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
    // The Mushaf page, then the Ayahs one per line: at the window's middle with the Surahs column
    // and without it.
    for (const [mode, selector] of [
      ['flow', '[data-page]'],
      ['lines', '#ayah-67-1'],
    ] as const) {
      await chooseMode(page, mode);
      await expect(surahs(page)).toBeVisible();
      expect(await middle(selector), `${mode}, the Surahs`).toBe(720);
      await surahsToggle.click();
      await expect(surahs(page)).toBeHidden();
      expect(await middle(selector), `${mode}, none`).toBe(720);
      await surahsToggle.click();
    }
  });

  test('the Surah index: the list fills the page; its reciter line opens the picker under it', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await page.goto('/en/quran/surahs/');
    await hydrated(page, 'main input[type="search"]');
    await expect(surahs(page)).toHaveCount(0);
    await expect(page.getByRole('complementary')).toHaveCount(0);
    const line = page.getByRole('button', { name: 'Recited by Mishary Alafasi Change' });
    await expect(line).toHaveAttribute('aria-expanded', 'false');
    await line.click();
    await expect(line).toHaveAttribute('aria-expanded', 'true');
    const picker = page.getByRole('region', { name: 'Your reciter' });
    // No Surah here: every Sheikh, the list open.
    await expect(picker.getByRole('listbox', { name: 'Reciters by name' })).toBeVisible();
    await picker.getByRole('searchbox').fill('saad');
    await picker.getByRole('option', { name: /Saad Al-Ghamdi/ }).click();
    const chosen = page.getByRole('button', { name: 'Recited by Saad Al-Ghamdi Change' });
    await expect(chosen).toBeVisible();
    await chosen.click();
    await expect(picker).toHaveCount(0);
  });

  test('the reciter list is one listbox: arrows, Home and End, a letter, Enter; one Tab stop', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    const picker = await reciterPicker(page);
    // A dropdown showing who recites now (the owner's eleventh pass).
    const change = reciterDropdown(picker);
    await expect(change).toHaveAccessibleName('Your reciter Mishary Alafasi');
    await expect(change).toHaveAttribute('aria-expanded', 'false');
    await change.click();
    await expect(change).toHaveAttribute('aria-expanded', 'true');
    // Opened from the keyboard or a mouse, the search takes focus.
    await expect(picker.getByRole('searchbox')).toBeFocused();
    const list = picker.getByRole('listbox', { name: 'Reciters by name' });
    await expect(list).toHaveAccessibleDescription(message('en', 'Reciters.listKeys'));
    // Its sections are groups, named by their headers.
    await expect(list.getByRole('group', { name: 'Selected' })).toBeVisible();
    // One Tab stop: the reciter chosen now.
    await expect(list.locator('[role="option"][tabindex="0"]')).toHaveCount(1);
    const focused = list.locator('[role="option"]:focus');

    // Down from the search: into the list, at the reciter chosen now.
    await picker.getByRole('searchbox').focus();
    await page.keyboard.press('ArrowDown');
    await expect(focused).toHaveAttribute('aria-selected', 'true');
    await expect(focused).toContainText('Mishary Alafasi');
    // Then the featured Sheikhs (content/featured.json), pinned under the one chosen, above the
    // letters.
    await expect(list.getByRole('group', { name: 'Featured' })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(focused).toContainText('Abdulbasit Abdulsamad');
    await expect(list.getByRole('group', { name: 'Featured' }).getByRole('option')).toHaveCount(7);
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
    await expect(picker).toContainText('Saad Al-Ghamdi');
    // Chosen (one recording): the list closes, focus is back on the button that opened it, and the
    // bar stays open around it.
    await expect(list).toHaveCount(0);
    await expect(change).toBeFocused();
    await expect(change).toHaveAccessibleName('Your reciter Saad Al-Ghamdi');
    await expect(bar(page)).toHaveAttribute('data-player-expanded', '');
    // What the bar's play button plays is now recited by the Sheikh chosen.
    await expect(bar(page).locator('[data-player-main]')).toContainText('Saad Al-Ghamdi');
    await page.keyboard.press('Enter');
    await expect(list.getByRole('option', { selected: true }).first()).toContainText(
      'Saad Al-Ghamdi',
    );
    // Escape closes the dropdown alone: focus back on its button, the bar still open.
    await page.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    await expect(change).toBeFocused();
    await expect(bar(page)).toHaveAttribute('data-player-expanded', '');
    // A press outside the dropdown (in the bar) closes it too.
    await change.click();
    await expect(list).toBeVisible();
    await bar(page).getByRole('heading', { name: 'Range', exact: true }).click();
    await expect(list).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('names in the interface language; each Surah row shows its title as its header draws it', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/ar/quran/112/');
    await hydrated(page);
    let picker = await reciterPicker(page, 'ar');
    await expect(reciterDropdown(picker, 'ar')).toHaveAccessibleName(
      'القارئ المختار مشاري العفاسي',
    );
    await reciterDropdown(picker, 'ar').click();
    await expect(picker.getByRole('listbox')).toContainText('مشاري العفاسي');
    await expect(picker).not.toContainText('Mishary');
    // In Arabic the calligraphy is the row's only visible name: the link is named in text for
    // screen readers (and the browser's find), once.
    await expect(surahs(page).locator('[aria-current="page"]')).toHaveAccessibleName(
      /^١١٢\s*الإخلاص$/,
    );
    await expect(
      surahs(page).locator('[aria-current="page"] [aria-hidden="true"] .surah-calligraphy'),
    ).toHaveCSS('mask-image', /\/surah-names\/112\.svg/);
    await expect(surahs(page)).not.toContainText('Al-Ikhlaas');
    await page.goto('/en/quran/112/');
    await hydrated(page);
    picker = await reciterPicker(page);
    await reciterDropdown(picker).click();
    await expect(picker.getByRole('listbox')).toContainText('Mishary Alafasi');
    await expect(picker).not.toContainText('مشاري');
    // The calligraphy beside an English Surah name is decoration, not a second label: hidden from
    // screen readers, so the row's name is English only.
    const current = surahs(page).locator('[aria-current="page"]');
    await expect(current).toContainText('Al-Ikhlaas');
    await expect(current.locator('[aria-hidden="true"] .surah-calligraphy')).toHaveCSS(
      'mask-image',
      /\/surah-names\/112\.svg/,
    );
    await expect(current).toHaveAccessibleName(/^112\s*Al-Ikhlaas$/);
  });

  for (const locale of ['en', 'ar'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`${locale}, ${colorScheme}: no axe violations with the column and the reciter list`, async ({
        page,
        context,
      }) => {
        await mockSources(context);
        await page.emulateMedia({ colorScheme });
        await savePreferences(context, { translation: null });
        await page.goto(`/${locale}/quran/18/`);
        await hydrated(page);
        await page.evaluate((theme) => {
          document.documentElement.dataset.theme = theme;
        }, colorScheme);
        // The bar expanded with the reciter list open, so they are checked too.
        const picker = await reciterPicker(page, locale);
        await reciterDropdown(picker, locale).click();
        await expect(picker.getByRole('searchbox')).toBeVisible();
        await expect(surahs(page).getByRole('searchbox')).toBeVisible();
        await expectNoAxeViolations(page);
      });
    }
  }
});

test.describe('laptops', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('below 1440px the Surahs float along the start edge, over the text, which stays where it is', async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await savePreferences(page.context(), { translation: null });
    await page.goto('/en/quran/67/');
    await hydrated(page);
    const sheet = page.locator('[data-page]').first();
    const middle = async () => {
      const box = await sheet.boundingBox();
      return Math.round((box?.x ?? 0) + (box?.width ?? 0) / 2);
    };
    // Folded behind a handle on the start edge (the left one in English); no button in the
    // reader's toolbar, no column beside the text.
    const handle = page.getByRole('button', { name: 'Surahs', exact: true });
    await expect(handle).toHaveCount(1);
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
    expect(Math.round((await handle.boundingBox())?.x ?? -1)).toBe(0);
    await expect(surahs(page)).toBeHidden();
    expect(await middle()).toBe(640);

    // A pointer resting on the handle opens them, the handle on their outer edge; not a dialog.
    await handle.hover();
    await expect(surahs(page)).toBeVisible();
    await expect(handle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(surahs(page).locator('[aria-current="page"]')).toContainText('Al-Mulk');
    // (Once it has slid out.)
    await expect.poll(async () => Math.round((await surahs(page).boundingBox())?.x ?? -1)).toBe(0);
    const panel = await surahs(page).boundingBox();
    expect(Math.round((await handle.boundingBox())?.x ?? -1)).toBe(Math.round(panel?.width ?? 0));
    expect(await middle(), 'with the Surahs').toBe(640);
    await expectNoAxeViolations(page);
    // The pointer leaving folds them.
    await page.mouse.move(640, 400);
    await expect(surahs(page)).toBeHidden();

    // A press keeps them open without the pointer; Escape folds them, and they stay folded under
    // the pointer until it leaves (WCAG 1.4.13).
    await handle.click();
    await page.mouse.move(1000, 760);
    await page.waitForTimeout(600);
    await expect(surahs(page)).toBeVisible();
    await handle.hover();
    await page.keyboard.press('Escape');
    await expect(surahs(page)).toBeHidden();
    await page.waitForTimeout(300);
    await expect(surahs(page)).toBeHidden();
    // A press elsewhere folds them.
    await page.mouse.move(1000, 760);
    await handle.click();
    await expect(surahs(page)).toBeVisible();
    await page.mouse.click(1000, 760);
    await expect(surahs(page)).toBeHidden();
    // A Surah picked: the page moves, and they fold.
    await handle.click();
    await surahs(page)
      .getByRole('link', { name: /Al-Ikhlaas/ })
      .click();
    await expect(page).toHaveURL(/\/en\/quran\/112\/$/);
    await expect(surahs(page)).toBeHidden();
    expect(problems).toEqual([]);
  });

  test('keyboard focus opens them; in Arabic they fold along the right edge', async ({ page }) => {
    await savePreferences(page.context(), { translation: null });
    await page.goto('/ar/quran/2/');
    await hydrated(page);
    const handle = page.getByRole('button', { name: 'السور', exact: true });
    const box = await handle.boundingBox();
    expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(1280);
    // The player's rail at the other edge, the left one in Arabic, 12px in.
    await expect(bar(page)).toHaveAttribute('data-player-edge', '');
    expect(Math.round((await bar(page).boundingBox())?.x ?? -1)).toBe(12);
    await expect(surahs(page)).toBeHidden();
    // Keyboard focus opens them (as the player bar) and holds them open inside; Escape folds them,
    // focus going back to the handle, where it stays folded.
    await handle.focus();
    await expect(surahs(page)).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(
      surahs(page).getByRole('button', { name: message('ar', 'Workspace.hideSurahs') }),
    ).toBeFocused();
    // (Once it has slid out.)
    await expect
      .poll(async () => {
        const panel = await surahs(page).boundingBox();
        return Math.round((panel?.x ?? 0) + (panel?.width ?? 0));
      })
      .toBe(1280);
    await page.keyboard.press('Escape');
    await expect(surahs(page)).toBeHidden();
    await expect(handle).toBeFocused();
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
  });
});

test.describe('phones and tablets', () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test('the Surahs open as a drawer; a Surah picked closes it', async ({ page }) => {
    const problems = watchConsole(page);
    await savePreferences(page.context(), { translation: null });
    await page.goto('/ar/quran/2/');
    await hydrated(page);
    // No column beside the text.
    await expect(surahs(page)).toBeHidden();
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

  test.describe('touch', () => {
    test.use({ hasTouch: true, isMobile: true });

    test('the reciter picker in the bar: a tap opens it; a Sheikh with several recordings offers them', async ({
      page,
      context,
    }) => {
      await mockSources(context);
      await savePreferences(context, { translation: null });
      await page.goto('/en/quran/112/');
      await hydrated(page);
      const title = bar(page).getByRole('button', { name: /^Player controls/ });
      await title.tap();
      await expect(title).toHaveAttribute('aria-expanded', 'true');
      const picker = bar(page).getByRole('region', { name: 'Your reciter' });
      await expect(picker).toContainText('Mishary Alafasi');

      // A tap opens the list without the phone's keyboard: the search is not focused.
      const change = reciterDropdown(picker);
      await change.tap();
      await expect(picker.getByRole('searchbox')).not.toBeFocused();
      await picker.getByRole('searchbox').fill('saad');
      await picker.getByRole('option', { name: /Saad Al-Ghamdi/ }).tap();
      // One recording: chosen, the list closes, the bar stays open.
      await expect(picker).toContainText('Saad Al-Ghamdi');
      await expect(picker.getByRole('listbox')).toHaveCount(0);
      await expect(title).toHaveAttribute('aria-expanded', 'true');

      // Several: the choice between them, focused.
      await change.tap();
      await picker.getByRole('searchbox').fill('minshawi');
      await picker.getByRole('option', { name: /Minshawi/ }).tap();
      const recording = picker.getByRole('group', { name: 'Recording' });
      await expect(recording.getByRole('radio', { name: 'Murattal' })).toBeFocused();
      await recording.getByRole('radio', { name: 'Mujawwad' }).check({ force: true });
      await expectNoAxeViolations(page);
      // A tap on its title folds the bar; opened again, the choice is there.
      await title.tap();
      await expect(title).toHaveAttribute('aria-expanded', 'false');
      await title.tap();
      await expect(picker).toContainText('Mohammed Siddiq Al-Minshawi');
      await expect(recording.getByRole('radio', { name: 'Mujawwad' })).toBeChecked();
    });
  });

  for (const mode of ['flow', 'lines'] as const) {
    test(`the toolbar keeps one row on a 320px phone (${mode}, with its own switches)`, async ({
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
      await expect(
        toolbar.getByRole('button', { name: message('ar', 'Reader.focusBlur') }),
      ).toHaveCount(mode === 'lines' ? 1 : 0);
      const box = await toolbar.boundingBox();
      expect(box?.height ?? 0).toBeLessThan(70);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    });
  }
});
