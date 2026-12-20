import { expect, type Page, test } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import {
  bar,
  hydrated,
  mediaState,
  message,
  playerTitle,
  playSurah,
  savePreferences,
  toolbar,
} from './helpers';
import { mockSources } from './mock-sources';

/**
 * Getting around while reading (design system §4, Navigation; §5, Quran workspace and player bar):
 * the header is pinned to the top of the window; the reader's toolbar and the Surahs column stick
 * below it; the column sits against the window's edge; its button says what it opens (the reciter
 * is chosen in the player bar, ninth pass); the toolbar never shifts between
 * display modes; the volume is in the player bar, which recedes into a quiet strip while a
 * recitation plays; in One Ayah the arrow keys step; a Surah's heading is quiet (no Listen strip).
 */

const header = (page: Page) => page.locator('body > header');
const box = async (locator: ReturnType<Page['locator']>) => {
  const b = await locator.boundingBox();
  if (!b) throw new Error('not on screen');
  return b;
};
const savedPlayer = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('suhuf.player') ?? '{}'));

test.describe('wide screens', () => {
  test.use({ viewport: { width: 1920, height: 1000 } });

  test('the header stays at the top while the Mushaf scrolls; the toolbar and the column stick below it, at the edge', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/2/');
    await hydrated(page);

    // The Mushaf opens clean: the Surahs beside it, nothing at its other side.
    await expect(page.getByRole('complementary')).toHaveCount(1);

    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 1500);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(5000);

    const top = await box(header(page));
    expect(top.y).toBe(0);
    await expect(
      header(page).getByRole('navigation', { name: message('en', 'Header.nav') }),
    ).toBeInViewport();
    const below = top.y + top.height;
    expect(Math.abs((await box(toolbar(page))).y - below)).toBeLessThan(1);

    // The column: flush with the window's edge, from the header down, 320px wide here.
    const start = await box(page.locator('#surahs-panel'));
    expect(start.x).toBe(0);
    expect(Math.abs(start.y - below)).toBeLessThan(1);
    expect(Math.round(start.width)).toBe(320);
    expect(problems).toEqual([]);
  });

  test("in Arabic the Surahs are at the right edge, their button at the toolbar's right", async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/ar/quran/18/');
    await hydrated(page);
    const start = await box(page.locator('#surahs-panel'));
    expect(Math.abs(start.x + start.width - 1920)).toBeLessThan(1);
    // The toolbar's button sits at its panel's side, named; Play at the other end.
    const surahsButton = toolbar(page, 'ar').getByRole('button', { name: 'السور' });
    await expect(surahsButton).toHaveText('السور');
    await expect(toolbar(page, 'ar').getByRole('button', { name: 'القرّاء' })).toHaveCount(0);
    const play = toolbar(page, 'ar').getByRole('button', {
      name: new RegExp(`^${message('ar', 'Range.playSpan', { startSurah: '{' }).split('{')[0]}`),
    });
    expect((await box(surahsButton)).x).toBeGreaterThan((await box(play)).x);
  });

  test('a Surah begins quietly: its name and details, its bookmark, no Listen strip', async ({
    page,
    context,
  }) => {
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/67/');
    await hydrated(page);
    const title = page.locator('#surah-67');
    await expect(title.getByRole('heading', { name: 'Surah Al-Mulk' })).toBeVisible();
    await expect(title.getByRole('button', { name: 'Bookmark this Surah' })).toBeVisible();
    await expect(title.getByRole('button')).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Listen/ })).toHaveCount(0);
  });

  test('the volume is in the player bar, and the bar recedes while a recitation plays', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    // Nothing to play yet: no bar, and no volume anywhere.
    await expect(page.getByRole('group', { name: 'Volume' })).toHaveCount(0);

    await playSurah(page, 112);
    await expect(bar(page)).toContainText('Surah Al-Ikhlaas');
    await expect(header(page).getByRole('group', { name: 'Volume' })).toHaveCount(0);
    const volume = bar(page).getByRole('group', { name: 'Volume' });
    await expect(volume).toBeVisible();
    const slider = volume.getByRole('slider', { name: 'Volume' });
    await slider.fill('30');
    await expect.poll(() => savedPlayer(page)).toMatchObject({ volume: 0.3, muted: false });
    await volume.getByRole('button', { name: 'Mute' }).click();
    await expect(volume.getByRole('button', { name: 'Unmute' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(slider).toHaveValue('0');
    await expect.poll(() => savedPlayer(page)).toMatchObject({ volume: 0.3, muted: true });
    await volume.getByRole('button', { name: 'Unmute' }).click();
    await expect(slider).toHaveValue('30');
    await expectNoAxeViolations(page);

    // Quiet: a few seconds into the recitation, with the pointer and focus elsewhere, the bar
    // recedes. Its height stays; the reciter line stays for screen readers.
    await page.mouse.move(960, 300);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    // (The pointer was on the bar, which it expanded: it folds a moment after the pointer leaves.)
    await expect(playerTitle(page)).toHaveAttribute('aria-expanded', 'false');
    const height = (await box(bar(page))).height;
    await expect(bar(page)).toHaveAttribute('data-player-quiet', '', { timeout: 6000 });
    const next = bar(page).getByRole('button', { name: 'Next Surah' });
    await expect(next).toHaveCSS('opacity', '0');
    await expect(playerTitle(page)).toHaveAccessibleName(/Mishary Alafasi/);
    expect((await box(bar(page))).height).toBe(height);
    // A pointer brings it back, and so does focus.
    await bar(page).hover();
    await expect(next).toHaveCSS('opacity', '1');
    await page.mouse.move(960, 300);
    await expect(next).toHaveCSS('opacity', '0');
    await bar(page).getByRole('button', { name: 'Pause' }).focus();
    await expect(next).toHaveCSS('opacity', '1');
    // Paused, it is the full bar again.
    await bar(page).getByRole('button', { name: 'Pause' }).click();
    await expect(bar(page)).not.toHaveAttribute('data-player-quiet', '');
    expect(problems).toEqual([]);
  });

  test('the toolbar keeps its size and place in every display mode', async ({ page, context }) => {
    await savePreferences(context, { translation: null });
    for (const width of [1920, 1440, 1280, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/en/quran/67/');
      await hydrated(page);
      const places: string[] = [];
      for (const mode of ['Ayah per line', 'One Ayah', 'Mushaf flow']) {
        await toolbar(page).getByRole('radio', { name: mode }).check({ force: true });
        await expect(toolbar(page).getByRole('radio', { name: mode })).toBeChecked();
        const parts = toolbar(page).locator('fieldset, button');
        const boxes = await parts.evaluateAll((elements) =>
          elements.map((e) => {
            const b = e.getBoundingClientRect();
            return `${Math.round(b.x)}:${Math.round(b.width)}x${Math.round(b.height)}`;
          }),
        );
        places.push(boxes.join(' '));
      }
      expect(new Set(places).size, `at ${width}px`).toBe(1);
    }
  });
});

test.describe('One Ayah', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const locale of ['en', 'ar'] as const) {
    test(`(${locale}) the arrow keys step like the buttons, never while a field or a switch has focus`, async ({
      page,
      context,
    }) => {
      await savePreferences(context, { translation: null, ayahDisplay: 'focus' });
      await page.goto(`/${locale}/quran/67/`);
      await hydrated(page);
      const position = (n: number) =>
        message(locale, 'Quran.focus.position', {
          number: locale === 'ar' ? n.toLocaleString('ar-EG') : String(n),
          total: locale === 'ar' ? '٣٠' : '30',
        });
      await expect(page.locator('main').getByText(position(1))).toBeVisible();
      // The next Ayah is Right in English and Left in Arabic, as the buttons' arrows point.
      const [forward, back] =
        locale === 'ar' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
      const next = page.getByRole('button', { name: message(locale, 'Quran.focus.next') });
      await expect(next).toHaveAttribute('aria-keyshortcuts', forward);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press(forward);
      await expect(page.locator('main').getByText(position(2))).toBeVisible();
      await expect(page).toHaveURL(/#ayah-67-2$/);
      await page.keyboard.press(forward);
      await page.keyboard.press(back);
      await expect(page.locator('main').getByText(position(2))).toBeVisible();

      // In the search field the arrows move the caret; with a modifier, they are left alone.
      const search = page.locator('#surahs-panel').getByRole('searchbox');
      await search.fill('Mulk');
      await search.press(forward);
      await search.press(back);
      await expect(page.locator('main').getByText(position(2))).toBeVisible();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press(`Shift+${forward}`);
      await expect(page.locator('main').getByText(position(2))).toBeVisible();
      await page.keyboard.press(forward);
      await expect(page.locator('main').getByText(position(3))).toBeVisible();

      // A mode clicked with the mouse lets go of its radio: the next arrow steps, the mode stays.
      type Mode = 'lines' | 'flow' | 'focus';
      const label = (mode: Mode) =>
        toolbar(page, locale)
          .locator('label')
          .filter({ hasText: new RegExp(`^${message(locale, `Quran.display.${mode}`)}$`) });
      const radio = (mode: Mode) =>
        toolbar(page, locale).getByRole('radio', {
          name: message(locale, `Quran.display.${mode}`),
        });
      await label('lines').click();
      await expect(radio('lines')).toBeChecked();
      await label('focus').click();
      await expect(radio('focus')).toBeChecked();
      await expect(radio('focus')).not.toBeFocused();
      const before = page.url();
      await page.keyboard.press(forward);
      await expect(page).not.toHaveURL(before);
      await expect(radio('focus')).toBeChecked();
      // Chosen from the keyboard, focus stays on the switch, and its arrows are its own.
      await radio('focus').focus();
      await page.keyboard.press('ArrowUp');
      await expect(radio('flow')).toBeChecked();
      await expect(radio('flow')).toBeFocused();
    });
  }

  test('while a timed recitation plays, the arrows move it to that Ayah, and it plays on from there', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null, ayahDisplay: 'focus' });
    await page.goto('/en/quran/67/');
    await hydrated(page);
    const position = (n: number) => `Ayah ${n} of 30`;
    await toolbar(page)
      .getByRole('button', { name: 'Play from Al-Mulk, Ayah 1, to Al-Mulk, Ayah 30' })
      .click();
    await expect.poll(async () => (await mediaState(page)).state).toBe('playing');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('main').getByText(position(2))).toBeVisible();
    // The Ayah alone on screen is the one recited, and says so to assistive technology.
    await expect(page.locator('#ayah-67-2')).toHaveAttribute('aria-current', 'true');
    // Two quick presses land two Ayahs on, never stepping from a stale one.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('main').getByText(position(4))).toBeVisible();
    await expect(page).toHaveURL(/#ayah-67-4$/);
    expect((await mediaState(page)).state).toBe('playing');
    // The recitation went there: it goes on to Ayah 5 (mocked: one second an Ayah), and the view with it.
    await expect(page.locator('main').getByText(position(5))).toBeVisible({ timeout: 4000 });
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('main').getByText(position(4))).toBeVisible();
    await expect(page.getByRole('button', { name: 'Return to the current Ayah' })).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('a recording that can’t go straight to an Ayah pauses, and the view steps on by itself', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    // VBR (content/reciters.json): followed only from the file's start.
    await savePreferences(context, {
      translation: null,
      ayahDisplay: 'focus',
      recitation: 'abdullah-juhani/r1',
    });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    const position = (n: number) => `Ayah ${n} of 4`;
    await toolbar(page)
      .getByRole('button', { name: 'Play from Al-Ikhlaas, Ayah 1, to Al-Ikhlaas, Ayah 4' })
      .click();
    await expect.poll(async () => (await mediaState(page)).state).toBe('playing');
    // Into Ayah 1 (mocked at one second), so there is a place to come back to.
    await page.waitForTimeout(1300);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('main').getByText(position(2))).toBeVisible();
    await expect.poll(async () => (await mediaState(page)).state).toBe('paused');
    await expect(
      page.getByRole('status').filter({ hasText: message('en', 'Reader.stepPaused') }),
    ).toBeVisible();
    // Nothing pulls the view back: it goes on with the arrows, and Play starts from the Ayah shown.
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('main').getByText(position(3))).toBeVisible();
    // Stepped away from the recitation: what is shown is not what is being recited.
    await expect(page.locator('main [aria-current="true"]')).toHaveCount(0);
    await page.waitForTimeout(1000);
    await expect(page.locator('main').getByText(position(3))).toBeVisible();
    await expect(
      toolbar(page).getByRole('button', {
        name: 'Play from Al-Ikhlaas, Ayah 3, to Al-Ikhlaas, Ayah 4',
      }),
    ).toBeVisible();
    // The way back to the recitation, where it paused.
    await page.getByRole('button', { name: 'Return to the current Ayah' }).click();
    await expect(page.locator('main').getByText(position(1))).toBeVisible();
    await expect(
      toolbar(page).getByRole('button', { name: 'Resume the recitation' }),
    ).toBeVisible();
    expect(problems).toEqual([]);
  });
});

