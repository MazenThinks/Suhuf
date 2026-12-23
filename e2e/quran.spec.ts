import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { chooseMode, modeRadio, openSettings, settingsButton } from './helpers';
import { expect, test } from './test';

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

// Quran text and interface strings are read from the project's own files, never retyped here: a
// retyped Ayah can differ from Tanzil's by the order of two marks and look identical.
const quran = readJson('content/quran-uthmani.json') as { surahs: string[][] };
const surahNames = (
  readJson('content/surahs.json') as { surahs: { name: string; transliteration: string }[] }
).surahs;
const transliteration = (surah: number) => surahNames[surah - 1]?.transliteration ?? '';
/** Where each quarter of a Hizb begins, as [surah, ayah] (Tanzil's metadata, checked at build). */
const quarters = (readJson('content/quran-divisions.json') as { quarters: [number, number][] })
  .quarters;
const messages = { en: readJson('src/messages/en.json'), ar: readJson('src/messages/ar.json') };

const tanzil = (surah: number, ayah: number) => quran.surahs[surah - 1]?.[ayah - 1] ?? '';

/** An Ayah as the reader shows it: Ayah 1 without the Bismillah, which is a heading above it. */
const shown = (surah: number, ayah: number) =>
  ayah === 1 && surah !== 1 && surah !== 9
    ? tanzil(surah, 1).split(' ').slice(4).join(' ')
    : tanzil(surah, ayah);

/** A message with its {placeholders} filled in. */
function message(locale: 'en' | 'ar', path: string, values: Record<string, string> = {}) {
  const template = path.split('.').reduce((node, key) => node[key], messages[locale]) as string;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? `{${key}}`);
}

const arabicDigits = (value: number) =>
  new Intl.NumberFormat('ar-u-nu-arab', { useGrouping: false }).format(value);

/**
 * Al-Quran Cloud is never called from the tests: every request gets made-up text that says what
 * it is ("[test] en.sahih 67:3"), so a test can tell which edition and Ayah the page shows.
 * `failFor` answers every request for that Surah with HTTP 503 until `heal()` is called.
 */
async function mockAlQuranCloud(
  context: BrowserContext | Page,
  { failFor = 0 }: { failFor?: number } = {},
) {
  let failing = failFor > 0;
  await context.route('https://api.alquran.cloud/**', async (route) => {
    const match = /\/v1\/surah\/(\d+)\/([a-z]{2,3}\.[a-z0-9-]+)$/.exec(route.request().url());
    const headers = { 'access-control-allow-origin': '*' };
    if (!match) return route.fulfill({ status: 404, headers, body: '{}' });
    const surah = Number(match[1]);
    if (failing && surah === failFor) return route.fulfill({ status: 503, headers, body: '{}' });
    const edition = match[2];
    const count = quran.surahs[surah - 1]?.length ?? 0;
    const ayahs = Array.from({ length: count }, (_, i) => ({
      numberInSurah: i + 1,
      text: `[test] ${edition} ${surah}:${i + 1}`,
    }));
    return route.fulfill({
      status: 200,
      headers,
      json: { code: 200, status: 'OK', data: { ayahs } },
    });
  });
  return {
    heal: () => {
      failing = false;
    },
  };
}

/**
 * Waits until React has hydrated the element: the static HTML is clickable before that, but its
 * buttons do nothing yet.
 */
async function hydrated(page: Page, selector: string) {
  await page.waitForFunction((s) => {
    const element = document.querySelector(s);
    return element !== null && Object.keys(element).some((key) => key.startsWith('__reactProps'));
  }, selector);
}

const INDEX_READY = 'input[type="search"]';
const READER_READY = 'button[aria-controls$="-settings"]';

/** The app's JavaScript (not its CSS): blocking it leaves only the static HTML and head scripts. */
const APP_SCRIPTS = /\/_next\/static\/.+\.js(\?.*)?$/;

/** One option of a segmented control (a radio button inside its visible label). */
const option = (page: Page, name: string) =>
  page.locator('label').filter({ has: page.getByRole('radio', { name, exact: true }) });

/** Saves preferences the way the app does, before any page script runs. */
async function savePreferences(context: BrowserContext, state: Record<string, unknown>) {
  await context.addInitScript((saved) => {
    localStorage.setItem('suhuf.preferences', JSON.stringify({ state: saved, version: 3 }));
  }, state);
}

const journey = {
  en: { query: 'mulk', name: 'Al-Mulk', number: '67', ayah: '3' },
  ar: { query: 'الملك', name: surahNames[66]?.name ?? '', number: '٦٧', ayah: '٣' },
} as const;

