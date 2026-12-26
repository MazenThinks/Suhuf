import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { finger } from './finger';
import {
  bar,
  controlsBack,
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
      // (Rows of choices are meant to, in the Hadith and Dawah sections: one press, in one line.)
      if (
        /auto|scroll/.test(overflowX) &&
        element.scrollWidth > element.clientWidth + 1 &&
        !element.matches('[data-slides-sideways]')
      )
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
        // Clear of the reader's notch, which ends 68px down, and of the player over the tab bar; in
        // a dialog, of the buttons that stay at its foot.
        if (
          box.top < 76 ||
          box.bottom > window.innerHeight - 124 ||
          (control.closest('dialog') && !control.closest('.sticky'))
        ) {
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
  await controlsBack(page);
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
          'dawah/?view=discover',
          'dawah/?type=book-explanation',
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
          // Hadiths and videos arrive after the page: cards, rows, one of them, those there are to
          // follow, or word that none matches.
          if (path.includes('?')) {
            await expect(
              page
                .locator(
                  'main article a[href*="/read/"], main dl, main li > a[href*="/watch/"], main article h3 a, #dawah-discover ~ ul a',
                )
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
          if (kind === 'video') {
            await expect(dialog.locator('[data-share-still]')).toBeVisible();
            for (const summary of await dialog.locator('[data-fold] summary').all())
              await summary.tap();
          }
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

/** A page of the Mushaf flow as it stands in the window, and what lies over its text. */
const mushafPage = (page: Page, number: number) =>
  page.evaluate((n) => {
    const element = document.querySelector(`[data-page="${n}"]`);
    const lines = element?.querySelector('.mushaf-lines');
    if (!element || !lines) throw new Error(`no page ${n}`);
    const { top, bottom } = element.getBoundingClientRect();
    // Its lines, by the place of their words.
    const rows = new Map<number, { left: number; right: number }>();
    for (const word of lines.querySelectorAll('[data-w]')) {
      const box = word.getBoundingClientRect();
      const row = [...rows.keys()].find((y) => Math.abs(y - box.top) < box.height / 2) ?? box.top;
      const seen = rows.get(row) ?? { left: Number.POSITIVE_INFINITY, right: 0 };
      rows.set(row, {
        left: Math.min(seen.left, box.left),
        right: Math.max(seen.right, box.right),
      });
    }
    const covered = [...rows].filter(([y, { left, right }]) =>
      [left + 4, (left + right) / 2, right - 4].some((x) => {
        const at = document.elementFromPoint(x, y + 12);
        return !at || !element.contains(at);
      }),
    ).length;
    return {
      top,
      bottom,
      covered,
      lines: rows.size,
      left: Math.min(...[...rows.values()].map((row) => row.left)),
      right: Math.max(...[...rows.values()].map((row) => row.right)),
      size: Number.parseFloat(getComputedStyle(lines.parentElement as Element).fontSize),
      text: [...lines.querySelectorAll('[data-w]')].map((word) => word.textContent).join(' '),
      sideways: document.documentElement.scrollWidth - window.innerWidth,
    };
  }, number);

/*
 * A whole page of the printed Mushaf on a phone (the owner's twenty-fourth pass), at the heights
 * Safari and Chrome leave with their bars showing: an iPhone SE, 14 and 14 Plus, a small and a
 * large Android.
 */
for (const viewport of [
  { width: 375, height: 547 },
  { width: 390, height: 664 },
  { width: 428, height: 746 },
  { width: 360, height: 640 },
  { width: 412, height: 732 },
  usual,
]) {
  test.describe(`a whole Mushaf page, ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport });

    for (const locale of ['ar', 'en'] as const) {
      test(`(${locale}) page 5: its fifteen lines, nothing over them, Tanzil's text`, async ({
        page,
      }) => {
        await openReader(page, `/${locale}/quran/2/#page-5`);
        await expect.poll(async () => (await mushafPage(page, 5)).covered).toBe(0);
        const shown = await mushafPage(page, 5);
        expect(shown.lines).toBe(15);
        expect(shown.top).toBeGreaterThanOrEqual(0);
        expect(shown.bottom).toBeLessThanOrEqual(viewport.height);
        // From side to side, as in print, and never past them.
        expect(shown.right - shown.left).toBeGreaterThan(viewport.width * 0.77);
        expect(shown.left).toBeGreaterThan(8);
        expect(viewport.width - shown.right).toBeGreaterThan(8);
        expect(shown.sideways).toBe(0);
        expect(shown.size).toBeGreaterThanOrEqual(15);
        const { surahs } = JSON.parse(readFileSync('content/quran-uthmani.json', 'utf8')) as {
          surahs: string[][];
        };
        // Without the signs that number the Ayahs, which are no part of the text.
        expect(shown.text.replaceAll(/ ?\u06dd[\u0660-\u0669]+/g, '')).toBe(
          (surahs[1] ?? []).slice(24, 29).join(' '),
        );
      });
    }
  });
}