test.describe('the toolbar’s Play', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('plays from where the reader is, pauses, resumes; somewhere else, it starts there', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/67/');
    await hydrated(page);
    // In Mushaf flow, whose Ayahs have no buttons: one press, from the reader's place.
    const play = toolbar(page).getByRole('button', {
      name: 'Play from Al-Mulk, Ayah 1, to Al-Mulk, Ayah 30',
    });
    await expect(play).toHaveAttribute('title', 'Play from Al-Mulk, Ayah 1, to Al-Mulk, Ayah 30');
    await play.click();
    await expect(bar(page)).toContainText('Al-Mulk');
    await expect.poll(async () => (await mediaState(page)).state).toBe('playing');
    await expect(page.locator('main [aria-current="true"]')).toHaveCount(1);

    // The same button pauses, then resumes where the recitation stopped (its Ayah still on screen).
    const pause = toolbar(page).getByRole('button', { name: 'Pause the recitation' });
    await pause.click();
    await expect.poll(async () => (await mediaState(page)).state).toBe('paused');
    await toolbar(page).getByRole('button', { name: 'Resume the recitation' }).click();
    await expect.poll(async () => (await mediaState(page)).state).toBe('playing');
    await expect(bar(page)).toContainText('Al-Mulk');

    // Paused, then another Surah: Play starts where the reader is now.
    await pause.click();
    await expect.poll(async () => (await mediaState(page)).state).toBe('paused');
    await page
      .locator('#surahs-panel')
      .getByRole('link', { name: /Al-Insaan/ })
      .click();
    await expect(page).toHaveURL(/\/en\/quran\/76\/$/);
    // The reader goes there, and is not pulled back to the paused Ayah (a way back is offered).
    const back = page.getByRole('button', { name: 'Return to the current Ayah' });
    await expect(page.locator('#surah-76')).toBeInViewport();
    await expect(back).toBeVisible();
    await toolbar(page)
      .getByRole('button', { name: 'Play from Al-Insaan, Ayah 1, to Al-Insaan, Ayah 31' })
      .click();
    await expect(bar(page)).toContainText('Al-Insaan');
    await expect.poll(async () => (await mediaState(page)).state).toBe('playing');
    await expect(back).toBeHidden();

    // While it plays, another Surah opened from the panel is where the reader stays.
    await page
      .locator('#surahs-panel')
      .getByRole('link', { name: /Al-Mulk/ })
      .click();
    await expect(page).toHaveURL(/\/en\/quran\/67\/$/);
    await expect(page.locator('#surah-67')).toBeInViewport();
    await page.waitForTimeout(1500);
    await expect(page.locator('#surah-67')).toBeInViewport();
    await expect(back).toBeVisible();
    await expect(bar(page)).toContainText('Al-Insaan');
    expect(problems).toEqual([]);
  });
});

