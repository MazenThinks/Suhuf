import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { expect, test } from './test';

/** E2E_BASE_URL points the tests at a running dev server instead of the static export. */
const againstDevServer = Boolean(process.env.E2E_BASE_URL);

const { translations } = JSON.parse(readFileSync('content/translations.json', 'utf8')) as {
  translations: { translator: string }[];
};

/** A pause mark, the sajdah sign or the rub el hizb, written as a token of its own. */
const SIGN_TOKEN = /^[ۖ-ۜ۞۩]+$/;

/**
 * The three Quran faces: Scheherazade New is the default, DigitalKhatt New Madina and Amiri Quran
 * the alternatives.
 * `bandAyah`: an Al-Mulk Ayah whose Mushaf-flow band, drawn as it was before the sixteenth pass
 * (the face's whole glyph box, painted in the normal order), would cover ink at phone width.
 * Amiri's glyph box (2.45em) is taller than the 2.2 line height, so every Ayah would;
 * Scheherazade's (2.04em) is not, so only its rare deep tails and tall stacks reach the band's
 * shadow (Ayahs 23 and 29). Madina's covers no ink in any Ayah (measured): with the browser's 0.1em
 * space its shadow reached across into the next word, but the face's extra word spacing
 * (globals.css) leaves room. Its test checks the band as built only (`layeringShows: false`); the
 * other two show that the check can see the defect. The band as built, a stroke shorter than the
 * line (the sixteenth pass) and painted beneath the text, covers no ink in any of the three.
 */
const QURAN_FACES = [
  { name: 'Scheherazade New', quranFont: 'scheherazade', bandAyah: 23, layeringShows: true },
  { name: 'DigitalKhatt New Madina', quranFont: 'madina', bandAyah: 2, layeringShows: false },
  { name: 'Amiri Quran', quranFont: 'amiri', bandAyah: 3, layeringShows: true },
] as const;

/** Saves the Quran face the way the app does, before any page script runs. */
async function useQuranFace(page: Page, quranFont: string) {
  await page.addInitScript((font) => {
    localStorage.setItem(
      'suhuf.preferences',
      JSON.stringify({ state: { quranFont: font }, version: 5 }),
    );
  }, quranFont);
}

