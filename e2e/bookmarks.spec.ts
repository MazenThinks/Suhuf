import type { BrowserContext, Page } from '@playwright/test';
import { devices } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { controlsBack, digits, hydrated, message, savePreferences, toolbar } from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

/*
 * Stop and resume (the owner's twenty-sixth pass): bookmarking the Ayah stopped at from the text
 * itself, the list of them in the Surahs panel, and the last place read, which keeps itself.
 */

const menu = (page: Page) => page.locator('[data-ayah-menu]');
const resume = (page: Page) => page.locator('[data-resume]');
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('suhuf.lastRead'));

/** Where the reader stopped, as an earlier visit left it (a reload keeps what is there by then). */
const readBefore = (context: BrowserContext, surah: number, ayah: number) =>
  context.addInitScript(
    (place) => {
      if (sessionStorage.getItem('e2e') === null) localStorage.setItem('suhuf.lastRead', place);
      sessionStorage.setItem('e2e', '1');
    },
    JSON.stringify([surah, ayah]),
  );

const place = (locale: 'en' | 'ar', name: string, ayah: number) =>
  message(locale, 'AyahMenu.one', { surah: name, from: digits(ayah, locale) });

/** Presses an Ayah's number, once the text is at rest. */
async function pressNumber(page: Page, id: string, touch = false) {
  const number = page.locator(`#${id} .ayah-end`);
  await expect(number).toBeInViewport();
  await expect(page.locator('[data-reader-view][data-selection]')).toBeVisible();
  let before = await number.boundingBox();
  for (let still = 0; still < 3; ) {
    await page.waitForTimeout(60);
    const now = await number.boundingBox();
    still = now?.y === before?.y ? still + 1 : 0;
    before = now;
  }
  if (!before) throw new Error('no number');
  const at = [before.x + before.width / 2, before.y + before.height / 2] as const;
  if (touch) await page.touchscreen.tap(...at);
  else await page.mouse.click(...at);
}

for (const [locale, name, colorScheme] of [
  ['en', 'Al-Baqara', 'light'],
  ['ar', 'البقرة', 'dark'],
] as const) {
  test(`(${locale}) an Ayah's number bookmarks it; the bookmark is marked, listed, kept, gone to and removed`, async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme });
    await savePreferences(context, { translation: null, ayahDisplay: 'flow', surahsPanel: true });
    await page.goto(`/${locale}/quran/2/#ayah-97`);
    await hydrated(page);
    const text = await page.locator('#ayah-2-98').textContent();
    const at98 = place(locale, name, 98);
    const toggle = menu(page).getByRole('button', {
      name: message(locale, 'AyahMenu.bookmark', { place: at98 }),
    });
    await pressNumber(page, 'ayah-2-98');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    const ayah = page.locator('#ayah-2-98');
    await expect(ayah).toHaveAttribute('data-saved');
    await expect(
      page.getByText(message(locale, 'AyahMenu.bookmarked', { place: at98 })),
    ).toBeVisible();
    // Said to screen readers with the Ayah's number; not a character of the text changes.
    await expect(ayah).toContainText(message(locale, 'Quran.ayahSaved', { number: '98' }));
    const bare = (words: string | null) =>
      words?.replace(/^[^\u0671\u0621-\u064a]*/, '').slice(-60);
    expect(bare((await ayah.textContent())?.slice(-30) ?? '')).toBe(bare(text?.slice(-30) ?? ''));

    // Another, then the list: the newest first, each with its page.
    await pressNumber(page, 'ayah-2-101');
    await menu(page).locator('button[aria-pressed="false"]:not(:has([data-swatch]))').click();
    const panel = page.locator('aside').filter({
      has: page.getByRole('radio', { name: message(locale, 'Workspace.tabs.bookmarks') }),
    });
    const tab = panel.getByRole('radio', { name: message(locale, 'Workspace.tabs.bookmarks') });
    await tab.check({ force: true });
    const list = panel.getByRole('region', { name: message(locale, 'Bookmarks.list') });
    await expect(list.getByRole('link')).toHaveCount(2);
    await expect(list.getByRole('link').first()).toHaveAttribute('href', /quran\/2\/?#ayah-101$/);
    await expect(list.getByRole('link').last()).toHaveAccessibleName(
      `${at98}${message(locale, 'Workspace.onPage', { page: digits(15, locale) })}`,
    );
    await expectNoAxeViolations(page);

    // Kept: after a reload, from another Surah, back to it.
    await page.goto(`/${locale}/quran/67/`);
    await hydrated(page);
    await tab.check({ force: true });
    await list.getByRole('link').last().click();
    await expect(ayah).toBeInViewport();
    await expect(ayah).toHaveAttribute('data-saved');
    await expect(page).toHaveURL(/#ayah-(2-)?98$/);

    // Removed from the list, and from the text's own menu.
    // Pressed with the mouse itself: Playwright's click() may scroll the page to a button it finds
    // moving (the header is sliding away here), and the Ayah gone to must stay where it was put.
    const remove = await list
      .getByRole('button', { name: message(locale, 'Bookmarks.remove', { place: at98 }) })
      .boundingBox();
    if (!remove) throw new Error('no remove button');
    await page.mouse.click(remove.x + remove.width / 2, remove.y + remove.height / 2);
    await expect(ayah).not.toHaveAttribute('data-saved');
    await expect
      .poll(() => ayah.evaluate((el) => Math.round(el.getClientRects()[0]?.top ?? 0)))
      .toBe(160);
    await expect(list.getByRole('link')).toHaveCount(1);
    await pressNumber(page, 'ayah-2-101');
    await menu(page).locator('button[aria-pressed="true"]').click();
    await expect(list.getByRole('link')).toHaveCount(0);
    await expect(list.getByText(message(locale, 'Bookmarks.empty'))).toBeVisible();
    expect(problems).toEqual([]);
  });
}