test.describe('a page being read, on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 } });

  const tapText = async (page: Page) => {
    await page.touchscreen.tap(195, 300);
    await page.waitForTimeout(350);
  };

  // The pages of a phone are all of one height: as one joins below and one is dropped above, the
  // text stays as tall as it was, which once let a far jump drift off by as many pages.
  test('a page far from the one the address opens at: there, and still there', async ({ page }) => {
    await openReader(page, '/en/quran/2/#page-50');
    const pages = () =>
      page.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>('[data-page]')];
        return all.map((each) => Number(each.dataset.page));
      });
    // Its neighbours have joined, and the first pages are gone.
    await expect.poll(async () => (await pages()).at(-1)).toBeGreaterThan(51);
    await page.waitForTimeout(1500);
    expect((await pages())[0]).toBeGreaterThan(2);
    const shown = await mushafPage(page, 50);
    expect(shown.top).toBeGreaterThanOrEqual(0);
    expect(shown.top).toBeLessThan(8);
    expect(shown.covered).toBe(0);
  });

  // The owner's twenty-fifth pass: a page used to be scrolled under the finger for each one that
  // joined or left above it.
  for (const [name, from, to] of [
    ['down', [225, 600], [165, 100]],
    ['up', [165, 100], [225, 600]],
  ] as const) {
    test(`scrolled ${name} past sixteen pages, nothing moves but by the finger`, async ({
      page,
    }) => {
      await openReader(page, '/ar/quran/#page-300');
      await page.evaluate(() => {
        const state = window as unknown as { moves: number[]; wrong: number[] };
        state.moves = [];
        state.wrong = [];
        for (const name of ['scrollBy', 'scrollTo'] as const) {
          const own = window[name].bind(window) as (options: ScrollToOptions) => void;
          window[name] = ((options: ScrollToOptions) => {
            state.moves.push(Math.round(options.top ?? 0));
            own(options);
          }) as typeof window.scrollBy;
        }
        // How far the text moves each frame, by the pages that are in both.
        let last = new Map<string, number>();
        const look = () => {
          const now = new Map<string, number>();
          for (const each of document.querySelectorAll<HTMLElement>('[data-page]')) {
            const { left, top } = each.getBoundingClientRect();
            now.set(each.id, top);
            const before = last.get(each.id);
            if (before !== undefined) state.wrong.push(top - before);
            if (Math.abs(left - 6) > 1) state.wrong.push(Number.NaN);
          }
          last = now;
          requestAnimationFrame(look);
        };
        look();
      });
      // Slanted, as a thumb goes.
      for (let i = 0; i < 20; i++) await finger(page, from, to, { steps: 7 });
      const seen = await page.evaluate(() => {
        const state = window as unknown as { moves: number[]; wrong: number[] };
        const pages = [...document.querySelectorAll<HTMLElement>('[data-page]')];
        const here = pages.find((each) => each.getBoundingClientRect().bottom > 100);
        return {
          page: Number(here?.dataset.page),
          moves: state.moves.length,
          most: Math.max(...state.wrong),
          least: Math.min(...state.wrong),
          x: window.scrollX,
        };
      });
      expect(Math.abs(seen.page - 300)).toBeGreaterThan(10);
      // Up, it is moved to make room for the pages before: once for sixteen of them, not for each.
      expect(seen.moves).toBeLessThanOrEqual(name === 'down' ? 0 : 2);
      expect(seen.x).toBe(0);
      if (name === 'down') expect(seen.most).toBeLessThanOrEqual(1);
      else expect(seen.least).toBeGreaterThanOrEqual(-1);
    });
  }

  test('the page only goes up and down, never bounces, and is moved by nobody else', async ({
    page,
  }) => {
    await openReader(page, '/ar/quran/2/#page-5');
    const styles = await page.evaluate(() => {
      const of = (selector: string) =>
        getComputedStyle(document.querySelector(selector) as Element);
      return {
        bounce: of('html').overscrollBehaviorY,
        touch: of('[data-workspace]').touchAction,
        sides: of('[data-workspace]').overflowX,
        anchors: [of('html').overflowAnchor, of('body').overflowAnchor],
      };
    });
    expect(styles).toEqual({
      bounce: 'none',
      touch: 'pan-y pinch-zoom',
      sides: 'clip',
      anchors: ['none', 'none'],
    });
    await finger(page, [330, 400], [60, 380]);
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
    // Only while a Quran page is open.
    await page.goto('/ar/about/');
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY),
    ).toBe('auto');
  });

  test('up through the empty room of far pages: the pages there, soon', async ({ page }) => {
    await openReader(page, '/ar/quran/#page-300');
    for (let i = 0; i < 20; i++) await finger(page, [195, 600], [195, 100], { steps: 6 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const inView = () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-page]')]
          .filter((each) => {
            const { top, bottom } = each.getBoundingClientRect();
            return bottom > 0 && top < window.innerHeight;
          })
          .map((each) => Number(each.dataset.page)),
      );
    await expect.poll(async () => (await inView()).length, { timeout: 3000 }).toBeGreaterThan(0);
    expect(Math.min(...(await inView()))).toBeLessThan(302);
  });

  test('the controls step aside for it; a tap or a scroll up brings them back', async ({
    page,
  }) => {
    await openReader(page, '/en/quran/2/#page-5');
    const tabs = page.getByRole('navigation', { name: message('en', 'Header.nav') }).last();
    const inWindow = async () => {
      const boxes = await Promise.all(
        [toolbar(page), tabs, bar(page)].map((each) => each.boundingBox()),
      );
      return boxes.map((box) => box !== null && box.y + box.height > 0 && box.y < 664);
    };
    await expect.poll(inWindow).toEqual([false, false, false]);
    const at = (await mushafPage(page, 5)).top;
    await tapText(page);
    expect(await inWindow()).toEqual([true, true, true]);
    await tapText(page);
    expect(await inWindow()).toEqual([false, false, false]);
    // Nothing of the page moved by it.
    expect((await mushafPage(page, 5)).top).toBeCloseTo(at, 0);
    await page.mouse.wheel(0, -80);
    await expect.poll(inWindow).toEqual([true, true, true]);
    await page.mouse.wheel(0, 80);
    await expect.poll(inWindow).toEqual([false, false, false]);
    // The keyboard reaches them, and they come.
    await toolbar(page).getByRole('button', { name: 'Reading settings' }).focus();
    await expect.poll(inWindow).toEqual([true, true, true]);
  });

  test('a recitation: the player under the page, which stays until its last Ayah', async ({
    page,
  }) => {
    await openReader(page, '/en/quran/2/#page-5');
    await tapText(page);
    await play(page, 'en');
    await tapText(page);
    const strip = await bar(page).boundingBox();
    expect((strip?.y ?? 0) + (strip?.height ?? 0)).toBeCloseTo(664, 0);
    expect([strip?.x, strip?.width]).toEqual([0, 390]);
    const start = await mushafPage(page, 5);
    expect(start.covered).toBe(0);
    expect(start.bottom).toBeLessThanOrEqual((strip?.y ?? 0) + 2);
    // The mocked recitation is an Ayah a second: 25 to 29 on this page, then the next.
    await expect(page.locator('#ayah-2-28[aria-current]')).toBeVisible({ timeout: 8000 });
    expect((await mushafPage(page, 5)).top).toBeCloseTo(start.top, 0);
    await expect(page.locator('#ayah-2-30[aria-current]')).toBeVisible({ timeout: 8000 });
    await expect.poll(async () => Math.abs((await mushafPage(page, 6)).top - 2.5) < 2).toBe(true);
    const turned = await mushafPage(page, 6);
    expect(turned.covered).toBe(0);
    expect(turned.bottom).toBeLessThanOrEqual((strip?.y ?? 0) + 2);
    await expect(page.locator('html')).toHaveAttribute('data-header-hidden', '');
  });

  test('a size the reader chose is kept: larger, the text reflows', async ({ page }) => {
    await mockSources(page.context());
    await savePreferences(page.context(), { quranSize: 28, hints: ['mushaf'] });
    await page.goto('/en/quran/2/#page-5');
    await hydrated(page);
    const shown = await mushafPage(page, 5);
    expect(shown.size).toBe(28);
    expect(shown.lines).toBeGreaterThan(15);
    expect(shown.sideways).toBe(0);
  });
});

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