/** Waits until the Quran text is drawn in the face next/font registered for `quranFont`. */
async function expectQuranFace(page: Page, quranFont: string) {
  const text = page.locator('p.quran-text').first();
  await expect
    .poll(() =>
      text.evaluate((e, font) => {
        const first = (list: string) => list.split(',')[0]?.replace(/["']/g, '').trim();
        const registered = getComputedStyle(document.documentElement).getPropertyValue(
          `--font-face-${font}`,
        );
        return (
          first(getComputedStyle(e).fontFamily) === first(registered) &&
          document.fonts.check(`16px "${first(registered)}"`, e.textContent ?? '')
        );
      }, quranFont),
    )
    .toBe(true);
}

/** On /design: Al-Mulk in the preview, with Ayah `ayah` (3 by default) being recited. */
async function showAlMulkAyah(page: Page, ayah = 3) {
  const preview = page.locator('section[aria-labelledby="display-modes"]');
  await preview.getByLabel('Surah').selectOption({ label: 'Al-Mulk' });
  const forward = preview.getByRole('button', { name: 'Highlight the next Ayah' });
  for (let n = 1; n < ayah; n++) await forward.click();
  await expect(preview.getByRole('status')).toHaveText(`Reciting Ayah ${ayah}`);
  return preview;
}

/**
 * Counts pixels that are solid ink without the highlight and the highlight's color with it:
 * ink the highlight covers. Both screenshots are decoded in a blank page of the same context.
 */
async function countHiddenInk(
  context: BrowserContext,
  withHighlight: Buffer,
  without: Buffer,
  colors: { highlight: string; ink: string },
) {
  const page = await context.newPage();
  const result = await page.evaluate(
    async ({ a, b, colors }) => {
      const pixels = async (src: string) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context2d = canvas.getContext('2d');
        if (!context2d) throw new Error('no 2d context');
        context2d.drawImage(image, 0, 0);
        return context2d.getImageData(0, 0, image.width, image.height).data;
      };
      const rgb = (css: string) => (css.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
      const highlight = rgb(colors.highlight);
      const ink = rgb(colors.ink);
      const distance = (data: Uint8ClampedArray, i: number, c: number[]) =>
        Math.hypot(data[i]! - c[0]!, data[i + 1]! - c[1]!, data[i + 2]! - c[2]!);
      const range = Math.hypot(...highlight.map((v, i) => v - ink[i]!));
      const on = await pixels(a);
      const off = await pixels(b);
      let inkPixels = 0;
      let hidden = 0;
      for (let i = 0; i < off.length; i += 4) {
        if (distance(off, i, ink) >= range * 0.35) continue;
        inkPixels++;
        if (distance(on, i, highlight) < range * 0.12) hidden++;
      }
      return { ink: inkPixels, hidden };
    },
    {
      a: `data:image/png;base64,${withHighlight.toString('base64')}`,
      b: `data:image/png;base64,${without.toString('base64')}`,
      colors,
    },
  );
  await page.close();
  return result;
}

test.describe('About page', () => {
  for (const [locale, title] of [
    ['ar', 'عن صُحُف'],
    ['en', 'About Suhuf'],
  ] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`/${locale}/about/ in ${colorScheme}: credits Tanzil, no axe violations, no console problems`, async ({
        page,
      }) => {
        const problems = watchConsole(page);
        await page.emulateMedia({ colorScheme });
        await page.goto(`/${locale}/about/`);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
        await expect(page.locator('a[href="https://tanzil.net/"]')).toBeVisible();
        // The one place that names every translator, and who prepared the Tafsir.
        const main = page.getByRole('main');
        const named = (await main.textContent()) ?? '';
        expect(translations.filter(({ translator }) => !named.includes(translator))).toEqual([]);
        await expect(main).toContainText(
          locale === 'ar'
            ? 'التفسير باللغة العربية، من إعداد مجمع الملك فهد'
            : 'prepared by the King Fahd',
        );
        await expectNoAxeViolations(page);
        expect(problems).toEqual([]);
      });
    }
  }

  test('the footer links to it', async ({ page }) => {
    await page.goto('/en/');
    await page.getByRole('contentinfo').getByRole('link', { name: 'About and sources' }).click();
    await expect(page).toHaveURL('/en/about/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('About Suhuf');
  });
});

test.describe('404 page', () => {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`in ${colorScheme}: status 404, both languages, no axe violations`, async ({ page }) => {
      const problems = watchConsole(page);
      await page.emulateMedia({ colorScheme });
      const response = await page.goto('/en/no-such-page/');
      expect(response?.status()).toBe(404);
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
      const heading = page.getByRole('heading', { level: 1 });
      await expect(heading).toContainText('الصفحة غير موجودة');
      await expect(heading).toContainText('Page not found');
      await expect(page.getByRole('link', { name: 'الصفحة الرئيسية' })).toHaveAttribute(
        'href',
        '/ar/',
      );
      await expect(page.getByRole('link', { name: 'Home page' })).toHaveAttribute('href', '/en/');
      await expectNoAxeViolations(page);
      // The page's own 404 status is expected (the browser logs it without a URL; any other
      // failed request still shows up with its URL). Nothing else may fail.
      const unexpected = problems.filter(
        (p) => !p.endsWith('/en/no-such-page/') && !p.includes('status of 404 (Not Found)'),
      );
      expect(unexpected).toEqual([]);
    });
  }
});

