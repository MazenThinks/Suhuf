import { expect, type Page, test } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import {
  bar,
  hydrated,
  mediaState,
  message,
  openPlayer,
  rangeDivision,
  rangeEnd,
  rangePlay,
  rangeSection,
  repeatOn,
  savePreferences,
  span,
} from './helpers';
import { mockSources } from './mock-sources';

/**
 * The Quran as Mushaf pages (spec §4.2) and the player's range across them (spec §4.4). Page, Juz' and Hizb
 * boundaries are Tanzil's (content/quran-divisions.json): page 42 is Al-Baqarah 253–256, page 554
 * Al-Jumu'ah 9 to Al-Munafiqun 4, page 602 Quraysh, Al-Ma'un and Al-Kawthar. Audio and timings are
 * mocked (e2e/mock-sources.ts: Ayah n at n seconds).
 */

const surahs = (page: Page) => page.locator('#surahs-panel');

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
    // (Only the address's hash changed: the reader moves there smoothly. Wait until it is there and
    // has stopped: in the middle of the slide, the Ayah above can still be the first on screen.)
    await expect
      .poll(() => page.locator('#ayah-2-255').evaluate((e) => e.getBoundingClientRect().top))
      .toBeLessThan(250);
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const y = window.scrollY;
          await new Promise((done) => setTimeout(done, 150));
          return window.scrollY - y;
        }),
      )
      .toBe(0);
    // The jump set the header as it lands (gone, on the way down), so the Ayah stops where it
    // always did below the toolbar: 2:254, which begins above it, isn't taken for the place.
    await expect(page.locator('html')).toHaveAttribute('data-header-hidden', '');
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

  test('the opening pages have a frame of their own; the text keeps its printed lines and measure', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await savePreferences(context, { translation: null, ayahDisplay: 'flow' });
    await page.goto('/en/quran/1/');
    await hydrated(page);
    const frame = (n: number) => page.locator(`[data-page="${n}"] .opening-frame`);
    // Pages 1 and 2 only (the owner's fourteenth pass), the page's number above the frame and the
    // Surah's title and text inside it.
    await expect(frame(1)).toHaveCount(1);
    await expect(frame(2)).toHaveCount(1);
    await expect(page.locator('[data-page="3"]')).toHaveCount(1);
    await expect(page.locator('[data-page="3"] .opening-frame')).toHaveCount(0);
    await expect(frame(1).locator('#surah-1')).toHaveCount(1);
    await expect(frame(2).locator('#surah-2, #bismillah-2, #ayah-2-5')).toHaveCount(3);
    await expect(frame(1).getByRole('heading', { name: 'Page 1' })).toHaveCount(0);
    // Drawn, not written: its corners, finials and flourish are hidden, with no text of their own.
    const art = frame(1).locator('.opening-frame-art');
    await expect(art).toHaveAttribute('aria-hidden', 'true');
    await expect(art.locator('> span')).toHaveCount(8);
    expect(await art.textContent()).toBe('');
    // In the theme's gilt.
    const gilt = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--gilt').trim(),
    );
    expect(gilt).toBe('#c9a867');
    expect(
      await art
        .locator('[data-at="tl"]')
        .evaluate((element) => getComputedStyle(element).backgroundColor),
    ).toBe('rgb(201, 168, 103)');
    // 16px outside the page's box, in its margin, so the text keeps its measure: the printed lines
    // as on every page, centred in the window with the frame.
    const [box, sheet] = await Promise.all([
      frame(1).boundingBox(),
      page.locator('[data-page="1"]').boundingBox(),
    ]);
    expect(Math.round((box?.x ?? 0) - (sheet?.x ?? 0))).toBe(-16);
    expect(Math.round((box?.width ?? 0) - (sheet?.width ?? 0))).toBe(32);
    expect(Math.round((box?.x ?? 0) + (box?.width ?? 0) / 2)).toBe(720);
    const printed = (n: number) =>
      page
        .locator(`[data-page="${n}"] .mushaf-lines`)
        .first()
        .evaluate((element) =>
          getComputedStyle(element).getPropertyValue('--mushaf-printed').trim(),
        );
    expect(await printed(1)).toBe('1');
    expect(await printed(2)).toBe('1');
    await expectNoAxeViolations(page);

    // A phone: the frame on the page's own edges, inside the screen, the text reflowing in it.
    await page.setViewportSize({ width: 320, height: 640 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    const small = await frame(1).boundingBox();
    expect(Math.round(small?.x ?? 0)).toBe(16);
    expect(Math.round((small?.x ?? 0) + (small?.width ?? 0))).toBe(304);
    await expect(art.locator('[data-at="left"]')).toBeHidden();
    expect(await printed(1)).toBe('');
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
      await savePreferences(context, { translation: null, ayahDisplay: 'flow' });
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
      await expectNoAxeViolations(page);
    });
  }
});

