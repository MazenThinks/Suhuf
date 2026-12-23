import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import {
  bar,
  type DisplayMode,
  hydrated,
  mediaState,
  message,
  savePreferences,
  surahTitle,
} from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

/*
 * The menu for Ayahs selected in the text (the owner's twenty-first pass): highlight colours, kept
 * on this device, and "Play this Ayah" with the reciter chosen. Audio is mocked (mock-sources.ts).
 */

const quran = JSON.parse(readFileSync('content/quran-uthmani.json', 'utf8')) as {
  surahs: string[][];
};
const tanzil = (surah: number, ayah: number) => quran.surahs[surah - 1]?.[ayah - 1] ?? '';

const menu = (page: Page) => page.locator('[data-ayah-menu]');

/** Selects text with the mouse: from inside one Ayah to inside another, over the words on screen. */
async function select(page: Page, from: string, to = from) {
  await page
    .locator(`#${from}`)
    .evaluate((ayah) => ayah.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const points = await page.evaluate(
    ([a, b]) => {
      // The middles of an Ayah's first and last words, as drawn (not the words for screen readers).
      const at = (id: string, last: boolean) => {
        const ayah = document.getElementById(id);
        if (!ayah) throw new Error(`no #${id}`);
        const walker = document.createTreeWalker(ayah, NodeFilter.SHOW_TEXT, (node) =>
          node.parentElement?.closest('.sr-only, button') ||
          !/[\u0621-\u064a]/.test(node.textContent ?? '')
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_ACCEPT,
        );
        const nodes: Text[] = [];
        while (walker.nextNode()) nodes.push(walker.currentNode as Text);
        const node = (last ? nodes.at(-1) : nodes[0]) as Text;
        const range = document.createRange();
        const words = [...node.data.matchAll(/\S+/g)].filter(([w]) => /[\u0621-\u064a]/.test(w));
        const word = (last ? words.at(-1) : words[0]) as RegExpExecArray;
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const box = range.getBoundingClientRect();
        // Right to left: it begins at the word's right.
        return { x: last ? box.left + 2 : box.right - 2, y: box.top + box.height / 2 };
      };
      return [at(a as string, false), at(b as string, true)];
    },
    [from, to],
  );
  const [start, end] = points as [{ x: number; y: number }, { x: number; y: number }];
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 });
  await page.mouse.move(end.x, end.y, { steps: 4 });
  await page.mouse.up();
}

/** An Ayah's words on the page, without what is only for screen readers, its number or buttons. */
const words = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement;
    for (const extra of copy.querySelectorAll('.sr-only, button, [aria-hidden="true"]'))
      extra.remove();
    return copy.textContent?.replace(/\u06dd[\u0660-\u0669]+/g, '').trim() ?? '';
  });

for (const mode of ['lines', 'flow', 'focus'] as DisplayMode[]) {
  test(`(${mode}) an Ayah selected with the mouse is highlighted, kept, recoloured and cleared, its text unchanged`, async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null, ayahDisplay: mode });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    const mark = page.locator('#ayah-112-1 [data-mark], #ayah-112-1[data-mark]').first();
    const text = tanzil(112, 1).split(' ').slice(4).join(' ');
    await expect(mark).toHaveCount(0);
    expect(await words(page, 'ayah-112-1')).toContain(text);

    await select(page, 'ayah-112-1');
    await expect(menu(page)).toHaveAccessibleName('Actions for Al-Ikhlaas, Ayah 1');
    // Nothing to remove yet.
    await expect(menu(page).getByRole('button', { name: 'Remove the highlight' })).toHaveCount(0);
    await menu(page).getByRole('button', { name: 'Highlight in green' }).click();
    await expect(menu(page)).toHaveCount(0);
    await expect(mark).toHaveAttribute('data-mark', 'green');
    expect(await page.evaluate(() => getSelection()?.isCollapsed)).toBe(true);
    // Said to screen readers, before the Ayah; its words are Tanzil's still.
    await expect(page.locator('#ayah-112-1')).toContainText('Highlighted in green');
    expect(await words(page, 'ayah-112-1')).toContain(text);

    // Kept in this browser, and in every way of reading.
    await page.reload();
    await hydrated(page);
    await expect(mark).toHaveAttribute('data-mark', 'green');

    // Pressed, it opens its menu again: another colour, then none.
    await mark.click();
    await expect(menu(page).getByRole('button', { name: 'Highlight in green' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await menu(page).getByRole('button', { name: 'Highlight in rose' }).click();
    await expect(mark).toHaveAttribute('data-mark', 'rose');
    await mark.click();
    await menu(page).getByRole('button', { name: 'Remove the highlight' }).click();
    await expect(mark).toHaveCount(0);
    await page.reload();
    await hydrated(page);
    await expect(page.locator('#ayah-112-1')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(mark).toHaveCount(0);
    expect(problems).toEqual([]);
  });
}

test('several Ayahs selected: highlighted together, and played as a range by the reciter chosen', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await savePreferences(context, { translation: null, ayahDisplay: 'flow' });
  await page.goto('/en/quran/112/');
  await hydrated(page);
  await select(page, 'ayah-112-2', 'ayah-112-3');
  await expect(menu(page)).toHaveAccessibleName('Actions for Al-Ikhlaas, Ayahs 2–3');
  await menu(page).getByRole('button', { name: 'Highlight in blue' }).click();
  await expect(page.locator('main [data-mark="blue"]')).not.toHaveCount(0);
  for (const [ayah, on] of [
    [1, false],
    [2, true],
    [3, true],
    [4, false],
  ] as const) {
    const marks = page.locator(`#ayah-112-${ayah}[data-mark], #ayah-112-${ayah} [data-mark]`);
    await expect(marks).toHaveCount(on ? 1 : 0);
  }

  await select(page, 'ayah-112-2', 'ayah-112-3');
  await menu(page).getByRole('button', { name: 'Play these Ayahs' }).click();
  await expect(bar(page)).toContainText(surahTitle('en', 112));
  await expect(bar(page)).toContainText('Ayahs 2–3');
  await expect(bar(page)).toContainText('Mishary Alafasi');
  await expect.poll(() => mediaState(page)).toMatchObject({ state: 'playing' });
  // From Ayah 2, and no further than Ayah 3 (a second each).
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __highlights: string[] }).__highlights))
    .toEqual(['ayah-112-2', 'ayah-112-3']);
  await expect.poll(() => mediaState(page)).toMatchObject({ state: 'paused' });
});

