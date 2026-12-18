import { expect, type Page, test } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { bar, hydrated, mediaState, message, openPlayer, savePreferences } from './helpers';
import { mockSources } from './mock-sources';

/**
 * The Quran as Mushaf pages (spec §4.2) and "Play to the end of…" (spec §4.4). Page, Juz' and Hizb
 * boundaries are Tanzil's (content/quran-divisions.json): page 42 is Al-Baqarah 253–256, page 554
 * Al-Jumu'ah 9 to Al-Munafiqun 4, page 602 Quraysh, Al-Ma'un and Al-Kawthar. Audio and timings are
 * mocked (e2e/mock-sources.ts: Ayah n at n seconds).
 */

const surahs = (page: Page) => page.locator('#surahs-panel');
const reciters = (page: Page) => page.locator('#reciters-panel');

type Recorded = { __highlights: string[] };
const expectHighlights = (page: Page, ids: string[]) =>
  expect
    .poll(
      async () =>
        (await page.evaluate(() => (window as unknown as Recorded).__highlights.slice())).slice(
          0,
          ids.length,
        ),
      { timeout: 10_000 },
    )
    .toEqual(ids);

test.describe('Mushaf pages', () => {
  test.use({ viewport: { width: 1440, height: 800 } });

  test('each display mode marks the Madina Mushaf pages', async ({ page, context }) => {
    const problems = watchConsole(page);
    await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
    await page.goto('/en/quran/2/#page-42');
    await hydrated(page);
    const sheet = page.locator('#page-42');
    await expect(sheet).toBeInViewport();

    // Ayah per line: a heading where each page begins, its Ayahs under it.
    await expect(sheet.getByRole('heading', { level: 2 })).toHaveText('Page 42');
    await expect(sheet).toContainText("Juz' 3 · Hizb 5");
    await expect(page.locator('#page-42 li[id^="ayah-"]')).toHaveCount(4);
    await expect(page.locator('#page-42 #ayah-2-253')).toHaveCount(1);
    await expect(page.locator('#page-43 #ayah-2-257')).toHaveCount(1);

    // Mushaf flow: no box and no frame (2026-12-18): a quiet line over each page, its number and
    // its divisions, and one hairline between a page and the next.
    await page.getByRole('radio', { name: 'Mushaf flow' }).check({ force: true });
    await expect(page.locator('[data-reader-view="flow"]')).toBeVisible();
    await expect(sheet.getByRole('heading', { level: 2 })).toHaveText('Page 42');
    await expect(sheet).toContainText("Juz' 3 · Hizb 5");
    await expect(page.locator('#page-42 p.quran-text [id^="ayah-"]')).toHaveCount(4);
    const next = page.locator('#page-43');
    await expect(next).toHaveCSS('border-top-style', 'solid');
    await expect(next).toHaveCSS('border-top-width', '1px');
    for (const side of ['bottom', 'left', 'right'] as const) {
      await expect(next).toHaveCSS(`border-${side}-width`, '0px');
    }
    await expect(next).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

    // One Ayah: its page beside its number.
    await page.goto('/en/quran/2/#ayah-255');
    await hydrated(page);
    // (Only the address's hash changed: the reader moves there smoothly. Wait until it is there.)
    await expect
      .poll(() => page.locator('#ayah-2-255').evaluate((e) => e.getBoundingClientRect().top))
      .toBeLessThan(250);
    await page.getByRole('radio', { name: 'One Ayah' }).check({ force: true });
    await expect(page.locator('main')).toContainText('Ayah 255 of 286 · Page 42');
    expect(problems).toEqual([]);
  });

  test('a page shared by several Surahs holds them all; an address with a page opens at it', async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await page.goto('/en/quran/107/');
    await hydrated(page);
    const sheet = page.locator('#page-602');
    await expect(sheet.getByRole('heading', { level: 2, name: 'Page 602' })).toBeVisible();
    // Quraysh, Al-Ma'un and Al-Kawthar, each under its own title, in the Mushaf's order.
    await expect(sheet.locator('[id^="surah-"]')).toHaveCount(3);
    for (const surah of [106, 107, 108]) {
      await expect(sheet.locator(`#surah-${surah}`)).toHaveCount(1);
    }
    await expect(sheet.locator('#ayah-106-4')).toHaveCount(1);
    await expect(sheet.locator('#ayah-108-3')).toHaveCount(1);
    await expect(page.locator('#surah-107')).toBeInViewport();

    await page.goto('/en/quran/2/#page-42');
    await hydrated(page);
    await expect(page.locator('#page-42')).toBeInViewport();
    await expect(page.locator('#ayah-2-253')).toBeInViewport();
    expect(problems).toEqual([]);
  });

  test("the Surahs column finds a Juz', a Hizb or its half, or a page, and marks the reader's", async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/2/#page-42');
    await hydrated(page);
    await expect(page.locator('#page-42')).toBeInViewport();
    const panel = surahs(page);
    const here = panel.locator('[aria-current="location"]');

    await panel.getByRole('radio', { name: "Juz'" }).check({ force: true });
    await expect(panel.getByRole('status')).toHaveText('30 shown');
    await expect(here).toHaveCount(1);
    await expect(here).toHaveAccessibleName(/^Juz' 3\b.*Al-Baqara, Ayah 253.*page 42/);
    await panel.getByRole('radio', { name: 'Hizb' }).check({ force: true });
    await expect(panel.getByRole('status')).toHaveText('120 shown');
    await expect(here).toHaveAccessibleName(/^Hizb 5\b/);
    await panel.getByRole('radio', { name: 'Pages' }).check({ force: true });
    await expect(panel.getByRole('status')).toHaveText('604 shown');
    await expect(here).toHaveAccessibleName(/^Page 42\b.*Al-Baqara, Ayah 253/);
    await expect(here).toBeInViewport();

    // A page: the reader moves to it, and the mark follows.
    const search = panel.getByRole('searchbox');
    await search.fill('45');
    await expect(panel.getByRole('status')).toHaveText('One shown');
    await panel.getByRole('link', { name: /^Page 45\b/ }).click();
    await expect(page).toHaveURL(/\/en\/quran\/2\/#page-45$/);
    await expect(page.locator('#page-45')).toBeInViewport();
    await expect(panel.getByRole('link', { name: /^Page 45\b/ })).toHaveAttribute(
      'aria-current',
      'location',
    );
    // A reference finds the page it is on; a Surah's name, every page it is on.
    await search.fill('112:2');
    await expect(panel.getByRole('link')).toHaveAccessibleName(/^Page 604\b/);
    await search.fill('baqara');
    await expect(panel.getByRole('status')).toHaveText('48 shown');

    // The second half of a Hizb, in the open Surah; then a Juz' in another one.
    await panel.getByRole('radio', { name: 'Hizb' }).check({ force: true });
    await search.fill('1');
    await expect(panel.getByRole('status')).toHaveText('2 shown');
    await panel.getByRole('link', { name: /^Second half of Hizb 1\b/ }).click();
    await expect(page).toHaveURL(/\/en\/quran\/2\/#ayah-2-44$/);
    await expect(page.locator('#ayah-2-44')).toBeInViewport();
    // Anywhere in the Mushaf, without leaving the page: Juz' 30 begins at An-Naba', page 582.
    await panel.getByRole('radio', { name: "Juz'" }).check({ force: true });
    await search.fill('30');
    await panel.getByRole('link', { name: /^Juz' 30\b/ }).click();
    await expect(page).toHaveURL(/\/en\/quran\/2\/#page-582$/);
    await expect(page.locator('#page-582')).toBeInViewport();
    await expect(page.locator('#surah-78')).toBeInViewport();
    expect(problems).toEqual([]);
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`in Arabic (${colorScheme}): page headings and the lists, no axe violations`, async ({
      page,
      context,
    }) => {
      await savePreferences(context, {
        translation: null,
        ayahDisplay: 'flow',
        recitersPanel: true,
      });
      await page.emulateMedia({ colorScheme });
      await page.goto('/ar/quran/107/');
      await hydrated(page);
      await expect(
        page.locator('#page-602').getByRole('heading', { level: 2, name: 'الصفحة ٦٠٢' }),
      ).toBeVisible();
      await surahs(page).getByRole('radio', { name: 'الأحزاب' }).check({ force: true });
      await expect(surahs(page).locator('[aria-current="location"]')).toHaveAccessibleName(
        /^النصف الثاني من الحزب ٦٠/,
      );
      await expect(reciters(page).getByRole('region', { name: 'التشغيل' })).toBeVisible();
      await expectNoAxeViolations(page);
    });
  }
});

test.describe('play to the end of…', () => {
  test.use({ viewport: { width: 1440, height: 800 } });

  test('from where the reader is to the end of the page: across two Surahs, followed, then it stops', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null, recitersPanel: true });
    await page.goto('/en/quran/62/#ayah-9');
    await hydrated(page);
    await expect(page.locator('#ayah-62-9')).toBeInViewport();
    const playback = reciters(page).getByRole('region', { name: 'Playback' });
    await playback.getByRole('radio', { name: 'Page' }).check({ force: true });
    await expect(playback).toContainText(
      "Page 554: From Al-Jumu'a, Ayah 9, to Al-Munaafiqoon, Ayah 4",
    );
    await playback.getByRole('button', { name: 'Play from Ayah 9' }).click();
    await expectHighlights(page, ['ayah-62-9', 'ayah-62-10']);

    // Al-Jumu'ah's last Ayah plays to the end of its file; then Al-Munafiqun opens with it.
    const player = await openPlayer(page);
    await player.getByRole('radio', { name: 'Stop' }).waitFor({ state: 'attached' });
    await expect(player.getByRole('radio', { name: 'Stop' })).toBeChecked();
    const seek = player.getByRole('slider', { name: 'Position' });
    await expect(seek).toBeEnabled();
    await seek.press('End');
    await expect(bar(page)).toContainText('Page 554 · Ayahs 1–4', { timeout: 10_000 });
    // Followed into the next Surah on the same page, without leaving it.
    await expect
      .poll(
        () =>
          page.evaluate(() => (window as unknown as Recorded).__highlights.includes('ayah-63-1')),
        {
          timeout: 15_000,
        },
      )
      .toBe(true);
    await expect(page).toHaveURL(/\/en\/quran\/62\/#ayah-9$/);
    await expect
      .poll(async () => (await mediaState(page)).state, { timeout: 15_000 })
      .toBe('paused');
    await page.keyboard.press('Escape');
    await expect(page.locator('main [aria-current="true"]')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('"Play from here" goes to the end of the choice; the Quran plays on, the Surah stops', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, {
      translation: null,
      ayahDisplay: 'lines',
      recitersPanel: true,
    });
    await page.goto('/en/quran/67/');
    await hydrated(page);
    const playback = reciters(page).getByRole('region', { name: 'Playback' });
    // The default: on to the end of the Quran, Surah after Surah.
    await expect(playback.getByRole('radio', { name: 'Quran' })).toBeChecked();
    await expect(playback).toContainText('From Al-Mulk, Ayah 1, to the end of the Quran');
    await page.locator('#ayah-67-3').hover();
    await page.locator('#ayah-67-3').getByRole('button', { name: 'Play from here' }).click();
    await expectHighlights(page, ['ayah-67-3']);
    let player = await openPlayer(page);
    await expect(player.getByRole('radio', { name: 'Play what follows' })).toBeChecked();
    await page.keyboard.press('Escape');

    // The Surah: it stops at its end. The choice is remembered.
    await playback.getByRole('radio', { name: 'Surah' }).check({ force: true });
    await expect(playback).toContainText('From Al-Mulk, Ayah 3, to Al-Mulk, Ayah 30');
    await page.locator('#ayah-67-5').hover();
    await page.locator('#ayah-67-5').getByRole('button', { name: 'Play from here' }).click();
    await expect(page.locator('#ayah-67-5')).toHaveAttribute('aria-current', 'true');
    player = await openPlayer(page);
    await expect(player.getByRole('radio', { name: 'Stop' })).toBeChecked();
    await page.keyboard.press('Escape');
    // Saved on this device (a reload here would rerun the test's own saved preferences).
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem('suhuf.preferences') ?? '{}').state?.playScope,
      ),
    ).toBe('surah');
  });

  test("a recording that can't stop at the page's end: the panel says which one recites instead", async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, {
      translation: null,
      recitation: 'muhammad-minshawi/r3',
      recitersPanel: true,
    });
    await page.goto('/en/quran/2/');
    await hydrated(page);
    const playback = reciters(page).getByRole('region', { name: 'Playback' });
    await playback.getByRole('radio', { name: 'Page' }).check({ force: true });
    await expect(playback).toContainText('Page 2: From Al-Baqara, Ayah 1, to Al-Baqara, Ayah 5');
    await expect(playback).toContainText(
      "This recording (Mohammed Siddiq Al-Minshawi, Teaching (Muallim)) can't start or stop at an Ayah of Surah Al-Baqara, so this selection plays with Mohammed Siddiq Al-Minshawi, Murattal.",
    );
    await expect(playback.getByRole('button', { name: 'Play from Ayah 1' })).toBeEnabled();
  });
});

