import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import { watchConsole } from './console';
import { type DisplayMode, hydrated, savePreferences } from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

/*
 * Quran text selected with the cursor (the owner's twenty-sixth pass): the band is one clean shape,
 * with no gap between words or lines and no mark cut off, and the menu for the Ayahs selected
 * stands clear of the lines selected.
 */

const quran = JSON.parse(readFileSync('content/quran-uthmani.json', 'utf8')) as {
  surahs: string[][];
};
const tanzil = (surah: number, ayah: number) => quran.surahs[surah - 1]?.[ayah - 1] ?? '';

const menu = (page: Page) => page.locator('[data-ayah-menu]');

/** Waits until the text is at its place and its lines are filled. */
async function atRest(page: Page, id: string) {
  const ayah = page.locator(`#${id}`);
  await expect(ayah).toBeInViewport();
  let last = '';
  let still = 0;
  await expect
    .poll(
      async () => {
        const now = await ayah.evaluate((el) =>
          JSON.stringify([...el.getClientRects()].map(({ x, y, width }) => [x, y, width])),
        );
        still = now === last ? still + 1 : 0;
        last = now;
        return still;
      },
      { intervals: [100] },
    )
    .toBeGreaterThan(3);
}

/** Drags the mouse from an Ayah's first word to another's last, both on screen. */
async function drag(page: Page, from: string, to: string) {
  await atRest(page, from);
  const [start, end] = await page.evaluate(
    ([a, b]) => {
      const words = (id: string) => [
        ...(document.getElementById(id)?.querySelectorAll('[data-w]:not(.ayah-end)') ?? []),
      ];
      const first = words(a as string)[0]?.getBoundingClientRect();
      const last = words(b as string)
        .at(-1)
        ?.getBoundingClientRect();
      if (!first || !last) throw new Error('no words');
      return [
        [first.right - 2, first.top + first.height / 2],
        [last.left + 2, last.top + last.height / 2],
      ] as [[number, number], [number, number]];
    },
    [from, to],
  );
  await page.mouse.move(...start);
  await page.mouse.down();
  await page.mouse.move((start[0] + end[0]) / 2, (start[1] + end[1]) / 2, { steps: 4 });
  await page.mouse.move(...end, { steps: 4 });
  await page.mouse.up();
}

/** Selects from an Ayah's first word to another's last, wherever they are. */
const select = (page: Page, from: string, to: string) =>
  page.evaluate(
    ([a, b]) => {
      const words = (id: string) => {
        const walker = document.createTreeWalker(
          document.getElementById(id) as HTMLElement,
          NodeFilter.SHOW_TEXT,
          (node) =>
            node.parentElement?.closest('.quran-text') &&
            !node.parentElement.closest('.sr-only, .ayah-end') &&
            node.textContent?.trim()
              ? NodeFilter.FILTER_ACCEPT
              : NodeFilter.FILTER_REJECT,
        );
        const nodes: Text[] = [];
        while (walker.nextNode()) nodes.push(walker.currentNode as Text);
        return nodes;
      };
      const start = words(a as string)[0] as Text;
      const end = words(b as string).at(-1) as Text;
      getSelection()?.setBaseAndExtent(start, 0, end, end.length);
    },
    [from, to],
  );

/**
 * The Quran words on screen that the band drawn doesn't match: selected with some of them outside
 * it, or not selected and in it. And how many selected words were looked at.
 */
