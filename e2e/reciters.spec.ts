import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import {
  moreControls,
  openPlayer,
  playSurah,
  READER_READY,
  reciterDropdown,
  reciterPicker,
} from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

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
    // Wide enough for the Surahs column beside the text (1440px).
    await page.setViewportSize({ width: 1440, height: 720 });
    const basit = reciter('abdulbasit-abdulsamad');
    await page.goto('/en/reciters/abdulbasit-abdulsamad/');
    await hydrated(page, PAGE_READY);
    await page.getByRole('radio', { name: 'Murattal' }).check({ force: true });
    await page.getByRole('link', { name: 'Open in the Quran' }).click();
    await expect(page).toHaveURL(/\/en\/quran\/$/);
    // The Mushaf, with this Sheikh and recording chosen in the player bar's reciter picker.
    await hydrated(page, READER_READY);
    const reciters = await reciterPicker(page);
    await expect(reciters).toContainText(basit.en);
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
    await expect(
      (await reciterPicker(page))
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
    // Six sections, under names short enough for the narrowest phone.
    await expect(tabs.getByRole('link')).toHaveText(
      ['homeTab', 'quranTab', 'hadith', 'reciters', 'dawah', 'libraryTab'].map((key) =>
        message('ar', `Header.${key}`),
      ),
    );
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
    // Docked on it, as a strip from edge to edge (the owner's twenty-fourth pass).
    expect(Math.round((barBox?.y ?? 0) + (barBox?.height ?? 0))).toBe(Math.round(tabsBox?.y ?? 0));

    // The player keeps going across sections.
    await tabs.getByRole('link', { name: message('ar', 'Header.quranTab') }).click();
    await expect(page).toHaveURL('/ar/quran/');
    await expect(bar(page)).toBeVisible();
    await expect(
      tabs.getByRole('link', { name: message('ar', 'Header.quranTab') }),
    ).toHaveAttribute('aria-current', 'page');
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

type Box = [number, number, number, number];

/**
 * What the player bar shows over a photo of one `color`, each with its worst contrast against the
 * pixels behind it and the least it needs: every line of text and every icon 4.5:1, every switch,
 * filled button and slider's track 3:1 against what is around it (WCAG 2.2, 1.4.11).
 */
async function contrastOverPhoto(page: Page, color: string) {
  // Unfolded and at rest: what it measures must be where the screenshot finds it.
  await page.locator('[data-player-docked]').evaluate((bar) =>
    Promise.allSettled(
      bar
        .getAnimations({ subtree: true })
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished),
    ),
  );
  const lines = await page.evaluate((fill) => {
    const layer = document.querySelector<HTMLElement>('[data-player-docked] [data-player-photo]');
    // What the photo lies behind: the whole bar, in every form.
    const bar = layer?.parentElement;
    if (!bar || !layer) throw new Error('no photo in the bar');
    layer.style.setProperty('--photo', `linear-gradient(${fill}, ${fill})`);
    const found: { text: string; color: string; box: Box; least: number }[] = [];
    // Only what shows: not text for screen readers, nor what is scrolled out or covered.
    const shows = ({ x, y, width, height }: DOMRect) => {
      const at = document.elementFromPoint(x + width / 2, y + height / 2);
      return width >= 3 && height >= 3 && at !== null && bar.contains(at);
    };
    const boxOf = ({ x, y, width, height }: DOMRect): Box => [
      Math.floor(x),
      Math.floor(y),
      Math.ceil(width),
      Math.ceil(height),
    ];
    const visible = (el: Element) =>
      el.checkVisibility({ visibilityProperty: true }) && !el.closest(':disabled');
    const nameOf = (el: Element) => {
      const control = el.closest('button, a, label');
      return control?.getAttribute('aria-label') ?? control?.textContent?.trim() ?? '';
    };
    for (const icon of bar.querySelectorAll('svg')) {
      const rect = icon.getBoundingClientRect();
      if (!visible(icon) || !shows(rect)) continue;
      const text = `icon: ${nameOf(icon)}`;
      found.push({ text, color: getComputedStyle(icon).color, box: boxOf(rect), least: 4.5 });
    }
    const shapes = '[role="switch"] > span, [data-player-main] button, :has(+ .seek-slider) > div';
    for (const shape of bar.querySelectorAll(shapes)) {
      const rect = shape.getBoundingClientRect();
      const color = getComputedStyle(shape).backgroundColor;
      if (!visible(shape) || !shows(rect) || !color.startsWith('rgb(')) continue;
      found.push({ text: `shape: ${nameOf(shape)}`, color, box: boxOf(rect), least: 3 });
    }
    const texts = document.createTreeWalker(bar, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      const parent = text.parentElement;
      if (!parent || !text.data.trim() || !parent.checkVisibility({ visibilityProperty: true }))
        continue;
      if (parent.closest('.sr-only')) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      for (const rect of range.getClientRects()) {
        if (!shows(rect)) continue;
        const { color } = getComputedStyle(parent);
        found.push({ text: text.data.trim(), color, box: boxOf(rect), least: 4.5 });
      }
    }
    return found;
  }, color);
  const hidden = await page.addStyleTag({
    content: `[data-player-docked] * { color: transparent !important; transition: none !important; }
      [data-player-docked] :is(svg, .seek-slider) { opacity: 0 !important; }
      [data-toast] { visibility: hidden !important; }`,
  });
  const shot = (await page.screenshot({ scale: 'css' })).toString('base64');
  await hidden.evaluate((style) => (style as Element).remove());
  return page.evaluate(
    async ({ shot, lines }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${shot}`;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d');
      if (!canvas) throw new Error('no 2d context');
      canvas.drawImage(image, 0, 0);
      const luminance = (rgb: ArrayLike<number>) =>
        [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
          const v = (rgb[i] ?? 0) / 255;
          return sum + weight * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        }, 0);
      return lines.map(({ text, color, box: [x, y, width, height], least }) => {
        const ink = luminance((color.match(/[\d.]+/g) ?? []).map(Number));
        // A filled shape is read against what lies just above and below it.
        const areas: Box[] =
          least === 3
            ? [
                [x, y - 3, width, 1],
                [x, y + height + 2, width, 1],
              ]
            : [[x, y, width, height]];
        let contrast = 21;
        for (const area of areas) {
          const { data } = canvas.getImageData(...area);
          for (let i = 0; i < data.length; i += 4) {
            const paper = luminance(data.subarray(i, i + 3));
            const ratio = (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05);
            contrast = Math.min(contrast, ratio);
          }
        }
        return { text, least, contrast: Math.round(contrast * 100) / 100 };
      });
    },
    { shot, lines },
  );
}

/*
 * Reciters' photos (the owner's seventeenth and eighteenth passes): the owner's own files, imported
 * into content/reciter-photos.json, round, where the monogram was; a reciter without one keeps the
 * monogram. The chosen reciter's fades into the player bar behind its controls. The lists are
 * checked against the photos the site has; the player, whose code
 * the browser loads, is given a manifest with one test photo, whatever the site has.
 */
test.describe('photos', () => {
  const photos = (
    readJson('content/reciter-photos.json') as {
      photos: Record<string, { size: number; v: string }>;
    }
  ).photos;
  const withPhoto = 'abdulrahman-sudais';
  const PHOTO = `/reciter-photos/${withPhoto}.webp?v=e2e00000`;

  /** The player's code as it is served, but for its manifest of photos: one, `withPhoto`'s. */
  async function giveThePlayerAPhoto(context: BrowserContext) {
    const entry = `{"${withPhoto}":{"focus":"50% 35%","size":640,"v":"e2e00000"}}`;
    const manifest =
      /(Generated by scripts\/reciter-photos\.py[^"]*",\s*"?photos"?:\s*)\{(?:[^{}]|\{[^{}]*\})*\}/;
    await context.route('**/_next/static/**/*.js', async (route) => {
      const response = await route.fetch();
      const code = await response.text();
      await route.fulfill({ response, body: code.replace(manifest, `$1${entry}`) });
    });
    await context.route(`**${PHOTO.split('?')[0]}*`, (route) =>
      route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><rect width="640" height="640" fill="#777"/></svg>',
      }),
    );
  }

  test('every reciter with a photo shows it in the list, every other the monogram', async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await page.goto('/en/reciters/');
    await hydrated(page, INDEX_READY);
    const all = page.locator('main img[data-reciter-photo]');
    const shown = await all.evaluateAll((els) =>
      els.map((el) => [el.getAttribute('data-reciter-photo'), el.getAttribute('alt')]),
    );
    expect([...new Set(shown.map(([code]) => code))].sort()).toEqual(Object.keys(photos).sort());
    // Decorative: the name is beside it.
    expect(shown.filter(([, alt]) => alt !== '')).toEqual([]);
    for (const code of Object.keys(photos).slice(0, 3)) {
      const photo = page.locator(`main img[data-reciter-photo="${code}"]`).last();
      await photo.scrollIntoViewIfNeeded();
      await expect
        .poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
        .toBe(Math.min(160, photos[code]?.size ?? 0));
    }
    const plain = recitations.map((r) => r.reciter).find(({ code }) => !photos[code]);
    if (plain) {
      const row = page.locator(`main a[href="/en/reciters/${plain.code}/"]`).last();
      await expect(row.locator('img')).toHaveCount(0);
      await expect(row.locator('span[aria-hidden="true"]').first()).toHaveText(
        plain.en.slice(0, 1),
      );
    }
    expect(problems).toEqual([]);
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the chosen reciter's photo fades into the player bar, under its controls (${colorScheme})`, async ({
      page,
      context,
    }) => {
      await mockSources(context);
      await giveThePlayerAPhoto(context);
      await page.emulateMedia({ colorScheme });
      await page.goto('/en/quran/112/');
      await hydrated(page, READER_READY);
      const picker = await reciterPicker(page);
      // Nobody with a photo chosen: nothing behind the bar.
      await expect(page.locator('[data-player-photo]')).toHaveCount(0);
      await picker.getByRole('button', { name: /^Your reciter/ }).click();
      await picker.getByRole('searchbox').fill('sudais');
      await picker.getByRole('option', { name: new RegExp(reciter(withPhoto).en) }).click();
      const layer = page.locator('[data-player-docked] [data-player-photo]');
      await expect(layer).toHaveCount(1);
      await expect(layer).toHaveAttribute('aria-hidden', 'true');
      const style = await layer.evaluate((el) => {
        const css = getComputedStyle(el);
        return { image: css.backgroundImage, z: css.zIndex, events: css.pointerEvents };
      });
      expect(style.image).toContain(PHOTO);
      expect(style).toMatchObject({ z: '-1', events: 'none' });
      await expect(layer).toHaveCSS('opacity', '0.28');
      // Most of the bar's width (the owner's twentieth pass).
      expect((await layer.boundingBox())?.width).toBe(304);
      // Every control over it is still what a press reaches.
      for (const control of await moreControls(page).getByRole('button').all()) {
        if (!(await control.isVisible())) continue;
        const hit = await control.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return at === el || el.contains(at);
        });
        expect(hit).toBe(true);
      }
      await expectNoAxeViolations(page);
      // Folded and quiet, the bar shows none.
      await page.keyboard.press('Escape');
      await page.locator('body').click({ position: { x: 5, y: 300 } });
      await page.mouse.move(5, 300);
      await expect(page.locator('[data-player-docked]')).toHaveAttribute('data-player-quiet', '');
      await expect(layer).toHaveCount(0);
    });
  }

  /*
   * axe can't judge text over a picture, so this measures it: the text hidden, the pixels behind
   * each line of it are read and the worst taken. A white and a black "photo" bound every real one.
   */
  for (const [colorScheme, locale] of [
    ['light', 'en'],
    ['light', 'ar'],
    ['dark', 'en'],
    ['dark', 'ar'],
  ] as const) {
    test(`every word and icon over the photo keeps 4.5:1, every switch 3:1, whatever the photo (${locale}, ${colorScheme})`, async ({
      page,
      context,
    }) => {
      await mockSources(context);
      await giveThePlayerAPhoto(context);
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}/quran/112/`);
      await hydrated(page, READER_READY);
      const picker = await reciterPicker(page, locale);
      await reciterDropdown(picker, locale).click();
      const name = reciter(withPhoto)[locale];
      await picker.getByRole('searchbox').fill(name);
      await picker.getByRole('option', { name: new RegExp(name) }).click();
      await playSurah(page, 112, locale);
      const more = await openPlayer(page, locale);
      // Paused, so that nothing moves between reading where each thing is and the picture of it.
      const bar = page.locator('[data-player-docked]');
      await bar.getByRole('button', { name: message(locale, 'Player.pause'), exact: true }).click();
      // One switch on (with its count), the other off.
      await more.getByRole('switch').first().click();
      const measure = async (where: string, least: number) => {
        for (const color of ['white', 'black']) {
          const found = await contrastOverPhoto(page, color);
          expect(found.length, where).toBeGreaterThanOrEqual(least);
          expect(
            found.filter((one) => one.contrast < one.least),
            `${where}, a ${color} photo`,
          ).toEqual([]);
        }
      };
      // Along the end edge, then the phone's strip: as they open, and with a number that can't be.
      for (const [width, height] of [
        [1440, 900],
        [390, 844],
      ] as const) {
        await page.setViewportSize({ width, height });
        await openPlayer(page, locale);
        await measure(`${width}px`, 20);
        const from = more.locator('input[inputmode="numeric"]').first();
        await from.fill('99');
        await expect(more.locator('.text-danger')).toBeVisible();
        await measure(`${width}px, an error`, 20);
        await from.fill('1');
      }
      // Folded, the mini-player has the small photo beside the names instead, nothing behind them.
      await page.locator('body').click({ position: { x: 5, y: 90 } });
      await expect(bar).not.toHaveAttribute('data-player-expanded');
      await expect(bar.locator('[data-player-photo]')).toHaveCount(0);
      const small = bar.locator('[data-player-main] img');
      await expect(small).toBeVisible();
      expect(await small.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    });
  }

  test('the mini-player shows the small photo of who recites, or their monogram', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await giveThePlayerAPhoto(context);
    await page.goto('/en/quran/112/');
    await hydrated(page, READER_READY);
    await playSurah(page, 112);
    const mini = page.locator('[data-player-docked] [data-player-main]');
    // Mishary Alafasi has no photo here: his monogram, beside his name.
    await expect(mini).toContainText('Mishary Alafasi');
    await expect(mini.locator('img')).toHaveCount(0);
    await expect(
      mini.locator('[aria-hidden="true"]').getByText('M', { exact: true }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    const picker = await reciterPicker(page);
    await picker.getByRole('button', { name: /^Your reciter/ }).click();
    await picker.getByRole('searchbox').fill('sudais');
    await picker.getByRole('option', { name: new RegExp(reciter(withPhoto).en) }).click();
    await expect(mini.locator(`img[data-reciter-photo="${withPhoto}"]`)).toBeVisible();
    await expect(mini).toContainText(reciter(withPhoto).en);
  });

  test('on a phone the photo sits in the docked strip itself', async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await mockSources(context);
    await giveThePlayerAPhoto(context);
    await page.goto('/en/quran/112/');
    await hydrated(page, READER_READY);
    const picker = await reciterPicker(page);
    await picker.getByRole('button', { name: /^Your reciter/ }).click();
    await picker.getByRole('searchbox').fill('sudais');
    await picker.getByRole('option', { name: new RegExp(reciter(withPhoto).en) }).click();
    const layer = page.locator('[data-player-docked] > [data-player-photo]');
    await expect(layer).toHaveCount(1);
    await expect(layer).toHaveCSS('opacity', '0.28');
    const [pill, photo] = await Promise.all([
      page.locator('[data-player-docked]').boundingBox(),
      layer.boundingBox(),
    ]);
    // In the strip's lower end corner, inside it.
    expect(Math.round((photo?.y ?? 0) + (photo?.height ?? 0))).toBe(
      Math.round((pill?.y ?? 0) + (pill?.height ?? 0)),
    );
    expect(photo?.width).toBeLessThanOrEqual(pill?.width ?? 0);
  });
});