test.describe("a range of the listener's choosing", () => {
  test.use({ viewport: { width: 1440, height: 800 } });

  test('from one division to another: its bounds shown before it plays, then played once', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null, recitersPanel: true });
    await page.goto('/en/quran/');
    await hydrated(page);
    const playback = reciters(page).getByRole('region', { name: 'Playback' });
    await playback.getByRole('radio', { name: 'Range' }).check({ force: true });

    // The first time, a short guide; dismissed, it stays gone and focus moves to the range's start.
    const tip = playback.getByRole('note');
    await expect(tip).toContainText(message('en', 'Hints.range'));
    await tip.getByRole('button', { name: 'Dismiss tip' }).click();
    await expect(tip).toHaveCount(0);
    // One kind of division for both ends, chosen first.
    const kind = playback.getByRole('combobox', { name: 'Division' });
    const from = (role: 'textbox' | 'combobox' = 'textbox') =>
      playback.getByRole(role, { name: 'From', exact: true });
    const to = (role: 'textbox' | 'combobox' = 'textbox') =>
      playback.getByRole(role, { name: 'To', exact: true });
    await expect(kind).toBeFocused();
    await expect(kind.getByRole('option')).toHaveText([
      'Page',
      "Juz'",
      'Hizb',
      'Half Hizb',
      'Surah',
    ]);

    // It opens on the reader's page.
    await expect(kind).toHaveValue('page');
    await expect(playback).toContainText(
      'From Al-Faatiha, Ayah 1, to Al-Faatiha, Ayah 7 · 7 Ayahs',
    );
    await expect(from()).toHaveAccessibleDescription('Page, 1 to 604');
    // Another kind starts and ends on the reader's own: Juz' 1, Al-Faatiha 1 to Al-Baqara 141,
    // said for screen readers too.
    await kind.selectOption('juz');
    await expect(from()).toHaveValue('1');
    await expect(to()).toHaveValue('1');
    await expect(from()).toHaveAccessibleDescription("Juz', 1 to 30");
    const span = 'From Al-Faatiha, Ayah 1, to Al-Baqara, Ayah 141 · 148 Ayahs';
    await expect(playback).toContainText(span);
    await expect(playback.getByRole('status')).toHaveText(span);
    await expect(
      playback.getByRole('button', { name: 'Play this range' }),
    ).toHaveAccessibleDescription(span);
    // An end before its start, or a number out of range, is refused and said so.
    await kind.selectOption('page');
    await from().fill('2');
    await to().fill('1');
    await expect(playback).toContainText(message('en', 'Workspace.rangeOrder'));
    await expect(to()).toHaveAttribute('aria-invalid', 'true');
    await expect(playback.getByRole('button', { name: 'Play this range' })).toBeDisabled();
    await to().fill('605');
    await expect(playback).toContainText('Enter a number from 1 to 604.');
    // Half Hizb: each named by its Hizb.
    await kind.selectOption('half');
    await to('combobox').selectOption({ label: 'Second half of Hizb 1' });
    await expect(playback).toContainText('From Al-Faatiha, Ayah 1, to Al-Baqara, Ayah 74');

    // Surah to Surah: Al-Ikhlas to An-Nas, three items, followed, then it stops.
    await kind.selectOption('surah');
    await from('combobox').selectOption('112');
    await to('combobox').selectOption('114');
    await expect(playback).toContainText('From Al-Ikhlaas, Ayah 1, to An-Naas, Ayah 6 · 15 Ayahs');
    await playback.getByRole('button', { name: 'Play this range' }).click();
    await expect(bar(page)).toContainText('Surah Al-Ikhlaas');
    await expect(bar(page)).toContainText('Your range');
    await expectHighlights(page, ['bismillah-112', 'ayah-112-1']);
    const player = await openPlayer(page);
    await player.getByRole('radio', { name: 'Stop' }).waitFor({ state: 'attached' });
    await expect(player.getByRole('radio', { name: 'Stop' })).toBeChecked();
    await player.getByRole('button', { name: 'Queue', exact: true }).click();
    await expect(player.getByRole('listitem')).toHaveCount(3);
    expect(problems).toEqual([]);
  });

  test('in Arabic, dark: the range and the guides, no axe violations', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null, theme: 'dark', recitersPanel: true });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/ar/quran/');
    await hydrated(page);
    const playback = reciters(page).getByRole('region', {
      name: message('ar', 'Workspace.playback'),
    });
    await playback
      .getByRole('radio', { name: message('ar', 'Workspace.playbackModes.range') })
      .check({ force: true });
    await expect(playback.getByRole('note')).toBeVisible();
    await expect(
      playback.getByRole('button', { name: message('ar', 'Workspace.playRange') }),
    ).toBeEnabled();
    await expectNoAxeViolations(page);
  });
});
