import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import {
  bar,
  chooseMode,
  hydrated,
  mediaState,
  message,
  openPlayer,
  playSurah,
  rangeDivision,
  rangeEnd,
  rangePlay,
  rangeSection,
  repeatOn,
  savePreferences,
  span,
  toolbar,
} from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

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

    // Mushaf flow: no box (2026-12-18): a quiet line over each page, its number and its divisions,
    // and the page's text in a frame of hairlines (the owner's fifteenth pass), with nothing behind.
    await chooseMode(page, 'flow');
    await expect(page.locator('[data-reader-view="flow"]')).toBeVisible();
    await expect(sheet.getByRole('heading', { level: 2 })).toHaveText('Page 42');
    await expect(sheet).toContainText("Juz' 3 · Hizb 5");
    await expect(page.locator('#page-42 p.quran-text [id^="ayah-"]')).toHaveCount(4);
    await expect(page.locator('#page-42 .page-frame p.quran-text')).toHaveCount(1);
    await expect(page.locator('#page-42 .page-frame').getByRole('heading')).toHaveCount(0);
    const next = page.locator('#page-43');
    for (const side of ['top', 'bottom', 'left', 'right'] as const) {
      await expect(next).toHaveCSS(`border-${side}-width`, '0px');
    }
    await expect(next).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(next.locator('.page-frame')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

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
    await chooseMode(page, 'focus');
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

  test('every page has a frame, the opening pages their own; the text keeps its printed lines and measure', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await savePreferences(context, { translation: null, ayahDisplay: 'flow' });
    await page.goto('/en/quran/1/');
    await hydrated(page);
    const frame = (n: number) => page.locator(`[data-page="${n}"] .page-frame`);
    // Every page (the owner's fifteenth pass): a quiet double hairline in place of the hairline
    // between pages; pages 1 and 2 have the illuminated frame (the fourteenth pass). The page's
    // number stays above the frame, the Surah's title and text inside it.
    for (const n of [1, 2, 3]) await expect(frame(n)).toHaveCount(1);
    await expect(page.locator('[data-page] .opening-frame')).toHaveCount(2);
    await expect(frame(3)).not.toHaveClass(/opening-frame/);
    const rule = (n: number) =>
      frame(n).evaluate((element) => {
        const style = getComputedStyle(element, '::before');
        return `${style.borderTopWidth} ${style.outlineStyle} ${style.outlineOffset}`;
      });
    expect(await rule(3)).toBe('1px solid -5px');
    expect(await rule(1)).toBe('1px none -5px');
    expect(
      await page
        .locator('[data-page="3"]')
        .evaluate((element) => getComputedStyle(element).borderTopWidth),
    ).toBe('0px');
    await expect(frame(1).locator('#surah-1')).toHaveCount(1);
    await expect(frame(2).locator('#surah-2, #bismillah-2, #ayah-2-5')).toHaveCount(3);
    await expect(frame(3).locator('#ayah-2-6')).toHaveCount(1);
    await expect(frame(1).getByRole('heading', { name: 'Page 1' })).toHaveCount(0);
    // Drawn, not written: its corners, finials and flourish are hidden, with no text of their own.
    const art = frame(1).locator('.opening-frame-art');
    await expect(art).toHaveAttribute('aria-hidden', 'true');
    await expect(art.locator('> span')).toHaveCount(8);
    expect(await art.textContent()).toBe('');
    await expect(frame(3).locator('.opening-frame-art')).toHaveCount(0);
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
    for (const n of [1, 3]) {
      const [box, sheet] = await Promise.all([
        frame(n).boundingBox(),
        page.locator(`[data-page="${n}"]`).boundingBox(),
      ]);
      expect(Math.round((box?.x ?? 0) - (sheet?.x ?? 0))).toBe(-16);
      expect(Math.round((box?.width ?? 0) - (sheet?.width ?? 0))).toBe(32);
      expect(Math.round((box?.x ?? 0) + (box?.width ?? 0) / 2)).toBe(720);
    }
    const printed = (n: number) =>
      page
        .locator(`[data-page="${n}"] .mushaf-lines`)
        .first()
        .evaluate((element) =>
          getComputedStyle(element).getPropertyValue('--mushaf-printed').trim(),
        );
    for (const n of [1, 2, 3]) expect(await printed(n)).toBe('1');

    // Pages 1 and 2: the Bismillah and the Ayahs in a medallion, the title above it. Every line of
    // the text, and the band of an Ayah being recited, inside the circle's inner ring.
    const medallion = (n: number) => page.locator(`[data-page="${n}"] .opening-medallion`);
    await expect(medallion(2).locator('#bismillah-2, #ayah-2-1, #ayah-2-5')).toHaveCount(3);
    await expect(medallion(2).locator('#surah-2')).toHaveCount(0);
    await expect(page.locator('[data-page="3"] .opening-medallion')).toHaveCount(0);
    const circle = (n: number) =>
      medallion(n).evaluate((element) => {
        const disc = element.querySelector('.opening-medallion-disc') as HTMLElement;
        const ring = getComputedStyle(disc, '::before');
        const box = disc.getBoundingClientRect();
        const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
        const lines: DOMRect[] = [];
        const walker = document.createTreeWalker(disc, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent?.trim() || node.parentElement?.closest('.sr-only')) continue;
          range.selectNodeContents(node);
          lines.push(...[...range.getClientRects()].filter((rect) => rect.width > 0));
        }
        const reach = Math.max(
          ...lines.flatMap((r) =>
            [
              [r.left, r.top],
              [r.right, r.top],
              [r.left, r.bottom],
              [r.right, r.bottom],
            ].map(([a, b]) => Math.hypot((a ?? 0) - x, (b ?? 0) - y)),
          ),
        );
        // The ring's inner edge: its border and band (5px) inside its radius.
        return {
          round: ring.borderRadius,
          width: ring.width,
          room: parseFloat(ring.width) / 2 - 5 - reach,
        };
      });
    for (const n of [1, 2]) {
      const { round, width, room } = await circle(n);
      expect(round).toBe('50%');
      expect(width).toBe('585px');
      expect(room).toBeGreaterThan(0);
    }
    // The circle meets neither the title above it nor the closing flourish below.
    const [title, disc, end] = await Promise.all([
      page.locator('#surah-2').boundingBox(),
      medallion(2).locator('.opening-medallion-disc').boundingBox(),
      frame(2).boundingBox(),
    ]);
    const top = (disc?.y ?? 0) + (disc?.height ?? 0) / 2 - 292.5;
    expect(top).toBeGreaterThan((title?.y ?? 0) + (title?.height ?? 0));
    expect(top + 585).toBeLessThan((end?.y ?? 0) + (end?.height ?? 0) - 40);
    await expectNoAxeViolations(page);

    // In another face the text has no printed lines, so no circle either.
    await page.evaluate(() => {
      document.documentElement.dataset.quranFont = 'amiri';
    });
    const drawn = () =>
      medallion(1)
        .locator('.opening-medallion-disc')
        .evaluate((element) => getComputedStyle(element, '::before').content);
    await expect.poll(drawn).toBe('none');
    await page.evaluate(() => {
      delete document.documentElement.dataset.quranFont;
    });
    await expect.poll(drawn).toBe('""');

    // A phone: the frame near the screen's edges, the text in its printed lines, smaller, and
    // whole inside the circle (the owner's twenty-fourth pass).
    await page.setViewportSize({ width: 320, height: 640 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    for (const n of [1, 3]) {
      const small = await frame(n).boundingBox();
      expect(Math.round(small?.x ?? 0)).toBe(6);
      expect(Math.round((small?.x ?? 0) + (small?.width ?? 0))).toBe(314);
    }
    await expect(art.locator('[data-at="left"]')).toBeHidden();
    expect(await printed(1)).toBe('1');
    expect(await drawn()).toBe('""');
    for (const n of [1, 2])
      await expect.poll(async () => (await circle(n)).room).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  test("a recited Ayah's band stays inside the opening medallion", async ({ page, context }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/2/');
    await hydrated(page);
    await playSurah(page, 2);
    // The band: a stroke behind each line of the words (the sixteenth pass), its 0.2em shadow
    // included, all inside the inner ring.
    const room = (id: string) =>
      page.evaluate((id) => {
        const disc = document.querySelector('[data-page="2"] .opening-medallion-disc');
        const element = document.querySelector(
          `#${id}[data-band="inline"], #${id} [data-band="inline"]`,
        );
        if (!disc || !element) return -1;
        const box = disc.getBoundingClientRect();
        const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
        const radius = parseFloat(getComputedStyle(disc, '::before').width) / 2 - 5;
        const shadow = parseFloat(getComputedStyle(element).fontSize) * 0.2;
        let reach = 0;
        for (const r of element.getClientRects()) {
          for (const [a, b] of [
            [r.left - shadow, r.top - shadow],
            [r.right + shadow, r.top - shadow],
            [r.left - shadow, r.bottom + shadow],
            [r.right + shadow, r.bottom + shadow],
          ]) {
            reach = Math.max(reach, Math.hypot((a ?? 0) - x, (b ?? 0) - y));
          }
        }
        return radius - reach;
      }, id);
    const stroke = (id: string) =>
      page.evaluate((id) => {
        const element = document.querySelector<HTMLElement>(
          `#${id}[data-band="inline"], #${id} [data-band="inline"]`,
        );
        const text = element?.closest('p');
        if (!element || !text) return null;
        const style = getComputedStyle(element);
        const size = parseFloat(getComputedStyle(text).fontSize);
        const lines = [...element.getClientRects()].map((r) => r.height);
        return {
          background: style.backgroundColor,
          radius: parseFloat(style.borderTopLeftRadius),
          // The tallest line's stroke, its shadow included, for the text's 2.2em line.
          height: (Math.max(...lines) + 2 * 0.2 * parseFloat(style.fontSize)) / size,
          lines: lines.length,
        };
      }, id);
    const soft = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--accent-soft').trim(),
    );
    expect(soft).toBe('#e3eeec');
    for (const id of ['bismillah-2', 'ayah-2-2', 'ayah-2-4']) {
      const recited = page.locator(`#${id}[aria-current="true"]`);
      await expect(recited).toHaveCount(1, { timeout: 10_000 });
      expect(await room(id)).toBeGreaterThan(0);
      // Rounded strokes that stand apart, line by line, never one block across the lines.
      await expect.poll(async () => (await stroke(id))?.background).toBe('rgb(227, 238, 236)');
      const drawn = await stroke(id);
      expect(drawn?.radius ?? 0).toBeGreaterThan(8);
      expect(drawn?.height ?? 9).toBeLessThan(2.2);
    }
    // Ayah 4 runs over two lines: two strokes.
    expect((await stroke('ayah-2-4'))?.lines).toBe(2);
    // The Bismillah's is as wide as its words, not the page's.
    const [band, disc] = await Promise.all([
      page.locator('#bismillah-2 [data-band="inline"]').boundingBox(),
      page.locator('[data-page="2"] .opening-medallion-disc').boundingBox(),
    ]);
    expect(band?.width ?? 0).toBeLessThan((disc?.width ?? 0) * 0.6);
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

test.describe('two facing pages', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Mushaf flow opens as a printed Mushaf: facing pages side by side, in the Mushaf's order, saved", async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/2/#page-6');
    await hydrated(page);
    await expect(page.locator('#page-6')).toBeInViewport();
    const toggle = toolbar(page).getByRole('button', { name: 'Two facing pages' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    const box = async (n: number) => {
      const rect = await page.locator(`[data-page="${n}"]`).boundingBox();
      if (!rect) throw new Error(`page ${n} is not shown`);
      return rect;
    };
    // One page at a time: each under the one before, in the middle of the window.
    // (Once the page has settled on the link's place: still for half a second.)
    await page.evaluate(async () => {
      await document.fonts.ready;
      const place = () => document.querySelector('[data-page="6"]')?.getBoundingClientRect().y;
      let last = place();
      let since = performance.now();
      while (performance.now() - since < 500) {
        await new Promise(requestAnimationFrame);
        if (place() === last) continue;
        last = place();
        since = performance.now();
      }
    });
    const [above, below] = await page.evaluate(() =>
      [5, 6].map((n) => document.querySelector(`[data-page="${n}"]`)?.getBoundingClientRect()),
    );
    if (!above || !below) throw new Error('pages 5 and 6 are not shown');
    expect(below.y).toBeGreaterThanOrEqual(above.y + above.height - 1);
    expect(Math.round(below.x + below.width / 2)).toBe(720);

    // The reader's place: the first Ayah under the toolbar stays where it is. (Once the link's page
    // is no longer held in place: until the reader's first key or press, it is.)
    await page.keyboard.press('Shift');
    await page.waitForTimeout(300);
    const first = () =>
      page.evaluate(() => {
        const toolbar = document.querySelector('section[aria-label]')?.getBoundingClientRect();
        for (const element of document.querySelectorAll('[data-page] [id^="ayah-"]')) {
          const rect = element.getBoundingClientRect();
          if (rect.bottom > (toolbar?.bottom ?? 0)) return { id: element.id, top: rect.top };
        }
        return null;
      });
    const before = await first();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-mushaf-spread', '');
    // (Polled: the lines are filled again for their new size a frame later, and the place kept.)
    await expect
      .poll(async () => {
        const top = await page.evaluate(
          (id) => document.getElementById(id)?.getBoundingClientRect().top ?? 0,
          before?.id ?? '',
        );
        return Math.abs(top - (before?.top ?? 0)) < 2;
      })
      .toBe(true);

    // An odd page on the right, the even page after it on the left, as tall as each other; the
    // next two below them.
    const [five, six, seven, eight] = await Promise.all([box(5), box(6), box(7), box(8)]);
    expect(five.x).toBeGreaterThan(six.x + six.width);
    expect(five.y).toBe(six.y);
    expect(five.height).toBe(six.height);
    expect(seven.x).toBe(five.x);
    expect(eight.x).toBe(six.x);
    expect(seven.y).toBeGreaterThanOrEqual(five.y + five.height);
    // Centred in the window, clear of its edges (the Surahs' handle, the player's rail).
    expect(Math.round((five.x + five.width + six.x) / 2)).toBe(720);
    expect(six.x).toBeGreaterThan(80);
    expect(five.x + five.width).toBeLessThan(1440 - 80);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1440);
    // Each page keeps the print's lines, its text fitted so that the spread is seen whole.
    for (const n of [5, 6]) {
      const text = await page
        .locator(`[data-page="${n}"] .mushaf-lines`)
        .first()
        .evaluate((element) => ({
          printed: getComputedStyle(element).getPropertyValue('--mushaf-printed').trim(),
          size: parseFloat(getComputedStyle(element.parentElement as Element).fontSize),
        }));
      expect(text.printed).toBe('1');
      expect(text.size).toBeGreaterThanOrEqual(22);
      expect(text.size).toBeLessThanOrEqual(30);
    }
    const [frameFive, frameSix] = await Promise.all([
      page.locator('[data-page="5"] .page-frame').boundingBox(),
      page.locator('[data-page="6"] .page-frame').boundingBox(),
    ]);
    expect(frameFive?.height).toBe(frameSix?.height);

    // The Surahs float at the window's edge beside the spread, never in a column: folded until
    // their handle opens them, over the pages, which do not move.
    const dock = page.locator('.workspace-dock');
    await expect(dock).not.toHaveAttribute('data-open');
    await page.getByRole('button', { name: 'Surahs', exact: true }).click();
    await expect(dock).toHaveAttribute('data-open', '');
    expect((await box(6)).x).toBe(six.x);
    await page.keyboard.press('Escape');
    await expect(dock).not.toHaveAttribute('data-open');
    await expectNoAxeViolations(page);

    // Saved on this device: the next visit opens on the spread, from the first paint.
    await expect
      .poll(() =>
        page.evaluate(
          () => JSON.parse(localStorage.getItem('suhuf.preferences') ?? '{}').state?.mushafSpread,
        ),
      )
      .toBe(true);

    // Narrower than 1280px there is no room for two pages: one page, and no switch.
    await page.setViewportSize({ width: 1200, height: 900 });
    await expect(toggle).toBeHidden();
    await expect.poll(async () => (await box(6)).y > (await box(5)).y).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(toggle).toBeVisible();
    await expect.poll(async () => (await box(6)).y === (await box(5)).y).toBe(true);
    expect(problems).toEqual([]);
  });

  test('in Arabic as in English, page 1 on the right; a Surah that opens on a left-hand page has the page facing it', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await savePreferences(context, { translation: null, mushafSpread: true });
    await page.goto('/ar/quran/');
    await hydrated(page);
    // Marked before the first paint (the head script), as the app marks it.
    await expect(page.locator('html')).toHaveAttribute('data-mushaf-spread', '');
    await expect(
      toolbar(page, 'ar').getByRole('button', { name: message('ar', 'Reader.spread') }),
    ).toHaveAttribute('aria-pressed', 'true');
    const box = async (n: number) => {
      const rect = await page.locator(`[data-page="${n}"]`).boundingBox();
      if (!rect) throw new Error(`page ${n} is not shown`);
      return rect;
    };
    const [one, two] = await Promise.all([box(1), box(2)]);
    expect(one.x).toBeGreaterThan(two.x + two.width);
    expect(one.y).toBe(two.y);
    // The opening pages keep their medallion in the spread.
    const ring = await page
      .locator('[data-page="2"] .opening-medallion-disc')
      .evaluate((element) => getComputedStyle(element, '::before').content);
    expect(ring).toBe('""');

    // Al-Baqara begins on page 2, a left-hand page: page 1 stands beside it.
    await page.goto('/en/quran/2/');
    await hydrated(page);
    await expect(page.locator('[data-page="1"]')).toHaveCount(1);
    const [right, left] = await Promise.all([box(1), box(2)]);
    expect(right.y).toBe(left.y);
    expect(right.x).toBeGreaterThan(left.x);
    // Ayah per line has one column, whatever was chosen for the flow.
    await chooseMode(page, 'lines');
    await expect(page.locator('html')).toHaveAttribute('data-ayah-display', 'lines');
    await expect(toolbar(page).getByRole('button', { name: 'Two facing pages' })).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  /** The pages in the window, and whether each stands beside the one it faces. */
  const facing = (page: Page) =>
    page.evaluate(() => {
      const pages = [...document.querySelectorAll<HTMLElement>('.mushaf-pages > [data-page]')];
      const boxes = new Map(
        pages.map((each) => [Number(each.dataset.page), each.getBoundingClientRect()]),
      );
      const seen = [...boxes].filter(([, box]) => box.bottom > 100 && box.top < innerHeight);
      return {
        last: Math.max(...seen.map(([n]) => n)),
        first: Math.min(...seen.map(([n]) => n)),
        apart: seen.flatMap(([n, box]) => {
          const beside = boxes.get(n % 2 ? n + 1 : n - 1);
          const right = beside && (n % 2 ? box.left > beside.left : box.left < beside.left);
          return beside && right && Math.abs(beside.top - box.top) < 1 ? [] : [n];
        }),
      };
    });

  // The owner's thirtieth pass: scrolled at some speeds, the pages stopped coming after a few.
  for (const [locale, gap] of [
    ['en', 60],
    ['ar', 110],
  ] as const) {
    test(`(${locale}) the whole Mushaf can be paged through, a key every ${gap}ms, there and back`, async ({
      page,
      context,
    }) => {
      const problems = watchConsole(page);
      await savePreferences(context, { translation: null, mushafSpread: true });
      await page.goto(`/${locale}/quran/`);
      await hydrated(page);
      const press = async (key: string, times: number) => {
        for (let i = 0; i < times; i++) {
          await page.keyboard.press(key);
          await page.waitForTimeout(gap);
        }
      };
      await press('PageDown', 45);
      await expect.poll(async () => (await facing(page)).last).toBeGreaterThan(40);
      expect((await facing(page)).apart).toEqual([]);
      const { first } = await facing(page);
      await press('PageUp', 20);
      await expect.poll(async () => (await facing(page)).first).toBeLessThan(first - 10);
      expect((await facing(page)).apart).toEqual([]);
      expect(problems).toEqual([]);
    });
  }

  test('to both ends of the Mushaf', async ({ page, context }) => {
    const often = { intervals: [100], timeout: 10_000 };
    await savePreferences(context, { translation: null, mushafSpread: true });
    await page.goto('/en/quran/#page-593');
    await hydrated(page);
    await expect(page.locator('#page-594')).toBeInViewport();
    await page.mouse.move(720, 450);
    await expect
      .poll(async () => {
        await page.mouse.wheel(0, 800);
        return page.evaluate(
          () => scrollY + innerHeight >= document.documentElement.scrollHeight - 2,
        );
      }, often)
      .toBe(true);
    await expect(page.locator('#page-604')).toHaveCount(1);
    expect((await facing(page)).apart).toEqual([]);

    await page.goto('/ar/quran/#page-14');
    await hydrated(page);
    await expect(page.locator('#page-14')).toBeInViewport();
    await expect
      .poll(async () => {
        await page.mouse.wheel(0, -800);
        return (await facing(page)).first;
      }, often)
      .toBe(1);
    await expect.poll(async () => (await facing(page)).apart).toEqual([]);
  });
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

  test('End of Quran: from where the reader is straight through to the end of An-Naas, then it stops', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    await openPlayer(page);
    await rangeDivision(page).selectOption('toEnd');
    await expect(rangeSection(page)).toContainText(`${span([112, 1], [114, 6])} · 15 Ayahs`);
    await rangePlay(page).click();
    await expectHighlights(page, ['bismillah-112', 'ayah-112-1']);
    // One item a Surah, as one range: Al-Ikhlaas, Al-Falaq, An-Naas.
    const player = await openPlayer(page);
    await player.getByRole('button', { name: 'Queue', exact: true }).click();
    await expect(player.getByRole('listitem')).toHaveCount(3);
    await expect(player.getByRole('listitem').last()).toContainText('An-Naas');
    // To An-Naas, and no further: the last Surah's end is the range's.
    await player.getByRole('listitem').last().getByRole('button').first().click();
    await expect(bar(page)).toContainText('Surah An-Naas');
    const seek = player.getByRole('slider', { name: 'Position' });
    await expect(seek).toBeEnabled();
    await seek.press('End');
    await expect
      .poll(async () => (await mediaState(page)).state, { timeout: 15_000 })
      .toBe('paused');
    await expect(bar(page)).toContainText('Surah An-Naas');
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
      'End of Quran',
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
    // Hizb: pages 2 to 1 become the Hizb they are in.
    await division.selectOption('hizb');
    await expect(from.getByLabel('Hizb')).toHaveValue('1');
    await expect(to.getByLabel('Hizb')).toHaveValue('1');
    await expect(section).toContainText(span([1, 1], [2, 74]));
    await expect(play).toHaveAccessibleName(span([1, 1], [2, 74], 'en', 'playSpan'));

    // End of Quran (the owner's seventeenth pass, in place of the half Hizb): nothing to choose,
    // from where the reader is straight through to the end of An-Naas, said for screen readers.
    await division.selectOption('toEnd');
    await expect(from).toHaveCount(0);
    await expect(to).toHaveCount(0);
    const toEnd = `${span([1, 1], [114, 6])} · 6,236 Ayahs`;
    await expect(section).toContainText(toEnd);
    await expect(section.getByRole('status')).toHaveText(toEnd);
    await expect(play).toHaveAccessibleName(span([1, 1], [114, 6], 'en', 'playSpan'));
    // It already starts where the reader is.
    await expect(section.getByRole('button', { name: "Start from where I'm reading" })).toHaveCount(
      0,
    );
    // Back in Ayahs it keeps both ends.
    await division.selectOption('ayah');
    await expect(to.getByLabel('Surah')).toHaveValue('114');
    await expect(to.getByLabel('Ayah', { exact: true })).toHaveValue('6');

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
    await rangeDivision(page, 'ar').selectOption('toEnd');
    await expect(rangeSection(page, 'ar')).toContainText(span([1, 1], [114, 6], 'ar'));
    await expect(rangePlay(page, 'ar')).toHaveAccessibleName(
      span([1, 1], [114, 6], 'ar', 'playSpan'),
    );
    await expectNoAxeViolations(page);
  });
});
