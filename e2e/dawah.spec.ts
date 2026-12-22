import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { bar, digits, hydrated, mediaState, message, playSurah } from './helpers';
import { library, mockLibrary, mockYoutube, player, videoId } from './mock-dawah';
import { mockSources } from './mock-sources';

/*
 * The Dawah section (spec §4.8; the owner's twenty-fourth pass). The hub and the scholars' pages
 * are built with the real library; searching and watching are tested on a made-up one
 * (mock-dawah.ts), and YouTube is never asked for anything.
 */

type Locale = 'en' | 'ar';
const { scholars } = JSON.parse(readFileSync('content/dawah/scholars.json', 'utf8')) as {
  scholars: { id: string; name: Record<Locale, string>; channels: { id: string }[] }[];
};
const field = (page: Page, locale: Locale = 'en') =>
  page.getByRole('searchbox', { name: message(locale, 'Dawah.searchLabel') });
const filter = (page: Page, name: 'scholar' | 'type') =>
  page.getByRole('combobox', { name: message('en', `Dawah.${name}`) });
const status = (page: Page) => page.locator('main p[role="status"]');
const rows = (page: Page) => page.locator('main li > a[href*="/dawah/watch/"]');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const watch = (locale: Locale, id: string, list = '') =>
  `/${locale}/dawah/watch/?v=${id}${list && `&list=${list}`}`;
const play = (page: Page, title: string) =>
  page.getByRole('button', { name: message('en', 'Dawah.play', { title }), exact: true });
const titleOf = (id: string) => library.videos.find((v) => v.id === id)?.title.ar ?? '';

for (const locale of ['en', 'ar'] as const) {
  test(`(${locale}) from the header to the hub and a scholar, asking nothing of Google`, async ({
    page,
  }) => {
    const asked = await mockYoutube(page.context());
    const problems = watchConsole(page);
    await page.goto(`/${locale}/`);
    const link = page
      .locator('body > header')
      .getByRole('link', { name: message(locale, 'Header.dawah') });
    await link.click();
    await expect(page).toHaveURL(`/${locale}/dawah/`);
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(heading(page)).toHaveText(message(locale, 'Dawah.title'));
    await expect(field(page, locale)).toBeVisible();
    await expectNoAxeViolations(page);

    for (const scholar of scholars) {
      await page.goto(`/${locale}/dawah/`);
      const card = page.locator(`main a[href$="/dawah/scholars/${scholar.id}/"]`);
      await expect(card).toContainText(scholar.name[locale]);
      await card.click();
      await expect(page).toHaveURL(`/${locale}/dawah/scholars/${scholar.id}/`);
      await expect(heading(page)).toHaveText(scholar.name[locale]);
      // Every channel of theirs on one page.
      for (const { id } of scholar.channels)
        await expect(
          page.locator(`main a[href="https://www.youtube.com/channel/${id}"]`).first(),
        ).toBeVisible();
      await expectNoAxeViolations(page);
    }
    expect(asked).toEqual([]);
    expect(problems).toEqual([]);
  });
}

