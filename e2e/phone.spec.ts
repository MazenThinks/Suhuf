import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import {
  bar,
  type DisplayMode,
  hydrated,
  message,
  moreControls,
  openSettings,
  playerTitle,
  rangePlay,
  savePreferences,
  toolbar,
} from './helpers';
import { mockLibrary, videoId } from './mock-dawah';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

/*
 * The site on phones (the owner's twenty-second pass): a touch screen, from the narrowest phone
 * (320px) to one held sideways. Nothing reaches past the window's sides or is cut, everything
 * pressed is big enough for a finger, and what floats (the notch, the settings, the Ayah menu, the
 * share dialog, the pill) stays inside the window and clear of the rest. Emulated in Chromium:
 * iOS's own behaviour (its selection menu, its zoom into small fields) needs a real iPhone.
 */

test.use({ hasTouch: true, isMobile: true });

type Locale = 'en' | 'ar';
const narrow = { width: 320, height: 568 };
const usual = { width: 390, height: 844 };
const sideways = { width: 844, height: 390 };

/** Reciters whose photo the owner has put in, by code. */
const photos = (
  JSON.parse(readFileSync('content/reciter-photos.json', 'utf8')) as {
    photos: Record<string, unknown>;
  }
).photos;

/**
 * What doesn't fit a phone inside `root`, in words (none: it fits). Touch areas are measured as a
 * finger finds them, by asking what is at each point around a control's middle: what reaches out
 * around a small button counts, what lies over it doesn't.
 */
const problemsIn = (page: Page, root = 'body') =>
  page.evaluate(async (selector) => {
    const found: string[] = [];
    const width = document.documentElement.clientWidth;
    const area = document.querySelector(selector);
    if (!area) return [`no ${selector}`];
    if (document.documentElement.scrollWidth > width) found.push('the page scrolls sideways');
    const shown = (element: Element) => {
      const box = element.getBoundingClientRect();
      if (box.width < 2 || box.height < 2 || element.closest('[inert]')) return false;
      return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    };
    const name = (element: Element) =>
      `${element.tagName.toLowerCase()} "${(
        element.getAttribute('aria-label') ||
        (element as HTMLInputElement).labels?.[0]?.textContent ||
        element.textContent ||
        ''
      )
        .trim()
        .slice(0, 40)}"`;
    for (const element of area.querySelectorAll('*')) {
      if (!shown(element)) continue;
      const { overflowX } = getComputedStyle(element);
      if (/auto|scroll/.test(overflowX) && element.scrollWidth > element.clientWidth + 1)
        found.push(`${name(element)} scrolls sideways`);
      const box = element.getBoundingClientRect();
      if (box.left >= -1 && box.right <= width + 1) continue;
      let parent = element.parentElement;
      while (parent && parent !== document.body && getComputedStyle(parent).overflowX === 'visible')
        parent = parent.parentElement;
      if (!parent || parent === document.body) found.push(`${name(element)} is past the side`);
    }
    // iOS zooms the page into a field whose text is under 16px.
    for (const field of area.querySelectorAll('select, textarea, input')) {
      if ((field as HTMLInputElement).type.match(/radio|checkbox|range|file/) || !shown(field))
        continue;
      if (Number.parseFloat(getComputedStyle(field).fontSize) < 16)
        found.push(`${name(field)} is set under 16px`);
    }
    const controls = area.querySelectorAll<HTMLElement>(
      'a[href], button, select, summary, input:not([type="radio"]), label:has(input)',
    );
    const measured = new Map<string, number>();
    const startedAt = window.scrollY;
    for (const control of controls) {
      const style = getComputedStyle(control);
      // A link inside a sentence is as tall as its line (WCAG 2.5.8 allows it).
      if (!shown(control) || style.display === 'inline' || control.matches(':disabled')) continue;
      // Two of each kind are enough (114 rows are all alike).
      const kind = `${control.tagName}${control.className}`;
      const seen = measured.get(kind) ?? 0;
      if (seen === 2) continue;
      measured.set(kind, seen + 1);
      let box = control.getBoundingClientRect();
      if (style.position !== 'fixed' && !control.closest('[data-player-main], [data-ayah-menu]')) {
        // Clear of the reader's notch, which ends 68px down, and of the pill.
        if (box.top < 76 || box.bottom > window.innerHeight - 140) {
          control.scrollIntoView({ block: 'center', behavior: 'instant' });
          await new Promise(requestAnimationFrame);
          box = control.getBoundingClientRect();
        }
      }
      const x = (Math.max(0, box.left) + Math.min(width, box.right)) / 2;
      const y = (Math.max(0, box.top) + Math.min(window.innerHeight, box.bottom)) / 2;
      const own = (dx: number, dy: number) => {
        const at = document.elementFromPoint(x + dx, y + dy);
        return at !== null && (control.contains(at) || at.closest('label')?.contains(control));
      };
      // Scrolled out of a list or a panel that clips it: nothing to press there.
      if (!own(0, 0)) {
        const over = document.elementFromPoint(x, y);
        if (over && !over.contains(control)) {
          const scroller = control.closest(
            '[data-scroll-area], [role="listbox"], .overflow-y-auto',
          );
          const clip = scroller?.getBoundingClientRect();
          if (!clip || (y > clip.top && y < clip.bottom))
            found.push(`${name(control)} is under ${name(over)}`);
        }
        continue;
      }
      const reach = (dx: number, dy: number) => {
        let steps = 0;
        while (steps < 40 && own(dx * (steps + 1), dy * (steps + 1))) steps++;
        return steps;
      };
      const wide = reach(-1, 0) + reach(1, 0) + 1;
      const tall = reach(0, -1) + reach(0, 1) + 1;
      // The pill's slider and names share 60px; the photo beside the names is part of their button.
      const least = control.matches('[data-mini-slider] *')
        ? 28
        : control.matches('[data-player-main] [aria-expanded]')
          ? 32
          : control.matches('[type="range"]')
            ? 36
            : 40;
      if (tall < least || wide < 32)
        found.push(`${name(control)} is ${wide} × ${tall} to a finger`);
    }
    window.scrollTo({ top: startedAt, behavior: 'instant' });
    return found;
  }, root);

