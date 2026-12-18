import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { moreControls, openPlayer, READER_READY, showReciters } from './helpers';
import { mockSources } from './mock-sources';

/*
 * The reciters library (spec §4.3, roadmap Phase 6): the index with search and the featured row,
 * reciter pages that play and queue Surahs, "Use in the reader", and the phone's section bar.
 * Audio and timings are mocked (e2e/mock-sources.ts). Names are read from the project's own files.
 */

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
type Recitation = { code: string; reciter: { code: string; ar: string; en: string } };
const recitations = (readJson('content/reciters.json') as { recitations: Recitation[] })
  .recitations;
const featured = (readJson('content/featured.json') as { reciters: string[] }).reciters;
const messages = { en: readJson('src/messages/en.json'), ar: readJson('src/messages/ar.json') };

function message(locale: 'en' | 'ar', path: string, values: Record<string, string> = {}) {
  const template = path.split('.').reduce((node, key) => node[key], messages[locale]) as string;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '');
}

const reciter = (code: string) => {
  const found = recitations.find((r) => r.reciter.code === code)?.reciter;
  if (!found) throw new Error(`${code} is not in content/reciters.json`);
  return found;
};
const reciterCount = new Set(recitations.map((r) => r.reciter.code)).size;

/** Waits until React has hydrated the element (the static HTML is clickable before that). */
async function hydrated(page: Page, selector: string) {
  await page.waitForFunction((s) => {
    const element = document.querySelector(s);
    return element !== null && Object.keys(element).some((key) => key.startsWith('__reactProps'));
  }, selector);
}

const INDEX_READY = 'input[type="search"]';
const PAGE_READY = 'main section button';
const bar = (page: Page) => page.locator('[data-player-docked]');

test.describe('reciters index', () => {
  test('lists every reciter by letter, with the featured row first, and finds them by name', async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await page.goto('/en/reciters/');
    const list = page.locator('main section:not([aria-labelledby="featured-reciters"]) ul > li');
    await expect(list).toHaveCount(reciterCount);
    await expect(page.getByText(`${reciterCount} reciters`)).toBeVisible();

    // The owner's featured reciters, in their order, Alafasy first.
    const tiles = page.locator('section[aria-labelledby="featured-reciters"] li');
    await expect(tiles).toHaveCount(featured.length);
    for (const [i, code] of featured.entries()) {
      await expect(tiles.nth(i).getByRole('link')).toHaveAttribute('href', `/en/reciters/${code}/`);
      await expect(tiles.nth(i)).toContainText(reciter(code).en);
    }

    // Letters in order, each once.
    const letters = await page
      .locator('main section:not([aria-labelledby="featured-reciters"]) h2')
      .allTextContents();
    expect(letters).toEqual([...letters].sort((a, b) => a.localeCompare(b, 'en')));
    expect(new Set(letters).size).toBe(letters.length);

    await hydrated(page, INDEX_READY);
    const search = page.getByLabel('Find a reciter');
    await search.fill('alafasy');
    await expect(list).toHaveCount(1);
    await expect(list.first()).toContainText(reciter('mishary-alafasy').en);
    await search.fill('saad ghamdi');
    await expect(list).toHaveText([new RegExp(reciter('saad-ghamdi').en)]);
    await search.fill('xqzv');
    await expect(page.getByText('No reciter matches “xqzv”.')).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(list).toHaveCount(reciterCount);
    await expect(search).toBeFocused();

    await list
      .filter({ hasText: reciter('mahmoud-husary').en })
      .getByRole('link')
      .click();
    await expect(page).toHaveURL('/en/reciters/mahmoud-husary/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(reciter('mahmoud-husary').en);
    expect(problems).toEqual([]);
  });

  test('in Arabic: Arabic names, letters and search without marks', async ({ page }) => {
    await page.goto('/ar/reciters/');
    await hydrated(page, INDEX_READY);
    const list = page.locator('main section:not([aria-labelledby="featured-reciters"]) ul > li');
    await page.getByLabel(message('ar', 'Reciters.searchLabel')).fill('العفاسى');
    await expect(list).toHaveCount(1);
    await expect(list.first()).toContainText(reciter('mishary-alafasy').ar);
    await expect(
      page
        .getByRole('navigation', { name: message('ar', 'Header.nav') })
        .getByRole('link', { name: message('ar', 'Header.reciters') }),
    ).toHaveAttribute('aria-current', 'page');
  });

  test('the home page shows the featured reciters and links to the library', async ({ page }) => {
    await page.goto('/en/');
    const tiles = page.locator('section[aria-labelledby="featured-reciters"] li');
    await expect(tiles).toHaveCount(featured.length);
    await expect(tiles.first()).toContainText(reciter(featured[0] ?? '').en);
    await page.getByRole('link', { name: 'All reciters' }).click();
    await expect(page).toHaveURL('/en/reciters/');
  });

  test('an unknown reciter is not a page', async ({ page }) => {
    // With output: 'export', the dev server answers a path outside generateStaticParams with an
    // error (500) rather than the 404 page; the static export (what is deployed) gives the 404.
    test.skip(Boolean(process.env.E2E_BASE_URL), 'the dev server answers 500 here');
    const response = await page.goto('/en/reciters/no-such-reciter/');
    expect(response?.status()).toBe(404);
  });
});

