import { readFileSync } from 'node:fs';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { bar, hydrated, message, openPlayer, savePreferences, surahTitle } from './helpers';
import { mockSources } from './mock-sources';

/*
 * My Library (spec §3.2 journeys 3 and 4, §4.6): bookmarks, playlists, listening history and the
 * backup, kept in the browser's IndexedDB. Audio is mocked (e2e/mock-sources.ts).
 */

const RECITER_READY = 'button[aria-pressed]';

/** The library page, once it has read the database. */
async function openLibrary(page: Page, locale: 'en' | 'ar' = 'en') {
  await page.goto(`/${locale}/library/`);
  await expect(
    page.getByRole('heading', { name: message(locale, 'Library.playlistsTitle') }),
  ).toBeVisible();
}

/** Adds a Surah from a reciter's page to a playlist, making the playlist if it isn't there yet. */
async function addToPlaylist(page: Page, surah: string, playlist: string) {
  await page.getByRole('button', { name: `Add ${surah} to a playlist` }).click();
  const dialog = page.getByRole('dialog', { name: 'Add to a playlist' });
  await expect(dialog.getByRole('heading', { name: 'Your playlists' })).toBeVisible();
  const existing = dialog.getByRole('button', { name: new RegExp(`^${playlist}`) });
  if ((await existing.count()) > 0) await existing.click();
  else {
    await dialog.getByLabel('New playlist').fill(playlist);
    await dialog.getByRole('button', { name: 'Create and add' }).click();
  }
  await expect(dialog).toBeHidden();
}

/** The Reciters column's "Your reciter", there once the recordings catalog has arrived. */
const yourReciter = (page: Page) =>
  page.locator('#reciters-panel').getByRole('region', { name: 'Your reciter' });