test.describe('tablets and phones', () => {
  test('the Surahs button is named on screen; the volume stays with the full player', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.setViewportSize({ width: 768, height: 1000 });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    await expect(toolbar(page).getByRole('button', { name: 'Surahs' })).toHaveText('Surahs');
    await playSurah(page, 112);
    await expect(bar(page)).toBeVisible();
    // Below 900px no volume in the bar: phones keep their own buttons.
    await expect(bar(page).getByRole('group', { name: 'Volume' })).toBeHidden();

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
    const strip = await box(toolbar(page));
    expect(strip.height).toBeLessThan(64);
    const top = await box(header(page));
    expect(Math.abs(strip.y - (top.y + top.height))).toBeLessThan(1);
    // Every control fits inside the window.
    for (const control of await toolbar(page).locator('fieldset, button').all()) {
      if (!(await control.isVisible())) continue;
      const b = await box(control);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(320);
    }
    await surahsButton.click();
    await expect(page.getByRole('dialog', { name: 'Surahs' })).toBeVisible();
  });
});

test.describe('the toolbar’s Play on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('(ar) named in Arabic, it plays without opening anything over the text', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/ar/quran/67/');
    await hydrated(page);
    await toolbar(page, 'ar').getByRole('button', { name: 'شغّل من سورة الملك، الآية ١' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(bar(page)).toContainText('الملك');
    await expect(
      toolbar(page, 'ar').getByRole('button', { name: message('ar', 'Reader.pauseRecitation') }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
