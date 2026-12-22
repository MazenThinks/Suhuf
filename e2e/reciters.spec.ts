import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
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

/** Each line of text in the open player bar and its worst contrast over a photo of one `color`. */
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
    const bar = document.querySelector('[data-player-docked]');
    const layer = bar?.querySelector<HTMLElement>('[data-player-photo]');
    if (!bar || !layer) throw new Error('no photo in the bar');
    layer.style.setProperty('--photo', `linear-gradient(${fill}, ${fill})`);
    const found: { text: string; color: string; box: [number, number, number, number] }[] = [];
    const texts = document.createTreeWalker(bar, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      const parent = text.parentElement;
      if (!parent || !text.data.trim() || !parent.checkVisibility({ visibilityProperty: true }))
        continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      for (const { x, y, width, height } of range.getClientRects()) {
        // Only what shows: not text for screen readers, nor what is scrolled out or covered.
        const at = document.elementFromPoint(x + width / 2, y + height / 2);
        if (width < 3 || height < 3 || !at || !bar.contains(at)) continue;
        found.push({
          text: text.data.trim(),
          color: getComputedStyle(parent).color,
          box: [Math.floor(x), Math.floor(y), Math.ceil(width), Math.ceil(height)],
        });
      }
    }
    return found;
  }, color);
  const hidden = await page.addStyleTag({
    content: `[data-player-docked] * { color: transparent !important; transition: none !important; }
      [data-player-docked] svg { opacity: 0 !important; }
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
      return lines.map(({ text, color, box }) => {
        const ink = luminance((color.match(/[\d.]+/g) ?? []).map(Number));
        const { data } = canvas.getImageData(...box);
        let contrast = 21;
        for (let i = 0; i < data.length; i += 4) {
          const paper = luminance(data.subarray(i, i + 3));
          const ratio = (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05);
          contrast = Math.min(contrast, ratio);
        }
        return { text, contrast: Math.round(contrast * 100) / 100 };
      });
    },
    { shot, lines },
  );
}

/*
 * Reciters' photos (the owner's seventeenth pass): freely licensed photos from Wikimedia Commons
 * (content/reciter-photos.json), round, where the monogram was; a reciter without one keeps the
 * monogram. The playing reciter's photo fades faintly into the player bar, under its controls.
 */
test.describe('photos', () => {
  const photos = (
    readJson('content/reciter-photos.json') as {
      photos: Record<string, { size: number; v: string }>;
    }
  ).photos;
  const withPhoto = 'abdulrahman-sudais';
  const without = 'mishary-alafasy';
  const loaded = (image: ReturnType<Page['locator']>) =>
    image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth);

  test('a reciter with a free photo shows it wherever listed; one without keeps the monogram', async ({
    page,
  }) => {
    expect(photos[withPhoto]).toBeTruthy();
    expect(photos[without]).toBeUndefined();
    const problems = watchConsole(page);
    await page.goto('/en/reciters/');
    await hydrated(page, INDEX_READY);
    // Every photo the site has is in the list; each is decorative (the name is beside it).
    const all = page.locator('main img[data-reciter-photo]');
    const codes = new Set(
      await all.evaluateAll((els) => els.map((el) => el.getAttribute('data-reciter-photo'))),
    );
    expect([...codes].sort()).toEqual(Object.keys(photos).sort());
    for (const alt of await all.evaluateAll((els) => els.map((el) => el.getAttribute('alt'))))
      expect(alt).toBe('');
    const row = page.getByRole('link', { name: new RegExp(reciter(withPhoto).en) }).last();
    const photo = row.locator(`img[data-reciter-photo="${withPhoto}"]`);
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => loaded(photo)).toBe(160);
    const box = await photo.boundingBox();
    expect(box?.width).toBe(44);
    expect(box?.height).toBe(44);
    // Without one: the monogram, its letter in place of a picture.
    const plain = page.getByRole('link', { name: new RegExp(reciter(without).en) }).last();
    await expect(plain.locator('img')).toHaveCount(0);
    await expect(plain.locator('span[aria-hidden="true"]').first()).toHaveText('M');

    // A reciter's own page: the larger copy, 96px.
    await page.goto(`/en/reciters/${withPhoto}/`);
    await hydrated(page, PAGE_READY);
    const large = page.locator(`main header img[data-reciter-photo="${withPhoto}"]`);
    await expect.poll(() => loaded(large)).toBe(photos[withPhoto]?.size);
    expect((await large.boundingBox())?.width).toBe(96);
    // Its photographer and licence on the About page, with the file on Commons.
    await page.goto('/en/about/');
    const credits = page.getByRole('region', { name: "Reciters' photos" });
    await expect(credits.getByRole('listitem')).toHaveCount(Object.keys(photos).length);
    const item = credits.getByRole('listitem').filter({ hasText: reciter(withPhoto).en });
    await expect(item.getByRole('link', { name: 'Original on Wikimedia Commons' })).toHaveAttribute(
      'href',
      /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/,
    );
    expect(problems).toEqual([]);
  });

  for (const [colorScheme, opacity] of [
    ['light', '0.15'],
    ['dark', '0.18'],
  ] as const) {
    test(`the chosen reciter's photo fades into the player bar, under its controls (${colorScheme})`, async ({
      page,
      context,
    }) => {
      await mockSources(context);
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
      expect(style.image).toContain(`/reciter-photos/${withPhoto}.webp`);
      expect(style).toMatchObject({ z: '-1', events: 'none' });
      await expect(layer).toHaveCSS('opacity', opacity);
      // It is served, and every control over it is still what a press reaches.
      const url = /url\("([^"]+)"\)/.exec(style.image)?.[1] ?? '';
      const response = await page.request.get(url);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('image/webp');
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
      await expect(layer).toHaveCSS('opacity', '0');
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
    test(`every word over the photo keeps 4.5:1, whatever the photo (${locale}, ${colorScheme})`, async ({
      page,
      context,
    }) => {
      await mockSources(context);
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
      for (const toggle of await more.getByRole('switch').all()) await toggle.click();
      // The rail's card, then the phone's pill.
      for (const [width, height] of [
        [1440, 900],
        [390, 844],
      ] as const) {
        await page.setViewportSize({ width, height });
        await openPlayer(page, locale);
        for (const color of ['white', 'black']) {
          const lines = await contrastOverPhoto(page, color);
          expect(lines.length).toBeGreaterThan(10);
          expect(
            lines.filter((line) => line.contrast < 4.5),
            `${width}px, a ${color} photo`,
          ).toEqual([]);
        }
      }
    });
  }

  test('on a phone the photo sits in the pill itself', async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await mockSources(context);
    await page.goto('/en/quran/112/');
    await hydrated(page, READER_READY);
    const picker = await reciterPicker(page);
    await picker.getByRole('button', { name: /^Your reciter/ }).click();
    await picker.getByRole('searchbox').fill('sudais');
    await picker.getByRole('option', { name: new RegExp(reciter(withPhoto).en) }).click();
    const layer = page.locator('[data-player-docked] > [data-player-photo]');
    await expect(layer).toHaveCount(1);
    await expect(layer).toHaveCSS('opacity', '0.15');
    const [pill, photo] = await Promise.all([
      page.locator('[data-player-docked]').boundingBox(),
      layer.boundingBox(),
    ]);
    // In the bar's lower end corner, inside it.
    expect(Math.round((photo?.y ?? 0) + (photo?.height ?? 0))).toBe(
      Math.round((pill?.y ?? 0) + (pill?.height ?? 0)) - 1,
    );
    expect(photo?.width).toBeLessThanOrEqual((pill?.width ?? 0) - 2);
  });
});
