import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { finger } from './finger';
import {
  bar,
  controlsBack,
  hydrated,
  message,
  playSurah,
  rangePlay,
  savePreferences,
  toolbar,
} from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

/*
 * Mushaf flow page by page (the owner's twenty-fifth pass): one page at a time, or two facing ones,
 * turned as a printed Mushaf's, the next page on the left in both languages.
 */

type Locale = 'en' | 'ar';

const open = async (
  page: Page,
  path: string,
  preferences: Record<string, unknown> = {},
): Promise<void> => {
  await mockSources(page.context());
  await savePreferences(page.context(), { mushafSlides: true, hints: ['mushaf'], ...preferences });
  await page.goto(path);
  await hydrated(page);
  await expect(page.locator('[data-slides] [data-page]').first()).toBeVisible();
};

/** The slide shown: its pages, whether it stands exactly in its place, and what can be seen of it. */
const shown = (page: Page) =>
  page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('.mushaf-slides');
    const slide = row?.querySelector<HTMLElement>(':scope > :not([inert])');
    // Not there yet: the view loads when it is first asked for.
    if (!row || !slide) return { pages: [], off: Number.POSITIVE_INFINITY };
    const area = row.getBoundingClientRect();
    const box = slide.getBoundingClientRect();
    const words = [...slide.querySelectorAll('.mushaf-lines [data-w]')];
    const seen = (word: Element | undefined) => {
      if (!word) return false;
      const { left, right, top, bottom } = word.getBoundingClientRect();
      const at = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      return at !== null && slide.contains(at);
    };
    return {
      pages: [...slide.querySelectorAll<HTMLElement>('[data-page]')].map((each) =>
        Number(each.dataset.page),
      ),
      off: Math.abs(box.left - area.left),
      whole: slide.scrollHeight <= slide.clientHeight + 1,
      firstSeen: seen(words[0]),
      lastSeen: seen(words.at(-1)),
      printed: [...slide.querySelectorAll('.mushaf-lines')].every(
        (lines) => getComputedStyle(lines).getPropertyValue('--mushaf-printed').trim() === '1',
      ),
      sideways: document.documentElement.scrollWidth - window.innerWidth,
    };
  });

/** Waits until these pages, and no others, are shown in their place. */
const at = async (page: Page, ...pages: number[]) => {
  await expect.poll(async () => (await shown(page)).pages).toEqual(pages);
  await expect.poll(async () => (await shown(page)).off).toBeLessThan(1);
};

/**
 * Waits until a page of the text that scrolls is at its place and the toolbar at rest: Playwright
 * scrolls the page itself to press something that is still moving.
 */
const settled = async (page: Page, n: number, locale: Locale = 'en') => {
  let last = '';
  await expect
    .poll(async () => {
      const boxes = await Promise.all([
        page.locator(`#page-${n}`).boundingBox(),
        toolbar(page, locale).boundingBox(),
      ]);
      const now = JSON.stringify(boxes);
      const still = now === last && Math.abs(boxes[0]?.y ?? 1000) < 300;
      last = now;
      return still;
    })
    .toBe(true);
};

const step = (page: Page, which: 'next' | 'previous', locale: Locale = 'en') =>
  page.getByRole('button', { name: message(locale, `Reader.${which}Page`), exact: true });

const toggle = (page: Page, locale: Locale = 'en') =>
  toolbar(page, locale).getByRole('button', { name: message(locale, 'Reader.slides') });