/** Selects an Ayah's words as a long press and its handles would (the system's part can't be emulated). */
const select = (page: Page, id: string) =>
  page.evaluate((ayahId) => {
    const ayah = document.getElementById(ayahId);
    if (!ayah) throw new Error(`no #${ayahId}`);
    ayah.scrollIntoView({ block: 'center', behavior: 'instant' });
    const walker = document.createTreeWalker(ayah, NodeFilter.SHOW_TEXT, (node) =>
      node.parentElement?.closest('.sr-only, button') ||
      !/[\u0621-\u064a]/.test(node.textContent ?? '')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
    );
    const words: Text[] = [];
    while (walker.nextNode()) words.push(walker.currentNode as Text);
    const last = words.at(-1) as Text;
    getSelection()?.setBaseAndExtent(words[0] as Text, 0, last, last.length);
  }, id);

const menu = (page: Page) => page.locator('[data-ayah-menu]');

/** Opens a reading page as a reader who has seen the guide does. */
async function openReader(
  page: Page,
  path: string,
  { mode = 'flow', hints = ['mushaf'] }: { mode?: DisplayMode; hints?: string[] } = {},
) {
  await mockSources(page.context());
  await savePreferences(page.context(), { ayahDisplay: mode, translation: 'en.sahih', hints });
  await page.goto(path);
  await hydrated(page);
  // The player's bar arrives after the page, and takes its room.
  await expect(bar(page)).toBeVisible();
}

const play = async (page: Page, locale: Locale) => {
  await rangePlay(page, locale).tap();
  await expect(bar(page).locator('[data-mini-slider]').first()).toBeVisible();
};