test('the last place read keeps itself, is offered where the Mushaf opens, and is gone to', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await savePreferences(context, { translation: null, ayahDisplay: 'flow' });
  await page.goto('/en/quran/67/');
  await hydrated(page);
  // Read on to the next page: the place follows.
  await page.locator('#ayah-67-13').evaluate((ayah) => {
    window.scrollTo({ top: ayah.getBoundingClientRect().top + window.scrollY - 200 });
  });
  await expect.poll(() => saved(page), { timeout: 10_000 }).toMatch(/^\[67,1\d\]$/);
  const kept = JSON.parse((await saved(page)) ?? '') as [number, number];

  // The home page and My Library say where, with its page.
  await page.goto('/en/');
  const link = page.locator('[data-last-read]');
  await expect(link).toHaveText(`Continue from Al-Mulk, Ayah ${kept[1]}, page 563`);
  await expect(link).toHaveAttribute('href', `/en/quran/67/#ayah-${kept[1]}`);
  await page.goto('/en/library/');
  await expect(link).toBeVisible();

  // The Mushaf opened at its beginning offers it, and doesn't write over it meanwhile.
  await page.goto('/en/quran/');
  await hydrated(page);
  const go = resume(page).getByRole('button', {
    name: `Continue from Al-Mulk, Ayah ${kept[1]}`,
  });
  await expect(go).toBeVisible();
  await page.waitForTimeout(3000);
  expect(await saved(page)).toBe(JSON.stringify(kept));
  await expectNoAxeViolations(page);
  await go.click();
  await expect(page.locator(`#ayah-67-${kept[1]}`)).toBeInViewport();
  await expect(resume(page)).toHaveCount(0);
  // Going back to it leaves it where it was.
  await page.waitForTimeout(3200);
  expect(await saved(page)).toBe(JSON.stringify(kept));
});

test('the offer: only at a beginning, for a place elsewhere; closed, the new place is kept', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await savePreferences(context, { translation: null, ayahDisplay: 'flow' });
  await readBefore(context, 2, 97);
  const opened = async (path: string) => {
    // A new document each time, even where only the address's # differs.
    await page.goto('/en/about/');
    await page.goto(path);
    await hydrated(page);
    await expect(page.locator('[data-reader-view][data-selection]')).toBeVisible();
    await page.waitForTimeout(400);
  };
  // Asked for by its address, or another Surah by name: no offer.
  for (const path of ['/en/quran/2/#ayah-120', '/en/quran/36/']) {
    await opened(path);
    await expect(resume(page)).toHaveCount(0);
    await page.evaluate(() => localStorage.setItem('suhuf.lastRead', '[2,97]'));
  }
  await opened('/en/quran/2/');
  await expect(resume(page)).toBeVisible();
  await resume(page).getByRole('button', { name: 'Not now' }).click();
  await expect(resume(page)).toHaveCount(0);
  await expect.poll(() => saved(page), { timeout: 8000 }).toBe('[2,1]');
});

test('the last place in the panel’s list, and forgotten there', async ({ page, context }) => {
  await mockSources(context);
  await page.setViewportSize({ width: 1440, height: 900 });
  await savePreferences(context, { translation: null, ayahDisplay: 'flow', surahsPanel: true });
  await readBefore(context, 18, 10);
  await page.goto('/en/quran/36/');
  await hydrated(page);
  await page.getByRole('radio', { name: 'Bookmarks' }).check({ force: true });
  const last = page.getByRole('region', { name: 'Last read' });
  await expect(last.getByRole('link')).toHaveAccessibleName(/^Al-Kahf, Ayah 10, page 294$/);
  await last.getByRole('button', { name: 'Forget this place' }).click();
  await expect(last.getByRole('link')).toHaveCount(0);
  await expect(last.getByText('on this device only')).toBeVisible();
});