test('"Play this Ayah" plays that Ayah alone; Escape closes the menu and clears the selection', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
  await page.goto('/ar/quran/114/');
  await hydrated(page);
  await select(page, 'ayah-114-3');
  await expect(menu(page)).toHaveAccessibleName(/سورة الناس، الآية ٣/);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  expect(await page.evaluate(() => getSelection()?.isCollapsed)).toBe(true);
  await select(page, 'ayah-114-3');
  await menu(page)
    .getByRole('button', { name: message('ar', 'AyahMenu.play') })
    .click();
  await expect(bar(page)).toContainText(surahTitle('ar', 114));
  await expect(bar(page)).toContainText('الآية ٣');
  await expect.poll(() => mediaState(page)).toMatchObject({ state: 'playing' });
  await expect(page.locator('#ayah-114-3')).toHaveAttribute('aria-current', 'true');
});

test("from the keyboard: the Ayah's Highlight button opens the menu, and Escape returns to it", async ({
  page,
  context,
}) => {
  await mockSources(context);
  await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
  await page.goto('/en/quran/112/');
  await hydrated(page);
  const button = page.locator('#ayah-112-2').getByRole('button', { name: 'Highlight' });
  await button.focus();
  await page.keyboard.press('Enter');
  const first = menu(page).getByRole('button', { name: 'Highlight in gold' });
  await expect(first).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(first).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#ayah-112-2 [data-mark="gold"]')).toHaveCount(1);
  await expect(button).toBeFocused();
});

for (const [locale, colorScheme] of [
  ['en', 'light'],
  ['ar', 'dark'],
] as const) {
  test(`the menu and highlighted Ayahs in every colour (${locale}, ${colorScheme}): no axe violations`, async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await page.emulateMedia({ colorScheme });
    await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
    await page.goto(`/${locale}/quran/112/`);
    await hydrated(page);
    for (const [i, color] of ['gold', 'green', 'blue', 'rose'].entries()) {
      await select(page, `ayah-112-${i + 1}`);
      await menu(page).locator(`button:has([data-swatch="${color}"])`).click();
      await expect(page.locator(`#ayah-112-${i + 1} [data-mark="${color}"]`)).toHaveCount(1);
    }
    await select(page, 'ayah-112-2', 'ayah-112-3');
    await expect(menu(page)).toBeVisible();
    // Inside the window, and off what is selected.
    const [box, ayah] = [
      await menu(page).boundingBox(),
      await page.locator('#ayah-112-2 [data-mark]').boundingBox(),
    ];
    if (!box || !ayah) throw new Error('not on screen');
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1280);
    expect(box.y + box.height <= ayah.y || box.y >= ayah.y + ayah.height).toBe(true);
    await expectNoAxeViolations(page);
  });
}
