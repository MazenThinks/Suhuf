import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import {
  bar,
  chooseMode,
  type DisplayMode,
  digits,
  hydrated,
  mediaState,
  message,
  modeRadio,
  moreControls,
  openSettings,
  playerTitle,
  playSurah,
  savePreferences,
  settingsButton,
  toolbar,
} from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

/**
 * Getting around while reading (design system §4, Navigation; §5, Quran workspace and player bar):
 * the header is pinned to the top of the window and steps aside while the reader scrolls down
 * (eleventh pass); the reader's toolbar and the Surahs column stick below it; the column sits against the window's edge; its button says what it opens (the reciter
 * is chosen in the player bar, ninth pass); at rest the toolbar holds only the
 * reading settings and the mode's own switches (sixteenth pass), the settings never moving; the volume is in the player bar, which recedes into a quiet strip while a
 * recitation plays; in One Ayah the arrow keys step; a Surah's heading is quiet (no Listen strip).
 */

const header = (page: Page) => page.locator('body > header');
const box = async (locator: ReturnType<Page['locator']>) => {
  const b = await locator.boundingBox();
  if (!b) throw new Error('not on screen');
  return b;
};
const savedPlayer = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('suhuf.player') ?? '{}'));

test.describe('wide screens', () => {
  test.use({ viewport: { width: 1920, height: 1000 } });

  test('the header steps aside as the Mushaf scrolls down and comes back up; the toolbar and the column stick at the top, at the edge', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/2/');
    await hydrated(page);

    // The Mushaf opens clean: the Surahs beside it, nothing at its other side.
    await expect(page.getByRole('complementary')).toHaveCount(1);
    const html = page.locator('html');
    await expect(html).not.toHaveAttribute('data-header-hidden');

    // Down: the header slides away (the owner's eleventh pass), and the toolbar's notch and the
    // column move up to the top of the window (the notch floating half a rem below it).
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 1500);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(5000);
    await expect(html).toHaveAttribute('data-header-hidden', '');
    await expect(header(page)).toHaveCSS('opacity', '0');
    await expect.poll(async () => (await box(toolbar(page))).y).toBe(8);
    const start = await box(page.locator('#surahs-panel'));
    expect(start.x).toBe(0);
    expect(Math.abs(start.y)).toBeLessThan(1);
    expect(Math.round(start.width)).toBe(320);
    expect(Math.round(start.height)).toBe(1000);

    // Up, a little: the header comes back, at the top, and the toolbar and the column sit below it.
    await page.mouse.wheel(0, -120);
    await expect(html).not.toHaveAttribute('data-header-hidden');
    await expect(header(page)).toHaveCSS('opacity', '1');
    const top = await box(header(page));
    expect(top.y).toBe(0);
    await expect(
      header(page).getByRole('navigation', { name: message('en', 'Header.nav') }),
    ).toBeInViewport();
    const below = top.y + top.height;
    await expect.poll(async () => Math.round((await box(toolbar(page))).y)).toBe(below + 8);
    await expect
      .poll(async () => Math.round((await box(page.locator('#surahs-panel'))).y))
      .toBe(below);

    // Hidden again, Tab into the header brings it back (keyboard users never lose it).
    await page.mouse.wheel(0, 1500);
    await expect(html).toHaveAttribute('data-header-hidden', '');
    await header(page).getByRole('link', { name: 'Quran' }).focus();
    await expect(html).not.toHaveAttribute('data-header-hidden');
    expect(problems).toEqual([]);
  });

  test("in Arabic the Surahs are at the right edge, their handle on the panel's outer edge", async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/ar/quran/18/');
    await hydrated(page);
    const start = await box(page.locator('#surahs-panel'));
    expect(Math.abs(start.x + start.width - 1920)).toBeLessThan(1);
    // Its handle on its outer edge (the left one in Arabic), named (the owner's thirteenth pass:
    // from 900px the Surahs float along the window's edge, with no button in the toolbar). No
    // Reciters, no Play: playback is the floating bar's alone (the owner's eleventh pass).
    const handle = page.getByRole('button', { name: 'السور', exact: true });
    await expect(handle).toHaveCount(1);
    await expect(handle).toHaveAttribute('aria-expanded', 'true');
    const tab = await box(handle);
    expect(Math.abs(tab.x + tab.width - start.x)).toBeLessThan(1);
    await expect(toolbar(page, 'ar').getByRole('button', { name: 'السور' })).toHaveCount(0);
    await expect(toolbar(page, 'ar').getByRole('button', { name: 'القرّاء' })).toHaveCount(0);
    await expect(
      toolbar(page, 'ar').getByRole('button', {
        name: new RegExp(`^${message('ar', 'Range.playSpan', { startSurah: '{' }).split('{')[0]}`),
      }),
    ).toHaveCount(0);
  });

  test('a Surah begins quietly: its name and details, its bookmark, no Listen strip', async ({
    page,
    context,
  }) => {
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/67/');
    await hydrated(page);
    const title = page.locator('#surah-67');
    await expect(title.getByRole('heading', { name: 'Surah Al-Mulk' })).toBeVisible();
    await expect(title.getByRole('button', { name: 'Bookmark this Surah' })).toBeVisible();
    await expect(title.getByRole('button')).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Listen/ })).toHaveCount(0);
  });

  test('the mini-player: who recites, what, where and how loud, used in place; it recedes while playing', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    // Nothing to play yet: no volume anywhere. The bar waits, folded and quiet, and already says
    // who will recite, under the Surah's name.
    await expect(page.getByRole('group', { name: 'Volume' })).toHaveCount(0);
    await expect(bar(page)).toHaveAttribute('data-player-quiet', '');
    await expect(playerTitle(page).getByText('Mishary Alafasi')).toBeVisible();

    await playSurah(page, 112);
    await expect(bar(page)).toContainText('Surah Al-Ikhlaas');
    await expect(header(page).getByRole('group', { name: 'Volume' })).toHaveCount(0);
    // Folded, the bar is the mini-player (the owner's twenty-first pass): the reciter's small photo
    // (or monogram), their name, the Surah, the range, the position and the volume.
    await expect(playerTitle(page)).toHaveAttribute('aria-expanded', 'false');
    const face = bar(page).locator('[data-player-main] img');
    await expect(face).toBeVisible();
    await expect(playerTitle(page).getByText('Mishary Alafasi')).toBeVisible();
    await expect(playerTitle(page).getByText('Ayahs 1–4')).toBeVisible();
    const position = bar(page).getByRole('slider', { name: 'Position' });
    await expect(position).toHaveCount(1);
    const volume = bar(page).getByRole('group', { name: 'Volume' });
    await expect(volume).toBeVisible();
    const slider = volume.getByRole('slider', { name: 'Volume' });
    // Both sliders are used in place: the pointer resting on one opens nothing.
    for (const one of [position, slider]) {
      const at = await box(one);
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
      await page.waitForTimeout(400);
      await expect(playerTitle(page)).toHaveAttribute('aria-expanded', 'false');
      await page.mouse.move(400, 300);
    }
    const whole = await box(position);
    await page.mouse.click(whole.x + whole.width * 0.6, whole.y + whole.height / 2);
    await expect.poll(async () => Number(await position.inputValue())).toBeGreaterThan(15);
    await expect(playerTitle(page)).toHaveAttribute('aria-expanded', 'false');
    await position.fill('1');
    // Opened, one position slider still: its own. The mini-player stays where it was.
    const mini = bar(page).locator('[data-player-main]');
    const place = await box(mini);
    await playerTitle(page).hover();
    await expect(playerTitle(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(position).toHaveCount(1);
    const now = await box(mini);
    expect(now).toMatchObject({ x: place.x, width: place.width, height: place.height });
    expect(now.y).toBeCloseTo(place.y, 1);
    await slider.fill('30');
    await expect.poll(() => savedPlayer(page)).toMatchObject({ volume: 0.3, muted: false });
    await volume.getByRole('button', { name: 'Mute' }).click();
    await expect(volume.getByRole('button', { name: 'Unmute' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(slider).toHaveValue('0');
    await expect.poll(() => savedPlayer(page)).toMatchObject({ volume: 0.3, muted: true });
    await volume.getByRole('button', { name: 'Unmute' }).click();
    await expect(slider).toHaveValue('30');
    await expectNoAxeViolations(page);

    // Quiet: a few seconds into the recitation, with the pointer and focus elsewhere, the bar
    // recedes. From 900px it stands along the end edge (the owner's thirteenth pass): without its
    // shadow, its size and place kept, everything in it still there.
    await page.mouse.move(960, 300);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    // (The pointer was on the bar, which it expanded: it folds a moment after the pointer leaves.)
    await expect(playerTitle(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(bar(page)).toHaveAttribute('data-player-edge', '');
    await expect(moreControls(page)).toBeHidden();
    const rail = await box(bar(page));
    // Whether its shadow is gone (every layer transparent).
    const shadowless = () =>
      bar(page).evaluate((element) =>
        getComputedStyle(element)
          .boxShadow.split(/,(?![^(]*\))/)
          .every((layer) => layer === 'none' || /rgba\([^)]*,\s*0\)/.test(layer)),
      );
    await expect(bar(page)).toHaveAttribute('data-player-quiet', '', { timeout: 6000 });
    await expect.poll(shadowless).toBe(true);
    await expect(playerTitle(page)).toHaveAccessibleName(
      /Surah Al-Ikhlaas.*Mishary Alafasi.*Ayahs 1–4/,
    );
    await expect(bar(page).getByRole('button', { name: 'Next Surah' })).toBeVisible();
    await expect(position).toBeVisible();
    await expect(volume).toBeVisible();
    expect(await box(bar(page))).toEqual(rail);
    // Clear of the text.
    expect(rail.x).toBeGreaterThanOrEqual(
      await page.locator('[data-reader-view]').evaluate((el) => el.getBoundingClientRect().right),
    );
    // A pointer brings it back, and so does focus.
    await bar(page).hover();
    await expect.poll(shadowless).toBe(false);
    await page.mouse.move(960, 300);
    await expect.poll(shadowless).toBe(true);
    await bar(page).getByRole('button', { name: 'Pause' }).focus();
    await expect.poll(shadowless).toBe(false);

    // Where the margin is narrow, the same in a stack no wider than the margin.
    await page.setViewportSize({ width: 1000, height: 720 });
    await page.mouse.move(500, 200);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(playerTitle(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(face).toBeVisible();
    await expect(position).toBeVisible();
    await expect(slider).toBeVisible();
    await expect(moreControls(page)).toBeHidden();
    const stack = await box(bar(page));
    expect(stack.width).toBeLessThanOrEqual(76);
    expect(stack.x).toBeGreaterThanOrEqual(
      await page.locator('[data-reader-view]').evaluate((el) => el.getBoundingClientRect().right),
    );
    expect(stack.y).toBeGreaterThanOrEqual(0);
    expect(stack.y + stack.height).toBeLessThanOrEqual(720);

    // Below 900px, the pill: the same in one row, whose size stays as it recedes; who recites is
    // under the Surah's name (the owner's eleventh pass), the position under both.
    await page.setViewportSize({ width: 800, height: 900 });
    await expect(bar(page)).not.toHaveAttribute('data-player-edge', '');
    await page.mouse.move(400, 200);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(playerTitle(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(moreControls(page)).toBeHidden();
    const pill = await box(bar(page));
    await expect(bar(page)).toHaveAttribute('data-player-quiet', '', { timeout: 6000 });
    await expect(face).toBeVisible();
    await expect(slider).toBeVisible();
    await expect(bar(page).getByRole('button', { name: 'Next Surah' })).toBeVisible();
    const reciterLine = playerTitle(page).getByText('Mishary Alafasi');
    await expect(reciterLine).toBeVisible();
    const [nameBox, reciterBox] = [
      await box(playerTitle(page).getByText('Surah Al-Ikhlaas')),
      await box(reciterLine),
    ];
    expect(reciterBox.y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height - 1);
    expect((await box(position)).y).toBeGreaterThanOrEqual(reciterBox.y + reciterBox.height - 4);
    expect(await box(bar(page))).toEqual(pill);
    // Paused, it is the full bar again.
    await bar(page).getByRole('button', { name: 'Pause' }).click();
    await expect(bar(page)).not.toHaveAttribute('data-player-quiet', '');
    expect(problems).toEqual([]);
  });

  test("at rest the toolbar is a notch: the reading settings and the mode's own switches, centred", async ({
    page,
    context,
  }) => {
    await savePreferences(context, { translation: null });
    const own: Record<DisplayMode, string[]> = {
      flow: ['Page by page', 'Two facing pages'],
      lines: ['Show the translation', 'Focus on the current Ayah'],
      focus: ['Show the translation'],
    };
    for (const width of [1920, 1440, 1280, 1200, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/en/quran/67/');
      await hydrated(page);
      const heights = new Set<number>();
      for (const mode of ['lines', 'focus', 'flow'] as const) {
        await chooseMode(page, mode);
        // The display switch is in the settings, closed again by the click: none on the notch.
        await expect(toolbar(page).getByRole('radio')).toHaveCount(0);
        const names = await toolbar(page)
          .getByRole('button')
          .evaluateAll((buttons) =>
            buttons
              .filter((b) => b.checkVisibility())
              .map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim()),
          );
        // Two pages side by side need the width.
        const switches = own[mode].filter((name) => width >= 1280 || name !== 'Two facing pages');
        expect(names, `${mode} at ${width}px`).toEqual([
          ...(width < 900 ? ['Surahs'] : []),
          'Reading settings',
          ...switches,
        ]);
        // A notch, not a bar (the owner's seventeenth pass): a round-ended pill as wide as its
        // icons, centred on the text's column, the same height in every mode; icons only.
        const { notch, column, radius, text } = await settingsButton(page).evaluate((button) => {
          const pill = button.closest('[data-reader-notch]') as HTMLElement;
          const section = pill.closest('section') as HTMLElement;
          return {
            notch: pill.getBoundingClientRect().toJSON() as DOMRect,
            column: section.getBoundingClientRect().toJSON() as DOMRect,
            radius: Number.parseFloat(getComputedStyle(pill).borderTopLeftRadius),
            text: [...pill.querySelectorAll('button')]
              .filter((b) => b.checkVisibility())
              .map((b) => b.getBoundingClientRect().width),
          };
        });
        expect(notch.width, `${mode} at ${width}px`).toBeLessThan(4 * 40 + 12);
        expect(radius).toBeGreaterThanOrEqual(notch.height / 2);
        expect(
          Math.abs(notch.x + notch.width / 2 - (column.x + column.width / 2)),
        ).toBeLessThanOrEqual(1);
        for (const w of text) expect(w).toBeLessThanOrEqual(36);
        heights.add(Math.round(notch.height));
      }
      expect([...heights], `at ${width}px`).toHaveLength(1);
    }
  });

  test('the reading settings float over the text: nothing moves; a click outside, Escape or Tab closes them', async ({
    page,
    context,
  }) => {
    await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
    await page.goto('/en/quran/67/');
    await hydrated(page);
    // Once the page has settled (the saved mode on screen, its fonts): the same box twice running.
    await expect(page.locator('[data-reader-view="lines"]')).toHaveCount(1);
    const ayah = page.locator('#ayah-67-2');
    let before = await box(ayah);
    await expect
      .poll(
        async () => {
          const now = await box(ayah);
          const same = JSON.stringify(now) === JSON.stringify(before);
          before = now;
          return same;
        },
        { intervals: [300] },
      )
      .toBe(true);
    const panel = await openSettings(page);
    const button = settingsButton(page);
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    // Over the text, under the notch, a rounded card inside the window: the text stays put.
    const card = await box(panel);
    expect(await box(ayah)).toEqual(before);
    const notch = await box(page.locator('[data-reader-notch]'));
    expect(card.y).toBeGreaterThan(notch.y + notch.height);
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(1920);
    expect(
      Number.parseFloat(await panel.evaluate((e) => getComputedStyle(e).borderTopLeftRadius)),
    ).toBeGreaterThanOrEqual(16);
    // A click on the text outside them closes them.
    await page.mouse.click(card.x + card.width + 40, card.y + card.height + 40);
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(panel).toBeHidden();
    // Escape closes them, focus back on the button.
    await openSettings(page);
    await page.keyboard.press('Escape');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toBeFocused();
    // Tab out of them (past their last field) closes them too.
    await openSettings(page);
    const goTo = panel.getByRole('button', { name: 'Go', exact: true });
    await goTo.focus();
    await page.keyboard.press('Tab');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    // Clicking inside them keeps them open.
    await openSettings(page);
    await panel.getByText('Quran typeface').click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
  });
});

test.describe('One Ayah', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  // The regression of the seventeenth pass: with the full-width bar gone, a scroll slid the whole
  // view up from under the notch. Measured on every frame, not only before and after.
  for (const [locale, viewport, recite] of [
    ['en', { width: 1440, height: 900 }, true],
    ['ar', { width: 1280, height: 720 }, false],
    ['en', { width: 390, height: 844 }, false],
    ['ar', { width: 390, height: 844 }, true],
  ] as const) {
    test(`(${locale}, ${viewport.width}px${recite ? ', reciting' : ''}) nothing around the Ayah moves: by step, key, scroll or recitation`, async ({
      page,
      context,
    }) => {
      await mockSources(context);
      await page.setViewportSize(viewport);
      await savePreferences(context, { translation: null, ayahDisplay: 'focus' });
      await page.goto(`/${locale}/quran/67/`);
      await hydrated(page);
      const next = page.getByRole('button', { name: message(locale, 'Quran.focus.next') });
      const line = page.locator('[data-focus-view] > p').first();
      const position = (n: number) =>
        message(locale, 'Quran.focus.position', {
          number: digits(n, locale),
          total: digits(30, locale),
        });
      await expect(line).toContainText(position(1));
      await expect(page.locator('html')).toHaveAttribute('data-focus-locked', '');
      if (recite) await playSurah(page, 67, locale);

      // Every place the frame's parts are drawn at, over the whole test, and every layout shift
      // the browser itself counts, but for the player's own (its pill is still opening and closing
      // after Play). The Ayah's area drifts as it turns (a transform, tested below): its box in the
      // layout is what must not change.
      await page.evaluate(() => {
        const shifts: string[] = [];
        (window as unknown as { __shifts: string[] }).__shifts = shifts;
        type Source = { node: Node | null; currentRect: DOMRectReadOnly };
        type Shift = PerformanceEntry & { sources: Source[] };
        // The player's loading spinner may be gone by now: a removed element is known by its place.
        const inPlayer = (at: DOMRectReadOnly) => {
          const box = document.querySelector('[data-player-docked]')?.getBoundingClientRect();
          return box !== undefined && at.top >= box.top && at.bottom <= box.bottom;
        };
        new PerformanceObserver((list) => {
          for (const { sources } of list.getEntries() as Shift[])
            for (const { node, currentRect } of sources) {
              const element = node instanceof Element ? node : node?.parentElement;
              if (element ? element.closest('[data-player-docked]') : inPlayer(currentRect))
                continue;
              const at = JSON.stringify(currentRect);
              shifts.push(`${element?.outerHTML.slice(0, 120) ?? 'a removed element'} at ${at}`);
            }
        }).observe({ type: 'layout-shift' });
        const seen = new Set<string>();
        (window as unknown as { __places: Set<string> }).__places = seen;
        const parts = [
          'body > header',
          'main section',
          '[data-focus-view]',
          '[data-focus-view] > p',
          '[data-focus-view] [aria-keyshortcuts]',
        ];
        const look = () => {
          const area = document.querySelector<HTMLElement>('[data-swap-area]');
          seen.add(
            parts
              .map((part) => {
                const b = document.querySelector(part)?.getBoundingClientRect();
                return b ? `${part} ${b.y.toFixed(1)}+${b.height.toFixed(1)}` : `no ${part}`;
              })
              .concat(`area ${area?.offsetTop}+${area?.offsetHeight}`)
              .join(' | '),
          );
          requestAnimationFrame(look);
        };
        look();
      });
      const places = () =>
        page.evaluate(() => [...(window as unknown as { __places: Set<string> }).__places]);
      const scrolled = () => page.evaluate(() => Math.round(window.scrollY));

      const forward = locale === 'ar' ? 'ArrowLeft' : 'ArrowRight';
      if (recite) {
        // The recitation moves on by itself.
        await expect(line).not.toContainText(position(1), { timeout: 15_000 });
      } else {
        await next.click();
        await expect(line).toContainText(position(2));
        await page.keyboard.press(forward);
        await expect(line).toContainText(position(3));
      }
      // Scrolled, by the wheel beside the Ayah and by the keyboard, the page brings the footer up
      // over the frame, which stays where it is; the page ends with the footer.
      await page.mouse.move(viewport.width / 2, 8);
      await page.mouse.wheel(0, 90);
      await expect.poll(scrolled).toBe(90);
      await page.mouse.wheel(0, 2000);
      const end = await page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight,
      );
      await expect.poll(scrolled).toBe(end);
      const onTop = await page.evaluate(() => {
        const footer = document.querySelector('body > footer') as HTMLElement;
        const about = footer.querySelector('a') as HTMLElement;
        const at = (e: HTMLElement) => {
          const b = e.getBoundingClientRect();
          return e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
        };
        const sheet = (
          document.querySelector('[data-reader-end]') as HTMLElement
        ).getBoundingClientRect();
        // In the paper over the footer, nothing of the frame shows through.
        const top = footer.getBoundingClientRect().top;
        const paper = document.elementFromPoint(sheet.x + 60, (sheet.top + top) / 2);
        return {
          about: about.getAttribute('href'),
          onAbout: at(about),
          footer: at(footer),
          paper: paper?.closest('[data-focus-view]') === null && top - sheet.top >= 24,
        };
      });
      expect(onTop).toEqual({
        about: `/${locale}/about/`,
        onAbout: true,
        footer: true,
        paper: true,
      });
      // A step takes it away again: the frame is whole for the next Ayah.
      await page.keyboard.press(forward);
      await expect.poll(scrolled).toBe(0);
      expect(await places()).toHaveLength(1);
      expect(
        await page.evaluate(() => (window as unknown as { __shifts: string[] }).__shifts),
      ).toEqual([]);
    });
  }

  test('the turn to another Ayah is a short crossfade with a gentle drift, in the Ayah alone; none with reduced motion', async ({
    page,
    context,
  }) => {
    await savePreferences(context, { translation: null, ayahDisplay: 'focus' });
    await page.goto('/en/quran/67/');
    await hydrated(page);
    const next = page.getByRole('button', { name: message('en', 'Quran.focus.next') });
    const previous = page.getByRole('button', { name: message('en', 'Quran.focus.previous') });
    const line = page.locator('[data-focus-view] > p').first();
    await expect(line).toContainText('Ayah 1 of 30');
    const chrome = async () =>
      (await Promise.all([next, previous, line, toolbar(page)].map(box)))
        .map((b) => `${Math.round(b.x)},${Math.round(b.y)}`)
        .join(' ');
    const still = await chrome();
    // Mid-turn: the Ayah that leaves is a picture laid over the area (hidden from assistive
    // technology, inert, no ids), fading as it drifts the way the reading goes; the next rises in
    // from the other side. Around them nothing moves.
    const turnBy = (name: string) =>
      page.evaluate(async (name) => {
        const button = [...document.querySelectorAll('button')].find(
          (b) => b.textContent?.trim() === name,
        ) as HTMLButtonElement;
        button.click();
        await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 40)));
        const ghost = document.querySelector<HTMLElement>('[data-swap-ghost]');
        const area = document.querySelector<HTMLElement>('[data-swap-area]');
        return {
          ghost: Boolean(ghost),
          hidden:
            ghost?.closest('[aria-hidden="true"]') !== null && ghost?.closest('[inert]') !== null,
          ids: ghost ? ghost.querySelectorAll('[id]').length + (ghost.id ? 1 : 0) : -1,
          ghostMoving: ghost ? ghost.getAnimations().length : 0,
          areaMoving: area ? area.getAnimations().length : 0,
          // From where to where each goes.
          drift: [ghost, area].map((e) =>
            (e?.getAnimations()[0]?.effect as KeyframeEffect | undefined)
              ?.getKeyframes()
              .map((frame) => frame.transform),
          ),
          current: area?.querySelector('[id^="ayah-"]')?.id,
        };
      }, name);
    expect(await turnBy('Next Ayah')).toEqual({
      ghost: true,
      hidden: true,
      ids: 0,
      ghostMoving: 1,
      areaMoving: 1,
      drift: [
        ['none', 'translateY(-6px)'],
        ['translateY(10px)', 'none'],
      ],
      current: 'ayah-67-2',
    });
    expect(await chrome()).toBe(still);
    // Gone once its fade ends: one Ayah on the page again, read by screen readers once.
    await expect(page.locator('[data-swap-ghost]')).toHaveCount(0);
    await expect(line).toContainText('Ayah 2 of 30');
    expect(await chrome()).toBe(still);

    // Back, the other way.
    expect(await turnBy('Previous Ayah')).toMatchObject({
      drift: [
        ['none', 'translateY(6px)'],
        ['translateY(-10px)', 'none'],
      ],
      current: 'ayah-67-1',
    });
    expect(await chrome()).toBe(still);
    await expect(page.locator('[data-swap-ghost]')).toHaveCount(0);
    await next.click();
    await expect(line).toContainText('Ayah 2 of 30');
    await expect(page.locator('[data-swap-ghost]')).toHaveCount(0);

    // With reduced motion the Ayah is simply replaced.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await page.evaluate(async () => {
      const button = [...document.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Previous Ayah',
      ) as HTMLButtonElement;
      button.click();
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 40)));
      const area = document.querySelector<HTMLElement>('[data-swap-area]');
      return {
        ghosts: document.querySelectorAll('[data-swap-ghost]').length,
        moving: area ? area.getAnimations().length : -1,
      };
    });
    expect(reduced).toEqual({ ghosts: 0, moving: 0 });
    await expect(line).toContainText('Ayah 1 of 30');
  });

  for (const locale of ['en', 'ar'] as const) {
    test(`(${locale}) the arrow keys step like the buttons, never while a field or a switch has focus`, async ({
      page,
      context,
    }) => {
      await savePreferences(context, { translation: null, ayahDisplay: 'focus' });
      await page.goto(`/${locale}/quran/67/`);
      await hydrated(page);
      const position = (n: number) =>
        message(locale, 'Quran.focus.position', {
          number: locale === 'ar' ? n.toLocaleString('ar-EG') : String(n),
          total: locale === 'ar' ? '٣٠' : '30',
        });
      await expect(page.locator('main').getByText(position(1))).toBeVisible();
      // The next Ayah is Right in English and Left in Arabic, as the buttons' arrows point.
      const [forward, back] =
        locale === 'ar' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
      const next = page.getByRole('button', { name: message(locale, 'Quran.focus.next') });
      await expect(next).toHaveAttribute('aria-keyshortcuts', forward);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press(forward);
      await expect(page.locator('main').getByText(position(2))).toBeVisible();
      await expect(page).toHaveURL(/#ayah-67-2$/);
      await page.keyboard.press(forward);
      await page.keyboard.press(back);
      await expect(page.locator('main').getByText(position(2))).toBeVisible();

      // In the search field the arrows move the caret; with a modifier, they are left alone.
      const search = page.locator('#surahs-panel').getByRole('searchbox');
      await search.fill('Mulk');
      await search.press(forward);
      await search.press(back);
      await expect(page.locator('main').getByText(position(2))).toBeVisible();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press(`Shift+${forward}`);
      await expect(page.locator('main').getByText(position(2))).toBeVisible();
      await page.keyboard.press(forward);
      await expect(page.locator('main').getByText(position(3))).toBeVisible();

      // A mode clicked in the reading settings closes them: the next arrow steps, the mode stays.
      await chooseMode(page, 'lines', locale);
      await expect(page.locator('[data-reader-view="lines"]')).toHaveCount(1);
      await chooseMode(page, 'focus', locale);
      await expect(page.locator('[data-reader-view="focus"]')).toHaveCount(1);
      const before = page.url();
      await page.keyboard.press(forward);
      await expect(page).not.toHaveURL(before);
      await expect(page.locator('[data-reader-view="focus"]')).toHaveCount(1);
      // Chosen from the keyboard, the settings stay open, focus stays on the switch, and its
      // arrows are its own.
      await openSettings(page, locale);
      await expect(modeRadio(page, 'focus', locale)).toBeChecked();
      await modeRadio(page, 'focus', locale).focus();
      await page.keyboard.press('ArrowUp');
      await expect(modeRadio(page, 'flow', locale)).toBeChecked();
      await expect(modeRadio(page, 'flow', locale)).toBeFocused();
      await expect(settingsButton(page, locale)).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('[data-reader-view="flow"]')).toHaveCount(1);
    });
  }

  test('while a timed recitation plays, the arrows move it to that Ayah, and it plays on from there', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null, ayahDisplay: 'focus' });
    await page.goto('/en/quran/67/');
    await hydrated(page);
    const position = (n: number) => `Ayah ${n} of 30`;
    // The bar is the one place to play (the owner's eleventh pass): its range is the Surah.
    await playSurah(page, 67);
    await expect.poll(async () => (await mediaState(page)).state).toBe('playing');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('main').getByText(position(2))).toBeVisible();
    // The Ayah alone on screen is the one recited, and says so to assistive technology.
    await expect(page.locator('#ayah-67-2')).toHaveAttribute('aria-current', 'true');
    // Two quick presses land two Ayahs on, never stepping from a stale one.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('main').getByText(position(4))).toBeVisible();
    await expect(page).toHaveURL(/#ayah-67-4$/);
    expect((await mediaState(page)).state).toBe('playing');
    // The recitation went there: it goes on to Ayah 5 (mocked: one second an Ayah), and the view with it.
    await expect(page.locator('main').getByText(position(5))).toBeVisible({ timeout: 4000 });
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('main').getByText(position(4))).toBeVisible();
    await expect(page.getByRole('button', { name: 'Return to the current Ayah' })).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('a recording that can’t go straight to an Ayah pauses, and the view steps on by itself', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    // VBR (content/reciters.json): followed only from the file's start.
    await savePreferences(context, {
      translation: null,
      ayahDisplay: 'focus',
      recitation: 'abdullah-juhani/r1',
    });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    const position = (n: number) => `Ayah ${n} of 4`;
    await playSurah(page, 112);
    await expect.poll(async () => (await mediaState(page)).state).toBe('playing');
    // Into Ayah 1 (mocked at one second), so there is a place to come back to.
    await page.waitForTimeout(1300);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('main').getByText(position(2))).toBeVisible();
    await expect.poll(async () => (await mediaState(page)).state).toBe('paused');
    await expect(
      page.getByRole('status').filter({ hasText: message('en', 'Reader.stepPaused') }),
    ).toBeVisible();
    // Nothing pulls the view back: it goes on with the arrows.
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('main').getByText(position(3))).toBeVisible();
    // Stepped away from the recitation: what is shown is not what is being recited.
    await expect(page.locator('main [aria-current="true"]')).toHaveCount(0);
    await page.waitForTimeout(1000);
    await expect(page.locator('main').getByText(position(3))).toBeVisible();
    // The way back to the recitation, where it paused; the bar's Play resumes it there.
    await page.getByRole('button', { name: 'Return to the current Ayah' }).click();
    await expect(page.locator('main').getByText(position(1))).toBeVisible();
    await bar(page)
      .locator('[data-player-main]')
      .getByRole('button', { name: 'Play', exact: true })
      .click();
    await expect.poll(async () => (await mediaState(page)).state).toBe('playing');
    await expect(page.locator('main').getByText(position(1))).toBeVisible();
    expect(problems).toEqual([]);
  });
});