test('search and filters, held in the address; "back" returns to the same place', async ({
  page,
}) => {
  await mockLibrary(page.context());
  const problems = watchConsole(page);
  await page.goto('/en/dawah/');
  await hydrated(page, 'input[type="search"]');
  // Any spelling of a letter, no marks: "الاولي" is "الأولى".
  await field(page).fill('الاولي');
  await expect(status(page)).toHaveText('69 videos');
  await expect(page).toHaveURL(/\?q=/);
  // Whatever kinds the real library has, the made-up one has too.
  await field(page).fill('');
  const kind = await filter(page, 'type').locator('option').last().getAttribute('value');
  await filter(page, 'type').selectOption(kind ?? '');
  await expect(page).toHaveURL(`/en/dawah/?type=${kind}`);
  await expect(status(page)).toHaveText(/^[1-9]\d* videos?/);

  await page.goto('/en/dawah/?type=book-explanation');
  await expect(status(page)).toHaveText('16 videos, 1 playlist');
  await expect(page.locator('main a[href*="/dawah/list/?id=PLtest-book-1"]').first()).toContainText(
    'كتاب الاختبار',
  );

  // Both hosts of a show have it, beside what is theirs alone.
  await page.goto('/en/dawah/?scholar=second');
  await expect(status(page)).toHaveText('10 videos, 1 playlist');
  await page.goto('/en/dawah/?scholar=second&type=podcast');
  await expect(status(page)).toHaveText('4 videos, 1 playlist');
  await expect(rows(page).first()).toContainText('First, Second');

  await page.goto('/en/dawah/?type=all');
  await expect(rows(page)).toHaveCount(30);
  await page.getByRole('button', { name: message('en', 'Dawah.more') }).click();
  await expect(rows(page)).toHaveCount(60);
  await rows(page).nth(45).scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => scrollY);
  await rows(page).nth(45).click();
  await expect(page).toHaveURL(/\/dawah\/watch\/\?v=/);
  await expect(heading(page)).not.toHaveText('');
  expect(await page.evaluate(() => scrollY)).toBeLessThan(100);
  await page.goBack();
  await expect(rows(page)).toHaveCount(60);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y - 60);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(y + 60);

  await page.goto('/en/dawah/?q=zzqx');
  await expect(page.getByText(message('en', 'Dawah.empty'))).toBeVisible();
  await page.getByRole('button', { name: message('en', 'Dawah.clear') }).click();
  await expect(page).toHaveURL('/en/dawah/');
  await expect(field(page)).toBeFocused();
  expect(problems).toEqual([]);
});

test('a video asks nothing of Google until Play, and says which playlist it is in', async ({
  page,
}) => {
  await mockLibrary(page.context());
  const asked = await mockYoutube(page.context());
  const problems = watchConsole(page);
  const id = videoId('a', 6);
  const files: string[] = [];
  page.on('request', (request) => files.push(new URL(request.url()).pathname));
  await page.goto(watch('en', id));
  await expect(heading(page)).toHaveText(titleOf(id));
  // In two playlists: the book's explanation says most, the other is named below.
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('شرح كتاب الاختبار');
  await expect(page.locator('main')).toContainText('Book: كتاب الاختبار');
  await expect(page.locator('main')).toContainText('15 of 16');
  await expect(page.getByRole('link', { name: 'خواطر متفرقة' })).toBeVisible();
  await expect(page).toHaveTitle(message('en', 'Dawah.documentTitle', { title: titleOf(id) }));
  await expectNoAxeViolations(page);
  await expect(page.locator('iframe')).toHaveCount(0);
  expect(asked).toEqual([]);

  await play(page, titleOf(id)).click();
  await expect(page.locator('iframe')).toHaveAttribute(
    'src',
    new RegExp(`^https://www\\.youtube-nocookie\\.com/embed/${id}\\?`),
  );
  await expect(player(page).locator('#told')).toContainText('listening');
  expect(new Set(asked.map((url) => new URL(url).host))).toEqual(
    new Set(['www.youtube-nocookie.com']),
  );

  // Next, in the playlist's own order; the focus goes to the video, and nothing plays by itself.
  await page.getByRole('link', { name: message('en', 'Dawah.next'), exact: true }).click();
  await expect(heading(page)).toHaveText(titleOf(videoId('a', 5)));
  await expect(heading(page)).toBeFocused();
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(page.locator('main')).toContainText('16 of 16');
  // Its own small files, never the whole library.
  expect(files).toContain('/data/dawah/lists/PLtest-book-1.json');
  expect(files).not.toContain('/data/dawah/catalog.json');
  expect(problems).toEqual([]);
});