test.describe('golden journey: open a Surah, switch translation, copy an Ayah', () => {
  for (const locale of ['en', 'ar'] as const) {
    test(`in ${locale === 'en' ? 'English' : 'Arabic'}`, async ({ page, context }) => {
      const j = journey[locale];
      const problems = watchConsole(page);
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await mockAlQuranCloud(context);

      await page.goto(`/${locale}/quran/surahs/`);
      await hydrated(page, INDEX_READY);
      await page.getByLabel(message(locale, 'QuranIndex.searchLabel')).fill(j.query);
      await expect(page.locator('main ul > li')).toHaveCount(1);
      await page.locator('main ul > li a').click();
      await expect(page).toHaveURL(`/${locale}/quran/67/`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        message(locale, 'Reader.heading', { name: j.name }),
      );
      await hydrated(page, READER_READY);
      // The Mushaf opens at the Surah's title; one Ayah per line brings the translation.
      await expect(page.locator('#surah-67')).toBeInViewport();
      await chooseMode(page, 'lines', locale);
      await expect(page.locator('#ayah-67-1')).toContainText('[test] en.sahih 67:1');

      const settings = page.getByRole('button', { name: message(locale, 'Reader.settings') });
      await settings.click();
      await page
        .getByLabel(message(locale, 'Reader.translationLabel'), { exact: true })
        .selectOption('en.pickthall');
      await expect(page.locator('#ayah-67-1')).toContainText('[test] en.pickthall 67:1');
      // The translator is named where the translation is chosen, and on About; under the text there is
      // only the line Tanzil's licence asks for (the owner's twenty-seventh pass).
      await expect(
        page
          .getByLabel(message(locale, 'Reader.translationLabel'), { exact: true })
          .locator('option:checked'),
      ).toContainText('Mohammed Marmaduke William Pickthall');
      const credits = page.locator('[data-reader-credits]');
      await expect(credits.getByRole('link')).toHaveAttribute('href', /^https:\/\/tanzil\.net/);
      await expect(credits.getByRole('link')).toHaveCount(1);
      await expect(credits).not.toContainText('Pickthall');
      await settings.click();

      const ayah = page.locator('#ayah-67-3');
      await ayah.hover();
      await ayah.getByRole('button', { name: message(locale, 'Quran.actions.copy') }).click();
      await expect(
        page.getByRole('status').filter({ hasText: message(locale, 'Reader.copied', j) }),
      ).toBeVisible();
      // The Windows clipboard stores line breaks as CRLF; the text itself must be exact.
      const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(
        /\r\n/g,
        '\n',
      );
      expect(copied).toBe(
        [
          tanzil(67, 3),
          '[test] en.pickthall 67:3 (Mohammed Marmaduke William Pickthall)',
          message(locale, 'Reader.copyReference', { surah: j.name, ...j }),
        ].join('\n'),
      );

      // The choices are remembered.
      await page.reload();
      await expect(page.locator('#ayah-67-1')).toContainText('[test] en.pickthall 67:1');
      expect(problems).toEqual([]);
    });
  }
});