test.describe('reciter page', () => {
  test('plays a Surah, pauses it, queues another, and plays everything in order', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    const husary = reciter('mahmoud-husary');
    await page.goto('/en/reciters/mahmoud-husary/');
    await hydrated(page, PAGE_READY);
    await expect(page.getByText('All 114 Surahs · Followed verse by verse')).toBeVisible();

    await page.getByRole('button', { name: 'Play Surah Al-Ikhlaas' }).click();
    await expect(bar(page)).toContainText('Surah Al-Ikhlaas');
    await expect(bar(page)).toContainText(husary.en);
    const row = page.locator('main li', { hasText: 'Al-Ikhlaas' });
    await expect(row).toHaveAttribute('aria-current', 'true');
    await page.getByRole('button', { name: 'Pause Surah Al-Ikhlaas' }).click();
    await expect(page.getByRole('button', { name: 'Play Surah Al-Ikhlaas' })).toBeVisible();

    await page.getByRole('button', { name: 'Add Surah Al-Falaq to the queue' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Surah Al-Falaq added to the queue' }),
    ).toBeVisible();
    await openPlayer(page);
    const panel = moreControls(page);
    await panel.getByRole('button', { name: 'Queue', exact: true }).click();
    await expect(panel.getByRole('listitem')).toHaveCount(2);
    // Escape folds the bar back to its row.
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();

    // Play all: every Surah of the recording, in order, from Al-Faatiha.
    await page.getByRole('button', { name: 'Play all' }).click();
    await expect(bar(page)).toContainText('Surah Al-Faatiha');
    await openPlayer(page);
    // The queue it showed before folding is still open.
    await expect(panel.getByRole('button', { name: 'Queue', exact: true })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(panel.getByRole('listitem')).toHaveCount(114);
    expect(problems).toEqual([]);
  });

  test('switches between recordings and says how each can be followed', async ({ page }) => {
    await page.goto('/en/reciters/muhammad-minshawi/');
    await hydrated(page, PAGE_READY);
    const recording = page.getByRole('group', { name: 'Recording' });
    await expect(recording.getByRole('radio')).toHaveCount(4);
    await expect(recording.getByRole('radio', { name: 'Murattal' })).toBeChecked();
    await recording.getByText('Teaching (Muallim)').click();
    await expect(page.getByText('All 114 Surahs · Not followed verse by verse')).toBeVisible();

    // Two recordings in the same style are numbered.
    await page.goto('/en/reciters/saber-abdulhakam/');
    await expect(page.getByRole('radio', { name: 'Murattal (1)' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Murattal (2)' })).toHaveCount(1);

    // A recording of some Surahs lists only those.
    await page.goto('/en/reciters/khalid-shuraimi/');
    await expect(page.getByText(/^Murattal · 73 Surahs · /)).toBeVisible();
    await expect(page.locator('main section[aria-labelledby="surahs-title"] li')).toHaveCount(73);
  });

  test('“Open in the Quran” and the Surah names open the Quran with this recording', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    // Wide enough for the Reciters column beside the text (1440px).
    await page.setViewportSize({ width: 1440, height: 720 });
    const basit = reciter('abdulbasit-abdulsamad');
    await page.goto('/en/reciters/abdulbasit-abdulsamad/');
    await hydrated(page, PAGE_READY);
    await page.getByRole('radio', { name: 'Murattal' }).check({ force: true });
    await page.getByRole('link', { name: 'Open in the Quran' }).click();
    await expect(page).toHaveURL(/\/en\/quran\/$/);
    // The Mushaf, with this Sheikh and recording chosen in the Reciters column (collapsed until the
    // reader opens it, 2026-12-18).
    await hydrated(page, READER_READY);
    const reciters = await showReciters(page);
    await expect(reciters.getByRole('region', { name: 'Your reciter' })).toContainText(basit.en);
    await expect(
      reciters.getByRole('group', { name: 'Recording' }).getByRole('radio', { name: 'Murattal' }),
    ).toBeChecked();
    // The reciter page then opens on that recording, and says it is the one in the Quran.
    await page.goto('/en/reciters/abdulbasit-abdulsamad/');
    await expect(page.getByRole('radio', { name: 'Murattal' })).toBeChecked();
    await expect(page.getByText('Your reciter in the Quran')).toBeVisible();

    // A Surah's name opens that Surah, recited in the recording shown.
    await page.getByRole('radio', { name: 'Mujawwad' }).check({ force: true });
    await page.getByRole('link', { name: /Al-Ikhlaas/ }).click();
    await expect(page).toHaveURL(/\/en\/quran\/112\/$/);
    await hydrated(page, READER_READY);
    // Opened once, the column is remembered.
    await expect(
      page
        .locator('#reciters-panel')
        .getByRole('group', { name: 'Recording' })
        .getByRole('radio', { name: 'Mujawwad' }),
    ).toBeChecked();
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('the section bar replaces the header links, and the player docks above it', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await page.goto('/ar/reciters/mahmoud-husary/');
    await hydrated(page, PAGE_READY);
    const nav = message('ar', 'Header.nav');
    const header = page.locator('header').getByRole('navigation', { name: nav });
    await expect(header).toBeHidden();
    const tabs = page.locator('nav.fixed');
    await expect(tabs).toBeVisible();
    await expect(
      tabs.getByRole('link', { name: message('ar', 'Header.reciters') }),
    ).toHaveAttribute('aria-current', 'page');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    await page
      .getByRole('button', { name: message('ar', 'Reciters.playSurah', { name: 'الإخلاص' }) })
      .click();
    await expect(bar(page)).toBeVisible();
    const [barBox, tabsBox] = await Promise.all([bar(page).boundingBox(), tabs.boundingBox()]);
    // Floating 12px above it (--player-gap).
    expect(Math.round((barBox?.y ?? 0) + (barBox?.height ?? 0))).toBe(
      Math.round(tabsBox?.y ?? 0) - 12,
    );

    // The player keeps going across sections.
    await tabs.getByRole('link', { name: message('ar', 'Header.quran') }).click();
    await expect(page).toHaveURL('/ar/quran/');
    await expect(bar(page)).toBeVisible();
    await expect(tabs.getByRole('link', { name: message('ar', 'Header.quran') })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

test.describe('accessibility', () => {
  for (const locale of ['ar', 'en'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`/${locale}/reciters/ and a reciter page in ${colorScheme}: no axe violations`, async ({
        page,
      }) => {
        const problems = watchConsole(page);
        await page.emulateMedia({ colorScheme });
        await page.goto(`/${locale}/reciters/`);
        await hydrated(page, INDEX_READY);
        await expectNoAxeViolations(page);
        await page.goto(`/${locale}/reciters/muhammad-minshawi/`);
        await hydrated(page, PAGE_READY);
        await expectNoAxeViolations(page);
        await page.goto(`/${locale}/`);
        await expectNoAxeViolations(page);
        expect(problems).toEqual([]);
      });
    }
  }
});