test('one sound at a time: a video and a recitation give way to each other', async ({ page }) => {
  await mockSources(page.context());
  await mockLibrary(page.context());
  await mockYoutube(page.context());
  await page.goto('/en/quran/1/');
  await hydrated(page);
  await playSurah(page, 1);
  await expect.poll(() => mediaState(page)).toMatchObject({ state: 'playing' });
  // On to the video by links, so the recitation goes on.
  const id = videoId('a', 1);
  await page.locator('body > header').getByRole('link', { name: 'Dawah' }).click();
  await expect(page).toHaveURL('/en/dawah/');
  await field(page).fill(titleOf(id));
  await expect(rows(page).first()).toContainText(titleOf(id));
  await rows(page).first().click();
  await expect(heading(page)).toHaveText(titleOf(id));
  await expect.poll(() => mediaState(page)).toMatchObject({ state: 'playing' });

  await play(page, titleOf(id)).click();
  await expect.poll(() => mediaState(page)).toMatchObject({ state: 'paused' });
  await expect(player(page).locator('#told')).toContainText('listening');
  await expect(player(page).locator('#told')).not.toContainText('pauseVideo');

  await bar(page)
    .getByRole('button', { name: message('en', 'Player.play'), exact: true })
    .first()
    .click();
  await expect.poll(() => mediaState(page)).toMatchObject({ state: 'playing' });
  await expect(player(page).locator('#told')).toContainText('pauseVideo');
  // Resumed in YouTube's own controls: the recitation gives way again.
  await player(page).locator('body').click();
  await expect.poll(() => mediaState(page)).toMatchObject({ state: 'paused' });
});

test('a show has every host, and its page lists the episodes', async ({ page }) => {
  await mockLibrary(page.context());
  const problems = watchConsole(page);
  await page.goto('/en/dawah/list/?id=shared-show');
  await expect(heading(page)).toHaveText('برنامج مشترك');
  await expect(page.getByRole('link', { name: 'First', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Second', exact: true })).toBeVisible();
  await expect(rows(page)).toHaveCount(4);
  // Its own channel, and that not all of it is here.
  await expect(
    page.locator(`main a[href="https://www.youtube.com/channel/UC${'s'.repeat(22)}"]`),
  ).toContainText('البرنامج المشترك');
  await expect(page.getByText(message('en', 'Dawah.partial'))).toBeVisible();
  await expectNoAxeViolations(page);
  await rows(page).first().click();
  const steps = page.getByRole('navigation', { name: message('en', 'Dawah.stepsLabel') });
  await expect(steps.getByRole('link')).toHaveText([message('en', 'Dawah.next')]);
  await expect(steps).toBeVisible();
  await page.goto(watch('en', 'nothing-her'));
  await expect(page.getByText(message('en', 'Dawah.notFound'))).toBeVisible();
  await page.goto('/en/dawah/list/?id=../updates');
  await expect(page.getByText(message('en', 'Dawah.listNotFound'))).toBeVisible();
  expect(problems).toEqual([]);
  // A list has a file of its own: one that isn't here is a file that isn't, and said as such.
  await page.goto('/en/dawah/list/?id=PLnot-here');
  await expect(page.getByText(message('en', 'Dawah.listNotFound'))).toBeVisible();
  await expect(page.getByRole('button', { name: message('en', 'Dawah.retry') })).toHaveCount(0);
});

test('a video its channel keeps to YouTube has no player, only the way there', async ({ page }) => {
  await mockLibrary(page.context());
  const id = videoId('a', 2);
  await page.goto(watch('en', id));
  await expect(page.getByText(message('en', 'Dawah.noEmbed'))).toBeVisible();
  await expect(play(page, titleOf(id))).toHaveCount(0);
  await expect(page.locator(`main a[href="https://www.youtube.com/watch?v=${id}"]`)).toBeVisible();
});

test('the address goes along to the other language', async ({ page }) => {
  await mockLibrary(page.context());
  const id = videoId('a', 6);
  await page.goto(watch('en', id, 'PLtest-list-1'));
  await expect(page.locator('main')).toContainText('2 of 3');
  await page.getByRole('link', { name: 'العربية' }).click();
  await expect(page).toHaveURL(watch('ar', id, 'PLtest-list-1'));
  await expect(page.locator('main')).toContainText(`${digits(2, 'ar')} من ${digits(3, 'ar')}`);
});

test("the videos' pictures come only for those who turn them on", async ({ page }) => {
  const asked = await mockYoutube(page.context());
  await page.goto('/en/dawah/');
  await hydrated(page, '[role="switch"]');
  const pictures = page.getByRole('switch', { name: message('en', 'Dawah.pictures') });
  await expect(pictures).toHaveAttribute('aria-checked', 'false');
  expect(asked).toEqual([]);
  await pictures.click();
  await expect(page.locator('main img[src^="https://i.ytimg.com/vi/"]').first()).toBeVisible();
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await page.reload();
  await expect(pictures).toHaveAttribute('aria-checked', 'true');
});

test('a mark on "Dawah" when something came since the last visit, and never before a first', async ({
  page,
}) => {
  const mark = page.locator('body > header [data-dawah-new]');
  await page.goto('/en/');
  await hydrated(page, 'button');
  await expect(mark).toHaveCount(0);

  await page.evaluate(() =>
    localStorage.setItem('suhuf.dawah', JSON.stringify({ seen: '2001-01-01' })),
  );
  await page.reload();
  await expect(mark).toBeVisible();
  const link = page.locator('body > header').getByRole('link', { name: 'Dawah (new videos)' });
  await link.click();
  // Seen: the mark goes, and what is new is said on the page.
  await expect(mark).toHaveCount(0);
  await expect(page.locator('main')).toContainText('New since your last visit:');
  await expect(rows(page).first()).toContainText(message('en', 'Dawah.new'));
  await page.reload();
  await expect(heading(page)).toBeVisible();
  await expect(page.getByText('New since your last visit:')).toHaveCount(0);

  // Not for someone who doesn't want it.
  await page.getByRole('switch', { name: message('en', 'Dawah.updatesMark') }).click();
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('suhuf.dawah') ?? '{}');
    localStorage.setItem('suhuf.dawah', JSON.stringify({ ...saved, seen: '2001-01-01' }));
  });
  await page.goto('/en/');
  await hydrated(page, 'button');
  await expect(mark).toHaveCount(0);
});