test.describe('the Mushaf', () => {
  test('the Quran tab opens the whole Mushaf at page 1, in Mushaf flow', async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto('/en/');
    const nav = page.getByRole('navigation', { name: message('en', 'Header.nav') });
    await nav.getByRole('link', { name: message('en', 'Header.quran') }).click();
    await expect(page).toHaveURL('/en/quran/');
    await hydrated(page, READER_READY);
    await expect(page.locator('[data-reader-view="flow"]')).toBeVisible();
    // The reading settings say so.
    await openSettings(page);
    await expect(modeRadio(page, 'flow')).toBeChecked();
    await settingsButton(page).click();
    // Page 1 first: Al-Fatiha's title and its Ayahs.
    await expect(page.locator('[data-page]').first()).toHaveAttribute('id', 'page-1');
    await expect(page.locator('#surah-1')).toBeInViewport();
    await expect(page.locator('#ayah-1-1')).toContainText(tanzil(1, 1));
    await expect(nav.getByRole('link', { name: message('en', 'Header.quran') })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(problems).toEqual([]);
  });

  test('scrolling keeps only a window of pages, and a far jump opens there', async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto('/en/quran/');
    await hydrated(page, READER_READY);
    const numbers = () =>
      page
        .locator('[data-page]')
        .evaluateAll((list) => list.map((p) => Number((p as HTMLElement).dataset.page)));
    // Pages join as the reader nears the end of what is there.
    await page.mouse.move(640, 400);
    for (let i = 0; i < 14; i++) {
      await page.mouse.wheel(0, 1500);
      await page.waitForTimeout(150);
    }
    await expect.poll(async () => (await numbers()).at(-1) ?? 0).toBeGreaterThan(12);
    // Never more than 16 on the page, in order, with no gap.
    const shownPages = await numbers();
    expect(shownPages.length).toBeLessThanOrEqual(16);
    expect(shownPages).toEqual(shownPages.map((_, i) => (shownPages[0] ?? 0) + i));

    // A far jump: the window starts again there.
    await page.evaluate(() => {
      window.location.hash = 'page-300';
    });
    await expect(page.locator('#page-300')).toBeInViewport();
    expect((await numbers()).every((n) => Math.abs(n - 300) <= 16)).toBe(true);
    // And an Ayah by its place, anywhere in the Mushaf.
    await page.evaluate(() => {
      window.location.hash = 'ayah-18-10';
    });
    await expect(page.locator('#ayah-18-10')).toBeInViewport();
    await expect(page.locator('#ayah-18-10')).toContainText(tanzil(18, 10));
    expect(problems).toEqual([]);
  });

  test('a Surah opens at its title, with the pages around it', async ({ page }) => {
    await page.goto('/en/quran/107/');
    await hydrated(page, READER_READY);
    // Al-Ma'un begins inside page 602, after Quraysh.
    await expect(page.locator('#surah-107')).toBeInViewport();
    await expect(page.locator('#page-602 #ayah-106-1')).toHaveCount(1);
    await expect(
      page.locator('#surah-107').getByRole('heading', { level: 2 }),
    ).toHaveAccessibleName(`Surah ${transliteration(107)}`);
  });

  test('it is at the title before the scripts run, so nothing moves under a first tap', async ({
    page,
  }) => {
    // The app's scripts never arrive: only the HTML and its inline scripts.
    await page.route('**/_next/static/chunks/**', (route) => route.abort());
    await page.goto('/en/quran/36/');
    // Ya-Sin begins inside page 440, under the end of Fatir.
    const title = page.locator('#surah-36');
    await expect(title).toBeInViewport();
    const top = await title.evaluate((element) => element.getBoundingClientRect().top);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThan(250);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  });

  test('the printed Mushaf’s lines, filled, on a computer and a phone; a chosen size reflows', async ({
    page,
  }) => {
    // The owner's twelfth pass: the lines of the Madinah Mushaf as printed (content/mushaf-lines.json).
    const problems = watchConsole(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/ar/quran/2/#page-5');
    await hydrated(page, READER_READY);
    const sheet = page.locator('#page-5');
    await expect(sheet).toBeInViewport();
    await expect
      .poll(() => sheet.evaluate((n) => (n as HTMLElement).style.getPropertyValue('--page-scale')))
      .not.toBe('');
    const lines = () =>
      sheet.locator('.mushaf-lines').evaluate((p) => {
        const out: { first: string; last: string; width: number }[] = [];
        let items: Element[] = [];
        const flush = () => {
          if (items.length === 0) return;
          const boxes = items.map((i) => i.getBoundingClientRect());
          out.push({
            first: items[0]?.textContent ?? '',
            last: items.at(-1)?.textContent ?? '',
            width: Math.max(...boxes.map((b) => b.right)) - Math.min(...boxes.map((b) => b.left)),
          });
          items = [];
        };
        for (const node of p.querySelectorAll('[data-w], br[data-l]')) {
          if (node.tagName === 'BR' && getComputedStyle(node).display !== 'none') flush();
          else if (node.tagName !== 'BR') items.push(node);
        }
        flush();
        return {
          lines: out,
          measure: p.getBoundingClientRect().width,
          printed: getComputedStyle(p).getPropertyValue('--mushaf-printed').trim(),
        };
      });
    const printed = await lines();
    expect(printed.printed).toBe('1');
    // Fifteen lines, broken where the print breaks them: line 4 ends with "۞ إِنَّ" (2:26).
    expect(printed.lines).toHaveLength(15);
    expect(printed.lines[3]?.last).toBe(tanzil(2, 26).split(' ').slice(0, 2).join(' '));
    expect(printed.lines[4]?.first).toBe(tanzil(2, 26).split(' ')[2]);
    // Every line fills the measure, and none runs past it.
    for (const line of printed.lines) {
      expect(line.width).toBeLessThanOrEqual(printed.measure + 1);
      expect(line.width).toBeGreaterThan(printed.measure - 3);
    }
    await expect(page.locator('#ayah-2-26')).toContainText(tanzil(2, 26));

    // A phone: the same lines, smaller (the owner's twenty-fourth pass).
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await lines()).measure).toBeLessThan(390);
    await expect
      .poll(async () => {
        const { lines: small, measure } = await lines();
        return small.length === 15 && small.every(({ width }) => Math.abs(width - measure) < 3);
      })
      .toBe(true);
    // Larger, as a reader may set it: the text reflows, the print's breaks hidden.
    await page.evaluate(() =>
      document.documentElement.style.setProperty('--quran-user-size', '26px'),
    );
    await page.setViewportSize({ width: 391, height: 844 });
    await expect.poll(async () => (await lines()).printed).toBe('');
    const phone = await lines();
    expect(phone.lines).toHaveLength(1);
    await expect(page.locator('#ayah-2-26')).toContainText(tanzil(2, 26));
    expect(problems).toEqual([]);
  });

  test('pages above join only once the reader goes up, and the text stays put', async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await page.goto('/en/quran/36/');
    await hydrated(page, READER_READY);
    const title = page.locator('#surah-36');
    await expect(title).toBeInViewport();
    // Opened at a title inside page 440: nothing is added above it on its own.
    await page.waitForTimeout(500);
    await expect(page.locator('[data-page]').first()).toHaveAttribute('id', 'page-440');
    // Going up brings page 439, without moving what is on screen.
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, -200);
    await expect(page.locator('#page-439')).toHaveCount(1);
    await expect(title).toBeInViewport();
    expect(problems).toEqual([]);
  });
});