test.describe("reading focus (the owner's thirteenth pass)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('One Ayah fills the window: a long Ayah fits whole, set a little smaller, nothing around it moves', async ({
    page,
    context,
  }) => {
    await savePreferences(context, { translation: null, ayahDisplay: 'focus' });
    await page.goto('/en/quran/2/#ayah-2-281');
    await hydrated(page);
    const position = (n: number) =>
      page
        .locator('main')
        .getByText(message('en', 'Quran.focus.position', { number: String(n), total: '286' }));
    await expect(position(281)).toBeVisible();
    const view = page.locator('[data-focus-view]');
    const next = page.getByRole('button', { name: message('en', 'Quran.focus.next') });
    const previous = page.getByRole('button', { name: message('en', 'Quran.focus.previous') });
    const region = page.getByRole('group', { name: message('en', 'Quran.focus.textRegion') });
    const size = () =>
      region
        .locator('[id^="ayah-"] p.quran-text')
        .evaluate((p) => Number.parseFloat(getComputedStyle(p).fontSize));
    const whole = () => region.evaluate((e) => e.scrollHeight <= e.clientHeight + 1);
    // Down to the window's bottom: from 900px no bar below it (the player is a rail at the edge).
    const frame = await box(view);
    expect(Math.round(frame.y + frame.height)).toBe(900);
    const places = async () =>
      (await Promise.all([next, previous, toolbar(page), bar(page)].map(box)))
        .map((b) => `${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.height)}`)
        .join(' ');
    const before = await places();
    // A short Ayah fits at One Ayah's size: its area is no scroll stop.
    await expect(region).not.toHaveAttribute('tabindex');
    expect(await size()).toBe(40);
    // The Ayah has more room than the column around it (the sixteenth pass).
    expect((await box(region)).width).toBeGreaterThan(frame.width);
    await next.click();
    await expect(position(282)).toBeVisible();
    expect(await places()).toBe(before);
    expect(await box(view)).toEqual(frame);
    // The longest is whole on screen, set smaller just enough (never under 20px): no scrollbar,
    // no scroll stop, nothing faded.
    await expect.poll(whole).toBe(true);
    await expect(region).not.toHaveAttribute('tabindex');
    const fitted = await size();
    expect(fitted).toBeLessThan(40);
    expect(fitted).toBeGreaterThanOrEqual(20);
    await expect(region).not.toHaveAttribute('data-more-below');
    expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
    await next.click();
    await expect(position(283)).toBeVisible();
    expect(await places()).toBe(before);
    await previous.click();
    await expect(position(282)).toBeVisible();

    // Where even 20px can't hold it (a short window), it scrolls in its area with no scrollbar
    // drawn: the keyboard reaches it, and it fades out at the end with more beyond.
    await page.setViewportSize({ width: 1440, height: 640 });
    await expect.poll(whole).toBe(false);
    await expect(region).toHaveAttribute('tabindex', '0');
    await expect(region).toHaveAttribute('data-more-below', '');
    await expect(region).not.toHaveAttribute('data-more-above');
    expect(await region.evaluate((e) => getComputedStyle(e).scrollbarWidth)).toBe('none');
    expect(await region.evaluate((e) => (e as HTMLElement).offsetWidth - e.clientWidth)).toBe(0);
    await expect
      .poll(() => region.evaluate((e) => getComputedStyle(e, '::after').opacity))
      .toBe('1');
    await region.evaluate((e) => e.scrollTo({ top: e.scrollHeight, behavior: 'instant' }));
    await expect(region).not.toHaveAttribute('data-more-below');
    await expect(region).toHaveAttribute('data-more-above', '');
  });

  for (const [locale, colorScheme] of [
    ['en', 'light'],
    ['ar', 'dark'],
  ] as const) {
    test(`(${locale}, ${colorScheme}) Ayah per line marks the recited Ayah with a soft card and a gilt line at its right`, async ({
      page,
      context,
    }) => {
      const problems = watchConsole(page);
      await mockSources(context);
      await page.emulateMedia({ colorScheme });
      await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
      await page.goto(`/${locale}/quran/112/`);
      await hydrated(page);
      await playSurah(page, 112, locale);
      const recited = page.locator('main li[aria-current="true"]');
      await expect(recited).toHaveCount(1, { timeout: 10_000 });
      const look = () =>
        recited.evaluate((element) => {
          const style = getComputedStyle(element);
          const line = getComputedStyle(element, '::after');
          const root = getComputedStyle(document.documentElement);
          const box = element.getBoundingClientRect();
          const probe = document.createElement('i');
          document.body.append(probe);
          const rgb = (color: string) => {
            probe.style.color = color;
            return getComputedStyle(probe).color;
          };
          const [soft, gilt] = [
            rgb(root.getPropertyValue('--accent-soft')),
            rgb(root.getPropertyValue('--gilt')),
          ];
          probe.remove();
          return {
            card: style.backgroundColor === soft,
            rounded: Number.parseFloat(style.borderTopLeftRadius) >= 8,
            // No line along the interface's start side any more.
            edge: style.borderInlineStartWidth,
            line: line.backgroundColor === gilt && line.opacity === '1',
            // Inside the card's right edge, where the Arabic begins, in both languages.
            right: Math.round(Number.parseFloat(line.right)),
            inset: Number.parseFloat(line.top) > 8 && Number.parseFloat(line.bottom) > 8,
            width: Math.round(box.width),
          };
        });
      // (Polled: the card fades in.)
      await expect
        .poll(async () => {
          const { card, line } = await look();
          return card && line;
        })
        .toBe(true);
      const drawn = await look();
      expect(drawn).toMatchObject({
        card: true,
        rounded: true,
        edge: '0px',
        right: 5,
        inset: true,
      });
      // An Ayah not recited: no card, no line.
      const other = page.locator('main li[id^="ayah-"]:not([aria-current])').first();
      await expect(other).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      expect(await other.evaluate((e) => getComputedStyle(e, '::after').opacity)).toBe('0');
      expect(problems).toEqual([]);
    });
  }

  test("scrollbars, site-wide: thin, in the theme's faint ink on a clear track", async ({
    page,
  }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto('/en/reciters/');
      const bars = await page.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const probe = document.createElement('i');
        document.body.append(probe);
        probe.style.color = root.getPropertyValue('--ink-faint');
        const faint = getComputedStyle(probe).color;
        probe.remove();
        const list = document.querySelector('main') ?? document.body;
        return {
          color: root.scrollbarColor,
          faint,
          width: [document.documentElement, document.body, list].map(
            (e) => getComputedStyle(e).scrollbarWidth,
          ),
        };
      });
      expect(bars.color, colorScheme).toBe(`${bars.faint} rgba(0, 0, 0, 0)`);
      expect(bars.width).toEqual(['thin', 'thin', 'thin']);
    }
  });

  test('Ayah per line: quiet rules between the Ayahs; the focus switch blurs the Ayahs around the one recited', async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    // A short hairline at the right, where the Quran text begins; none above the first Ayah.
    const rule = (id: string) =>
      page.locator(`#${id}`).evaluate((element) => {
        const style = getComputedStyle(element, '::before');
        return `${style.content} ${style.borderTopWidth} ${style.width} ${style.right}`;
      });
    // (Polled: the page may still be swapping the server's view for the saved one.)
    await expect.poll(() => rule('ayah-112-2')).toBe('"" 1px 40px 16px');
    await expect.poll(() => rule('ayah-112-1')).toBe('none 0px auto auto');

    const blurred = (id: string) =>
      page.locator(`#${id}`).evaluate((element) => getComputedStyle(element).filter !== 'none');
    const focus = toolbar(page).getByRole('button', { name: 'Focus on the current Ayah' });
    await expect(focus).toHaveAttribute('aria-pressed', 'false');
    expect(await blurred('ayah-112-3')).toBe(false);
    await focus.click();
    await expect(focus).toHaveAttribute('aria-pressed', 'true');
    // Before anything plays, the Ayah at the middle of the reading area is the one in focus.
    await expect(page.locator('main [data-active]')).toHaveCount(1);

    // Recited: that Ayah, sharp; the others softly blurred and dimmed.
    await playSurah(page, 112);
    await page.mouse.move(720, 120);
    const recited = page.locator('main [aria-current="true"]');
    await expect(recited).toHaveAttribute('data-active', '');
    await expect(page.locator('main [data-active]')).toHaveCount(1);
    const id = await recited.getAttribute('id');
    await expect.poll(() => blurred(id ?? '')).toBe(false);
    const other = id === 'ayah-112-4' ? 'ayah-112-1' : 'ayah-112-4';
    await expect.poll(() => blurred(other)).toBe(true);
    // A resting pointer brings an Ayah back into focus.
    await page.locator(`#${other}`).hover();
    await expect.poll(() => blurred(other)).toBe(false);

    // Saved on this device (the test's saved preferences are put back at every load, so read
    // them); off, nothing is blurred.
    await expect
      .poll(() =>
        page.evaluate(
          () => JSON.parse(localStorage.getItem('suhuf.preferences') ?? '{}').state?.focusBlur,
        ),
      )
      .toBe(true);
    await focus.click();
    await expect(page.locator('main [data-active]')).toHaveCount(0);
    await expect.poll(() => blurred('ayah-112-3')).toBe(false);
    expect(problems).toEqual([]);
  });
});