test('the feeds: well formed, one for all and one for each scholar', async ({ page, request }) => {
  await page.goto('/en/dawah/');
  for (const path of ['/feeds/dawah.xml', ...scholars.map((s) => `/feeds/dawah-${s.id}.xml`)]) {
    const response = await request.get(path);
    expect(response.headers()['content-type']).toContain('xml');
    const feed = await page.evaluate(
      (xml) => {
        const parsed = new DOMParser().parseFromString(xml, 'application/xml');
        return {
          broken: parsed.querySelector('parsererror')?.textContent ?? null,
          title: parsed.querySelector('feed > title')?.textContent,
          entries: [...parsed.querySelectorAll('entry')].map((entry) => ({
            title: entry.querySelector('title')?.textContent,
            href: entry.querySelector('link')?.getAttribute('href'),
            authors: entry.querySelectorAll('author > name').length,
          })),
        };
      },
      await response.text(),
    );
    expect(feed.broken).toBeNull();
    expect(feed.title).toBeTruthy();
    expect(feed.entries.length).toBeGreaterThan(0);
    for (const entry of feed.entries) {
      expect(entry.title).toBeTruthy();
      expect(entry.href).toMatch(/^https:\/\//);
      expect(entry.authors).toBeGreaterThan(0);
    }
  }
});

test("the library that can't be loaded says so, and is asked for again", async ({ page }) => {
  let broken = true;
  await page.route('**/data/dawah/lists/*.json', (route) =>
    broken ? route.abort() : route.fallback(),
  );
  await mockLibrary(page.context());
  await page.goto('/en/dawah/list/?id=shared-show');
  await expect(page.getByText(message('en', 'Dawah.loadFailed'))).toBeVisible();
  broken = false;
  await page.getByRole('button', { name: message('en', 'Dawah.retry') }).click();
  await expect(heading(page)).toHaveText('برنامج مشترك');
});