test.describe('page by page, on a computer', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const locale of ['ar', 'en'] as const) {
    test(`(${locale}) the switch, the arrow keys and the buttons; saved, and back to scrolling`, async ({
      page,
    }) => {
      const problems = watchConsole(page);
      await mockSources(page.context());
      await page.goto(`/${locale}/quran/2/#page-5`);
      await hydrated(page);
      await settled(page, 5, locale);
      await expect(toggle(page, locale)).toHaveAttribute('aria-pressed', 'false');
      await toggle(page, locale).click();
      await expect(toggle(page, locale)).toHaveAttribute('aria-pressed', 'true');
      await at(page, 5);
      const first = await shown(page);
      expect(first).toMatchObject({ whole: true, firstSeen: true, lastSeen: true, printed: true });

      // The next page is on the left, as in a printed Mushaf, in both languages.
      await page.keyboard.press('ArrowLeft');
      await at(page, 6);
      await expect(page).toHaveURL(/#page-6$/);
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await at(page, 8);
      await page.keyboard.press('ArrowRight');
      await at(page, 7);
      const [next, previous, text] = await Promise.all([
        step(page, 'next', locale).boundingBox(),
        step(page, 'previous', locale).boundingBox(),
        page.locator('#page-7').boundingBox(),
      ]);
      expect((next?.x ?? 0) + (next?.width ?? 0)).toBeLessThanOrEqual(text?.x ?? 0);
      expect(previous?.x ?? 0).toBeGreaterThanOrEqual((text?.x ?? 0) + (text?.width ?? 0));
      await step(page, 'next', locale).click();
      await at(page, 8);
      await step(page, 'previous', locale).click();
      await at(page, 7);

      // Kept over a reload; the other pages are out of reach of the keyboard and screen readers.
      await page.reload();
      await hydrated(page);
      await at(page, 7);
      expect(await page.locator('.mushaf-slides > :not([inert])').count()).toBe(1);

      // Scrolling again, at the same page.
      await toggle(page, locale).click();
      await expect(page.locator('.mushaf-slides')).toHaveCount(0);
      await expect(page.locator('#page-7')).toBeInViewport();
      expect(problems).toEqual([]);
    });
  }

  test("Tanzil's text, unchanged, and the footer in reach", async ({ page }) => {
    await open(page, '/en/quran/2/#page-5');
    const text = await page
      .locator('#page-5 .mushaf-lines [data-w]')
      .evaluateAll((words) => words.map((word) => word.textContent).join(' '));
    const { surahs } = JSON.parse(readFileSync('content/quran-uthmani.json', 'utf8')) as {
      surahs: string[][];
    };
    expect(text.replaceAll(/ ?\u06dd[\u0660-\u0669]+/g, '')).toBe(
      (surahs[1] ?? []).slice(24, 29).join(' '),
    );
    // The page stays where it is as what comes after it rises over it.
    const before = await page.locator('#page-5').boundingBox();
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, 2000);
    await expect(page.locator('body > footer').getByRole('link')).toBeInViewport();
    expect(await page.locator('#page-5').boundingBox()).toEqual(before);
    // And a turn uncovers it.
    await page.keyboard.press('ArrowLeft');
    await at(page, 6);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('a swipe on a trackpad turns one page, short or long, and its end turns no other', async ({
    page,
  }) => {
    await open(page, '/en/quran/2/#page-5');
    await page.mouse.move(640, 400);
    const swipe = async (...by: number[]) => {
      for (const dx of by) {
        await page.mouse.wheel(dx, 0);
        await page.waitForTimeout(16);
      }
    };
    // A finger moving right brings what is on the left: the next page.
    await swipe(-8, -20, -30, -12, -4);
    await at(page, 6);
    await page.waitForTimeout(250);
    await swipe(-20, -60, -140, -200, -180, -150, -120, -90, -60, -40, -25, -15, -8, -4, -2);
    await at(page, 7);
    await page.waitForTimeout(250);
    await swipe(20, 60, 90, 40, 10);
    await at(page, 6);
    // Up and down is the page's own.
    await page.waitForTimeout(250);
    await page.mouse.wheel(10, 300);
    await page.waitForTimeout(300);
    await at(page, 6);
  });

  test('from the first page to the last: no step past either', async ({ page }) => {
    await open(page, '/en/quran/#page-1');
    await at(page, 1);
    await expect(step(page, 'previous')).toBeDisabled();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(300);
    await at(page, 1);
    // A far jump shows its page at once, not the hundreds between.
    await page.evaluate(() => {
      window.location.hash = '#page-603';
    });
    await at(page, 603);
    await page.keyboard.press('ArrowLeft');
    await at(page, 604);
    await expect(step(page, 'next')).toBeDisabled();
  });

  test('another width, or two facing pages on and off: the same page', async ({ page }) => {
    await open(page, '/en/quran/#page-293');
    await at(page, 293);
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.waitForTimeout(300);
    await at(page, 293);
    await page.setViewportSize({ width: 1440, height: 900 });
    await at(page, 293);
    await toolbar(page)
      .getByRole('button', { name: message('en', 'Reader.spread') })
      .click();
    await at(page, 293, 294);
    const [right, left] = await Promise.all(
      [293, 294].map((n) => page.locator(`#page-${n}`).boundingBox()),
    );
    expect((left?.x ?? 0) + (left?.width ?? 0)).toBeLessThan(right?.x ?? 0);
    expect(await shown(page)).toMatchObject({ whole: true, printed: true, sideways: 0 });
    await page.keyboard.press('ArrowLeft');
    await at(page, 295, 296);
    await page.keyboard.press('ArrowRight');
    await at(page, 293, 294);
  });

  for (const spread of [false, true]) {
    test(`turned faster than it slides (${spread ? 'two pages' : 'one page'}): a page is always there`, async ({
      page,
    }) => {
      await open(page, '/en/quran/', { mushafSpread: spread });
      await at(page, ...(spread ? [1, 2] : [1]));
      const blank = () =>
        page.evaluate(() => {
          const row = document.querySelector('.mushaf-slides')?.getBoundingClientRect();
          return ![...document.querySelectorAll('.mushaf-slides [data-page]')].some((each) => {
            const box = each.getBoundingClientRect();
            return row && box.left < row.right && box.right > row.left;
          });
        });
      let blanks = 0;
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press('ArrowLeft');
        await page.waitForTimeout(60);
        if (await blank()) blanks += 1;
      }
      expect(blanks).toBe(0);
      await at(page, ...(spread ? [51, 52] : [26]));
    });
  }

  test('a recitation turns the page after its last Ayah; a turn by hand stays, and back', async ({
    page,
  }) => {
    await open(page, '/en/quran/2/#page-5');
    await at(page, 5);
    // The mocked recitation is an Ayah a second: 25 to 29 on this page, then the next.
    await rangePlay(page).click();
    await expect(page.locator('#ayah-2-28[aria-current]')).toBeVisible({ timeout: 8000 });
    await at(page, 5);
    await expect(page.locator('#ayah-2-30[aria-current]')).toBeVisible({ timeout: 8000 });
    await at(page, 6);
    const back = page.getByRole('button', { name: message('en', 'Reader.returnToCurrent') });
    await expect(back).toHaveCount(0);
    // Turned away by hand: it stays, and offers the way back.
    await page.keyboard.press('ArrowLeft');
    await at(page, 7);
    await expect(back).toBeVisible();
    await page.waitForTimeout(1500);
    await at(page, 7);
    await back.click();
    await expect.poll(async () => (await shown(page)).pages[0]).toBeLessThan(7);
    await expect(page.locator('[data-slides] [aria-current="true"]').first()).toBeVisible();
    await expect(back).toHaveCount(0);
  });

  test('with reduced motion nothing slides, and no page turns by itself', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, '/en/quran/112/');
    await at(page, 604);
    await playSurah(page, 112);
    await page.keyboard.press('ArrowRight');
    // There at once.
    expect((await shown(page)).pages).toEqual([603]);
    expect((await shown(page)).off).toBeLessThan(1);
    await expect(
      page.getByRole('button', { name: message('en', 'Reader.returnToCurrent') }),
    ).toBeVisible();
    await page.waitForTimeout(1200);
    await at(page, 603);
  });

  test('a page taller than the window, at a large size, scrolls in its own place', async ({
    page,
  }) => {
    await open(page, '/en/quran/2/#ayah-2-286', { quranSize: 44 });
    await at(page, 49);
    const tall = page.locator('[data-slide="tall"]');
    await expect(tall).toBeVisible();
    // The Ayah asked for is in view, though it is far down its page.
    await expect(page.locator('#ayah-2-286')).toBeInViewport();
    // The keyboard reaches it and scrolls it; the frame stays.
    await tall.focus();
    const start = await tall.evaluate((element) => element.scrollTop);
    await page.keyboard.press('PageDown');
    await expect.poll(() => tall.evaluate((element) => element.scrollTop)).toBeGreaterThan(start);
    await page.keyboard.press('ArrowLeft');
    await at(page, 50);
    expect(await page.locator('[data-slide="tall"]').evaluate((each) => each.scrollTop)).toBe(0);
  });

  for (const [locale, colorScheme] of [
    ['ar', 'light'],
    ['en', 'dark'],
  ] as const) {
    test(`no axe violations (${locale}, ${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await open(page, `/${locale}/quran/2/#page-50`);
      await at(page, 50);
      await expectNoAxeViolations(page);
    });
  }
});