for (const locale of ['en', 'ar'] as const) {
  for (const viewport of [narrow, usual, sideways]) {
    test.describe(`${locale}, ${viewport.width} × ${viewport.height}`, () => {
      test.use({ viewport, colorScheme: locale === 'ar' ? 'dark' : 'light' });

      test('every page fits, and its controls are big enough for a finger', async ({ page }) => {
        await mockLibrary(page.context());
        for (const path of [
          '',
          'quran/surahs/',
          'hadith/',
          'hadith/?topic=5&grade=hasan',
          'hadith/?q=zzqx',
          'hadith/read/?id=1751',
          'hadith/read/?id=3057',
          'dawah/',
          'dawah/?type=all',
          'dawah/?q=zzqx',
          'dawah/scholars/amgad-samir/',
          'dawah/scholars/amgad-samir/?tab=short',
          'dawah/list/?id=PLtest-book-1',
          `dawah/watch/?v=${videoId('a', 11)}`,
          `dawah/watch/?v=${videoId('a', 3)}`,
          'reciters/',
          'reciters/mishary-alafasy/',
          'library/',
          'about/',
        ]) {
          await page.goto(`/${locale}/${path}`);
          await hydrated(page, 'button');
          // Hadiths and videos arrive after the page: a list, one of them, or word that none matches.
          if (path.includes('?')) {
            await expect(
              page
                .locator('main li > a[href*="/read/"], main dl, main li > a[href*="/watch/"]')
                .or(page.getByText(message(locale, 'Hadith.empty')))
                .or(page.getByText(message(locale, 'Dawah.empty')))
                .first(),
            ).toBeVisible();
          }
          expect(await problemsIn(page), path).toEqual([]);
        }
        // The feed of someone who follows others.
        await page.evaluate(() =>
          localStorage.setItem(
            'suhuf.dawah',
            JSON.stringify({ follows: ['amgad-samir', 'mohamed-elghaleez', 'ibrahem-emam'] }),
          ),
        );
        await page.goto(`/${locale}/dawah/`);
        await expect(
          page.getByRole('region', { name: message(locale, 'Dawah.mine') }),
        ).toBeVisible();
        await expect(page.locator('main article').first()).toBeVisible();
        expect(await problemsIn(page), 'dawah/ with follows').toEqual([]);
      });

      for (const mode of ['flow', 'lines', 'focus'] as const) {
        test(`(${mode}) the reader, its notch and its settings fit`, async ({ page }) => {
          await openReader(page, `/${locale}/quran/2/#ayah-8`, { mode });
          expect(await problemsIn(page)).toEqual([]);
          const panel = await openSettings(page, locale);
          expect(await problemsIn(page, '.reader-settings-popup')).toEqual([]);
          // Between the notch and the pill, whole or scrolling inside.
          const box = await panel.boundingBox();
          const pill = await bar(page).boundingBox();
          expect(box?.y).toBeGreaterThan(0);
          expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(pill?.y ?? 0);
        });
      }

      test('the pill: used in place, muted with a tap, opened whole', async ({ page }) => {
        await openReader(page, `/${locale}/quran/2/#ayah-8`);
        await play(page, locale);
        expect(await problemsIn(page, '[data-player-docked]')).toEqual([]);
        await bar(page)
          .getByRole('button', { name: message(locale, 'Player.mute') })
          .tap();
        await expect(
          bar(page).getByRole('button', { name: message(locale, 'Player.unmute') }),
        ).toHaveAttribute('aria-pressed', 'true');
        await expect(playerTitle(page, locale)).toHaveAttribute('aria-expanded', 'false');
        await playerTitle(page, locale).tap();
        await expect(moreControls(page, locale)).toBeVisible();
        await page.waitForTimeout(350);
        expect(await problemsIn(page, '[data-player-docked]')).toEqual([]);
        const box = await bar(page).boundingBox();
        expect(box?.y).toBeGreaterThanOrEqual(0);
        // Who recites is read whole, beside the buttons.
        const cut = await bar(page)
          .locator('[data-player-main] button span span.truncate')
          .evaluate((element) => element.scrollWidth - element.clientWidth);
        expect(cut).toBeLessThanOrEqual(1);
      });

      test('the Ayah menu, below a selection and clear of the pill; the share dialog', async ({
        page,
      }) => {
        await openReader(page, `/${locale}/quran/2/#ayah-8`);
        await select(page, 'ayah-2-8');
        await expect(menu(page)).toBeVisible();
        expect(await problemsIn(page, '[data-ayah-menu]')).toEqual([]);
        const box = await menu(page).boundingBox();
        const pill = await bar(page).boundingBox();
        expect(box?.x).toBeGreaterThanOrEqual(0);
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(viewport.width);
        expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(pill?.y ?? 0);
        // Under the first line at least: the system's own menu stands above it.
        const firstLine = await page.evaluate(
          () => getSelection()?.getRangeAt(0).getClientRects()[0]?.bottom ?? 0,
        );
        expect(box?.y).toBeGreaterThanOrEqual(firstLine);

        await menu(page)
          .getByRole('button', { name: message(locale, 'AyahMenu.share') })
          .tap();
        const dialog = page.locator('[data-share-dialog]');
        await expect(dialog).toBeVisible();
        for (const kind of ['text', 'photo', 'video'] as const) {
          const choice = dialog
            .locator('label')
            .filter({ hasText: message(locale, `Share.kinds.${kind}`) });
          await choice.tap();
          if (kind === 'photo') await expect(dialog.getByRole('img')).toBeVisible();
          expect(await problemsIn(page, '[data-share-dialog]'), kind).toEqual([]);
        }
        // The three kinds stand in one row.
        const tops = await dialog
          .locator('label:has(input[type="radio"])')
          .evaluateAll((labels) =>
            labels.slice(0, 3).map((label) => label.getBoundingClientRect().top),
          );
        expect(new Set(tops).size).toBe(1);
      });
    });
  }
}