test.describe('Surah index', () => {
  test('lists all 114 Surahs and finds them by name, number and reference', async ({ page }) => {
    const problems = watchConsole(page);
    await mockAlQuranCloud(page);
    await page.goto('/en/quran/surahs/');
    const rows = page.locator('main ul > li');
    await expect(rows).toHaveCount(114);
    await expect(page.getByText('114 Surahs')).toBeVisible();
    await hydrated(page, INDEX_READY);

    const search = page.getByLabel('Find a Surah');
    await search.fill('baqarah');
    await expect(rows).toHaveCount(1);
    await search.fill('112');
    await expect(rows).toHaveText([/Al-Ikhlaas/]);
    // One language: the interface's.
    await expect(rows.first()).not.toContainText(surahNames[111]?.name ?? '-');

    await search.fill('');
    await option(page, 'Madani').click();
    await expect(page.getByText('28 Surahs')).toBeVisible();
    await option(page, 'All').click();

    await search.fill('xqzv');
    await expect(page.getByText('No Surah matches “xqzv”.')).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(rows).toHaveCount(114);
    await expect(search).toBeFocused();

    await search.fill('2:255');
    await page.getByRole('link', { name: 'Go to Ayah 255 of Al-Baqara' }).click();
    await expect(page).toHaveURL('/en/quran/2/#ayah-255');
    await expect(page.locator('#ayah-2-255')).toBeInViewport();
    expect(problems).toEqual([]);
  });

  test('grid view and Juz’ grouping are remembered and shown from the first paint', async ({
    page,
  }) => {
    await page.goto('/en/quran/surahs/');
    await hydrated(page, INDEX_READY);
    await option(page, 'Grid').click();
    await option(page, "By Juz'").click();
    await expect(page.getByRole('heading', { name: "Juz' 30" })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Begins at Al-Baqara, Ayah 142' })).toHaveAttribute(
      'href',
      '/en/quran/2/#ayah-142',
    );

    // Without the app's scripts, only the head script runs: it must already apply the layout.
    await page.route(APP_SCRIPTS, (route) => route.abort());
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-index-view', 'grid');
    await expect(page.locator('html')).toHaveAttribute('data-index-group', 'juz');
    await expect(page.locator('main ul').first()).toHaveCSS('display', 'grid');
    // The one-list markup waits, hidden, for the grouped view instead of flashing.
    await expect(page.locator('[data-index-grouping="surah"]')).toHaveCSS('visibility', 'hidden');
  });

  test('arranged by Hizb: 60 sections from the divisions table, remembered', async ({ page }) => {
    await page.goto('/en/quran/surahs/');
    await hydrated(page, INDEX_READY);
    await option(page, 'By Hizb').click();
    const sections = page.locator('main section');
    await expect(sections).toHaveCount(60);
    await expect(page.getByRole('heading', { level: 2, name: /^Hizb \d+$/ })).toHaveCount(60);

    // Each Hizb begins where its first quarter does.
    for (const hizb of [1, 2, 3, 31, 60]) {
      const [surah, ayah] = quarters[(hizb - 1) * 4] ?? [0, 0];
      const section = sections.nth(hizb - 1);
      await expect(section.getByRole('heading', { level: 2 })).toHaveText(`Hizb ${hizb}`);
      await expect(section.getByRole('link', { name: /^Begins at / })).toHaveAttribute(
        'href',
        `/en/quran/${surah}/#ayah-${ayah}`,
      );
    }
    // A long Surah is listed under every Hizb it spans: Al-Baqara under Hizbs 1 to 5.
    for (let hizb = 1; hizb <= 6; hizb++) {
      await expect(sections.nth(hizb - 1).locator('ul > li', { hasText: 'Al-Baqara' })).toHaveCount(
        hizb <= 5 ? 1 : 0,
      );
    }
    // Hizb 60 begins at Al-A'laa (87) and holds the last 28 Surahs.
    await expect(sections.nth(59).locator('ul > li')).toHaveCount(28);

    // Filters still apply inside the groups.
    await option(page, 'Makki').click();
    await expect(sections.first().locator('ul > li')).toHaveCount(1);

    // Remembered, and applied by the head script before the app's own scripts.
    await page.route(APP_SCRIPTS, (route) => route.abort());
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-index-group', 'hizb');
    await expect(page.locator('[data-index-grouping="surah"]')).toHaveCSS('visibility', 'hidden');
  });

  test('the controls fit on a phone and keep their names', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/ar/quran/surahs/');
    await hydrated(page, INDEX_READY);
    await expect(page.getByLabel(message('ar', 'QuranIndex.searchLabel'))).toHaveAttribute(
      'placeholder',
      message('ar', 'QuranIndex.searchPlaceholder'),
    );
    for (const name of [
      message('ar', 'QuranIndex.arrangeOrder'),
      message('ar', 'QuranIndex.arrangeJuz'),
      message('ar', 'QuranIndex.arrangeHizb'),
      message('ar', 'QuranIndex.viewList'),
      message('ar', 'QuranIndex.viewGrid'),
    ]) {
      await expect(page.getByRole('radio', { name, exact: true })).toHaveCount(1);
    }
    // Nothing spills sideways.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('the header marks the Quran section as current', async ({ page }) => {
    await page.goto('/ar/quran/67/');
    const nav = page.getByRole('navigation', { name: message('ar', 'Header.nav') });
    await expect(nav.getByRole('link', { name: message('ar', 'Header.quran') })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

test.describe('reader', () => {
  test('a deep link to 2:255 lands on Ayat al-Kursi in every display mode', async ({ browser }) => {
    for (const mode of ['lines', 'flow', 'focus'] as const) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await mockAlQuranCloud(context);
      await savePreferences(context, { ayahDisplay: mode });
      const page = await context.newPage();
      const problems = watchConsole(page);
      await page.goto('/ar/quran/2/#ayah-255');
      const ayah = page.locator('#ayah-2-255');
      await expect(ayah).toContainText(tanzil(2, 255));
      if (mode !== 'flow') {
        // (Its code loads on first use: the dev server compiles it then.)
        await expect(page.locator('main')).toContainText('[test] en.sahih 2:255', {
          timeout: 15_000,
        });
      }
      // Near the top of the screen, below what is stuck there, after the translation has arrived.
      // (One Ayah is centred in the space below the toolbar: its view starts there.)
      const box = mode === 'focus' ? page.locator('[data-focus-view]') : ayah;
      await expect
        .poll(() => box.evaluate((e) => Math.round(e.getBoundingClientRect().top)), {
          message: mode,
        })
        .toBeLessThan(300);
      const top = await box.evaluate((e) => e.getBoundingClientRect().top);
      // The header steps aside for the page or the Ayah, and One Ayah keeps it.
      expect(top, mode).toBeGreaterThan(mode === 'focus' ? 50 : 0);
      if (mode !== 'focus')
        await expect(page.locator('html')).toHaveAttribute('data-header-hidden', '');
      if (mode === 'focus') {
        await expect(
          page.getByText(
            message('ar', 'Quran.focus.position', {
              number: arabicDigits(255),
              total: arabicDigits(286),
            }),
          ),
        ).toBeVisible();
      }
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('One Ayah: centred in the reading space, with no highlight band', async ({ page }) => {
    await mockAlQuranCloud(page);
    await savePreferences(page.context(), { ayahDisplay: 'focus', translation: null });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/en/quran/112/');
    await hydrated(page, READER_READY);
    const ayah = page.locator('#ayah-112-1');
    await expect(ayah).toContainText(shown(112, 1));
    // The Ayah's middle is near the middle of the space below the toolbar, across and down.
    const toolbar = page.getByRole('region', { name: message('en', 'Reader.toolbar') });
    await expect
      .poll(async () => {
        const bar = await toolbar.boundingBox();
        const below = (bar?.y ?? 0) + (bar?.height ?? 0);
        const box = await ayah.boundingBox();
        return Math.abs((box?.y ?? 0) + (box?.height ?? 0) / 2 - (below + 900) / 2);
      })
      .toBeLessThan(120);
    const box = await ayah.boundingBox();
    const view = await page.locator('[data-focus-view]').boundingBox();
    const middle = (b: typeof box) => (b?.x ?? 0) + (b?.width ?? 0) / 2;
    expect(Math.abs(middle(box) - middle(view))).toBeLessThan(40);
    // The only Ayah on screen: no band behind it.
    await expect(ayah).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(ayah.locator('[data-band]')).toHaveCount(0);
    await expect(ayah).not.toHaveAttribute('data-band');
  });

  test('the translation switch, in Ayah per line and One Ayah, is remembered', async ({ page }) => {
    const problems = watchConsole(page);
    await mockAlQuranCloud(page);
    await page.goto('/en/quran/67/');
    await hydrated(page, READER_READY);
    const toggle = page.getByRole('button', { name: 'Show the translation' });
    // Mushaf flow is the Arabic text alone: no switch.
    await expect(toggle).toHaveCount(0);
    await chooseMode(page, 'lines');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#ayah-67-1')).toContainText('[test] en.sahih 67:1');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#ayah-67-1')).not.toContainText('[test]');
    // Still one Ayah per line.
    await expect(page.locator('[data-reader-view="lines"] #ayah-67-2')).toBeVisible();

    await page.reload();
    await hydrated(page, READER_READY);
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#ayah-67-1')).toContainText(shown(67, 1));
    await expect(page.locator('#ayah-67-1')).not.toContainText('[test]');
    await chooseMode(page, 'focus');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(page.locator('main')).toContainText(/\[test\] en\.sahih 67:\d+/);
    expect(problems).toEqual([]);
  });

  test('the display mode is remembered across reloads and Surahs, without a flash', async ({
    page,
  }) => {
    await mockAlQuranCloud(page);
    await page.goto('/en/quran/67/');
    await hydrated(page, READER_READY);
    await chooseMode(page, 'lines');
    await expect(page.locator('[data-reader-view="lines"]')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-reader-view="lines"]')).toBeVisible();
    await openSettings(page);
    await expect(modeRadio(page, 'lines')).toBeChecked();
    await settingsButton(page).click();
    await page.goto('/en/quran/68/');
    await expect(page.locator('[data-reader-view="lines"]')).toBeVisible();

    // Before the app's scripts run, the Mushaf flow markup is hidden rather than shown first.
    await page.route(APP_SCRIPTS, (route) => route.abort());
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-ayah-display', 'lines');
    await expect(page.locator('[data-reader-view="flow"]')).toHaveCSS('visibility', 'hidden');
    // If the scripts never arrive, the text still shows.
    await expect(page.locator('[data-reader-view="flow"]')).toHaveCSS('visibility', 'visible', {
      timeout: 6000,
    });
  });

  test('the Quran typeface and size are remembered and applied before the first paint', async ({
    page,
  }) => {
    await mockAlQuranCloud(page);
    await page.goto('/en/quran/1/');
    const ayah = page.locator('#page-1 p.quran-text').first();
    /** The first family the Ayah is set in, and the one next/font registered for a face. */
    const faces = (face: string) =>
      ayah.evaluate(
        (e, name) => [
          getComputedStyle(e).fontFamily,
          getComputedStyle(document.documentElement).getPropertyValue(`--font-face-${name}`),
        ],
        face,
      );
    const firstFamily = (list = '') => list.split(',')[0]?.replace(/["']/g, '').trim();
    await hydrated(page, READER_READY);

    // DigitalKhatt New Madina is the default: <html> carries no font mark for it. Scheherazade New
    // stands behind it for the two marks it has no glyph for (U+06EA and U+06EB, one word each),
    // with no Scheherazade feature setting. Polled: the reader re-mounts its Ayahs once saved
    // preferences are read, and a detached element has no computed style.
    await expect(page.locator('html')).not.toHaveAttribute('data-quran-font', /./);
    await expect
      .poll(async () => {
        const [family, madina] = await faces('madina');
        const [, scheherazade] = await faces('scheherazade');
        const list = (family ?? '').split(',').map((f) => f.replace(/["']/g, '').trim());
        return (
          Boolean(madina) &&
          list[0] === firstFamily(madina) &&
          list.includes(firstFamily(scheherazade) ?? '-')
        );
      })
      .toBe(true);
    await expect(ayah).toHaveCSS('font-feature-settings', 'normal');
    // The face is loaded before the text is drawn: font-display block, never a fallback first.
    expect(
      await page.evaluate(() =>
        [...document.fonts].filter((f) => f.display !== 'block' && /madina/i.test(f.family)),
      ),
    ).toEqual([]);
    await page.getByRole('button', { name: 'Reading settings' }).click();
    await expect(
      page.getByRole('radio', { name: 'DigitalKhatt Madina', exact: true }),
    ).toBeChecked();

    // Scheherazade New draws the sukun as the Madani jazm, unlike the "not pronounced" sign.
    await option(page, 'Scheherazade New').click();
    await expect(page.locator('html')).toHaveAttribute('data-quran-font', 'scheherazade');
    await expect
      .poll(async () => {
        const [family, scheherazade] = await faces('scheherazade');
        return Boolean(scheherazade) && firstFamily(family) === firstFamily(scheherazade);
      })
      .toBe(true);
    await expect(ayah).toHaveCSS('font-feature-settings', /^"cv78"( 1)?$/);

    await option(page, 'Amiri Quran').click();
    await page.getByLabel('Text size').fill('40');
    await expect(page.locator('html')).toHaveAttribute('data-quran-font', 'amiri');
    await expect(ayah).toHaveCSS('font-size', '40px');

    await page.route(APP_SCRIPTS, (route) => route.abort());
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-quran-font', 'amiri');
    await expect(ayah).toHaveCSS('font-size', '40px');
    await expect
      .poll(async () => {
        const [family, amiri] = await faces('amiri');
        return Boolean(amiri) && firstFamily(family) === firstFamily(amiri);
      })
      .toBe(true);
  });

  test('Tafsir al-Muyassar opens for an Ayah, moves between Ayahs and closes with Escape', async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await mockAlQuranCloud(page);
    await savePreferences(page.context(), { ayahDisplay: 'lines' });
    await page.goto('/en/quran/67/');
    await hydrated(page, READER_READY);
    // The translation arriving moves every Ayah: hover only once it is in place.
    await expect(page.locator('#ayah-67-1')).toContainText('[test] en.sahih 67:1');
    const ayah = page.locator('#ayah-67-3');
    await ayah.hover();
    const button = ayah.getByRole('button', { name: 'Tafsir' });
    await button.click();
    const dialog = page.getByRole('dialog', { name: 'Tafsir al-Muyassar' });
    // Its code loads on first use (the dev server compiles it then).
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await expect(dialog).toContainText('Al-Mulk · Ayah 3');
    await expect(dialog).toContainText(tanzil(67, 3));
    await expect(dialog).toContainText('[test] ar.muyassar 67:3');
    // Who prepared it is said on About (pages.spec.ts), not here.
    await expect(dialog).not.toContainText('King Fahd');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Next Ayah' }).click();
    await expect(dialog).toContainText('[test] ar.muyassar 67:4');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
    expect(problems).toEqual([]);
  });

  test('a translation that fails to load says so, keeps the Arabic, and can be retried', async ({
    page,
  }) => {
    // Al-Mulk's requests fail (with the automatic retry); then "Try again" succeeds.
    const source = await mockAlQuranCloud(page, { failFor: 67 });
    await savePreferences(page.context(), { ayahDisplay: 'lines' });
    await page.goto('/en/quran/67/');
    // Said once, for that Surah; the Arabic text is all there.
    const failed = page.getByText(
      "The translation couldn't be loaded. The Arabic text is complete.",
    );
    await expect(failed).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('#ayah-67-1')).toContainText(shown(67, 1));
    source.heal();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('#ayah-67-1')).toContainText('[test] en.sahih 67:1');
    await expect(failed).toHaveCount(0);
  });

  test('reading without a translation', async ({ page }) => {
    await mockAlQuranCloud(page);
    await savePreferences(page.context(), { ayahDisplay: 'lines' });
    await page.goto('/en/quran/67/');
    await expect(page.locator('#ayah-67-1')).toContainText('[test] en.sahih 67:1');
    await page.getByRole('button', { name: 'Reading settings' }).click();
    await page.getByLabel('Translation', { exact: true }).selectOption('');
    await expect(page.locator('#ayah-67-1')).not.toContainText('[test]');
    await expect(page.getByText('Translation:')).toHaveCount(0);
  });

  test('go to an Ayah from the settings', async ({ page }) => {
    await mockAlQuranCloud(page);
    await page.goto('/en/quran/36/');
    await hydrated(page, READER_READY);
    // With the keyboard: Playwright's own click scrolls the page while it is still settling, and at
    // the page's very top the reader is in the Surah before.
    await page.getByRole('button', { name: 'Reading settings' }).press('Enter');
    const field = page.getByLabel('Go to Ayah in Yaseen');
    await field.fill('99');
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await field.fill('58');
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await expect(page.locator('#ayah-36-58')).toBeInViewport();
  });

  test('each Surah has its title, and the Bismillah split from its own Ayah 1', async ({
    page,
  }) => {
    const drawn = page.waitForResponse(
      (response) => response.url().endsWith('/surah-names/001.svg') && response.ok(),
    );
    await page.goto('/en/quran/1/');
    await hydrated(page, READER_READY);
    await drawn;
    // The heading reads once, as the English name. What shows is the English name, " – " and the
    // Surah's title as the Madinah Mushaf draws it, in Thuluth (the King Fahd Complex's
    // calligraphy, the owner's ninth pass), in an illuminated banner; screen readers skip both.
    const title = page.locator('#surah-1').getByRole('heading', { level: 2 });
    await expect(title).toHaveAccessibleName(`Surah ${transliteration(1)}`);
    await expect(title.locator('.surah-title-inline')).toBeVisible();
    await expect(title.locator('.surah-title-inline')).toHaveText(`Surah ${transliteration(1)}–`);
    await expect(title.locator('.surah-title-above')).toBeHidden();
    const art = title.locator('[aria-hidden="true"] .surah-calligraphy');
    await expect(art).toBeVisible();
    await expect(art).toHaveCSS('mask-image', /\/surah-names\/001\.svg/);
    // Al-Fatiha's Ayah 1 is the Bismillah: no heading.
    await expect(page.locator('#bismillah-1')).toHaveCount(0);

    await page.goto('/en/quran/9/');
    await expect(page.locator('#surah-9')).toBeVisible();
    await expect(page.locator('#bismillah-9')).toHaveCount(0);

    // Split from Surah 95's own Ayah 1, whose first word carries a shadda Al-Fatiha's lacks.
    await page.goto('/en/quran/95/');
    const bismillah95 = tanzil(95, 1).split(' ').slice(0, 4).join(' ');
    expect(bismillah95).not.toBe(tanzil(1, 1));
    expect(bismillah95.replace('ّ', '')).toBe(tanzil(1, 1));
    await expect(page.locator('#bismillah-95')).toHaveText(bismillah95);
    await expect(page.locator('#ayah-95-1')).toContainText(shown(95, 1));
    await expect(page.locator('#surah-95 .surah-calligraphy')).toHaveCSS(
      'mask-image',
      /\/surah-names\/095\.svg/,
    );
  });

  for (const [locale, width] of [
    ['en', 390],
    ['ar', 320],
  ] as const) {
    test(`the Surah banner fits a ${width}px phone (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await savePreferences(page.context(), { translation: null });
      await page.goto(`/${locale}/quran/109/`);
      await hydrated(page, READER_READY);
      const head = page.locator('#surah-109');
      const banner = head.locator('.surah-banner');
      await expect(banner).toBeVisible();
      const box = await banner.boundingBox();
      expect((box?.x ?? 0) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= width).toBe(true);
      // The widest title of all (Al-Kafirun) stays inside the banner.
      const art = await head.locator('.surah-calligraphy').boundingBox();
      expect((art?.x ?? 0) >= (box?.x ?? 0)).toBe(true);
      expect((art?.x ?? 0) + (art?.width ?? 0) <= (box?.x ?? 0) + (box?.width ?? 0)).toBe(true);
      // On a phone, an English page names the Surah above the banner.
      await expect(head.locator('.surah-title-above')).toHaveCount(locale === 'en' ? 1 : 0);
      if (locale === 'en') await expect(head.locator('.surah-title-above')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  }

  test('a guide for first-time readers: dismissed once, gone for good', async ({ page }) => {
    await page.goto('/en/quran/');
    await hydrated(page, READER_READY);
    const tip = page.getByRole('note').filter({ hasText: message('en', 'Hints.mushaf') });
    await expect(tip).toBeVisible();
    const before = await page.evaluate(() => window.scrollY);
    await tip.getByRole('button', { name: 'Dismiss tip' }).click();
    await expect(tip).toHaveCount(0);
    // Focus moves on to what follows, and the page stays where it was.
    await expect(page.locator('main :focus')).toHaveCount(1);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThan(200);
    await page.reload();
    await hydrated(page, READER_READY);
    await expect(
      page.getByRole('note').filter({ hasText: message('en', 'Hints.mushaf') }),
    ).toHaveCount(0);
  });
});

/**
 * The tashkeel audit (the owner's seventh pass, 2026-12-18; design system §3.1), in the browser:
 * which faces Chromium drew each Ayah's glyphs with (its DevTools protocol), light and dark. Every
 * glyph is DigitalKhatt New Madina's but for the two marks it lacks (U+06EA in 11:41, U+06EB in
 * 12:11), drawn with their letter in Scheherazade New; nothing falls to a system face; the text
 * runs right to left with no override; every Surah name in a list is in the Thuluth face (Suhuf
 * Surah Names, a renamed subset of Layla Thuluth). These six Surahs hold all
 * 70 characters of the text (tests/quran-typography.test.ts lists them); all 114 were checked the
 * same way when the audit was made.
 */
test.describe('the tashkeel, as the browser draws it', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const SAMPLE = [7, 11, 12, 21, 41, 52];
  const EXCEPTIONS: Record<string, string> = { '11:41': '\u06ea', '12:11': '\u06eb' };

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`(${colorScheme}) every glyph in its face: 655 Ayahs holding every mark, and the Surah names`, async ({
      page,
      context,
    }) => {
      test.setTimeout(90_000);
      await mockAlQuranCloud(page);
      await page.emulateMedia({ colorScheme });
      const cdp = await context.newCDPSession(page);
      /** The faces that drew each marked element's text: { mark: { family: glyphs } }. */
      async function facesOf(attribute: string) {
        await cdp.send('DOM.enable');
        await cdp.send('CSS.enable');
        const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
        const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
          nodeId: root.nodeId,
          selector: `[${attribute}]`,
        });
        const faces: Record<string, Record<string, number>> = {};
        for (const nodeId of nodeIds) {
          const { attributes } = await cdp.send('DOM.getAttributes', { nodeId });
          const mark = attributes[attributes.indexOf(attribute) + 1] ?? '';
          const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
          faces[mark] ??= {};
          for (const font of fonts) {
            const family = font.isCustomFont ? font.familyName : `${font.familyName} (system)`;
            faces[mark][family] = (faces[mark][family] ?? 0) + font.glyphCount;
          }
        }
        return faces;
      }

      const characters = new Set<string>();
      for (const surah of SAMPLE) {
        await page.goto(`/ar/quran/${surah}/`);
        await hydrated(page, READER_READY);
        await page.evaluate(() => document.fonts.ready);
        const count = quran.surahs[surah - 1]?.length ?? 0;
        // Each Ayah's span (its screen-reader number is positioned out of the line, so not
        // counted), and the Bismillah heading split from Ayah 1. Mushaf flow sets each word in a
        // span of its own (data-w), deeper than Chromium reports a node's fonts: the words are
        // marked as their Ayah too, and an Ayah's faces are those of all its marked nodes.
        const marked = await page.evaluate((surah) => {
          const spans = [...document.querySelectorAll(`[id^="ayah-${surah}-"]`)];
          for (const span of spans) {
            span.setAttribute('data-face-check', span.id.slice(5));
            for (const word of span.querySelectorAll('[data-w]')) {
              word.setAttribute('data-face-check', span.id.slice(5));
            }
          }
          // The Bismillah heading's text, also within its band's spans in Mushaf flow.
          const bismillah = document.getElementById(`bismillah-${surah}`);
          for (const node of bismillah ? [bismillah, ...bismillah.querySelectorAll('*')] : []) {
            node.setAttribute('data-face-check', 'bismillah');
          }
          return spans.map((span) => {
            const p = span.closest('p') as Element;
            return [getComputedStyle(p).direction, getComputedStyle(p).unicodeBidi].join(' ');
          });
        }, surah);
        expect(marked).toEqual(Array.from({ length: count }, () => 'rtl isolate'));
        const faces = await facesOf('data-face-check');
        expect(Object.keys(faces)).toHaveLength(count + 1);
        for (const [where, used] of Object.entries(faces)) {
          const ref = where.replace('-', ':');
          const expected =
            ref in EXCEPTIONS
              ? ['DigitalKhatt New Madina', 'Scheherazade New']
              : ['DigitalKhatt New Madina'];
          expect(Object.keys(used).sort(), ref).toEqual(expected);
          if (ref in EXCEPTIONS) expect(used['Scheherazade New']).toBeLessThanOrEqual(3);
        }
        for (const text of quran.surahs[surah - 1] ?? []) for (const c of text) characters.add(c);
      }
      expect(characters.size).toBe(70);

      // The Surah names in the Surah index, all 114 (the titles where Surahs begin, and in the
      // Surahs column, are the Complex's calligraphy, drawn, not set in a face).
      await page.goto('/ar/quran/surahs/');
      await hydrated(page, INDEX_READY);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('main .font-surah')).toHaveCount(114);
      await page.evaluate(() => {
        for (const [i, name] of document.querySelectorAll('.font-surah').entries())
          name.setAttribute('data-name-check', String(i));
      });
      const names = await facesOf('data-name-check');
      expect(Object.keys(names).length).toBeGreaterThanOrEqual(114);
      for (const used of Object.values(names))
        expect(Object.keys(used)).toEqual(['Suhuf Surah Names']);
    });
  }
});

test.describe('accessibility and console', () => {
  for (const locale of ['ar', 'en'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`/${locale}/quran/, the Surah index and Surah 67 in ${colorScheme}: no axe violations`, async ({
        page,
      }) => {
        const problems = watchConsole(page);
        await mockAlQuranCloud(page);
        await page.emulateMedia({ colorScheme });
        await page.goto(`/${locale}/quran/`);
        await hydrated(page, READER_READY);
        await expect(page.getByRole('note')).toBeVisible();
        await expectNoAxeViolations(page);

        await page.goto(`/${locale}/quran/surahs/`);
        await expect(page.locator('main ul > li')).toHaveCount(114);
        await expectNoAxeViolations(page);

        await page.goto(`/${locale}/quran/67/`);
        await hydrated(page, READER_READY);
        await chooseMode(page, 'lines', locale);
        await expect(page.locator('#ayah-67-1')).toContainText('[test] en.sahih 67:1');
        await expectNoAxeViolations(page);
        await page.getByRole('button', { name: message(locale, 'Reader.settings') }).click();
        await expectNoAxeViolations(page);
        expect(problems).toEqual([]);
      });
    }
  }
});