const strays = (page: Page) =>
  page.evaluate(() => {
    const range = getSelection()?.getRangeAt(0);
    if (!range) throw new Error('nothing selected');
    const pen = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
    const wrong: string[] = [];
    let selected = 0;
    for (const p of document.querySelectorAll<HTMLElement>('[data-reader-view] .quran-text')) {
      const box = p.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight) continue;
      const path = new Path2D(/"(.*)"/.exec(p.style.getPropertyValue('--selection'))?.[1] ?? '');
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (node.parentElement?.closest('.sr-only')) continue;
        for (const match of node.data.matchAll(/\S+/g)) {
          const word = document.createRange();
          word.setStart(node, match.index);
          word.setEnd(node, match.index + match[0].length);
          const starts = range.compareBoundaryPoints(Range.START_TO_START, word) <= 0;
          const ends = range.compareBoundaryPoints(Range.END_TO_END, word) >= 0;
          const out =
            range.compareBoundaryPoints(Range.START_TO_END, word) <= 0 ||
            range.compareBoundaryPoints(Range.END_TO_START, word) >= 0;
          if (!(starts && ends) && !out) continue; // selected in part
          for (const { left, right, top, bottom } of word.getClientRects()) {
            const y = (top + bottom) / 2 - box.top;
            // The layer begins 8px before the paragraph (globals.css).
            const inside = [left + 1, (left + right) / 2, right - 1].map((x) =>
              pen.isPointInPath(path, x - box.left + 8, y),
            );
            if (out ? inside[1] : inside.includes(false)) wrong.push(`${match[0]} ${inside}`);
          }
          if (!out) selected++;
        }
      }
    }
    return { wrong, selected };
  });

/** The lines selected on screen: each word's own box, as tall as a line. */
const overLines = (page: Page) =>
  page.evaluate(() => {
    const range = getSelection()?.getRangeAt(0);
    const box = document.querySelector('[data-ayah-menu]')?.getBoundingClientRect();
    if (!range || !box) throw new Error('no menu');
    let over = 0;
    for (const word of document.querySelectorAll<HTMLElement>('.mushaf-lines [data-w]')) {
      if (!range.intersectsNode(word)) continue;
      const { left, right, top, bottom } = word.getBoundingClientRect();
      const half = Number.parseFloat(getComputedStyle(word).lineHeight) / 2;
      const middle = (top + bottom) / 2;
      if (
        left < box.right &&
        right > box.left &&
        middle - half < box.bottom &&
        middle + half > box.top
      )
        over++;
    }
    return over;
  });