test.describe('/design review page', () => {
  test('is not part of the static export', async ({ page }) => {
    test.skip(againstDevServer, 'the dev server serves /design');
    for (const path of ['/ar/design/', '/en/design/']) {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
    }
  });

  for (const [locale, title, translationError, modes] of [
    [
      'ar',
      'مراجعة التصميم',
      'تعذّر تحميل الترجمة. تحقّق من الاتصال',
      ['آية في كل سطر', 'متصلة كالمصحف', 'آية واحدة'],
    ],
    [
      'en',
      'Design review',
      "The translation couldn't be loaded. Check your connection",
      ['Ayah per line', 'Mushaf flow', 'One Ayah'],
    ],
  ] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`/${locale}/design/ in ${colorScheme}: every display mode has no axe violations, no console problems`, async ({
        page,
      }) => {
        test.skip(!againstDevServer, '/design exists only on the dev server');
        const problems = watchConsole(page);
        await page.emulateMedia({ colorScheme });
        await page.goto(`/${locale}/design/`);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
        // Either the translation loaded and its translator is credited, or the page says it didn't.
        await expect(
          page.getByText('Saheeh International').or(page.getByText(translationError)).first(),
        ).toBeVisible();
        const preview = page.locator('section[aria-labelledby="display-modes"]');
        for (const mode of modes) {
          await preview.getByRole('radio', { name: mode, exact: true }).check({ force: true });
          await expect(preview.getByRole('radio', { name: mode })).toBeChecked();
          // The Ayah being recited is marked for assistive technology, not only by color.
          await expect(preview.locator('[aria-current="true"]')).toHaveCount(1);
          await expect(preview.locator('#ayah-1-2')).toHaveAttribute('aria-current', 'true');
          await expectNoAxeViolations(page);
        }
        expect(problems).toEqual([]);
      });
    }
  }

  test.describe('Ayah display modes', () => {
    test.skip(!againstDevServer, '/design exists only on the dev server');

    test('the highlight follows the recited Ayah in every mode, and the place is kept across modes', async ({
      page,
    }) => {
      await page.goto('/en/design/');
      const preview = page.locator('section[aria-labelledby="display-modes"]');
      const forward = preview.getByRole('button', { name: 'Highlight the next Ayah' });
      const current = preview.locator('[aria-current="true"]');

      // Ayah per line: one list item per Ayah, each with its translation.
      await expect(preview.locator('ol > li')).toHaveCount(7);
      await forward.click();
      await expect(current).toHaveCount(1);
      await expect(current).toHaveAttribute('id', 'ayah-1-3');
      await expect(preview.getByRole('status')).toHaveText('Reciting Ayah 3');

      // Mushaf flow: the Ayahs run inline in one right-to-left paragraph, Arabic only.
      await preview.getByRole('radio', { name: 'Mushaf flow', exact: true }).check({ force: true });
      const flow = preview.locator('p[dir="rtl"]').filter({ has: page.locator('#ayah-1-1') });
      await expect(flow.locator('span[id^="ayah-"]')).toHaveCount(7);
      await expect(current).toHaveAttribute('id', 'ayah-1-3');
      await forward.click();
      await expect(current).toHaveAttribute('id', 'ayah-1-4');

      // One Ayah: only the recited Ayah, with its translation, and where it is in the Surah.
      await preview.getByRole('radio', { name: 'One Ayah', exact: true }).check({ force: true });
      await expect(preview.locator('[id^="ayah-"]')).toHaveCount(1);
      await expect(current).toHaveAttribute('id', 'ayah-1-4');
      await expect(preview.getByText('Ayah 4 of 7')).toBeVisible();
      await forward.click();
      await expect(current).toHaveAttribute('id', 'ayah-1-5');
      await expect(preview.getByText('Ayah 5 of 7')).toBeVisible();
    });

    test('one-Ayah mode with nothing playing shows the last position, says so, and steps by hand', async ({
      page,
    }) => {
      await page.goto('/en/design/');
      const preview = page.locator('section[aria-labelledby="display-modes"]');
      await preview.getByRole('radio', { name: 'One Ayah', exact: true }).check({ force: true });
      await preview.getByLabel('Recitation playing').uncheck();

      await expect(preview.getByRole('status')).toHaveText('Not playing');
      await expect(preview.locator('[aria-current="true"]')).toHaveCount(0);
      await expect(preview.getByText('Ayah 2 of 7')).toBeVisible();
      await expect(preview.getByText('Nothing is playing.', { exact: false })).toBeVisible();

      const previous = preview.getByRole('button', { name: 'Previous Ayah', exact: true });
      const next = preview.getByRole('button', { name: 'Next Ayah', exact: true });
      await previous.click();
      await expect(preview.getByText('Ayah 1 of 7')).toBeVisible();
      await expect(previous).toBeDisabled();
      for (let step = 0; step < 6; step += 1) await next.click();
      await expect(preview.getByText('Ayah 7 of 7')).toBeVisible();
      await expect(next).toBeDisabled();

      // Back to the list: nothing is highlighted, and the place is the Ayah stepped to.
      await preview
        .getByRole('radio', { name: 'Ayah per line', exact: true })
        .check({ force: true });
      await expect(preview.locator('[aria-current="true"]')).toHaveCount(0);
      await expect(preview.locator('#ayah-1-7')).toBeInViewport();
    });

    test("the Bismillah heading comes from the Surah's own Ayah 1 and is highlighted while recited", async ({
      page,
    }) => {
      await page.goto('/en/design/');
      const preview = page.locator('section[aria-labelledby="display-modes"]');
      await preview.getByLabel('Surah').selectOption({ label: 'Al-Ikhlaas' });
      const back = preview.getByRole('button', { name: 'Highlight the previous Ayah' });
      await back.click();
      await expect(preview.getByRole('status')).toHaveText('Reciting the Bismillah');
      // Compared with Tanzil's text itself, never with a typed-in string.
      const quran = JSON.parse(readFileSync('content/quran-uthmani.json', 'utf8')) as {
        surahs: string[][];
      };
      const ayahOne = quran.surahs[111]![0]!;
      for (const mode of ['Ayah per line', 'Mushaf flow', 'One Ayah']) {
        // By its label, as a reader does: a forced click on the hidden input itself lands wherever the
        // page has moved to meanwhile.
        const radio = page.getByRole('radio', { name: mode, exact: true });
        await preview.locator('label').filter({ has: radio }).click();
        await expect(preview.getByRole('radio', { name: mode, exact: true })).toBeChecked();
        const heading = preview.locator('#bismillah-112');
        await expect(heading).toHaveAttribute('aria-current', 'true');
        const text = (await heading.textContent()) ?? '';
        expect(text.split(' ')).toHaveLength(4);
        expect(ayahOne.startsWith(`${text} `)).toBe(true);
      }
      // In one-Ayah mode the heading sits above Ayah 1, which is shown but not yet recited.
      await expect(preview.getByText('Ayah 1 of 4')).toBeVisible();
      await expect(preview.locator('#ayah-112-1')).not.toHaveAttribute('aria-current', 'true');
    });

    test('Arabic: Eastern Arabic digits, right-to-left Quran text, mirrored arrows', async ({
      page,
    }) => {
      await page.goto('/ar/design/');
      const preview = page.locator('section[aria-labelledby="display-modes"]');
      await preview.getByRole('radio', { name: 'آية واحدة', exact: true }).check({ force: true });
      await expect(preview.getByText('الآية ٢ من ٧')).toBeVisible();
      await expect(preview.locator('#ayah-1-2 p[lang="ar"]')).toHaveAttribute('dir', 'rtl');
      const next = preview.getByRole('button', { name: 'الآية التالية', exact: true });
      await expect(next.locator('svg')).toHaveCSS('rotate', '180deg');
    });

    for (const face of QURAN_FACES) {
      test(`${face.name}: pause marks stay on the line of their word in every mode, at phone width`, async ({
        page,
      }) => {
        await useQuranFace(page, face.quranFont);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/en/design/');
        const preview = await showAlMulkAyah(page);
        await expectQuranFace(page, face.quranFont);
        // Al-Mulk 3 has pause marks written as tokens of their own; counted in Tanzil's text.
        const quran = JSON.parse(readFileSync('content/quran-uthmani.json', 'utf8')) as {
          surahs: string[][];
        };
        const signs = quran.surahs[66]![2]!.split(' ').filter((t) => SIGN_TOKEN.test(t)).length;
        expect(signs).toBeGreaterThan(0);
        for (const mode of ['Ayah per line', 'Mushaf flow', 'One Ayah']) {
          await preview.getByRole('radio', { name: mode, exact: true }).check({ force: true });
          const lineCounts = await preview
            .locator('#ayah-67-3')
            .evaluate((ayah) =>
              [...ayah.querySelectorAll('span.whitespace-nowrap')]
                .filter((span) => /[ۖ-ۜ۞۩]/.test(span.textContent ?? ''))
                .map((span) => span.getClientRects().length),
            );
          // Each sign is kept with its word, and that pair sits on one line.
          expect(lineCounts).toEqual(Array(signs).fill(1));
        }
      });

      for (const colorScheme of ['light', 'dark'] as const) {
        test(`${face.name}, Mushaf flow in ${colorScheme}: the highlight covers no mark on the lines around it`, async ({
          browser,
        }) => {
          // A band as tall as the face's glyph box (and its shadow) reaches into the lines around
          // it, so painted in the normal order it would cover kasras, tails and tall marks there;
          // the stroke is shorter and painted beneath the text. Compare the flow with the
          // highlight against the same flow with it made transparent.
          const n = face.bandAyah;
          const context = await browser.newContext({
            viewport: { width: 390, height: 844 },
            deviceScaleFactor: 2,
            colorScheme,
            reducedMotion: 'reduce',
          });
          const page = await context.newPage();
          await useQuranFace(page, face.quranFont);
          await page.goto('/en/design/');
          const preview = await showAlMulkAyah(page, n);
          await expectQuranFace(page, face.quranFont);
          await preview
            .getByRole('radio', { name: 'Mushaf flow', exact: true })
            .check({ force: true });
          const ayah = preview.locator(`#ayah-67-${n}`);
          await expect(ayah).toHaveAttribute('aria-current', 'true');
          await ayah.evaluate((el) => el.scrollIntoView({ block: 'center' }));
          const box = await ayah.boundingBox();
          if (!box) throw new Error(`Ayah ${n} is not rendered`);
          const clip = { x: 0, y: box.y - 60, width: 390, height: box.height + 120 };
          const colors = await ayah.evaluate((el) => ({
            highlight: getComputedStyle(el).backgroundColor,
            ink: getComputedStyle(el).color,
          }));
          const hiddenInk = async () => {
            const withHighlight = await page.screenshot({ clip });
            const off = await page.addStyleTag({
              content: `#ayah-67-${n}{background-color:transparent!important;box-shadow:none!important;transition:none!important}`,
            });
            const without = await page.screenshot({ clip });
            await off.evaluate((style) => (style as HTMLStyleElement).remove());
            return countHiddenInk(context, withHighlight, without, colors);
          };
          const asBuilt = await hiddenInk();
          expect(asBuilt.ink).toBeGreaterThan(5000);
          expect(asBuilt.hidden).toBe(0);
          // The check can see the defect: with the band as tall as the glyph box and the layering
          // undone (every Ayah's, since a positioned neighbour paints over the band too), it finds
          // covered ink. (The stroke alone, layering undone, covers none: measured.)
          if (face.layeringShows) {
            await page.addStyleTag({
              content: `[data-band]{position:static!important;z-index:auto!important}#ayah-67-${n}{--stroke:1!important}`,
            });
            expect((await hiddenInk()).hidden).toBeGreaterThan(0);
          }
          await context.close();
        });
      }
    }
  });

  test('the player bar is docked on the phone’s section bar, floats at the bottom from 640px, and from 900px along the end edge', async ({
    page,
  }) => {
    test.skip(!againstDevServer, '/design exists only on the dev server');
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/en/design/');
    const bar = page.locator('[data-player-docked]');
    const tabs = page.locator('nav.fixed');
    await expect(bar).toBeVisible();
    for (const scroll of [0, 3000]) {
      await page.evaluate((y) => window.scrollTo(0, y), scroll);
      const [box, tabsBox] = [await bar.boundingBox(), await tabs.boundingBox()];
      expect(tabsBox && Math.round(tabsBox.y + tabsBox.height)).toBe(800);
      // A strip from side to side, on the section bar (the owner's twenty-fourth pass).
      expect(box && Math.round(box.y + box.height)).toBe(Math.round(tabsBox?.y ?? 0));
      expect(box && [Math.round(box.x), Math.round(box.width)]).toEqual([0, 390]);
    }
    // From 640px there is no section bar: the pill floats 12px above the bottom edge, centered,
    // the mini-player at its full width (the owner's twenty-first pass).
    await page.setViewportSize({ width: 800, height: 800 });
    await expect(tabs).toBeHidden();
    const box = await bar.boundingBox();
    expect(box && Math.round(box.y + box.height)).toBe(788);
    expect(box && Math.round(box.width)).toBe(512);
    expect(box && Math.round(box.x + box.width / 2)).toBe(400);
    // From 900px, a rail along the end edge (the right one in English), 12px in, at mid-height
    // (the owner's thirteenth pass); the page keeps no room for it at the bottom.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(bar).toHaveAttribute('data-player-edge', '');
    const rail = await bar.boundingBox();
    expect(rail && Math.round(rail.x + rail.width)).toBe(1268);
    expect(rail && Math.round(rail.y + rail.height / 2)).toBe(400);
    expect(rail?.width ?? 999).toBeLessThan(80);
    expect(await page.evaluate(() => getComputedStyle(document.body).paddingBottom)).toBe('0px');
  });

  test('Ayah actions appear on hover for mouse users', async ({ page }) => {
    test.skip(!againstDevServer, '/design exists only on the dev server');
    await page.goto('/en/design/');
    const actions = page.locator('#ayah-1-3').getByRole('group', { name: 'Ayah actions' });
    await expect(actions).toHaveCSS('opacity', '0');
    await page.locator('#ayah-1-3').hover();
    await expect(actions).toHaveCSS('opacity', '1');
  });

  test('Ayah actions are always shown on touch screens', async ({ browser }) => {
    test.skip(!againstDevServer, '/design exists only on the dev server');
    const context = await browser.newContext({
      viewport: { width: 390, height: 800 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto('/en/design/');
    const actions = page.locator('#ayah-1-3').getByRole('group', { name: 'Ayah actions' });
    await expect(actions).toHaveCSS('opacity', '1');
    await context.close();
  });
});