test('a press in the panel right after going to a place there does not leave the text short of it', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await page.setViewportSize({ width: 1440, height: 900 });
  await savePreferences(context, { translation: null, ayahDisplay: 'flow', surahsPanel: true });
  await readBefore(context, 2, 98);
  await page.goto('/en/quran/67/');
  await hydrated(page);
  await page.getByRole('radio', { name: 'Bookmarks' }).check({ force: true });
  const row = page.getByRole('region', { name: 'Last read' }).getByRole('link');
  await expect(row).toBeVisible();
  // As on a slow computer: the text there takes its final size a moment after it is gone to.
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await row.click();
  for (let i = 0; i < 6; i++) {
    await page.locator('aside h3').first().dispatchEvent('pointerdown');
    await page.waitForTimeout(60);
  }
  // Under the toolbar, where the Ayahs gone to are put (scroll-mt-40: 160px).
  await expect
    .poll(() =>
      page.locator('#ayah-2-98').evaluate((ayah) => Math.round(ayah.getClientRects()[0]?.top ?? 0)),
    )
    .toBe(160);
});

test('a visitor who has not read here: no link at home, and nothing of it loaded', async ({
  page,
}) => {
  await page.goto('/en/');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[data-last-read]')).toHaveCount(0);
  await expect(page.getByText('Continue from')).toHaveCount(0);
});

for (const [display, preferences] of [
  ['Mushaf flow', { ayahDisplay: 'flow' }],
  ['page by page', { ayahDisplay: 'flow', mushafSlides: true }],
  ['One Ayah', { ayahDisplay: 'focus' }],
] as const) {
  test.describe(`on a phone, ${display}`, () => {
    const { defaultBrowserType: _, ...phone } = devices['iPhone 13'];
    test.use(phone);

    test('back to the last place with a tap; what floats keeps clear of the rest', async ({
      page,
      context,
    }) => {
      await mockSources(context);
      await savePreferences(context, { translation: null, ...preferences });
      await readBefore(context, 2, 97);
      await page.goto('/ar/quran/');
      await hydrated(page);
      await expect(resume(page)).toBeVisible();
      await controlsBack(page).catch(() => {});
      await page.waitForTimeout(400);
      const over = await page.evaluate(() => {
        const box = document.querySelector('[data-resume] > div')?.getBoundingClientRect();
        if (!box) return ['gone'];
        return [
          ...document.querySelectorAll(
            '[data-reader-notch], [data-player-docked], nav.fixed, header button, header a',
          ),
        ]
          .filter((other) => {
            const { left, right, top, bottom, width } = other.getBoundingClientRect();
            return (
              width > 0 &&
              left < box.right &&
              right > box.left &&
              top < box.bottom &&
              bottom > box.top
            );
          })
          .map((other) => other.outerHTML.slice(0, 80))
          .concat(box.left < 0 || box.right > innerWidth ? ['off the side'] : []);
      });
      expect(over).toEqual([]);
      await resume(page).getByRole('button', { name: 'تابع من سورة البقرة، الآية ٩٧' }).tap();
      await expect(page.locator('#ayah-2-97')).toBeInViewport();
      await expect(resume(page)).toHaveCount(0);
      if (display !== 'Mushaf flow') return;
      // The number under a finger: its menu, below the line, and the bookmark.
      await pressNumber(page, 'ayah-2-98', true);
      await expect(menu(page)).toHaveAccessibleName(
        message('ar', 'AyahMenu.label', { subject: place('ar', 'البقرة', 98) }),
      );
      await menu(page)
        .getByRole('button', { name: /^علامة مرجعية/ })
        .tap();
      await expect(page.locator('#ayah-2-98')).toHaveAttribute('data-saved');
      await controlsBack(page);
      await toolbar(page, 'ar').getByRole('button').first().tap();
      const dialog = page.locator('dialog[open]');
      await dialog
        .getByRole('radio', { name: message('ar', 'Workspace.tabs.bookmarks') })
        .check({ force: true });
      const list = dialog.getByRole('region', { name: message('ar', 'Bookmarks.list') });
      await expect(list.getByRole('link')).toHaveCount(1);
      await list.getByRole('link').tap();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('#ayah-2-98')).toBeInViewport();
    });
  });
}