/** Compares the text with and without its selection, pixel by pixel, in a page of its own. */
async function compare(
  context: BrowserContext,
  selected: Buffer,
  plain: Buffer,
  colors: { band: string; paper: string; ink: string },
) {
  const page = await context.newPage();
  const result = await page.evaluate(
    async ({ sources, colors }) => {
      const [on, off] = await Promise.all(
        sources.map(async (src) => {
          const image = new Image();
          image.src = `data:image/png;base64,${src}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
          pen.drawImage(image, 0, 0);
          return pen.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      const rgb = (css: string) => (css.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
      const [band, paper, ink] = [colors.band, colors.paper, colors.ink].map(rgb);
      const away = (data: Uint8ClampedArray, i: number, color: number[] = []) =>
        Math.max(...color.map((value, c) => Math.abs((data[i + c] ?? 0) - value)));
      let bare = 0;
      let gaps = 0;
      let inked = 0;
      let cut = 0;
      for (let i = 0; i < (off?.length ?? 0); i += 4) {
        if (!on || !off) break;
        if (away(off, i, paper) === 0) {
          bare++;
          if (away(on, i, band) > 1) gaps++;
        } else if (away(off, i, ink) < 40) {
          inked++;
          if (away(on, i, ink) > 60) cut++;
        }
      }
      return { bare, gaps, inked, cut };
    },
    { sources: [selected.toString('base64'), plain.toString('base64')], colors },
  );
  await page.close();
  return result;
}

for (const { name, size, scheme, preferences } of [
  { name: 'printed lines, dark', size: [1917, 911], scheme: 'dark', preferences: {} },
  { name: 'printed lines, light', size: [1440, 900], scheme: 'light', preferences: {} },
  {
    name: 'Amiri Quran, reflowed',
    size: [1440, 900],
    scheme: 'light',
    preferences: { quranFont: 'amiri' },
  },
] as const) {
  test(`(${name}) a selection is one clean band: no gap, no mark cut off, its menu clear of it`, async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await page.setViewportSize({ width: size[0], height: size[1] });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await savePreferences(context, { translation: null, ayahDisplay: 'flow', ...preferences });
    // The owner's own example: Al-Baqara 97 to 100.
    await page.goto('/en/quran/2/#ayah-97');
    await hydrated(page);
    await expect(page.locator('[data-reader-view][data-selection]')).toBeVisible();
    const text = page.locator('.mushaf-lines:has(#ayah-2-97)');
    const words = await text.textContent();
    await drag(page, 'ayah-2-97', 'ayah-2-100');
    await expect(menu(page)).toHaveAccessibleName('Actions for Al-Baqara, Ayahs 97–100');
    await expect(text).toHaveAttribute('data-selected');
    const { wrong, selected } = await strays(page);
    expect(wrong).toEqual([]);
    expect(selected).toBeGreaterThan(40);
    expect(await overLines(page)).toBe(0);
    // Nothing is added to the text, and what is copied is Tanzil's.
    expect(await text.textContent()).toBe(words);
    const copied = await page.evaluate(() => getSelection()?.toString().replace(/\s+/g, ' '));
    for (const ayah of [98, 99]) expect(copied).toContain(tanzil(2, ayah));
    // Nor any word for screen readers, or the pages' own lines.
    expect(copied).not.toMatch(/[a-z]/i);

    // Pixel by pixel, from the middle of the second line selected to the middle of the last but one.
    const { clip, colors } = await text.evaluate((p) => {
      const range = getSelection()?.getRangeAt(0) as Range;
      const middles = new Set<number>();
      for (const word of p.querySelectorAll('[data-w]:not(.ayah-end)')) {
        const { top, bottom } = word.getBoundingClientRect();
        if (range.intersectsNode(word)) middles.add(Math.round((top + bottom) / 2));
      }
      const lines = [...middles]
        .sort((a, b) => a - b)
        .filter((y, i, all) => y - (all[i - 1] ?? 0) > 9);
      const [second, last] = [lines[1] as number, lines.at(-2) as number];
      const box = p.getBoundingClientRect();
      const pad = Number.parseFloat(getComputedStyle(p).paddingLeft);
      return {
        clip: { x: box.left + pad, y: second, width: box.width - 2 * pad, height: last - second },
        colors: {
          band: getComputedStyle(p, '::before').backgroundColor,
          paper: getComputedStyle(document.documentElement).backgroundColor,
          ink: getComputedStyle(p).color,
        },
      };
    });
    await page.addStyleTag({
      content: '[data-ayah-menu], [data-reader-notch] { visibility: hidden !important }',
    });
    const shot = () => page.screenshot({ clip });
    const band = await shot();
    // As it was: the browser's own band.
    await page.evaluate(() => {
      const view = document.querySelector<HTMLElement>('[data-reader-view]');
      delete view?.dataset.selection;
      for (const p of document.querySelectorAll<HTMLElement>('[data-selected]'))
        delete p.dataset.selected;
    });
    const native = await shot();
    await page.evaluate(() => getSelection()?.removeAllRanges());
    const plain = await shot();
    const drawn = await compare(context, band, plain, colors);
    expect(drawn.bare).toBeGreaterThan(50_000);
    expect(drawn.gaps).toBe(0);
    expect(drawn.inked).toBeGreaterThan(5000);
    expect(drawn.cut).toBe(0);
    // The check sees what was wrong with it.
    expect((await compare(context, native, plain, colors)).gaps).toBeGreaterThan(500);
    expect(problems).toEqual([]);
  });
}

for (const mode of ['lines', 'focus'] as DisplayMode[]) {
  test(`(${mode}) the band is on the words selected, and gone with the selection`, async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null, ayahDisplay: mode });
    await page.goto('/ar/quran/2/#ayah-102');
    await hydrated(page);
    await expect(page.locator('[data-reader-view][data-selection]')).toBeVisible();
    await expect(page.locator('#ayah-2-102 .quran-text')).toBeInViewport();
    await select(page, 'ayah-2-102', 'ayah-2-102');
    await expect(page.locator('#ayah-2-102 .quran-text')).toHaveAttribute('data-selected');
    await expect.poll(async () => (await strays(page)).wrong).toEqual([]);
    expect((await strays(page)).selected).toBeGreaterThan(10);
    await page.evaluate(() => getSelection()?.removeAllRanges());
    await expect(page.locator('[data-selected]')).toHaveCount(0);
  });
}

test('a selection taller than the window: the menu stands beside the text, and the band follows pages as they come', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await page.setViewportSize({ width: 1600, height: 800 });
  await savePreferences(context, {
    translation: null,
    ayahDisplay: 'flow',
    surahsPanel: false,
  });
  await page.goto('/en/quran/2/#ayah-94');
  await hydrated(page);
  await expect(page.locator('#ayah-2-112')).toBeAttached();
  await atRest(page, 'ayah-2-94');
  await select(page, 'ayah-2-94', 'ayah-2-112');
  await expect(menu(page)).toHaveAccessibleName('Actions for Al-Baqara, Ayahs 94–112');
  // On down through it: over no line selected, whether above, beside or below them.
  let upright = 0;
  for (let i = 0; i < 9; i++) {
    await page.mouse.wheel(0, 260);
    await page.waitForTimeout(120);
    if (!(await menu(page).isVisible())) break;
    if ((await menu(page).getAttribute('data-beside')) !== null) upright++;
    expect(await overLines(page), `after ${i + 1} turns of the wheel`).toBe(0);
    await expect.poll(async () => (await strays(page)).wrong).toEqual([]);
  }
  expect(upright).toBeGreaterThan(2);
  const box = await menu(page).boundingBox();
  if (box) expect(box.x + box.width).toBeLessThanOrEqual(1600);
});

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`(motion: ${reducedMotion}) the lines are filled once, and the text is at rest`, async ({
    page,
    context,
  }) => {
    // With reduced motion they were filled over and over: each style set was a (very short)
    // transition, so what was measured was the style before.
    await mockSources(context);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion });
    await savePreferences(context, { translation: null, ayahDisplay: 'flow' });
    await page.goto('/en/quran/2/#ayah-97');
    await hydrated(page);
    await atRest(page, 'ayah-2-97');
    const { changes, short } = await page.evaluate(async () => {
      let changes = 0;
      const watch = new MutationObserver((list) => {
        changes += list.length;
      });
      watch.observe(document.querySelector('[data-reader-view]') as Element, {
        subtree: true,
        attributeFilter: ['style', 'data-jalt'],
      });
      await new Promise((resolve) => setTimeout(resolve, 1000));
      watch.disconnect();
      // Page 15's lines, each from its first word to its last, against the text's measure.
      const text = document.querySelector('.mushaf-lines:has(#ayah-2-97)') as HTMLElement;
      const lines = new Map<number, { left: number; right: number }>();
      for (const word of text.querySelectorAll('[data-w]')) {
        const { left, right, top, bottom } = word.getBoundingClientRect();
        const key = [...lines.keys()].find((y) => Math.abs(y - (top + bottom) / 2) < 12);
        const line = key === undefined ? { left, right } : lines.get(key);
        if (!line) continue;
        line.left = Math.min(line.left, left);
        line.right = Math.max(line.right, right);
        lines.set(key ?? (top + bottom) / 2, line);
      }
      const { width } = text.getBoundingClientRect();
      return {
        changes,
        short: [...lines.values()].filter(({ left, right }) => width - (right - left) > 4).length,
      };
    });
    expect(changes).toBe(0);
    expect(short).toBe(0);
  });
}