test('journey 3: an Ayah bookmarked, the tab closed and opened again: still bookmarked', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  // One Ayah per line (each with its actions), without a translation: one arriving late would move
  // the Ayahs under the pointer.
  await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
  await page.goto('/en/quran/67/');
  await hydrated(page);
  // The recordings catalog has arrived (the Reciters column names the reciter), so "Play from
  // here" has joined each Ayah's actions and the bookmark won't move under the pointer.
  await expect(yourReciter(page)).toBeVisible();
  const ayah = page.locator('#ayah-67-3');
  await ayah.hover();
  const bookmark = ayah.getByRole('button', { name: 'Bookmark' });
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
  await bookmark.click();
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Saved to My Library' })).toBeVisible();
  await page.close();

  const again = await context.newPage();
  await again.goto('/en/quran/67/');
  await hydrated(again);
  await expect(
    again.locator('#ayah-67-3').getByRole('button', { name: 'Bookmark' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    again.locator('#ayah-67-4').getByRole('button', { name: 'Bookmark' }),
  ).toHaveAttribute('aria-pressed', 'false');

  // Listed in My Library, with a link back to the Ayah; removing it there unpresses it here.
  await openLibrary(again);
  const link = again.getByRole('link', { name: 'Al-Mulk 67:3' });
  await expect(link).toHaveAttribute('href', /^\/en\/quran\/67\/?#ayah-3$/);
  await again.getByRole('button', { name: 'Remove Al-Mulk 67:3' }).click();
  await expect(link).toHaveCount(0);
  await again.goto('/en/quran/67/');
  await hydrated(again);
  await expect(
    again.locator('#ayah-67-3').getByRole('button', { name: 'Bookmark' }),
  ).toHaveAttribute('aria-pressed', 'false');
  expect(problems).toEqual([]);
});

test('what is saved survives closing the browser', async ({ page, context, browser }, info) => {
  await page.goto('/en/quran/18/');
  await hydrated(page);
  await page.locator('#surah-18').getByRole('button', { name: 'Bookmark this Surah' }).click();
  await expect(
    page.locator('#surah-18').getByRole('button', { name: 'Bookmark this Surah' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/en/reciters/mahmoud-husary/');
  await hydrated(page, RECITER_READY);
  await page.getByRole('button', { name: 'Favorite' }).click();
  await expect(page.getByRole('button', { name: 'Favorite' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await addToPlaylist(page, 'Al-Kahf', 'Friday');

  // A new browser context from the saved state is a browser started again.
  const state = await context.storageState({ indexedDB: true });
  await context.close();
  const restarted = await (browser as Browser).newContext({
    storageState: state,
    baseURL: info.project.use.baseURL,
  });
  const later = await restarted.newPage();
  await openLibrary(later);
  await expect(later.getByRole('heading', { name: 'Friday' })).toBeVisible();
  await expect(later.getByText('1 item', { exact: true })).toBeVisible();
  await expect(later.getByRole('link', { name: /Al-Kahf/ }).first()).toBeVisible();
  await expect(later.getByRole('link', { name: 'Mahmoud Khalil Al-Hussary' })).toBeVisible();
  await restarted.close();
});

test('journey 4: a playlist of three Surahs from two reciters plays through, in its order', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  await page.goto('/en/reciters/mishary-alafasy/');
  await hydrated(page, RECITER_READY);
  await addToPlaylist(page, 'Al-Ikhlaas', 'Evening');
  await addToPlaylist(page, 'An-Naas', 'Evening');
  await page.goto('/en/reciters/muhammad-minshawi/');
  await hydrated(page, RECITER_READY);
  await addToPlaylist(page, 'Al-Falaq', 'Evening');

  await openLibrary(page);
  await expect(page.getByText('3 items', { exact: true })).toBeVisible();
  // Reorder: Al-Falaq before An-Naas.
  await page.getByRole('button', { name: 'Edit Evening' }).click();
  await page.getByRole('button', { name: 'Move Al-Falaq up' }).click();
  const items = page.locator('main ol > li');
  await expect(items).toHaveText([/Al-Ikhlaas.*Mishary/, /Al-Falaq.*Minshawi/, /An-Naas.*Mishary/]);

  await page.getByRole('button', { name: 'Play Evening' }).click();
  await expect(bar(page)).toContainText(surahTitle('en', 112));
  await expect(bar(page)).toContainText('Mishary Alafasi');
  const panel = await openPlayer(page);
  // The seek bar works once the file's length is known (it is disabled until then).
  const seek = panel.getByRole('slider', { name: 'Position' });
  await expect(seek).toBeEnabled();
  await seek.press('End');
  await expect(bar(page)).toContainText(surahTitle('en', 113), { timeout: 10_000 });
  await expect(bar(page)).toContainText('Mohammed Siddiq Al-Minshawi');
  await expect(seek).toBeEnabled();
  await seek.press('End');
  await expect(bar(page)).toContainText(surahTitle('en', 114), { timeout: 10_000 });
  await expect(bar(page)).toContainText('Mishary Alafasi');
  expect(problems).toEqual([]);
});

test('the queue saved as a playlist, and a recording bookmarked from the player', async ({
  page,
  context,
}) => {
  await mockSources(context);
  await page.goto('/en/quran/112/');
  await hydrated(page);
  await page.getByRole('button', { name: 'Listen to Surah Al-Ikhlaas' }).click();
  await expect(bar(page)).toContainText(surahTitle('en', 112));
  // Al-Falaq is on the same Mushaf page, under its own title.
  await page.locator('#surah-113').getByRole('button', { name: 'Add to queue' }).click();
  const panel = await openPlayer(page);
  await panel.getByRole('button', { name: 'Bookmark this recitation' }).click();
  await expect(panel.getByRole('button', { name: 'Bookmark this recitation' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await panel.getByRole('button', { name: 'Queue' }).click();
  await panel.getByRole('button', { name: 'Save as a playlist' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save the queue as a playlist' });
  await dialog.getByLabel('New playlist').fill('Twice');
  await dialog.getByRole('button', { name: 'Create and add' }).click();
  await expect(dialog).toBeHidden();
  await page.keyboard.press('Escape');

  await openLibrary(page);
  await expect(page.getByRole('heading', { name: 'Twice' })).toBeVisible();
  await expect(page.getByText('2 items', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recitations' })).toBeVisible();
  // The bookmarked recording, playable from the library (and the history has the Surah too).
  await expect(
    page.getByRole('button', { name: 'Continue Al-Ikhlaas, recited by Mishary Alafasi' }),
  ).toHaveCount(2);
  await page.getByRole('button', { name: 'Edit Twice' }).click();
  await expect(page.locator('main ol > li')).toHaveText([/Al-Ikhlaas/, /Al-Falaq/]);
});

test('continue listening: the home page resumes a Surah where it stopped', async ({
  page,
  context,
}) => {
  const problems = watchConsole(page);
  await mockSources(context);
  await page.goto('/en/quran/67/');
  await hydrated(page);
  await page.getByRole('button', { name: 'Listen to Surah Al-Mulk' }).click();
  await expect(page.locator('#ayah-67-3[aria-current="true"]')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Pause Surah Al-Mulk' }).click();

  // To the home page within the site (the history is written as the player saves its place).
  await page.getByRole('link', { name: /home$/ }).click();
  await expect(page).toHaveURL(/\/en\/$/);
  const section = page.getByRole('region', { name: 'Continue listening' });
  await expect(section).toContainText('Al-Mulk');
  await expect(section).toContainText(/Mishary Alafasi · Stopped at 0:0[3-9]/);
  await section
    .getByRole('button', { name: 'Continue Al-Mulk, recited by Mishary Alafasi' })
    .click();
  await expect(bar(page)).toContainText(surahTitle('en', 67));
  const panel = await openPlayer(page);
  // It goes on from where it stopped, not from the start.
  await expect
    .poll(async () => Number(await panel.getByRole('slider', { name: 'Position' }).inputValue()))
    .toBeGreaterThanOrEqual(3);
  expect(problems).toEqual([]);
});

test('a backup: saved, loaded again; a file that is not one is refused and changes nothing', async ({
  page,
  context,
}) => {
  // One Ayah per line, without a translation: one arriving late would move the Ayahs under the
  // pointer.
  await savePreferences(context, { translation: null, ayahDisplay: 'lines' });
  await page.goto('/en/quran/1/');
  await hydrated(page);
  // The recordings catalog has arrived, so "Play from here" has joined each Ayah's actions and the
  // bookmark won't move under the pointer.
  await expect(yourReciter(page)).toBeVisible();
  await page.locator('#ayah-1-5').hover();
  await page.locator('#ayah-1-5').getByRole('button', { name: 'Bookmark' }).click();
  await expect(page.locator('#ayah-1-5').getByRole('button', { name: 'Bookmark' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await openLibrary(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save a backup' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^suhuf-library-\d{4}-\d{2}-\d{2}\.json$/);
  const saved = JSON.parse(readFileSync(await file.path(), 'utf8'));
  expect(saved).toMatchObject({ format: 'suhuf-library', version: 1 });
  expect(saved.bookmarks).toEqual([
    expect.objectContaining({ key: 'ayah:1:5', kind: 'ayah', surah: 1, ayah: 5 }),
  ]);

  const input = page.locator('input[type="file"]');
  const status = page
    .locator('section', { has: page.getByRole('heading', { name: 'Backup' }) })
    .getByRole('status');
  const load = (name: string, text: string) =>
    input.setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });

  await load('notes.txt', 'not json at all');
  await expect(status).toHaveText(message('en', 'Library.problems.not-json'));
  await load('other.json', '{"hello": "world"}');
  await expect(status).toHaveText(message('en', 'Library.problems.not-a-backup'));
  // One invented entry (Al-Fatiha has 7 Ayahs) and the whole file is refused.
  const invented = {
    ...saved,
    bookmarks: [
      { kind: 'surah', surah: 36, created: 1 },
      { kind: 'ayah', surah: 1, ayah: 300, created: 1 },
    ],
  };
  await load('invented.json', JSON.stringify(invented));
  await expect(status).toHaveText(message('en', 'Library.problems.invalid-entries'));
  await expect(page.locator('main a[href*="/quran/36"]')).toHaveCount(0);

  // The real backup, after removing the bookmark: it comes back.
  await page.getByRole('button', { name: 'Remove Al-Faatiha 1:5' }).click();
  await expect(page.getByRole('link', { name: 'Al-Faatiha 1:5' })).toHaveCount(0);
  await load('backup.json', JSON.stringify(saved));
  await expect(status).toHaveText(
    message('en', 'Library.imported', { bookmarks: '1', playlists: '0' }),
  );
  await expect(page.getByRole('link', { name: 'Al-Faatiha 1:5' })).toBeVisible();
});

test.describe('accessibility', () => {
  for (const locale of ['ar', 'en'] as const) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`/${locale}/library/ in ${colorScheme}, with saved things: no axe violations`, async ({
        page,
      }) => {
        const problems = watchConsole(page);
        await page.emulateMedia({ colorScheme });
        await page.goto(`/${locale}/reciters/mishary-alafasy/`);
        await hydrated(page, RECITER_READY);
        await page.getByRole('button', { name: message(locale, 'Library.favorite') }).click();
        await openLibrary(page, locale);
        await page.getByRole('textbox').first().fill('One');
        await page.getByRole('button', { name: message(locale, 'Library.create') }).click();
        await expect(page.getByRole('heading', { name: 'One' })).toBeVisible();
        await expectNoAxeViolations(page);
        expect(problems).toEqual([]);
      });
    }
  }
});