// On a tablet the button can be level with the pill, at its side; held sideways, a phone's strip
// goes from edge to edge, and the button is just above it.
for (const [name, viewport, below] of [
  ['held sideways, above the strip', sideways, -44],
  ['on a tablet, beside the pill', { width: 768, height: 1024 }, 14],
] as const) {
  test.describe(name, () => {
    test.use({ viewport });

    test("the menu opens from an Ayah's button, clear of the player", async ({ page }) => {
      await openReader(page, '/en/quran/2/#ayah-8', { mode: 'lines' });
      const button = page.locator('#ayah-2-8').getByRole('button', { name: 'Highlight' });
      // Loaded, a phone's strip stays while the rest steps aside.
      if (viewport === sideways) await play(page, 'en');
      const scroll = (y: number) =>
        button.evaluate((element, to) => {
          window.scrollBy({ top: element.getBoundingClientRect().top - to, behavior: 'instant' });
        }, y);
      await scroll(100);
      await page.waitForTimeout(400);
      await scroll(((await bar(page).boundingBox())?.y ?? 0) + below);
      await page.waitForTimeout(400);
      const player = await bar(page).boundingBox();
      const box = await button.boundingBox();
      await page.touchscreen.tap(
        (box?.x ?? 0) + (box?.width ?? 0) / 2,
        (box?.y ?? 0) + (box?.height ?? 0) / 2,
      );
      await expect(menu(page)).toBeVisible();
      const shown = await menu(page).boundingBox();
      expect((shown?.y ?? 0) + (shown?.height ?? 0)).toBeLessThanOrEqual(player?.y ?? 0);
    });
  });
}

test.describe('on a tablet', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('the first tap on Play plays, though the pill widens under it', async ({ page }) => {
    await openReader(page, '/en/quran/2/#ayah-8', { mode: 'lines' });
    await play(page, 'en');
    await expect(bar(page)).not.toHaveAttribute('data-player-expanded');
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
