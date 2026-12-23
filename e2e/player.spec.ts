import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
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
  rangeDivision,
  rangeEnd,
  rangePlay,
  rangeSection,
  reciterDropdown,
  reciterPicker,
  repeatOn,
  repeatSwitch,
  repeatTimes,
  savePreferences,
  span,
  surahTitle,
} from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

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

const RECITERS = (
  JSON.parse(readFileSync('content/reciters.json', 'utf8')) as {
    recitations: { reciter: { code: string; en: string } }[];
  }
).recitations.map((r) => r.reciter);
/** How many Sheikhs the catalog has (content/reciters.json): the reciter list shows them all. */
const SHEIKH_COUNT = new Set(RECITERS.map((r) => r.code)).size;
/** The owner's featured Sheikhs (content/featured.json), by English name, in their order. */
const FEATURED_NAMES = (
  JSON.parse(readFileSync('content/featured.json', 'utf8')) as { reciters: string[] }
).reciters.map((code) => RECITERS.find((r) => r.code === code)?.en ?? code);

/** The player bar's "Your reciter" (ReciterPicker, in the bar's expanded controls). */
const yourReciter = (page: Page) => bar(page).getByRole('region', { name: 'Your reciter' });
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

/** Expands the idle bar on a reading page (before anything plays) on its range; its two ends. */
async function openRange(page: Page, locale: 'en' | 'ar' = 'en') {
  await openPlayer(page, locale);
  await expect(rangeSection(page, locale)).toBeVisible();
  return { from: rangeEnd(page, 'from', locale), to: rangeEnd(page, 'to', locale) };
}

// Wide enough for the Surahs column beside the text (1440px).
test.use({ viewport: { width: 1440, height: 720 } });

