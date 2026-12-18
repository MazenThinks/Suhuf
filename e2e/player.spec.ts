import { expect, type Page, test } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import {
  bar,
  hydrated,
  mediaState,
  message,
  moreControls,
  openPlayer,
  openReciterPage,
  playerTitle,
  playSurah,
  savePreferences,
  showReciters,
  surahTitle,
} from './helpers';
import { mockSources } from './mock-sources';

/*
 * The persistent player and Ayah sync (spec §3.2 journey 1, §4.4, §4.5). Audio and timings are
 * mocked so the tests never depend on the network: the mocked timings put Ayah n at n seconds (the
 * Bismillah at 0.1 s), and every Surah file is silence that runs on for TAIL seconds after its last
 * Ayah starts, so a Surah never ends while a test is still looking at it. These timings are test
 * data (e2e/mock-sources.ts), used only in tests.
 *
 * The tests never race the recitation: the page records every Ayah it highlights, in order
 * (`highlights`), so a one-second Ayah can't slip between two checks, and the end of a Surah is
 * reached with the seek bar, not by waiting.
 */

/** The Reciters column's "Your reciter" (beside the text from 1440px, once the column is open). */
const yourReciter = (page: Page) =>
  page.locator('#reciters-panel').getByRole('region', { name: 'Your reciter' });
const currentId = (page: Page) =>
  page.locator('main [aria-current="true"]').first().getAttribute('id', { timeout: 500 });
type Recorded = { __highlights: string[] };
/** Every Ayah highlighted on this page so far, in order. */
const highlights = (page: Page) =>
  page.evaluate(() => (window as unknown as Recorded).__highlights.slice());
const forgetHighlights = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as Recorded).__highlights.length = 0;
  });
/** Waits until the page has highlighted these Ayahs, in this order, first. */
const expectHighlights = (page: Page, ids: string[], timeout = 10_000) =>
  expect.poll(async () => (await highlights(page)).slice(0, ids.length), { timeout }).toEqual(ids);

// Wide enough for the columns beside the text (1440px), where the reader opens the Reciters panel.
test.use({ viewport: { width: 1440, height: 720 } });

for (const locale of ['en', 'ar'] as const) {
  test(`journey 1 (${locale}): play a Surah with the Ayah highlighted, keep playing across pages, go on to the next Surah`, async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await page.goto(`/${locale}/quran/112/`);
    await hydrated(page);
    await playSurah(page, 112, locale);

    // The Bismillah heading, then each Ayah in turn, from the (mocked) published timings.
    await expectHighlights(page, ['bismillah-112', 'ayah-112-1', 'ayah-112-2']);
    await expect(bar(page)).toContainText(surahTitle(locale, 112));
    expect(await mediaState(page)).toEqual({ state: 'playing', title: surahTitle(locale, 112) });

    // Another page: the player stays and keeps playing.
    await page
      .getByRole('navigation', { name: message(locale, 'Header.nav') })
      .getByRole('link', { name: message(locale, 'Header.reciters') })
      .click();
    // (The dev server compiles a page on its first visit: allow for that.)
    await expect(page).toHaveURL(new RegExp(`/${locale}/reciters/$`), { timeout: 15_000 });
    await expect(bar(page)).toContainText(surahTitle(locale, 112));
    expect((await mediaState(page)).state).toBe('playing');

    // At the end of the Surah, the next one starts (auto-advance is on by default).
    await openPlayer(page, locale);
    await moreControls(page, locale)
      .getByRole('slider', { name: message(locale, 'Player.seek') })
      .press('End');
    await expect(bar(page)).toContainText(surahTitle(locale, 113), { timeout: 10_000 });
    // The lock screen follows once the next file has started.
    await expect
      .poll(() => mediaState(page))
      .toEqual({ state: 'playing', title: surahTitle(locale, 113) });
    expect(problems).toEqual([]);
  });
}