test.describe('tablets and phones', () => {
  test('the Surahs button is in the notch, named for screen readers; on a phone the volume is its mute button', async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null });
    await page.setViewportSize({ width: 768, height: 1000 });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    // In the notch, its icon alone (the owner's seventeenth pass): its name for screen readers
    // and as a tooltip.
    const surahsButton = toolbar(page).getByRole('button', { name: 'Surahs' });
    await expect(surahsButton).toHaveAttribute('title', 'Surahs');
    expect((await box(surahsButton.getByText('Surahs'))).width).toBeLessThanOrEqual(1);
    await playSurah(page, 112);
    await expect(bar(page)).toBeVisible();
    await expect(bar(page).getByRole('slider', { name: 'Volume' })).toBeVisible();

    // The smallest phones too. There the volume is only its mute button: phones have their own
    // buttons, and an iPhone ignores a page's volume.
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(bar(page).getByRole('slider', { name: 'Volume' })).toBeHidden();
    await expect(bar(page).getByRole('button', { name: 'Mute' })).toBeVisible();
    await expect(bar(page).getByRole('slider', { name: 'Position' })).toBeVisible();
    await expect(surahsButton).toBeVisible();
    // Gone with the header once the text scrolls down (the owner's twenty-fourth pass), and back
    // under it with a tap on the text. (By the wheel, as a reader does: a script's scroll would not
    // stop the page following the recitation. The player folds first: open, it covers most of so
    // small a screen and takes the wheel.)
    await page.mouse.move(160, 20);
    await expect(bar(page)).not.toHaveAttribute('data-player-expanded');
    await page.mouse.move(160, 240);
    await page.mouse.wheel(0, 1200);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(600);
    await expect(page.locator('html')).toHaveAttribute('data-header-hidden', '');
    await expect.poll(async () => (await box(toolbar(page))).y).toBeLessThan(-40);
    // On a word: an Ayah's number has a press of its own.
    const word = await box(page.locator('#ayah-114-1 [data-w]:not(.ayah-end)').first());
    await page.mouse.click(word.x + word.width / 2, word.y + word.height / 2);
    await expect(page.locator('html')).not.toHaveAttribute('data-header-hidden');
    await expect.poll(async () => Math.round((await box(toolbar(page))).y)).toBe(56);
    const strip = await box(page.locator('[data-reader-notch]'));
    expect(strip.height).toBeLessThan(48);
    // The settings fit the phone's window, under the notch.
    const panel = await openSettings(page);
    const card = await box(panel);
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(320);
    await page.keyboard.press('Escape');
    // Every control fits inside the window.
    for (const control of await toolbar(page).locator('fieldset, button').all()) {
      if (!(await control.isVisible())) continue;
      const b = await box(control);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(320);
    }
    await surahsButton.click();
    await expect(page.getByRole('dialog', { name: 'Surahs' })).toBeVisible();
  });
});