for (const locale of ['en', 'ar'] as const) {
  test(`journey 1 (${locale}): play a Surah with the Ayah highlighted, keep playing across pages, then the next Surah`, async ({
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

    // At the end of the Surah it stops (the owner's tenth pass: Repeat range 1, nothing after it).
    await openPlayer(page, locale);
    await bar(page)
      .getByRole('slider', { name: message(locale, 'Player.seek') })
      .press('End');
    await expect
      .poll(async () => (await mediaState(page)).state, { timeout: 10_000 })
      .toBe('paused');
    await expect(bar(page)).toContainText(surahTitle(locale, 112));
    // Next Surah plays what follows.
    await bar(page)
      .locator('[data-player-main]')
      .getByRole('button', { name: message(locale, 'Player.nextSurah') })
      .click();
    await expect(bar(page)).toContainText(surahTitle(locale, 113), { timeout: 10_000 });
    // The lock screen follows once the next file has started.
    await expect
      .poll(() => mediaState(page))
      .toEqual({ state: 'playing', title: surahTitle(locale, 113) });
    expect(problems).toEqual([]);
  });
}

test('a range from an Ayah, then Repeat verse ∞ holds an Ayah; Next Ayah moves on to repeat the next', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await savePreferences(context, { ayahDisplay: 'lines' });
  await page.goto('/en/quran/67/');
  await hydrated(page);
  await expect(page.locator('#ayah-67-3')).toContainText('[test]');
  // Before anything plays, the bar holds the range: from where the reader is to the Surah's end.
  const { from } = await openRange(page);
  await from.getByLabel('Ayah', { exact: true }).fill('3');
  await expect(rangeSection(page)).toContainText(span([67, 3], [67, 30]));
  // The bar's own Play plays the range (no "Play range" button: the owner's tenth pass).
  await rangePlay(page).click();
  // Straight to Ayah 3: nothing before it is highlighted, not even for a moment.
  await expectHighlights(page, ['ayah-67-3']);

  const panel = moreControls(page);
  const verse = await repeatOn(page, 'verse');
  await verse.selectOption('∞');
  await expect(verse.getByRole('option')).toHaveText([
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    '∞',
  ]);
  // Endless: which time this is shows beside it.
  await expect(rangeSection(page)).toContainText(/Round \d+/);
  // An Ayah runs 0.8 s (n.0–n.8 s): for 2.5 s the recitation must keep coming back to it.
  const repeated = await currentId(page);
  expect(repeated).toMatch(/^ayah-67-[34]$/);
  await forgetHighlights(page);
  await page.waitForTimeout(2500);
  expect(await highlights(page)).toEqual([]);
  expect(await currentId(page)).toBe(repeated);

  // Next Ayah moves the repeat along with it.
  const next = `ayah-67-${Number(repeated?.split('-')[2]) + 1}`;
  await panel.getByRole('button', { name: 'Next Ayah' }).click();
  await expect(page.locator(`#${next}`)).toHaveAttribute('aria-current', 'true');
  await forgetHighlights(page);
  await page.waitForTimeout(2000);
  expect(await highlights(page)).toEqual([]);
  expect(await currentId(page)).toBe(next);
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
  const reciters = await reciterPicker(page);
  await expect(reciters).toContainText('Abdullah Al-Johany');

  // The picker says how this recording is followed; one recording, nothing to choose.
  await expect(reciters).toContainText(message('en', 'Reader.followStart'));
  await expect(reciters.getByRole('group', { name: 'Recording' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // From the start, it is followed like any recording with timings.
  await playSurah(page, 112);
  await expectHighlights(page, ['bismillah-112', 'ayah-112-1']);
  await openPlayer(page);
  const panel = moreControls(page);
  // Followed from its start: nothing to say (only "not available" states are said).
  await expect(panel.locator('[data-sync]')).toHaveAttribute('data-sync', 'from-start');
  await expect(panel).not.toContainText(message('en', 'Player.syncLost'));
  await expect(panel.getByRole('button', { name: 'Next Ayah' })).toHaveCount(0);
  // It can't go straight back to an Ayah: Repeat verse says each Ayah plays once.
  await (await repeatOn(page, 'verse')).selectOption('3');
  await expect(rangeSection(page)).toContainText(message('en', 'Range.repeatVerseUnavailable'));
  // Turned off, it plays each Ayah once again, and its count goes away.
  await repeatSwitch(page, 'verse').click();
  await expect(repeatTimes(page, 'verse')).toHaveCount(0);
  await expect(rangeSection(page)).not.toContainText(message('en', 'Range.repeatVerseUnavailable'));

  // A move within the file: the Ayah is no longer known exactly, so nothing is highlighted.
  await bar(page).getByRole('slider', { name: 'Position' }).press('ArrowRight');
  await expect(panel).toContainText(message('en', 'Player.syncLost'));
  await expect(page.locator('main').getByText(message('en', 'Player.syncLost'))).toBeVisible();
  await expect(page.locator('main [aria-current="true"]')).toHaveCount(0);
  await forgetHighlights(page);
  await page.waitForTimeout(1500);
  expect(await highlights(page)).toEqual([]);

  // From the start again, it is followed again.
  await panel.getByRole('button', { name: message('en', 'Player.playFromStart') }).click();
  await expectHighlights(page, ['bismillah-112']);
  await expect(panel.locator('[data-sync]')).toHaveAttribute('data-sync', 'from-start');
  await page.keyboard.press('Escape');
  await expect(page.getByText(message('en', 'Player.syncLost'))).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('a recording without timings says so, and switches in one press', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  // Al-Minshawi's teaching recording (muallim) has no published Ayah timings and no per-Ayah files.
  await savePreferences(context, { recitation: 'muhammad-minshawi/r3', ayahDisplay: 'lines' });
  await page.goto('/en/quran/112/');
  await hydrated(page);
  await expect(await reciterPicker(page)).toContainText('Mohammed Siddiq Al-Minshawi');
  await page.keyboard.press('Escape');

  await playSurah(page, 112);
  const notice = page.locator('main').getByText(message('en', 'Player.syncUnavailable'));
  await expect(notice).toBeVisible();
  await page.waitForTimeout(2000);
  expect(await highlights(page)).toEqual([]);

  await page.getByRole('button', { name: message('en', 'Player.switchRecording') }).click();
  await expect(notice).toBeHidden();
  await expect(page.locator('main [aria-current="true"]')).toHaveCount(1, { timeout: 5000 });
  // The same reciter's recording with timings, now the reader's choice.
  const reciters = await reciterPicker(page);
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
  // In the player bar's expanded controls (the owner's ninth pass, in place of a column).
  const reciters = await reciterPicker(page);
  // The default Sheikh, by name, with nothing to choose between (one recording).
  await expect(reciters).toContainText('Mishary Alafasi');
  await expect(reciters.getByRole('group', { name: 'Recording' })).toHaveCount(0);

  // The list waits behind a dropdown that shows who recites now (the owner's eleventh pass).
  const change = reciterDropdown(reciters);
  await expect(change).toHaveAccessibleName('Your reciter Mishary Alafasi');
  await expect(change).toHaveAttribute('aria-expanded', 'false');
  await expect(reciters.getByRole('searchbox')).toHaveCount(0);
  await change.click();
  await expect(change).toHaveAttribute('aria-expanded', 'true');
  const search = reciters.getByRole('searchbox');
  // The list is one listbox; its sections are groups named by their visible headers.
  await expect(reciters.getByRole('listbox', { name: 'Reciters by name' })).toBeVisible();
  // The Sheikh chosen now, pinned first, then the featured ones (content/featured.json, the owner's
  // eleventh pass), then every Sheikh by letter: none left out (the owner's tenth pass), whether or
  // not they have this Surah.
  await expect(reciters.getByRole('group', { name: 'Selected' })).toBeVisible();
  await expect(reciters.getByRole('group', { name: 'Selected' }).getByRole('option')).toHaveText([
    'Mishary Alafasi',
  ]);
  await expect(reciters.getByRole('group', { name: 'Featured' }).getByRole('option')).toHaveText(
    FEATURED_NAMES.filter((name) => name !== 'Mishary Alafasi'),
  );
  await expect(reciters.getByRole('listbox').getByRole('option')).toHaveCount(
    SHEIKH_COUNT + FEATURED_NAMES.length,
  );
  // People only: no recording style in any name of the list.
  const list = reciters.getByRole('listbox');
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
  // Chosen, the list closes again, and the dropdown shows the Sheikh.
  await expect(change).toHaveAttribute('aria-expanded', 'false');
  await expect(change).toHaveAccessibleName('Your reciter Mohammed Siddiq Al-Minshawi');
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
    (await reciterPicker(page))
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
  await expect(moreControls(page).locator('[data-sync]')).toHaveAttribute('data-sync', 'per-ayah');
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
    .getByRole('button', { name: message('ar', 'Player.pause'), exact: true })
    .click();
  await expect(
    bar(page).getByRole('button', { name: message('ar', 'Player.play'), exact: true }),
  ).toBeVisible();
  await page.reload();
  // Saved on this device: shown paused, nothing plays by itself.
  await expect(bar(page)).toContainText(surahTitle('ar', 112));
  await expect(
    bar(page).getByRole('button', { name: message('ar', 'Player.play'), exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(1000);
  expect((await mediaState(page)).state).not.toBe('playing');
  await bar(page)
    .getByRole('button', { name: message('ar', 'Player.play'), exact: true })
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
  await panel.getByRole('button', { name: 'Queue', exact: true }).click();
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
  test(`(${display}) the Ayah being recited glides to the middle; a scroll by hand stops it at once`, async ({
    page,
    context,
  }) => {
    await mockSources(context);
    await savePreferences(context, { translation: null, ayahDisplay: display });
    await page.goto('/en/quran/2/');
    await hydrated(page);
    // The scroll offset at every frame, to see how the page moves.
    await page.evaluate(() => {
      const trace: [number, number][] = [];
      (window as unknown as { scrollTrace: typeof trace }).scrollTrace = trace;
      const tick = (time: number) => {
        trace.push([time, window.scrollY]);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await playSurah(page, 2);
    await expect
      .poll(async () => (await highlights(page)).includes('ayah-2-8'), { timeout: 15_000 })
      .toBe(true);
    // Each move is a calm glide (lib/glide; the owner's sixteenth pass): it eases in and out over
    // about a second, never a jump or a quick swipe. (A move: frames that scroll, with pauses of
    // at most 100ms.)
    const moves = await page.evaluate(() => {
      const trace = (window as unknown as { scrollTrace: [number, number][] }).scrollTrace;
      const found: { ms: number; distance: number; largest: number }[] = [];
      let move: { start: number; end: number; from: number; to: number; largest: number } | null =
        null;
      const close = () => {
        if (move)
          found.push({
            ms: move.end - move.start,
            distance: Math.abs(move.to - move.from),
            largest: move.largest,
          });
      };
      for (let i = 1; i < trace.length; i++) {
        const [time, y] = trace[i] as [number, number];
        const step = y - (trace[i - 1] as [number, number])[1];
        if (step !== 0) {
          if (!move) move = { start: time, end: time, from: y - step, to: y, largest: 0 };
          move.end = time;
          move.to = y;
          move.largest = Math.max(move.largest, Math.abs(step));
        } else if (move && time - move.end > 100) {
          close();
          move = null;
        }
      }
      close();
      return found.filter((m) => m.distance > 120);
    });
    expect(moves.length).toBeGreaterThan(0);
    for (const move of moves) {
      expect(move.ms, JSON.stringify(move)).toBeGreaterThan(500);
      expect(move.largest, JSON.stringify(move)).toBeLessThan(move.distance / 4);
    }
    // How far the recited Ayah's middle is from the middle of the reading area (between the
    // toolbar and the floating player; from 900px the player is a rail along the end edge, and the
    // area reaches the window's bottom), and the calm zone around it where nothing moves.
    const reading = () =>
      page.evaluate(() => {
        const toolbar = document.querySelector(
          'section[aria-label="Reading controls"]',
        ) as HTMLElement;
        const top = toolbar.getBoundingClientRect().bottom;
        const player = document.querySelector('[data-player-docked]') as HTMLElement;
        const bottom = player.hasAttribute('data-player-edge')
          ? window.innerHeight
          : player.getBoundingClientRect().top;
        const ayah = document.querySelector('main [aria-current="true"]') as HTMLElement;
        const box = ayah.getBoundingClientRect();
        return {
          offset: Math.abs(box.top + box.height / 2 - (top + bottom) / 2),
          calm: Math.max(48, (bottom - top) * 0.12),
        };
      });
    // (Sampled often: the test's Ayahs last a second each, as long as a glide, and samples a
    // second apart could each land just as the next Ayah sets off.)
    await expect
      .poll(
        async () => {
          const { offset, calm } = await reading();
          return offset <= calm + 4;
        },
        { intervals: [50], timeout: 10_000 },
      )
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
    // (Sampled often: the test's Ayahs last a second each, as long as a glide, and samples a
    // second apart could each land just as the next Ayah sets off.)
    await expect
      .poll(
        async () => {
          const { offset, calm } = await reading();
          return offset <= calm + 4;
        },
        { intervals: [50], timeout: 10_000 },
      )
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
    // Idle, before anything plays: folded, then open on the range.
    await expect(rangePlay(page)).toBeVisible();
    await expectNoAxeViolations(page);
    await openRange(page);
    await expectNoAxeViolations(page);
    await page.keyboard.press('Escape');
    await playSurah(page, 112);
    await expectHighlights(page, ['bismillah-112', 'ayah-112-1']);
    await bar(page).getByRole('button', { name: 'Pause' }).click();
    await page.mouse.move(5, 5);
    await expect(playerTitle(page)).toHaveAttribute('aria-expanded', 'false');
    await expectNoAxeViolations(page);
    await openPlayer(page);
    await moreControls(page).getByRole('button', { name: 'Queue', exact: true }).click();
    await expect(rangeEnd(page, 'from').getByLabel('Ayah', { exact: true })).toBeVisible();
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
  if (!place) throw new Error('no row');

  // A resting pointer opens it, around the bar's own row, which stays where it was.
  await title.hover();
  await expect(title).toHaveAttribute('aria-expanded', 'true');
  await expect(more.getByRole('button', { name: 'Next Ayah' })).toBeVisible();
  const now = await row.boundingBox();
  expect(now).toMatchObject({ x: place.x, width: place.width, height: place.height });
  expect(now?.y).toBeCloseTo(place.y, 1);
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
  await more.getByRole('button', { name: 'Queue', exact: true }).click();
  await expect(more.getByRole('listitem')).toHaveCount(1);
  // (An empty stretch of the header.)
  await page.getByRole('banner').click({ position: { x: 900, y: 25 } });
  await expect(title).toHaveAttribute('aria-expanded', 'false');
  await expect(more).toBeHidden();
});

/*
 * One surface (the owner's thirty-first pass): the bar grows, in every form; nothing opens beside
 * it. What was under the pointer stays under it, in every frame of the way.
 */
for (const locale of ['en', 'ar'] as const) {
  for (const [form, width, height, playing] of [
    ['the card', 1440, 900, true],
    ['the stack', 1000, 720, true],
    ['the idle bar', 1280, 800, false],
    ['the strip on a phone', 390, 844, true],
    ['the stack beside a phone held sideways', 932, 430, true],
  ] as const) {
    test(`(${locale}) ${form} opens in place, as one surface`, async ({ page, context }) => {
      await mockSources(context);
      await savePreferences(context, { translation: null });
      await page.setViewportSize({ width, height });
      await page.goto(`/${locale}/quran/112/`);
      await hydrated(page);
      if (playing) {
        await playSurah(page, 112, locale);
        await expect(bar(page)).toContainText(surahTitle(locale, 112));
        await bar(page)
          .getByRole('button', { name: message(locale, 'Player.pause'), exact: true })
          .click();
      }
      await page.mouse.move(width / 2, 90);
      const title = playerTitle(page, locale);
      await expect(title).toHaveAttribute('aria-expanded', 'false');
      const rects = () =>
        bar(page).evaluate((section) => {
          const of = (element: Element | null) => {
            const { left, right, top, bottom } = (element as Element).getBoundingClientRect();
            return { left, right, top, bottom };
          };
          return { bar: of(section), row: of(section.querySelector('[data-player-main]')) };
        });
      await expect(moreControls(page, locale)).toBeHidden();
      const folded = await rects();

      // Every frame, from the press until it rests open.
      const frames = bar(page).evaluate(async (section) => {
        const row = section.querySelector('[data-player-main]') as Element;
        const seen: { row: number[]; bar: number[] }[] = [];
        const start = performance.now();
        while (performance.now() - start < 900) {
          await new Promise(requestAnimationFrame);
          const [r, b] = [row.getBoundingClientRect(), section.getBoundingClientRect()];
          seen.push({ row: [r.x, r.y], bar: [b.left, b.right, b.top, b.bottom] });
        }
        return seen;
      });
      await title.click();
      await expect(title).toHaveAttribute('aria-expanded', 'true');
      for (const frame of await frames) {
        // (Within what the browser rounds a centred height to, a 64th of a pixel or two.)
        expect(Math.abs((frame.row[0] ?? 0) - folded.row.left)).toBeLessThan(0.05);
        expect(Math.abs((frame.row[1] ?? 0) - folded.row.top)).toBeLessThan(0.05);
      }
      const open = await rects();
      // Grown around where it was, within the window; still at its own edge.
      expect(open.bar.left).toBeLessThanOrEqual(folded.bar.left + 0.5);
      expect(open.bar.right).toBeGreaterThanOrEqual(folded.bar.right - 0.5);
      expect(open.bar.top).toBeLessThan(folded.bar.top);
      expect(open.bar.bottom).toBeGreaterThanOrEqual(folded.bar.bottom - 0.5);
      expect(open.bar.left).toBeGreaterThanOrEqual(0);
      expect(open.bar.right).toBeLessThanOrEqual(width);
      expect(open.bar.top).toBeGreaterThanOrEqual(0);
      expect(open.bar.bottom).toBeLessThanOrEqual(height);
      if (width >= 900) {
        const [was, is] =
          locale === 'ar' ? [folded.bar.left, open.bar.left] : [folded.bar.right, open.bar.right];
        expect(is).toBeCloseTo(was, 0);
      }

      const inside = await bar(page).evaluate((section) => {
        const all = section.getBoundingClientRect();
        const outside: string[] = [];
        const boxed: string[] = [];
        for (const element of section.querySelectorAll(
          '[data-player-main], fieldset, fieldset *',
        )) {
          const css = getComputedStyle(element);
          // (A photo's ring and a switch's knob are shadows too: what is as wide as a box counts.)
          if (css.boxShadow !== 'none' && element.getBoundingClientRect().width > 100)
            boxed.push(element.className.toString());
          if (element.closest('.sr-only') || !element.matches('button, a, input, select, h3, p'))
            continue;
          const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
          // (What a scrolled column hides is no control outside the bar.)
          const area = element.closest('[data-scroll-area]')?.getBoundingClientRect();
          if (width < 2 || height < 2 || (area && (top >= area.bottom || bottom <= area.top)))
            continue;
          if (left < all.left - 1 || right > all.right + 1)
            outside.push(element.outerHTML.slice(0, 90));
          if (!area && (top < all.top - 1 || bottom > all.bottom + 1))
            outside.push(element.outerHTML.slice(0, 90));
        }
        // No control lies over another.
        const controls = [...section.querySelectorAll('button, a, select, input')].flatMap(
          (one) => {
            const { x, y, width, height } = one.getBoundingClientRect();
            const at = document.elementFromPoint(x + width / 2, y + height / 2);
            const shown =
              one.checkVisibility({ visibilityProperty: true }) && width > 2 && height > 2;
            const area = one.closest('[data-scroll-area]')?.getBoundingClientRect();
            const scrolledOut = area && (y + height / 2 < area.top || y + height / 2 > area.bottom);
            const reached =
              at === one || one.contains(at) || Boolean(at?.contains(one) && at.closest('label'));
            return shown && !scrolledOut && !reached ? [one.outerHTML.slice(0, 120)] : [];
          },
        );
        return { outside, boxed, covered: controls };
      });
      expect(inside.outside).toEqual([]);
      expect(inside.covered).toEqual([]);
      // Nothing in it is a box of its own that floats: the shadow is the bar's alone.
      expect(inside.boxed).toEqual([]);
      if (playing) {
        // One position slider and one volume, whatever the form.
        const seek = bar(page).getByRole('slider', { name: message(locale, 'Player.seek') });
        await expect(seek).toHaveCount(1);
      }
      await expectNoAxeViolations(page);

      // Folded again, it is as it was.
      await page.keyboard.press('Escape');
      await expect(moreControls(page, locale)).toBeHidden();
      await expect.poll(rects).toEqual(folded);
    });
  }
}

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
    // The mini-player's photo is part of the button.
    const photo = await bar(page).locator('[data-player-main] img').boundingBox();
    if (!photo) throw new Error('no photo');
    await page.touchscreen.tap(photo.x + photo.width / 2, photo.y + photo.height / 2);
    await expect(title).toHaveAttribute('aria-expanded', 'true');
  });
});

/* ------------------------------------------------------------------------------------------ */
/* The range: where playing starts and stops, and what happens when it ends                    */
/* ------------------------------------------------------------------------------------------ */

/** The bar's own Play, which plays the range (the owner's tenth pass: no "Play range"). */
const playRange = (page: Page, locale: 'en' | 'ar' = 'en') => rangePlay(page, locale).click();

for (const locale of ['en', 'ar'] as const) {
  test(`(${locale}) a range of Ayahs plays alone, from the first to the last, then stops`, async ({
    page,
    context,
  }) => {
    const problems = watchConsole(page);
    await mockSources(context);
    await page.goto(`/${locale}/quran/67/`);
    await hydrated(page);
    const { from, to } = await openRange(page, locale);
    const ayah = message(locale, 'Range.ayahLabel');
    // Typed in either set of digits.
    await from.getByLabel(ayah, { exact: true }).fill(locale === 'ar' ? '٣' : '3');
    await to.getByLabel(ayah, { exact: true }).fill(locale === 'ar' ? '٥' : '5');
    await expect(rangeSection(page, locale)).toContainText(span([67, 3], [67, 5], locale));
    // Once each, until the listener asks for more; the legacy choices are gone.
    const section = rangeSection(page, locale);
    // Two switches, off; their counts show only once they are on (the owner's twelfth pass).
    for (const kind of ['range', 'verse'] as const) {
      await expect(repeatSwitch(page, kind, locale)).toHaveAttribute('aria-checked', 'false');
      await expect(repeatTimes(page, kind, locale)).toHaveCount(0);
    }
    await repeatSwitch(page, 'range', locale).click();
    await expect(repeatTimes(page, 'range', locale)).toHaveValue('2');
    await repeatSwitch(page, 'range', locale).click();
    await expect(repeatTimes(page, 'range', locale)).toHaveCount(0);
    await expect(section.getByRole('radio')).toHaveCount(0);
    await expect(section.getByRole('button', { name: /queue|قائمة/ })).toHaveCount(0);
    await expect(rangePlay(page, locale)).toHaveAccessibleName(
      span([67, 3], [67, 5], locale, 'playSpan'),
    );
    await playRange(page, locale);

    await page.keyboard.press('Escape');
    // Ayah 3 first (no Bismillah: it belongs to Ayah 1), then 4 and 5, then it stops.
    await expectHighlights(page, ['ayah-67-3', 'ayah-67-4', 'ayah-67-5']);
    await expect(bar(page)).toContainText(locale === 'ar' ? 'الآيات ٣–٥' : 'Ayahs 3–5');
    await expect
      .poll(async () => (await mediaState(page)).state, { timeout: 10_000 })
      .toBe('paused');
    await page.waitForTimeout(1500);
    expect(await highlights(page)).toEqual(['ayah-67-3', 'ayah-67-4', 'ayah-67-5']);
    await expect(page.locator('main [aria-current="true"]')).toHaveCount(0);

    // Play again: the range starts over.
    await forgetHighlights(page);
    await bar(page)
      .getByRole('button', { name: message(locale, 'Player.play'), exact: true })
      .click();
    await expectHighlights(page, ['ayah-67-3']);
    expect(problems).toEqual([]);
  });
}

test('Repeat range 2: two Ayahs twice, then it stops; the seek bar covers only them', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  await page.goto('/en/quran/67/');
  await hydrated(page);
  const { from, to } = await openRange(page);
  await from.getByLabel('Ayah', { exact: true }).fill('3');
  await to.getByLabel('Ayah', { exact: true }).fill('4');
  const times = await repeatOn(page, 'range');
  await expect(times.getByRole('option')).toHaveText([
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    '∞',
  ]);
  await times.selectOption('2');
  await playRange(page);
  await expectHighlights(page, ['ayah-67-3', 'ayah-67-4', 'ayah-67-3', 'ayah-67-4'], 15_000);
  // Mocked timings: Ayah 3 starts at 3 s, Ayah 4 ends at 4.8 s.
  await openPlayer(page);
  await expect(bar(page).getByRole('slider', { name: 'Position' })).toHaveAttribute('max', '1');
  await expect.poll(async () => (await mediaState(page)).state, { timeout: 10_000 }).toBe('paused');
  await page.waitForTimeout(1500);
  expect(await highlights(page)).toEqual(['ayah-67-3', 'ayah-67-4', 'ayah-67-3', 'ayah-67-4']);
  // The count is kept on this device, for the next range.
  await page.reload();
  await hydrated(page);
  await openPlayer(page);
  await expect(repeatSwitch(page, 'range')).toHaveAttribute('aria-checked', 'true');
  await expect(repeatTimes(page, 'range')).toHaveValue('2');
  expect(problems).toEqual([]);
});

test('Repeat verse 3: each Ayah of the range three times, then the next; then it stops', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  await savePreferences(context, { ayahDisplay: 'lines' });
  await page.goto('/en/quran/67/');
  await hydrated(page);
  const { from, to } = await openRange(page);
  await from.getByLabel('Ayah', { exact: true }).fill('3');
  await to.getByLabel('Ayah', { exact: true }).fill('4');
  const verse = await repeatOn(page, 'verse');
  await verse.selectOption('3');
  await playRange(page);
  await expectHighlights(page, ['ayah-67-3']);
  const started = Date.now();
  // While it plays, which time through the Ayah this is ("1 of 3"…).
  await expect(rangeSection(page)).toContainText(/[123] of 3/);
  // Each Ayah runs 0.8 s: three times each is 4.8 s at least, where once each was 1.8 s.
  await expect.poll(async () => (await mediaState(page)).state, { timeout: 15_000 }).toBe('paused');
  expect(Date.now() - started).toBeGreaterThan(3500);
  // A repeated Ayah stays the one highlighted: it is highlighted once, then the next.
  expect(await highlights(page)).toEqual(['ayah-67-3', 'ayah-67-4']);
  expect(problems).toEqual([]);
});

test('the range edited while it plays: what plays follows it, without starting over', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  await page.goto('/en/quran/67/');
  await hydrated(page);
  const { from, to } = await openRange(page);
  await from.getByLabel('Ayah', { exact: true }).fill('3');
  await playRange(page);
  await expectHighlights(page, ['ayah-67-3']);
  // The end moved to Ayah 8 while Ayah 3 or 4 is recited: it plays on, and stops after 8.
  await to.getByLabel('Ayah', { exact: true }).fill('8');
  await expect(bar(page)).toContainText('Ayahs 3–8', { timeout: 5000 });
  await expect.poll(async () => (await mediaState(page)).state, { timeout: 15_000 }).toBe('paused');
  expect(await highlights(page)).toEqual([
    'ayah-67-3',
    'ayah-67-4',
    'ayah-67-5',
    'ayah-67-6',
    'ayah-67-7',
    'ayah-67-8',
  ]);
  // A start after the Ayah being recited: the range plays from its new start.
  await forgetHighlights(page);
  await bar(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expectHighlights(page, ['ayah-67-3']);
  await from.getByLabel('Ayah', { exact: true }).fill('20');
  await to.getByLabel('Ayah', { exact: true }).fill('22');
  await expect(bar(page)).toContainText('Ayahs 20–22', { timeout: 5000 });
  await expect
    .poll(async () => (await highlights(page)).includes('ayah-67-20'), { timeout: 10_000 })
    .toBe(true);
  // Straight there: nothing between the range's old Ayahs and its new start.
  const heard = await highlights(page);
  expect(
    heard.slice(0, heard.indexOf('ayah-67-20')).every((id) => /^ayah-67-[3-8]$/.test(id)),
  ).toBe(true);
  expect(problems).toEqual([]);
});

test('a page that spans two Surahs: queued one item per Surah, played in order, then stops', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  await page.goto('/en/quran/62/');
  await hydrated(page);
  const { from, to } = await openRange(page);
  // Pages: the range becomes the pages it was on, Al-Jumu'a 1 on page 553 to its end on 554.
  await rangeDivision(page).selectOption('page');
  await expect(from.getByLabel('Page')).toHaveValue('553');
  await expect(to.getByLabel('Page')).toHaveValue('554');
  // Page 554 of the Madina Mushaf: Al-Jumu'a 9 to Al-Munaafiqoon 4 (Tanzil's metadata).
  await from.getByLabel('Page').fill('554');
  await expect(rangeSection(page)).toContainText(`${span([62, 9], [63, 4])} · 7 Ayahs`);
  await playRange(page);
  await expectHighlights(page, ['ayah-62-9', 'ayah-62-10', 'ayah-62-11']);

  // Ayah 11 is the Surah's last: this item plays to the end of its file (here, the mock's silence).
  const panel = await openPlayer(page);
  await bar(page).getByRole('slider', { name: 'Position' }).press('End');
  // Then Al-Munaafiqoon from its start, Bismillah included, to Ayah 4, and no further.
  await expect(bar(page)).toContainText('Surah Al-Munaafiqoon', { timeout: 10_000 });
  await expect(bar(page)).toContainText('Your range · Ayahs 1–4');
  await panel.getByRole('button', { name: 'Queue', exact: true }).click();
  const items = panel.getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText('Your range · Ayahs 9–11');
  await expect.poll(async () => (await mediaState(page)).state, { timeout: 15_000 }).toBe('paused');
  await expect(items).toHaveCount(2);
  expect(problems).toEqual([]);
});

test('a recording that cannot start at an Ayah: the range says which one plays instead', async ({
  page,
  context,
}) => {
  await mockSources(context);
  // Al-Minshawi's teaching recording: no Ayah timings, no per-Ayah files.
  await savePreferences(context, { recitation: 'muhammad-minshawi/r3' });
  await page.goto('/en/quran/67/');
  await hydrated(page);
  const { from, to } = await openRange(page);
  const section = rangeSection(page);
  // The whole Surah, which it has: nothing to say, and the bar names it.
  await expect(section).toContainText(span([67, 1], [67, 30]));
  await expect(section).not.toContainText('This recording');
  await expect(bar(page)).toContainText('Mohammed Siddiq Al-Minshawi');
  await from.getByLabel('Ayah', { exact: true }).fill('3');
  await to.getByLabel('Ayah', { exact: true }).fill('5');
  await expect(section).toContainText(
    message('en', 'Range.notExact', {
      reciter: 'Mohammed Siddiq Al-Minshawi, Teaching (Muallim)',
      surah: 'Al-Mulk',
      other: 'Mohammed Siddiq Al-Minshawi, Murattal',
    }),
  );
  await playRange(page);
  await expectHighlights(page, ['ayah-67-3']);
  // The subtitle: the reciter first (shown under the title even while folded), then the Ayahs.
  await expect(playerTitle(page)).toHaveAccessibleName(/Mohammed Siddiq Al-Minshawi Ayahs 3–5/);
});

test('a VBR recording plays a range that starts with its file, then stops at its end', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await savePreferences(context, { recitation: 'abdullah-juhani/r1' });
  await page.goto('/en/quran/67/');
  await hydrated(page);
  const { from, to } = await openRange(page);
  const section = rangeSection(page);
  const inexact = /This recording \(Abdullah Al-Johany\) can't start or stop at an Ayah/;
  await to.getByLabel('Ayah', { exact: true }).fill('2');
  await expect(section).toContainText(span([67, 1], [67, 2]));
  await expect(section).not.toContainText(inexact);
  await to.getByLabel('Ayah', { exact: true }).fill('5');
  await from.getByLabel('Ayah', { exact: true }).fill('3');
  await expect(section).toContainText(inexact);
  await from.getByLabel('Ayah', { exact: true }).fill('1');
  await to.getByLabel('Ayah', { exact: true }).fill('2');
  await expect(section).not.toContainText(inexact);
  await playRange(page);
  // From the file's start: the Bismillah, Ayah 1, Ayah 2, and the end found from the timings.
  await expectHighlights(page, ['bismillah-67', 'ayah-67-1', 'ayah-67-2']);
  await expect.poll(async () => (await mediaState(page)).state, { timeout: 10_000 }).toBe('paused');
  await page.waitForTimeout(1000);
  expect(await highlights(page)).toEqual(['bismillah-67', 'ayah-67-1', 'ayah-67-2']);
});