test.describe('page by page, on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  for (const locale of ['ar', 'en'] as const) {
    test(`(${locale}) the page takes the whole screen; a finger turns it, one page a swipe`, async ({
      page,
    }) => {
      await open(page, `/${locale}/quran/2/#page-5`);
      await at(page, 5);
      await expect(page.locator('html')).toHaveAttribute('data-header-hidden', '');
      const first = await shown(page);
      expect(first).toMatchObject({ whole: true, firstSeen: true, lastSeen: true, printed: true });
      expect(first.sideways).toBe(0);
      expect((await page.locator('#page-5').boundingBox())?.y).toBeLessThan(8);

      // Slanted, as fingers are: the page turns, and nothing goes up or down.
      await finger(page, [70, 300], [330, 340]);
      await at(page, 6);
      await finger(page, [70, 300], [330, 270]);
      await at(page, 7);
      await finger(page, [330, 300], [70, 310]);
      await at(page, 6);
      // Dragged a little and let go at rest: the page comes back.
      await finger(page, [180, 300], [260, 300], { rest: true });
      await page.waitForTimeout(500);
      await at(page, 6);
      expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);

      // A tap brings the controls, and the buttons with them.
      await expect(step(page, 'next', locale)).toHaveCSS('opacity', '0');
      await page.touchscreen.tap(195, 330);
      await expect(page.locator('html')).not.toHaveAttribute('data-header-hidden');
      await expect(step(page, 'next', locale)).toHaveCSS('opacity', '1');
      await step(page, 'next', locale).tap();
      await at(page, 7);
      await expect(page.locator('html')).toHaveAttribute('data-header-hidden', '');
    });
  }

  test('switched on in the text: the page being read, and a word on how it works', async ({
    page,
  }) => {
    await mockSources(page.context());
    await savePreferences(page.context(), { hints: ['mushaf'] });
    await page.goto('/en/quran/2/#page-5');
    await hydrated(page);
    await settled(page, 5);
    // A scroll up brings the controls, and the end of the page before: the page opened is still
    // the one that fills the window.
    await expect(page.locator('html')).toHaveAttribute('data-header-hidden', '');
    await controlsBack(page);
    await settled(page, 5);
    await expect(page.locator('#ayah-2-24')).toBeInViewport();
    await toggle(page).tap();
    await at(page, 5);
    await expect(page.getByText(message('en', 'Reader.slidesHint'))).toBeVisible();
  });

  test('a recitation: the player under the page, which is turned after its last Ayah', async ({
    page,
  }) => {
    await open(page, '/en/quran/2/#page-5');
    await page.touchscreen.tap(195, 330);
    await expect(page.locator('html')).not.toHaveAttribute('data-header-hidden');
    await rangePlay(page).tap();
    await expect(page.locator('#ayah-2-26[aria-current]')).toBeVisible({ timeout: 8000 });
    await page.touchscreen.tap(195, 330);
    await expect(page.locator('html')).toHaveAttribute('data-header-hidden', '');
    await page.waitForTimeout(300);
    const strip = await bar(page).boundingBox();
    const text = await page.locator('#page-5').boundingBox();
    expect((text?.y ?? 0) + (text?.height ?? 0)).toBeLessThanOrEqual((strip?.y ?? 0) + 2);
    await expect(page.locator('#ayah-2-30[aria-current]')).toBeVisible({ timeout: 8000 });
    await at(page, 6);
  });

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 844, height: 390 },
  ]) {
    test(`${viewport.width} × ${viewport.height}: turned, and scrolled where it is taller`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await open(page, '/ar/quran/2/#page-5');
      await at(page, 5);
      const tall = page.locator('[data-slide="tall"]');
      if ((await tall.count()) > 0) {
        await finger(page, [160, 300], [165, 120]);
        await expect.poll(() => tall.evaluate((each) => each.scrollTop)).toBeGreaterThan(5);
        await at(page, 5);
      }
      const { width } = viewport;
      await finger(page, [width * 0.2, 200], [width * 0.85, 210]);
      await at(page, 6);
      expect((await shown(page)).sideways).toBe(0);
    });
  }
});