test.describe('a range across Surahs and divisions', () => {
  test.use({ viewport: { width: 1440, height: 800 } });

  test('from where the reader is to the end of the page: across two Surahs, followed, then it stops', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/62/#ayah-9');
    await hydrated(page);
    await expect(page.locator('#ayah-62-9')).toBeInViewport();
    // Until it is changed, the range runs from the reader's Ayah to the end of its Surah.
    await expect(rangePlay(page)).toHaveAccessibleName(span([62, 9], [62, 11], 'en', 'playSpan'));
    await openPlayer(page);
    // In pages: the page it is on, Al-Jumu'ah 9 to Al-Munafiqun 4 (page 554).
    await rangeDivision(page).selectOption('page');
    await expect(rangeEnd(page, 'from').getByLabel('Page')).toHaveValue('554');
    await expect(rangeEnd(page, 'to').getByLabel('Page')).toHaveValue('554');
    await expect(rangeSection(page)).toContainText(`${span([62, 9], [63, 4])} · 7 Ayahs`);
    // The bar's own Play plays it (the owner's tenth pass: no "Play range").
    await expect(rangePlay(page)).toHaveAccessibleName(span([62, 9], [63, 4], 'en', 'playSpan'));
    await rangePlay(page).click();
    await expectHighlights(page, ['ayah-62-9', 'ayah-62-10']);

    // Al-Jumu'ah's last Ayah plays to the end of its file; then Al-Munafiqun opens with it.
    const player = await openPlayer(page);
    const seek = player.getByRole('slider', { name: 'Position' });
    await expect(seek).toBeEnabled();
    await seek.press('End');
    await expect(bar(page)).toContainText('Your range · Ayahs 1–4', { timeout: 10_000 });
    // Followed into the next Surah on the same page, without leaving it.
    await expect
      .poll(
        () =>
          page.evaluate(() => (window as unknown as Recorded).__highlights.includes('ayah-63-1')),
        { timeout: 15_000 },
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

  test('one Division for both ends: shown before it plays, refused when wrong, then played once', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/');
    await hydrated(page);
    await openPlayer(page);
    const section = rangeSection(page);
    const division = rangeDivision(page);
    const from = rangeEnd(page, 'from');
    const to = rangeEnd(page, 'to');
    // It opens on the reader's place, in Ayahs: its Ayah to the end of its Surah.
    await expect(division.getByRole('option')).toHaveText([
      'Ayah',
      'Surah',
      'Page',
      "Juz'",
      'Hizb',
      'Half Hizb',
    ]);
    await expect(division).toHaveValue('ayah');
    await expect(to.getByLabel('Ayah', { exact: true })).toHaveValue('7');
    await expect(section).toContainText(`${span([1, 1], [1, 7])} · 7 Ayahs`);
    await expect(from.getByLabel('Ayah', { exact: true })).toHaveAccessibleDescription('1 to 7');

    // Another Division keeps the range where it was, in its own divisions: Juz' 1, Al-Faatiha 1
    // to Al-Baqara 141, said for screen readers too.
    await division.selectOption('juz');
    await expect(from.getByLabel("Juz'")).toHaveValue('1');
    await expect(to.getByLabel("Juz'")).toHaveValue('1');
    const juz = `${span([1, 1], [2, 141])} · 148 Ayahs`;
    await expect(section).toContainText(juz);
    await expect(section.getByRole('status')).toHaveText(juz);
    // The bar's Play names what it plays.
    const play = bar(page)
      .locator('[data-player-main]')
      .getByRole('button', { name: /^Play(?!er)/ });
    await expect(play).toHaveAccessibleName(span([1, 1], [2, 141], 'en', 'playSpan'));
    // Back in Ayahs, across Surahs: from Al-Baqara 1 to the end of the Juz'.
    await division.selectOption('ayah');
    await expect(to.getByLabel('Surah')).toHaveValue('2');
    await expect(to.getByLabel('Ayah', { exact: true })).toHaveValue('141');
    await from.getByLabel('Surah').selectOption('2');
    await expect(section).toContainText(`${span([2, 1], [2, 141])} · 141 Ayahs`);

    // An end before its start, or a number out of range, is refused and said so.
    await division.selectOption('page');
    await expect(from.getByLabel('Page')).toHaveValue('2');
    await expect(to.getByLabel('Page')).toHaveValue('21');
    await to.getByLabel('Page').fill('1');
    await expect(section).toContainText(message('en', 'Range.order'));
    await expect(to.getByLabel('Page')).toHaveAttribute('aria-invalid', 'true');
    // Play then plays nothing, and says why.
    await expect(play).toHaveAccessibleName('Play');
    await play.click();
    await expect(page.locator('[data-toast]')).toHaveText(message('en', 'Range.order'));
    expect((await mediaState(page)).state).not.toBe('playing');
    await to.getByLabel('Page').fill('605');
    await expect(section).toContainText('Enter a number from 1 to 604.');
    await expect(to.getByLabel('Page')).toHaveAccessibleDescription(
      '1 to 604 Enter a number from 1 to 604.',
    );
    // Half Hizb: each named by its Hizb. Pages 2 to 1 become the half they are in.
    await division.selectOption('half');
    await expect(from.getByLabel('Half Hizb')).toHaveValue('1');
    await to.getByLabel('Half Hizb').selectOption({ label: 'Second half of Hizb 1' });
    await expect(section).toContainText(span([1, 1], [2, 74]));
    await expect(play).toHaveAccessibleName(span([1, 1], [2, 74], 'en', 'playSpan'));

    // Back to where the reader is, in one press.
    await section.getByRole('button', { name: "Start from where I'm reading" }).click();
    await expect(section).toContainText(`${span([1, 1], [1, 7])} · 7 Ayahs`);
    await expect(section.getByRole('button', { name: "Start from where I'm reading" })).toHaveCount(
      0,
    );

    // Surah to Surah: Al-Ikhlas to An-Nas, three items, followed, then it stops.
    await division.selectOption('surah');
    await from.getByLabel('Surah').selectOption('112');
    await to.getByLabel('Surah').selectOption('114');
    await expect(section).toContainText(`${span([112, 1], [114, 6])} · 15 Ayahs`);
    await play.click();
    await expect(bar(page)).toContainText('Surah Al-Ikhlaas');
    await expect(bar(page)).toContainText('Your range');
    await expectHighlights(page, ['bismillah-112', 'ayah-112-1']);
    const player = await openPlayer(page);
    await player.getByRole('button', { name: 'Queue', exact: true }).click();
    await expect(player.getByRole('listitem')).toHaveCount(3);
    // Two repeat counts, and none of the legacy choices (the owner's tenth pass).
    for (const gone of [
      'After the range',
      'When the queue ends',
      'Play what follows',
      'Following verse by verse',
      'Add to queue',
      'Play range',
    ]) {
      await expect(player.getByText(gone)).toHaveCount(0);
    }
    await expect(player.getByRole('button', { name: /^Repeat:/ })).toHaveCount(0);
    // Endless while it plays: which time through it this is shows beside it.
    await (await repeatOn(page, 'range')).selectOption('∞');
    await expect(section).toContainText('Round 1');
    expect(problems).toEqual([]);
  });

  test('in Arabic, dark: the range, no axe violations', async ({ page, context }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null, theme: 'dark' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/ar/quran/');
    await hydrated(page);
    await expect(rangePlay(page, 'ar')).toHaveAccessibleName(
      span([1, 1], [1, 7], 'ar', 'playSpan'),
    );
    await openPlayer(page, 'ar');
    await rangeDivision(page, 'ar').selectOption('half');
    await expect(rangeSection(page, 'ar')).toContainText(span([1, 1], [2, 43], 'ar'));
    await expect(rangePlay(page, 'ar')).toHaveAccessibleName(
      span([1, 1], [2, 43], 'ar', 'playSpan'),
    );
    await expectNoAxeViolations(page);
  });
});