test.describe('on a phone', () => {
  test.use({ viewport: usual });

  test('a highlighted Ayah answers a tap anywhere on its lines, and no line of another', async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await openReader(page, '/en/quran/2/#ayah-8');
    await select(page, 'ayah-2-8');
    await menu(page).getByRole('button', { name: 'Highlight in green' }).tap();
    const mark = page.locator('#ayah-2-8[data-mark]');
    await expect(mark).toHaveAttribute('data-mark', 'green');
    // Its lines, and between them: the next line's words reach up to just under each stroke.
    const lines = await mark.evaluate((element) =>
      [...element.getClientRects()].map(({ left, right, top, bottom }) => ({
        xs: [0.15, 0.5, 0.85].map((share) => left + (right - left) * share),
        top,
        bottom,
      })),
    );
    expect(lines.length).toBeGreaterThan(1);
    for (const { xs, top, bottom } of lines) {
      for (const [x, y] of xs.flatMap((each) =>
        [top - 8, (top + bottom) / 2, bottom + 8].map((at) => [each, at] as const),
      )) {
        await page.touchscreen.tap(x, y);
        await expect(menu(page)).toHaveAccessibleName('Actions for Al-Baqara, Ayah 8');
        await page.keyboard.press('Escape');
        await expect(menu(page)).toHaveCount(0);
      }
    }
    // The next Ayah's last line is not highlighted: a tap there opens nothing.
    const other = await page.locator('#ayah-2-9').evaluate((element) => {
      const line = [...element.getClientRects()].at(-1) as DOMRect;
      return { x: line.left + line.width / 2, y: line.top + line.height / 2 };
    });
    await page.touchscreen.tap(other.x, other.y);
    await page.waitForTimeout(300);
    await expect(menu(page)).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('Ayahs selected before the menu has loaded still get it', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/_next/static/chunks/*.js', async (route) => {
      const response = await route.fetch();
      if ((await response.text()).includes('data-ayah-menu')) await held;
      await route.fulfill({ response });
    });
    await openReader(page, '/en/quran/112/');
    await select(page, 'ayah-112-2');
    await page.waitForTimeout(500);
    await expect(menu(page)).toHaveCount(0);
    release();
    await expect(menu(page)).toHaveAccessibleName('Actions for Al-Ikhlaas, Ayah 2');
  });

  test('the settings card never dips over the pill as the header slides away and back', async ({
    page,
  }) => {
    // Short, so that the card is as tall as there is room for.
    await page.setViewportSize(narrow);
    await openReader(page, '/en/quran/2/#ayah-8', { mode: 'lines' });
    await openSettings(page, 'en');
    await page.waitForTimeout(400);
    const least = await page.evaluate(async () => {
      const bottom = (selector: string, edge: 'top' | 'bottom') =>
        document.querySelector(selector)?.getBoundingClientRect()[edge] ?? Number.NaN;
      const root = document.documentElement;
      const gaps: number[] = [];
      const seen = new Set<boolean>();
      for (const by of [-120, 120, -120]) {
        window.scrollBy({ top: by, behavior: 'instant' });
        for (const end = performance.now() + 350; performance.now() < end; ) {
          await new Promise(requestAnimationFrame);
          seen.add(root.hasAttribute('data-header-hidden'));
          gaps.push(
            bottom('[data-player-main]', 'top') - bottom('.reader-settings-popup', 'bottom'),
          );
        }
      }
      return { gap: Math.min(...gaps), both: seen.size === 2 };
    });
    expect(least.both).toBe(true);
    expect(least.gap).toBeGreaterThan(10);
  });

  test('a reciter without a photo has the monogram in the pill', async ({ page }) => {
    await mockSources(page.context());
    const { recitations } = JSON.parse(readFileSync('content/reciters.json', 'utf8')) as {
      recitations: { reciter: { code: string } }[];
    };
    const code = recitations.map(({ reciter }) => reciter.code).find((each) => !(each in photos));
    if (!code) throw new Error('every reciter has a photo');
    await page.goto(`/en/reciters/${code}/`);
    await hydrated(page, 'button');
    await page.getByRole('button', { name: 'Play all' }).tap();
    await expect(bar(page).locator('[data-mini-slider]').first()).toBeVisible();
    await expect(bar(page).locator('[data-player-main] img')).toHaveCount(0);
    expect(await problemsIn(page)).toEqual([]);
  });

  test('the Surahs drawer names every Surah whole, in its four lists', async ({ page }) => {
    await openReader(page, '/en/quran/2/');
    await toolbar(page).getByRole('button', { name: 'Surahs' }).tap();
    const drawer = page.locator('dialog[open]');
    for (const list of ['Surahs', "Juz'", 'Hizb', 'Pages']) {
      await drawer
        .locator('label')
        .filter({ hasText: new RegExp(`^${list}$`) })
        .tap();
      await expect(drawer.locator('.surah-row').first()).toBeVisible();
      const cut = await drawer.locator('.surah-row .truncate').evaluateAll((names) =>
        names
          .slice(0, 40)
          .filter((each) => each.scrollWidth > each.clientWidth + 1)
          .map((each) => each.textContent),
      );
      expect(cut, list).toEqual([]);
      expect(await problemsIn(page, 'dialog[open]'), list).toEqual([]);
    }
  });
});

for (const viewport of [narrow, { width: 390, height: 664 }]) {
  test.describe(`One Ayah, ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport });

    test('is whole on a short screen: the Ayah, its actions and the steps, above the pill', async ({
      page,
    }) => {
      // On a first visit too: the guide waits for the other modes here.
      await openReader(page, '/en/quran/2/#ayah-8', { mode: 'focus', hints: [] });
      await expect(page.getByRole('note')).toBeHidden();
      const pill = await bar(page).boundingBox();
      const next = page.getByRole('button', { name: 'Next Ayah' });
      for (const part of [
        page.locator('#ayah-2-8 p').first(),
        page.locator('[data-focus-view]').getByRole('button', { name: 'Highlight' }),
        next,
      ]) {
        const box = await part.boundingBox();
        expect(box?.y).toBeGreaterThan(0);
        expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(pill?.y ?? 0);
      }
      await next.tap();
      await expect(page.locator('#ayah-2-9')).toBeVisible();
      // Its Highlight button opens the menu where it can be seen.
      await page.locator('[data-focus-view]').getByRole('button', { name: 'Highlight' }).tap();
      await expect(menu(page)).toBeVisible();
    });
  });
}

test.describe('held sideways', () => {
  test.use({ viewport: sideways });

  test("the menu opens from an Ayah's button beside the pill too", async ({ page }) => {
    await openReader(page, '/en/quran/2/#ayah-8', { mode: 'lines' });
    const button = page.locator('#ayah-2-8').getByRole('button', { name: 'Highlight' });
    // The button level with the pill, at its side.
    const pill = await bar(page).boundingBox();
    await button.evaluate(
      (element, y) => {
        window.scrollBy({ top: element.getBoundingClientRect().top - y, behavior: 'instant' });
      },
      (pill?.y ?? 0) + 14,
    );
    const box = await button.boundingBox();
    expect(box?.y).toBeGreaterThan(pill?.y ?? 0);
    await page.touchscreen.tap(
      (box?.x ?? 0) + (box?.width ?? 0) / 2,
      (box?.y ?? 0) + (box?.height ?? 0) / 2,
    );
    await expect(menu(page)).toBeVisible();
    const shown = await menu(page).boundingBox();
    expect((shown?.y ?? 0) + (shown?.height ?? 0)).toBeLessThanOrEqual(pill?.y ?? 0);
  });
});

for (const [locale, colorScheme] of [
  ['en', 'light'],
  ['ar', 'dark'],
] as const) {
  test.describe(`${locale}, ${colorScheme}`, () => {
    test.use({ viewport: usual, colorScheme });

    const audits: Record<string, (page: Page) => Promise<void>> = {
      'the pill, playing': async () => {},
      'the pill, open': async (page) => {
        await playerTitle(page, locale).tap();
        await expect(moreControls(page, locale)).toBeVisible();
      },
      'the reading settings': async (page) => {
        await openSettings(page, locale);
      },
      'the Surahs drawer': async (page) => {
        await toolbar(page, locale)
          .getByRole('button', { name: message(locale, 'Workspace.surahsTitle') })
          .tap();
        await expect(page.locator('dialog[open] .surah-row').first()).toBeVisible();
      },
    };
    for (const [part, open] of Object.entries(audits)) {
      test(`no axe violations: ${part}`, async ({ page }) => {
        await openReader(page, `/${locale}/quran/112/`, { mode: 'lines' });
        await play(page, locale);
        // Paused: the page would follow the recitation, and never be at rest.
        await bar(page)
          .getByRole('button', { name: message(locale, 'Player.pause') })
          .tap();
        await open(page);
        await expectNoAxeViolations(page);
      });
    }
  });
}