test('play from here, then repeat that Ayah, step to the next Ayah', async ({ page, context }) => {
  await mockSources(context);
  await savePreferences(context, { ayahDisplay: 'lines' });
  await page.goto('/en/quran/67/');
  await hydrated(page);
  await expect(page.locator('#ayah-67-3')).toContainText('[test]');
  await page.locator('#ayah-67-3').hover();
  await page.locator('#ayah-67-3').getByRole('button', { name: 'Play from here' }).click();
  // Straight to Ayah 3: nothing before it is highlighted, not even for a moment.
  await expectHighlights(page, ['ayah-67-3']);

  const panel = moreControls(page);
  await openPlayer(page);
  await panel.getByRole('button', { name: 'Repeat: off' }).click();
  await panel.getByRole('button', { name: 'Repeat: this Ayah' }).waitFor();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  // Ayah 5 runs 5.0–5.8 s: for 2.5 s the recitation must keep coming back to it.
  await page.locator('#ayah-67-5').hover();
  await page.locator('#ayah-67-5').getByRole('button', { name: 'Play from here' }).click();
  await expect(page.locator('#ayah-67-5')).toHaveAttribute('aria-current', 'true');
  await forgetHighlights(page);
  await page.waitForTimeout(2500);
  expect(await highlights(page)).toEqual([]);
  expect(await currentId(page)).toBe('ayah-67-5');

  // Next Ayah moves the repeat along with it.
  await openPlayer(page);
  await panel.getByRole('button', { name: 'Next Ayah' }).click();
  await expect(page.locator('#ayah-67-6')).toHaveAttribute('aria-current', 'true');
  await forgetHighlights(page);
  await page.waitForTimeout(2000);
  expect(await highlights(page)).toEqual([]);
  expect(await currentId(page)).toBe('ayah-67-6');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('a VBR recording is followed from its start only, and says so when a move loses the place', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  // Abdullah Al-Johany's recording is VBR (content/reciters.json): a seek in it lands only roughly.
  await savePreferences(context, { recitation: 'abdullah-juhani/r1', ayahDisplay: 'lines' });
  await page.goto('/en/quran/112/');
  await hydrated(page);
  await showReciters(page);
  await expect(yourReciter(page)).toContainText('Abdullah Al-Johany');
  const first = page.locator('#ayah-112-1');
  await first.hover();
  await expect(first.getByRole('button', { name: 'Copy' })).toBeVisible();
  await expect(first.getByRole('button', { name: 'Play from here' })).toHaveCount(0);

  // The Reciters column says how this recording is followed; one recording, nothing to choose.
  const reciters = page.locator('#reciters-panel');
  await expect(reciters).toContainText(message('en', 'Reader.followStart'));
  await expect(reciters.getByRole('group', { name: 'Recording' })).toHaveCount(0);

  // From the start, it is followed like any recording with timings.
  await playSurah(page, 112);
  await expectHighlights(page, ['bismillah-112', 'ayah-112-1']);
  await openPlayer(page);
  const panel = moreControls(page);
  await expect(panel).toContainText(message('en', 'Player.syncFromStart'));
  await expect(panel.getByRole('button', { name: 'Next Ayah' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Repeat: off' }).click();
  await expect(panel.getByRole('button', { name: 'Repeat: this Surah' })).toBeVisible();

  // A move within the file: the Ayah is no longer known exactly, so nothing is highlighted.
  await panel.getByRole('slider', { name: 'Position' }).press('ArrowRight');
  await expect(panel).toContainText(message('en', 'Player.syncLost'));
  await expect(page.locator('main').getByText(message('en', 'Player.syncLost'))).toBeVisible();
  await expect(page.locator('main [aria-current="true"]')).toHaveCount(0);
  await forgetHighlights(page);
  await page.waitForTimeout(1500);
  expect(await highlights(page)).toEqual([]);

  // From the start again, it is followed again.
  await panel.getByRole('button', { name: message('en', 'Player.playFromStart') }).click();
  await expectHighlights(page, ['bismillah-112']);
  await expect(panel).toContainText(message('en', 'Player.syncFromStart'));
  await page.keyboard.press('Escape');
  await expect(page.getByText(message('en', 'Player.syncLost'))).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('a recording without timings says so, offers no play-from-here, and switches in one press', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  // Al-Minshawi's teaching recording (muallim) has no published Ayah timings and no per-Ayah files.
  await savePreferences(context, { recitation: 'muhammad-minshawi/r3', ayahDisplay: 'lines' });
  await page.goto('/en/quran/112/');
  await hydrated(page);
  await showReciters(page);
  await expect(yourReciter(page)).toContainText('Mohammed Siddiq Al-Minshawi');
  const first = page.locator('#ayah-112-1');
  await first.hover();
  await expect(first.getByRole('button', { name: 'Copy' })).toBeVisible();
  await expect(first.getByRole('button', { name: 'Play from here' })).toHaveCount(0);

  await playSurah(page, 112);
  const notice = page.getByText(message('en', 'Player.syncUnavailable'));
  await expect(notice).toBeVisible();
  await page.waitForTimeout(2000);
  expect(await highlights(page)).toEqual([]);

  await page.getByRole('button', { name: message('en', 'Player.switchRecording') }).click();
  await expect(notice).toBeHidden();
  await expect(page.locator('main [aria-current="true"]')).toHaveCount(1, { timeout: 5000 });
  // The same reciter's recording with timings, now the reader's choice.
  const reciters = page.locator('#reciters-panel');
  const recording = reciters.getByRole('group', { name: 'Recording' });
  await expect(recording.getByRole('radio', { name: 'Murattal' })).toBeChecked();
  // Followed verse by verse, the usual case: the warning is gone and nothing else needs saying.
  await expect(reciters.getByText(message('en', 'Reader.followNone'))).toHaveCount(0);
  await expect(reciters.getByText(message('en', 'Reader.followExact'))).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('choosing a reciter: the Sheikh by name first, then which of their recordings', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  await page.goto('/en/quran/112/');
  await hydrated(page);
  // The column starts collapsed (2026-12-18); the toolbar's Reciters button opens it.
  const reciters = await showReciters(page);
  // The default Sheikh, by name, with nothing to choose between (one recording).
  await expect(reciters.getByRole('region', { name: 'Your reciter' })).toContainText(
    'Mishary Alafasi',
  );
  await expect(reciters.getByRole('group', { name: 'Recording' })).toHaveCount(0);

  // The list waits behind "Change reciter", so the panel is the reciter and what to play.
  const change = reciters.getByRole('button', { name: 'Change reciter' });
  await expect(change).toHaveAttribute('aria-expanded', 'false');
  await expect(reciters.getByRole('searchbox')).toHaveCount(0);
  await change.click();
  await expect(change).toHaveAttribute('aria-expanded', 'true');
  const search = reciters.getByRole('searchbox');
  // The list is one listbox; its sections are groups named by their visible headers.
  await expect(reciters.getByRole('listbox', { name: 'Reciters by name' })).toBeVisible();
  await expect(reciters.getByRole('group', { name: 'Featured reciters' })).toBeVisible();
  // People only: no recording style in any name of the list.
  const list = reciters.locator('ul');
  for (const style of ['Murattal', 'Mujawwad', 'Teaching', 'Archival']) {
    await expect(list.getByText(style)).toHaveCount(0);
  }
  await expect(reciters.getByRole('option', { selected: true }).first()).toContainText(
    'Mishary Alafasi',
  );

  await search.fill('minshawi');
  await expect(reciters.getByRole('status').filter({ hasText: /reciters?$/ })).toHaveText(
    '1 reciter',
  );
  // A name alone: how many recordings a Sheikh has shows once they are chosen.
  const row = reciters.getByRole('option', { name: /Minshawi/ });
  await expect(row).toHaveText('Mohammed Siddiq Al-Minshawi');
  await row.click();
  // Chosen, the list closes again.
  await expect(change).toHaveAttribute('aria-expanded', 'false');
  await expect(reciters.getByRole('listbox')).toHaveCount(0);

  // Then the recording: the same style as before (Murattal), followed verse by verse.
  const recording = reciters.getByRole('group', { name: 'Recording' });
  await expect(recording.getByRole('radio')).toHaveCount(4);
  await expect(recording.getByRole('radio', { name: 'Murattal' })).toBeChecked();
  await expect(recording.getByRole('radio', { name: 'Murattal' })).toBeFocused();
  await expect(reciters.getByText(message('en', 'Reader.followExact'))).toHaveCount(0);
  await expect(yourReciter(page)).toContainText('Mohammed Siddiq Al-Minshawi');
  await recording.getByRole('radio', { name: 'Teaching (Muallim)' }).check({ force: true });
  await expect(reciters).toContainText(message('en', 'Reader.followNone'));

  // Kept with the reader's settings.
  await page.reload();
  await hydrated(page);
  await expect(
    page
      .locator('#reciters-panel')
      .getByRole('group', { name: 'Recording' })
      .getByRole('radio', { name: 'Teaching (Muallim)' }),
  ).toBeChecked();
  expect(problems).toEqual([]);
});

test('without timings, the same reciter’s per-Ayah files play, Bismillah first', async ({
  page,
  context,
}) => {
  const requested = await mockSources(context, { timings: false });
  await page.goto('/en/quran/112/');
  await hydrated(page);
  await playSurah(page, 112);
  await expectHighlights(page, ['bismillah-112', 'ayah-112-1', 'ayah-112-2']);
  // Each mocked file is one second long: pause before the Surah runs out.
  await bar(page).getByRole('button', { name: 'Pause' }).click();
  const files = requested.filter((url) => url.startsWith('https://everyayah.com/'));
  expect(files.slice(0, 2)).toEqual([
    'https://everyayah.com/data/Alafasy_128kbps/bismillah.mp3',
    'https://everyayah.com/data/Alafasy_128kbps/112001.mp3',
  ]);
  await openPlayer(page);
  await expect(moreControls(page)).toContainText(message('en', 'Player.syncPerAyah'));
});

test('the player survives a language switch and comes back paused after a reload', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await page.goto('/en/quran/112/');
  await hydrated(page);
  await playSurah(page, 112);
  await expectHighlights(page, ['bismillah-112', 'ayah-112-1']);

  await page.getByRole('link', { name: 'العربية' }).click();
  await expect(page).toHaveURL(/\/ar\/quran\/112\//);
  await expect(bar(page)).toContainText(surahTitle('ar', 112));
  expect((await mediaState(page)).state).toBe('playing');
  await expect(page.locator('main [aria-current="true"]')).toHaveCount(1);

  await bar(page)
    .getByRole('button', { name: message('ar', 'Player.pause') })
    .click();
  await expect(bar(page).getByRole('button', { name: message('ar', 'Player.play') })).toBeVisible();
  await page.reload();
  // Saved on this device: shown paused, nothing plays by itself.
  await expect(bar(page)).toContainText(surahTitle('ar', 112));
  await expect(bar(page).getByRole('button', { name: message('ar', 'Player.play') })).toBeVisible();
  await page.waitForTimeout(1000);
  expect((await mediaState(page)).state).not.toBe('playing');
  await bar(page)
    .getByRole('button', { name: message('ar', 'Player.play') })
    .click();
  await expect(page.locator('main [aria-current="true"]')).toHaveCount(1);
  expect((await mediaState(page)).state).toBe('playing');
});

test('the queue: add a Surah, reorder, remove', async ({ page, context }) => {
  await mockSources(context);
  await page.goto('/en/quran/112/');
  await hydrated(page);
  await playSurah(page, 112);
  await expectHighlights(page, ['bismillah-112']);
  // The reader's Surah titles have no queue button (2026-12-18): a reciter's page has one per Surah.
  await openReciterPage(page, 'Mishary Alafasi');
  await page.getByRole('button', { name: 'Add Surah Al-Falaq to the queue' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'added to the queue' })).toBeVisible();

  await openPlayer(page);
  const panel = moreControls(page);
  await panel.getByRole('button', { name: 'Queue' }).click();
  const items = panel.getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toHaveAttribute('aria-current', 'true');
  await panel.getByRole('button', { name: 'Move Surah Al-Falaq up' }).click();
  await expect(items.nth(0)).toContainText('Al-Falaq');
  await expect(items.nth(1)).toHaveAttribute('aria-current', 'true');
  await panel.getByRole('button', { name: 'Remove Surah Al-Falaq from the queue' }).click();
  await expect(items).toHaveCount(1);
});

test('the page follows the recitation until the reader scrolls away, then offers a way back', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/en/quran/67/');
  await hydrated(page);
  await playSurah(page, 67);
  await expectHighlights(page, ['bismillah-67', 'ayah-67-1', 'ayah-67-2']);
  await page.mouse.move(200, 400);
  await page.mouse.wheel(0, 4000);
  const back = page.getByRole('button', { name: 'Return to the current Ayah' });
  await expect(back).toBeVisible();
  await back.click();
  await expect(back).toBeHidden();
  await expect(page.locator('main [aria-current="true"]')).toBeInViewport();
});

for (const display of ['lines', 'flow'] as const) {
  test(`(${display}) the Ayah being recited slides to the middle; a scroll by hand stops it at once`, async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null, ayahDisplay: display });
    await page.goto('/en/quran/2/');
    await hydrated(page);
    await playSurah(page, 2);
    await expect
      .poll(async () => (await highlights(page)).includes('ayah-2-8'), { timeout: 15_000 })
      .toBe(true);
    // How far the recited Ayah's middle is from the middle of the reading area (between the
    // toolbar and the floating player), and the calm zone around it where nothing moves.
    const reading = () =>
      page.evaluate(() => {
        const toolbar = document.querySelector(
          'section[aria-label="Reading controls"]',
        ) as HTMLElement;
        const top = toolbar.getBoundingClientRect().bottom;
        const player = document.querySelector('[data-player-docked]') as HTMLElement;
        const bottom = player.getBoundingClientRect().top;
        const ayah = document.querySelector('main [aria-current="true"]') as HTMLElement;
        const box = ayah.getBoundingClientRect();
        return {
          offset: Math.abs(box.top + box.height / 2 - (top + bottom) / 2),
          calm: Math.max(48, (bottom - top) * 0.12),
        };
      });
    await expect
      .poll(async () => {
        const { offset, calm } = await reading();
        return offset <= calm + 4;
      })
      .toBe(true);

    // A turn of the wheel: the page stops sliding at once, and offers the way back.
    await page.mouse.move(720, 400);
    await page.mouse.wheel(0, -240);
    const back = page.getByRole('button', { name: 'Return to the current Ayah' });
    await expect(back).toBeVisible();
    // Once the wheel's own scroll has ended (and the page above, if it joined, is in), the text
    // stays where the reader left it while the recitation goes on. (Measured on the text: a page
    // joining above moves the scroll offset, not the text.)
    const text = page.locator('#ayah-2-6');
    let last = Number.NaN;
    await expect
      .poll(
        async () => {
          const y = (await text.boundingBox())?.y ?? 0;
          const same = Math.abs(y - last) < 1;
          last = y;
          return same;
        },
        { intervals: [300] },
      )
      .toBe(true);
    await forgetHighlights(page);
    await expect.poll(async () => (await highlights(page)).length).toBeGreaterThan(1);
    expect(Math.abs(((await text.boundingBox())?.y ?? 0) - last)).toBeLessThan(1);
    // Back: the Ayah at the middle again, and the page follows once more.
    await back.click();
    await expect(back).toBeHidden();
    await expect
      .poll(async () => {
        const { offset, calm } = await reading();
        return offset <= calm + 4;
      })
      .toBe(true);
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the player bar, folded and expanded, in ${colorScheme}: no axe violations`, async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await page.emulateMedia({ colorScheme });
    await page.goto('/en/quran/112/');
    await hydrated(page);
    await playSurah(page, 112);
    await expectHighlights(page, ['bismillah-112', 'ayah-112-1']);
    await bar(page).getByRole('button', { name: 'Pause' }).click();
    await page.mouse.move(5, 5);
    await expect(playerTitle(page)).toHaveAttribute('aria-expanded', 'false');
    await expectNoAxeViolations(page);
    await openPlayer(page);
    await moreControls(page).getByRole('button', { name: 'Queue' }).click();
    await expectNoAxeViolations(page);
    await moreControls(page).getByRole('button', { name: 'Choose what to play' }).click();
    await expect(moreControls(page).getByLabel('From Ayah')).toBeVisible();
    await expectNoAxeViolations(page);
  });
}

test('the bar expands in place on hover, on keyboard focus and on a press; Escape folds it', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await page.goto('/en/quran/112/');
  await hydrated(page);
  await playSurah(page, 112);
  await expectHighlights(page, ['bismillah-112', 'ayah-112-1']);
  await bar(page).getByRole('button', { name: 'Pause' }).click();
  await page.mouse.move(5, 5);
  const title = playerTitle(page);
  const more = moreControls(page);
  const row = bar(page).locator('[data-player-main]');
  // Folded: the further controls are hidden, and inert, so the keyboard never reaches them.
  await expect(title).toHaveAttribute('aria-expanded', 'false');
  await expect(more).toBeHidden();
  await expect(bar(page).locator(':scope > fieldset')).toHaveJSProperty('inert', true);
  const place = await row.boundingBox();

  // A resting pointer opens it, upward: the bar's own row stays where it was.
  await title.hover();
  await expect(title).toHaveAttribute('aria-expanded', 'true');
  await expect(more.getByRole('button', { name: 'Next Ayah' })).toBeVisible();
  expect(await row.boundingBox()).toEqual(place);
  // Escape folds it with the pointer still on it (WCAG 1.4.13); it stays folded until the pointer
  // leaves and comes back.
  await page.keyboard.press('Escape');
  await expect(title).toHaveAttribute('aria-expanded', 'false');
  await page.mouse.move(5, 5);
  await title.hover();
  await expect(title).toHaveAttribute('aria-expanded', 'true');
  // Leaving folds it, after a moment.
  await page.mouse.move(5, 5);
  await expect(title).toHaveAttribute('aria-expanded', 'false');

  // Keyboard focus opens it, and Tab goes on into the further controls; Escape folds it and
  // brings focus back to the title.
  await title.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute('aria-expanded', 'true');
  await expect
    .poll(async () => {
      await page.keyboard.press('Tab');
      return more.evaluate((element) => element.contains(document.activeElement));
    })
    .toBe(true);
  await page.keyboard.press('Escape');
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute('aria-expanded', 'false');

  // A press opens it until a press elsewhere: the pointer may wander off meanwhile.
  await title.click();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(600);
  await expect(title).toHaveAttribute('aria-expanded', 'true');
  await more.getByRole('button', { name: 'Queue' }).click();
  await expect(more.getByRole('listitem')).toHaveCount(1);
  // (An empty stretch of the header.)
  await page.getByRole('banner').click({ position: { x: 900, y: 25 } });
  await expect(title).toHaveAttribute('aria-expanded', 'false');
  await expect(more).toBeHidden();
});

test('with reduced motion, the bar opens and folds without moving', async ({ page, context }) => {
  await mockSources(context);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en/quran/112/');
  await hydrated(page);
  await playSurah(page, 112);
  await expect(bar(page)).toContainText(surahTitle('en', 112));
  const more = bar(page).locator(':scope > fieldset');
  // (Reduced motion cuts every transition to a hundredth of a millisecond: globals.css.)
  const duration = await more.evaluate((element) => getComputedStyle(element).transitionDuration);
  expect(Number.parseFloat(duration)).toBeLessThan(0.001);
  await openPlayer(page);
  await expect(moreControls(page)).toBeVisible();
});

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a tap on the title opens the bar and another folds it', async ({ page, context }) => {
    await mockSources(context);
    await page.goto('/en/quran/112/');
    await hydrated(page);
    await playSurah(page, 112);
    await expect(bar(page)).toContainText(surahTitle('en', 112));
    const title = playerTitle(page);
    await expect(title).toHaveAttribute('aria-expanded', 'false');
    await title.tap();
    await expect(title).toHaveAttribute('aria-expanded', 'true');
    await expect(moreControls(page).getByRole('slider', { name: 'Position' })).toBeVisible();
    // Within the screen, above the section bar.
    const box = await bar(page).boundingBox();
    expect(box?.y).toBeGreaterThan(0);
    await title.tap();
    await expect(title).toHaveAttribute('aria-expanded', 'false');
    await expect(moreControls(page)).toBeHidden();
  });
});

/* ------------------------------------------------------------------------------------------ */
/* Choosing what to play: Ayahs, divisions of the Quran, and what happens when they end        */
/* ------------------------------------------------------------------------------------------ */

const chooser = (page: Page, locale: 'en' | 'ar' = 'en') =>
  page.getByRole('form', { name: message(locale, 'PlayChooser.heading') });

/**
 * The chooser lives in the full player (the reader has the Reciters column's range picker): start
 * the Surah, pause it, and open the chooser there. Nothing it highlighted so far is kept.
 */
async function openChooser(page: Page, surah: number, locale: 'en' | 'ar' = 'en') {
  await playSurah(page, surah, locale);
  // (A recording without timings highlights nothing: wait for the bar instead.)
  await expect(bar(page)).toContainText(surahTitle(locale, surah), { timeout: 10_000 });
  await bar(page)
    .getByRole('button', { name: message(locale, 'Player.pause') })
    .click();
  await forgetHighlights(page);
  await openPlayer(page, locale);
  await moreControls(page, locale)
    .getByRole('button', { name: message(locale, 'Player.choose') })
    .click();
  await expect(chooser(page, locale)).toBeVisible();
  return chooser(page, locale);
}

for (const locale of ['en', 'ar'] as const) {
  test(`(${locale}) Ayahs of a Surah play alone, from the first to the last, then stop`, async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await page.goto(`/${locale}/quran/67/`);
    await hydrated(page);
    const form = await openChooser(page, 67, locale);
    // Typed in either set of digits.
    await form
      .getByLabel(message(locale, 'PlayChooser.fromLabel'))
      .fill(locale === 'ar' ? '٣' : '3');
    await form.getByLabel(message(locale, 'PlayChooser.toLabel')).fill(locale === 'ar' ? '٥' : '5');
    const name = locale === 'ar' ? 'الملك' : 'Al-Mulk';
    const [three, five] = locale === 'ar' ? ['٣', '٥'] : ['3', '5'];
    await expect(form).toContainText(
      message(locale, 'PlayChooser.span', {
        startSurah: name,
        startAyah: three,
        endSurah: name,
        endAyah: five,
      }),
    );
    await form
      .getByRole('button', { name: message(locale, 'PlayChooser.play'), exact: true })
      .click();

    await page.keyboard.press('Escape');
    // Ayah 3 first (no Bismillah: it belongs to Ayah 1), then 4 and 5, then it stops: "Stop" is
    // what the chooser does when a selection ends, unless the listener picks otherwise.
    await expectHighlights(page, ['ayah-67-3', 'ayah-67-4', 'ayah-67-5']);
    await expect(bar(page)).toContainText(locale === 'ar' ? 'الآيات ٣–٥' : 'Ayahs 3–5');
    await expect
      .poll(async () => (await mediaState(page)).state, { timeout: 10_000 })
      .toBe('paused');
    await page.waitForTimeout(1500);
    expect(await highlights(page)).toEqual(['ayah-67-3', 'ayah-67-4', 'ayah-67-5']);
    await expect(page.locator('main [aria-current="true"]')).toHaveCount(0);

    // Play again: the selection starts over.
    await forgetHighlights(page);
    await bar(page)
      .getByRole('button', { name: message(locale, 'Player.play'), exact: true })
      .click();
    await expectHighlights(page, ['ayah-67-3']);
    expect(problems).toEqual([]);
  });
}

test('repeat: two Ayahs again and again; the seek bar covers only them', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await page.goto('/en/quran/67/');
  await hydrated(page);
  const form = await openChooser(page, 67);
  await form.getByLabel('From Ayah').fill('3');
  await form.getByLabel('To Ayah').fill('4');
  await form.getByText('Repeat it', { exact: true }).click();
  await form.getByRole('button', { name: 'Play', exact: true }).click();
  await expectHighlights(page, ['ayah-67-3', 'ayah-67-4', 'ayah-67-3', 'ayah-67-4'], 15_000);
  const panel = moreControls(page);
  await expect(panel.getByRole('button', { name: 'Repeat: this selection' })).toBeVisible();
  // Mocked timings: Ayah 3 starts at 3 s, Ayah 4 ends at 4.8 s.
  await expect(panel.getByRole('slider', { name: 'Position' })).toHaveAttribute('max', '1');
  expect(await highlights(page)).not.toContain('ayah-67-5');
});

test('a page that spans two Surahs: queued one item per Surah, played in order, then stops', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  await page.goto('/en/quran/62/');
  await hydrated(page);
  const form = await openChooser(page, 62);
  await form.getByLabel('Play', { exact: true }).selectOption('page');
  // Page 554 of the Madina Mushaf: Al-Jumu'a 9 to Al-Munaafiqoon 4 (Tanzil's metadata).
  await form.getByLabel('Page').fill('554');
  await expect(form).toContainText("From Al-Jumu'a, Ayah 9, to Al-Munaafiqoon, Ayah 4");
  await expect(form).toContainText('2 Surahs');
  await form.getByRole('button', { name: 'Play', exact: true }).click();
  await expectHighlights(page, ['ayah-62-9', 'ayah-62-10', 'ayah-62-11']);

  // Ayah 11 is the Surah's last: this item plays to the end of its file (here, the mock's silence).
  const panel = moreControls(page);
  await panel.getByRole('slider', { name: 'Position' }).press('End');
  // Then Al-Munaafiqoon from its start, Bismillah included, to Ayah 4, and no further.
  await expect(bar(page)).toContainText('Surah Al-Munaafiqoon', { timeout: 10_000 });
  await expect(bar(page)).toContainText('Page 554 · Ayahs 1–4');
  await panel.getByRole('button', { name: 'Choose what to play' }).click();
  await panel.getByRole('button', { name: 'Queue', exact: true }).click();
  const items = panel.getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('Page 554 · Ayahs 9–11');
  await expect(panel.getByRole('button', { name: 'Repeat: off' })).toBeVisible();
  await expect.poll(async () => (await mediaState(page)).state, { timeout: 15_000 }).toBe('paused');
  await expect(items).toHaveCount(2);
  expect(problems).toEqual([]);
});

test('a recording that cannot start at an Ayah: the chooser says which one plays instead', async ({
  page,
  context,
}) => {
  await mockSources(context);
  // Al-Minshawi's teaching recording: no Ayah timings, no per-Ayah files.
  await savePreferences(context, { recitation: 'muhammad-minshawi/r3' });
  await page.goto('/en/quran/67/');
  await hydrated(page);
  const form = await openChooser(page, 67);
  const status = form.getByRole('status');
  await form.getByLabel('Play', { exact: true }).selectOption('surah');
  await expect(status).toHaveText('Recited by Mohammed Siddiq Al-Minshawi');
  await form.getByLabel('Play', { exact: true }).selectOption('ayahs');
  await form.getByLabel('From Ayah').fill('3');
  await form.getByLabel('To Ayah').fill('5');
  await expect(status).toHaveText(
    "This recording (Mohammed Siddiq Al-Minshawi, Teaching (Muallim)) can't start or stop at an Ayah of Surah Al-Mulk, so this selection plays with Mohammed Siddiq Al-Minshawi, Murattal.",
  );
  await form.getByRole('button', { name: 'Play', exact: true }).click();
  await expectHighlights(page, ['ayah-67-3']);
  await expect(bar(page)).toContainText('Ayahs 3–5 · Mohammed Siddiq Al-Minshawi');
});

test('a VBR recording plays Ayahs that start with its file, and no others', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await savePreferences(context, { recitation: 'abdullah-juhani/r1' });
  await page.goto('/en/quran/67/');
  await hydrated(page);
  const form = await openChooser(page, 67);
  const status = form.getByRole('status');
  await form.getByLabel('From Ayah').fill('1');
  await form.getByLabel('To Ayah').fill('2');
  await expect(status).toHaveText('Recited by Abdullah Al-Johany');
  await form.getByLabel('To Ayah').fill('5');
  await form.getByLabel('From Ayah').fill('3');
  await expect(status).toHaveText(
    /^This recording \(Abdullah Al-Johany\) can't start or stop at an Ayah/,
  );
  await form.getByLabel('From Ayah').fill('1');
  await form.getByLabel('To Ayah').fill('2');
  await form.getByRole('button', { name: 'Play', exact: true }).click();
  // From the file's start: the Bismillah, Ayah 1, Ayah 2, and the end found from the timings.
  await expectHighlights(page, ['bismillah-67', 'ayah-67-1', 'ayah-67-2']);
  await expect.poll(async () => (await mediaState(page)).state, { timeout: 10_000 }).toBe('paused');
  expect(await highlights(page)).toEqual(['bismillah-67', 'ayah-67-1', 'ayah-67-2']);
});

test('continuous playback stops, and says why, where the recording cannot play what follows', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await savePreferences(context, { recitation: 'muhammad-minshawi/r3' });
  await page.goto('/en/quran/1/');
  await hydrated(page);
  const form = await openChooser(page, 1);
  await form.getByLabel('Play', { exact: true }).selectOption('page');
  await form.getByLabel('Page').fill('1');
  await expect(form.getByRole('status')).toHaveText('Recited by Mohammed Siddiq Al-Minshawi');
  await form.getByText('Play what follows', { exact: true }).click();
  await form.getByRole('button', { name: 'Play', exact: true }).click();
  const panel = moreControls(page);
  await panel.getByRole('button', { name: 'Choose what to play' }).click();
  await expect(panel.getByRole('radio', { name: 'Play what follows' })).toBeChecked();
  // Page 2 begins Al-Baqarah and ends at Ayah 5: this recording can't stop there.
  const seek = panel.getByRole('slider', { name: 'Position' });
  await expect(seek).toBeEnabled();
  await seek.press('End');
  await expect(
    panel.getByText("Stopped: this recording can't play what follows exactly."),
  ).toBeVisible({
    timeout: 10_000,
  });
  expect((await mediaState(page)).state).toBe('paused');
});
