import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { getDawah } from '../src/lib/dawah/data';
import { type Arrival, isShort } from '../src/lib/dawah/model';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { bar, digits, hydrated, mediaState, message, playSurah } from './helpers';
import { library, mockLibrary, mockLive, mockYoutube, player, videoId } from './mock-dawah';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

/*
 * The Dawah section (spec §4.8; the owner's twenty-fourth pass and the redesign after it). The feed
 * and the scholars' pages are tested with the real library, whatever is in it; searching and
 * watching with a made-up one (mock-dawah.ts), and YouTube is never asked for anything.
 */

type Locale = 'en' | 'ar';
const { scholars } = JSON.parse(readFileSync('content/dawah/scholars.json', 'utf8')) as {
  scholars: { id: string; name: Record<Locale, string>; channels: { id: string }[] }[];
};
const field = (page: Page, locale: Locale = 'en') =>
  page.getByRole('searchbox', { name: message(locale, 'Dawah.searchLabel') });
const type = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const posts = (page: Page) => page.locator('main article');
const real = getDawah();
const day = (video: { published: string | null }) => video.published ?? '';
const theirs = (scholar: string) => real.videos.filter((v) => v.scholars.includes(scholar));
/** The days of what is listed, as the page has them for machines. */
const days = (some: Locator) =>
  some.locator('time').evaluateAll((all) => all.map((time) => time.getAttribute('datetime') ?? ''));
const newestFirst = (list: string[]) => [...list].sort().reverse();
const follow = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name: `Follow ${name}`, exact: true });
const following = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name: `Following ${name}`, exact: true });
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('suhuf.dawah') ?? '{}'));
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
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
    await expect(posts(page)).toHaveCount(10);
    await expectNoAxeViolations(page);
    // Its columns, and one column.
    for (const width of [700, 1279, 1280, 1500]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await fits(page), `${width}px`).toBe(true);
    }

    for (const scholar of scholars) {
      await page.goto(`/${locale}/dawah/?view=discover`);
      const row = page
        .getByRole('region', { name: message(locale, 'Dawah.discover') })
        .getByRole('link', { name: scholar.name[locale], exact: true });
      await row.click();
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
  // A kind narrows what was found, and is kept with it.
  await type(page, message('en', 'Dawah.types.short')).click({ force: true });
  await expect(page).toHaveURL(/\?q=.+&type=short$/);
  await expect(status(page)).toHaveText('1 video');
  await page
    .getByRole('combobox', { name: message('en', 'Dawah.scholar') })
    .selectOption('amgad-samir');
  await expect(page).toHaveURL(/&scholar=amgad-samir&type=short$/);
  await field(page).fill('');
  await expect(status(page)).toHaveText('2 videos');
  await expect(page).toHaveURL('/en/dawah/?scholar=amgad-samir&type=short');

  await page.goto('/en/dawah/?q=كتاب&type=book-explanation');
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

test('the feed: the latest from everyone, playing where they stand, one at a time', async ({
  page,
}) => {
  const asked = await mockYoutube(page.context());
  const problems = watchConsole(page);
  await page.goto('/en/dawah/');
  await hydrated(page, 'article');
  const first = real.videos.slice(0, 10);
  await expect(posts(page).getByRole('heading', { level: 3 })).toHaveText(
    first.map((video) => video.title.en ?? video.title.ar),
  );
  expect(await days(posts(page))).toEqual(first.map(day));
  expect(asked).toEqual([]);

  // Two that may be played here.
  const [a, b] = first.flatMap((video, at) => (video.embeds ? [posts(page).nth(at)] : []));
  if (!a || !b) throw new Error('no two videos to play');
  await a.getByRole('button', { name: /^Play the video/ }).click();
  await expect(a.frameLocator('iframe').locator('#told')).toContainText('listening');
  await b.getByRole('button', { name: /^Play the video/ }).click();
  await expect(b.frameLocator('iframe').locator('#told')).toContainText('listening');
  await expect(a.frameLocator('iframe').locator('#told')).toContainText('pauseVideo');
  await expect(b.frameLocator('iframe').locator('#told')).not.toContainText('pauseVideo');
  // Resumed in its own controls: the other one gives way in its turn.
  await a.frameLocator('iframe').locator('body').click();
  await expect(b.frameLocator('iframe').locator('#told')).toContainText('pauseVideo');

  await page.getByRole('button', { name: message('en', 'Dawah.more') }).click();
  await expect(posts(page)).toHaveCount(20);
  await expect(posts(page).nth(10).locator('h3 a')).toBeFocused();
  expect(await days(posts(page))).toEqual(real.videos.slice(0, 20).map(day));
  // As long as it was, on the way back from a video.
  await posts(page).nth(12).locator('h3 a').click();
  await expect(page).toHaveURL(/\/dawah\/watch\/\?v=/);
  await page.goBack();
  await expect(posts(page)).toHaveCount(20);
  expect(problems).toEqual([]);
});

test('following: the section opens on those followed, kept on the device', async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto('/en/dawah/');
  await hydrated(page, 'article');
  const mode = (name: string) => page.getByRole('radio', { name, exact: true });
  const discover = page.getByRole('region', { name: message('en', 'Dawah.discover') });
  await expect(mode('Everyone')).toBeChecked();
  const before = await posts(page).first().textContent();

  // It says so, and nothing moves under the reader.
  await follow(discover, 'Ahmed Amer').click();
  await expect(page.getByText('You follow Ahmed Amer now.')).toBeVisible();
  await expect(mode('Everyone')).toBeChecked();
  await expect(posts(page).first()).toHaveText(before ?? '');
  // Nor in the column itself: whoever is followed stays where they were, and says so.
  await expect(following(discover, 'Ahmed Amer')).toBeFocused();
  expect((await saved(page)).follows).toEqual(['ahmed-amer']);

  await page.reload();
  await hydrated(page, 'article');
  await expect(mode('Following')).toBeChecked();
  const mine = theirs('ahmed-amer');
  await expect(posts(page)).toHaveCount(10);
  await expect(posts(page).getByRole('heading', { level: 3 })).toHaveText(
    mine.slice(0, 10).map((video) => video.title.en ?? video.title.ar),
  );
  const own = page.getByRole('region', { name: message('en', 'Dawah.mine') });
  await expect(own).toContainText('Ahmed Amer');
  // Followed with the scholar who hosts it: a show with a channel of its own is no news.
  await expect(own).toContainText('Waie');
  await expect(discover.getByRole('link', { name: /^(Ahmed Amer|Waie)$/ })).toHaveCount(0);
  await expectNoAxeViolations(page);

  // Everyone is a press away; one more followed joins the feed.
  await mode('Everyone').click({ force: true });
  await expect(posts(page).first()).toHaveText(before ?? '');
  await mode('Discover').click({ force: true });
  await follow(discover, 'Eh El Moshkla').click();
  await mode('Following').click({ force: true });
  const show = real.lists.find((list) => list.id === 'eh-el-moshkla')?.channels[0]?.id;
  expect((await saved(page)).follows).toEqual(['ahmed-amer', show]);
  const both = real.videos.filter((v) => mine.includes(v) || v.channel === show);
  await expect(posts(page).getByRole('heading', { level: 3 })).toHaveText(
    both.slice(0, 10).map((video) => video.title.en ?? video.title.ar),
  );

  // Nobody left: it says so, with the way to everyone.
  for (const name of ['Ahmed Amer', 'Eh El Moshkla']) {
    await page.goto(
      name === 'Ahmed Amer' ? '/en/dawah/scholars/ahmed-amer/' : '/en/dawah/list/?id=eh-el-moshkla',
    );
    await following(page.locator('main'), name).first().click();
    await expect(follow(page.locator('main'), name).first()).toBeVisible();
  }
  await page.goto('/en/dawah/');
  await expect(mode('Everyone')).toBeChecked();
  await hydrated(page, 'article');
  await mode('Following').click({ force: true });
  await expect(page.getByText(message('en', 'Dawah.followNobody'))).toBeVisible();
  await page.getByRole('button', { name: message('en', 'Dawah.showEveryone') }).click();
  await expect(posts(page)).toHaveCount(10);
  expect(problems).toEqual([]);
});

test('one channel of a scholar followed by itself, and left out of the scholar', async ({
  page,
}) => {
  await page.goto('/en/dawah/scholars/amgad-samir/');
  await hydrated(page, 'button');
  const channels = page.getByRole('region', { name: message('en', 'Dawah.channels') });
  const [one, other] = real.scholars[0]?.channels ?? [];
  if (!one || !other) throw new Error('two channels expected');
  await follow(page.locator('main header'), 'Amgad Samir').click();
  await expect(following(channels, one.title)).toBeVisible();
  await expect(following(channels, other.title)).toBeVisible();
  await following(channels, one.title).click();
  await expect(follow(page.locator('main header'), 'Amgad Samir')).toBeVisible();
  await expect(following(channels, other.title)).toBeVisible();
  expect((await saved(page)).follows).toEqual([other.id]);
  await follow(channels, one.title).click();
  await expect(following(page.locator('main header'), 'Amgad Samir')).toBeVisible();
  expect((await saved(page)).follows).toEqual(['amgad-samir']);
});

test('Shorts can be hidden from the feed and the home page, and stay so', async ({ page }) => {
  await page.goto('/en/dawah/');
  await hydrated(page, 'article');
  const shorts = page.getByRole('switch', { name: message('en', 'Dawah.showShorts') });
  await expect(shorts).toHaveAttribute('aria-checked', 'true');
  await shorts.click();
  const long = real.videos.filter((video) => !isShort(video));
  const titles = long.map((video) => video.title.en ?? video.title.ar);
  await expect(posts(page).getByRole('heading', { level: 3 })).toHaveText(titles.slice(0, 10));
  await page.reload();
  await expect(shorts).toHaveAttribute('aria-checked', 'false');
  await expect(posts(page).getByRole('heading', { level: 3 })).toHaveText(titles.slice(0, 10));
  await page.goto('/en/');
  await expect(rows(page)).toHaveCount(4);
  for (const [at, title] of titles.slice(0, 4).entries())
    await expect(rows(page).nth(at)).toContainText(title);
  // Hidden from the feed only: they are found where they are looked for.
  await page.goto('/en/dawah/?type=short');
  await expect(posts(page).first()).toBeVisible();
  await expect(shorts).toHaveCount(0);
});

test('a kind narrows the feed where it stands, its books or shows first', async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto('/en/dawah/');
  await hydrated(page, 'article');
  const books = real.lists.filter((list) => list.kind === 'book-explanation');
  const ofBooks = real.videos.filter(
    (video, at) =>
      video.kind === 'book-explanation' || books.some((list) => list.videos.includes(at)),
  );
  await type(page, message('en', 'Dawah.types.book-explanation')).click({ force: true });
  await expect(page).toHaveURL('/en/dawah/?type=book-explanation');
  const group = page.getByRole('region', { name: message('en', 'Dawah.book-explanations') });
  await expect(group.locator('a[href*="/dawah/list/"]')).toHaveCount(Math.min(4, books.length));
  await expect(posts(page).getByRole('heading', { level: 3 })).toHaveText(
    ofBooks.slice(0, 10).map((video) => video.title.en ?? video.title.ar),
  );
  // Each says what it is part of, with the way there.
  for (const post of await posts(page).all())
    await expect(post.locator('a[href*="/dawah/list/"]')).toHaveCount(1);
  await expectNoAxeViolations(page);

  // Of those followed alone, when it is their videos one looks at.
  await page.evaluate(() =>
    localStorage.setItem('suhuf.dawah', JSON.stringify({ follows: ['ahmed-amer'] })),
  );
  await page.goto('/en/dawah/?type=podcast');
  const shows = page.getByRole('region', { name: message('en', 'Dawah.podcasts') });
  await expect(shows.locator('a[href*="/dawah/list/"]')).toHaveCount(
    real.lists.filter((l) => l.kind === 'podcast' && l.scholars.includes('ahmed-amer')).length,
  );
  await page.goto('/en/dawah/?type=book-explanation');
  await expect(page.getByText(message('en', 'Dawah.feedEmpty'))).toBeVisible();
  await expect(group).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('Discover: everyone in one list, in the address, and nobody moves for being followed', async ({
  page,
}) => {
  const problems = watchConsole(page);
  await page.goto('/en/dawah/');
  await hydrated(page, 'article');
  await type(page, message('en', 'Dawah.modes.discover')).click({ force: true });
  await expect(page).toHaveURL('/en/dawah/?view=discover');
  await expect(posts(page)).toHaveCount(0);
  const discover = page.getByRole('region', { name: message('en', 'Dawah.discover') });
  const names = discover.locator('li a');
  // Every scholar, and every show with a channel of its own.
  const shows = real.lists.filter((list) => list.channels.length > 0);
  await expect(names).toHaveCount(real.scholars.length + shows.length);
  const order = await names.allTextContents();
  await expect(discover.getByRole('listitem').filter({ hasText: 'Waie' })).toContainText(
    'Podcast, Ahmed Amer',
  );
  await follow(discover, 'Omar Abdelkafy').click();
  await expect(following(discover, 'Omar Abdelkafy')).toBeFocused();
  expect(await names.allTextContents()).toEqual(order);
  await expectNoAxeViolations(page);
  await page.reload();
  await expect(following(discover, 'Omar Abdelkafy')).toBeVisible();
  expect(await names.allTextContents()).toEqual(order);
  // A search shows videos again, and those it names over them.
  await field(page).fill('samir');
  const people = page.getByRole('region', { name: message('en', 'Dawah.foundPeople') });
  await expect(people.locator('li a')).toHaveText(['Amgad Samir']);
  await expect(rows(page).first()).toBeVisible();
  // "waie" is a show's name in English alone: no title has it, and the way out is there all the same.
  await field(page).fill('waie');
  await expect(people.locator('li a')).toHaveText(['Waie']);
  await expect(page.getByRole('button', { name: message('en', 'Dawah.clear') })).toBeVisible();
  await field(page).fill('samir');
  await people.getByRole('link', { name: 'Amgad Samir' }).click();
  await expect(page).toHaveURL('/en/dawah/scholars/amgad-samir/');

  // From far down the feed, the column's "See all" opens it from its top; "back" returns.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/en/dawah/');
  await hydrated(page, 'article');
  await page.evaluate(() => window.scrollTo(0, 2500));
  await discover.getByRole('link', { name: message('en', 'Dawah.seeAll') }).click();
  await expect(page).toHaveURL('/en/dawah/?view=discover');
  await expect(names).toHaveCount(order.length);
  await expect(type(page, message('en', 'Dawah.modes.discover'))).toBeChecked();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(100);
  await page.goBack();
  await expect(posts(page)).toHaveCount(10);
  expect(problems).toEqual([]);
});

test('the columns beside the feed stay in sight, and nothing there scrolls by itself', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'suhuf.dawah',
      // Five to list, with the show of one of them.
      JSON.stringify({ follows: ['ahmed-amer', 'ibrahem-emam', 'amgad-samir', 'omar-abdelkafy'] }),
    ),
  );
  const traps = () =>
    page.locator('main *').evaluateAll(
      (all) =>
        all.filter((el) => {
          const { overflowY } = getComputedStyle(el);
          return /auto|scroll/.test(overflowY) && el.scrollHeight > el.clientHeight + 1;
        }).length,
    );
  const discover = page.getByRole('region', { name: message('en', 'Dawah.discover') });
  const series = page.getByRole('region', { name: message('en', 'Dawah.series') });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/en/dawah/');
  await hydrated(page, 'article');
  await expect(posts(page)).toHaveCount(10);
  expect(await traps()).toBe(0);
  // The first post in the first screen, in the middle of the window.
  const first = await posts(page).first().boundingBox();
  expect(first?.y).toBeLessThan(400);
  expect(Math.abs((first?.x ?? 0) + (first?.width ?? 0) / 2 - 720)).toBeLessThan(10);
  await page.evaluate(() => window.scrollTo(0, 2500));
  await expect(discover).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('region', { name: message('en', 'Dawah.mine') })).toBeInViewport({
    ratio: 1,
  });
  // Whole in a laptop's window too, where they are shorter.
  for (const height of [800, 799, 640]) {
    await page.setViewportSize({ width: 1280, height });
    await expect(discover, `${height}px`).toBeInViewport({ ratio: 1 });
    await expect(series, `${height}px`).toBeInViewport({ ratio: 1 });
  }
  // Too low a window to hold them: they go with the page. Narrower, they come after the posts.
  await page.setViewportSize({ width: 1440, height: 560 });
  await expect(discover).not.toBeInViewport();
  await page.setViewportSize({ width: 1000, height: 800 });
  const last = await posts(page).last().boundingBox();
  expect((await discover.boundingBox())?.y).toBeGreaterThan(last?.y ?? 0);
  expect(await traps()).toBe(0);
});

test("a scholar's page: everything of theirs in tabs, searched and turned around", async ({
  page,
}) => {
  const problems = watchConsole(page);
  const all = theirs('amgad-samir');
  const long = all.filter((video) => !isShort(video));
  const short = all.filter(isShort);
  const tab = (name: string, count: number) =>
    page.getByRole('radio', { name: `${message('en', `Dawah.tabs.${name}`)} ${count}` });
  // The page has their latest itself; all of theirs comes once something is asked of it.
  const files: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/data/dawah/')) files.push(new URL(request.url()).pathname);
  });
  await page.goto('/en/dawah/scholars/amgad-samir/');
  await hydrated(page, 'input[type="search"]');
  await expect(tab('videos', long.length)).toBeChecked();
  expect(await days(rows(page))).toEqual(long.slice(0, 20).map(day));
  const more = page.getByRole('button', { name: message('en', 'Dawah.more') });
  await expect(more).toHaveCount(long.length > 20 ? 1 : 0);
  await page.waitForLoadState('networkidle');
  expect(files).toEqual([]);

  await tab('short', short.length).click({ force: true });
  await expect(page).toHaveURL('/en/dawah/scholars/amgad-samir/?tab=short');
  await expect(status(page)).toHaveText(`${short.length} videos`);
  expect(files).toEqual(['/data/dawah/scholars/amgad-samir.json']);
  await expect(rows(page)).toHaveCount(Math.min(20, short.length));
  expect(await days(rows(page))).toEqual(short.slice(0, 20).map(day));
  await expectNoAxeViolations(page);

  // Back from a video: the same tab.
  await rows(page).nth(2).click();
  await expect(page).toHaveURL(/\/dawah\/watch\//);
  await page.goBack();
  await expect(tab('short', short.length)).toBeChecked();
  await expect(rows(page)).toHaveCount(Math.min(20, short.length));

  // One press turns them around, and says which way they stand.
  await page.getByRole('button', { name: /^Order: / }).click();
  await expect(page.getByRole('button', { name: /^Order: / })).toHaveAccessibleName(
    `Order: ${message('en', 'Dawah.oldestFirst')}`,
  );
  await expect
    .poll(() => days(rows(page)))
    .toEqual(newestFirst(short.map(day)).reverse().slice(0, 20));
  await tab('videos', long.length).click({ force: true });
  const [channel] = real.scholars[0]?.channels ?? [];
  await page
    .getByRole('combobox', { name: message('en', 'Dawah.channel') })
    .selectOption(channel?.id ?? '');
  await expect(status(page)).toHaveText(
    new RegExp(`^${long.filter((video) => video.channel === channel?.id).length} videos?$`),
  );
  await page.getByRole('button', { name: message('en', 'Dawah.clear') }).click();
  await expect(page).toHaveURL('/en/dawah/scholars/amgad-samir/');

  // The books, each with the way to its lessons.
  const books = real.lists.filter(
    (list) => list.kind === 'book-explanation' && list.scholars.includes('amgad-samir'),
  );
  await tab('book-explanation', books.length).click({ force: true });
  await expect(page.locator('main a[href*="/dawah/list/"]')).toHaveCount(books.length);
  await page.getByRole('searchbox').fill('zzqx');
  await expect(page.getByText(message('en', 'Dawah.profileEmpty'))).toBeVisible();
  expect(problems).toEqual([]);
});

test('two choices made at once both hold', async ({ page }) => {
  await page.goto('/en/dawah/scholars/amgad-samir/');
  await hydrated(page, 'input[type="search"]');
  // In one go, before anything can be drawn in between: as a slow phone may see two quick presses.
  await page.evaluate(() => {
    document.querySelector<HTMLInputElement>('input[name="dawah-tab"][value="short"]')?.click();
    document.querySelector<HTMLButtonElement>('main button[aria-label^="Order"]')?.click();
  });
  await expect(page).toHaveURL('/en/dawah/scholars/amgad-samir/?tab=short&sort=oldest');
  await expect(page.locator('input[name="dawah-tab"][value="short"]')).toBeChecked();
});

test('what comes while a tab stands open waits for a press', async ({ page }) => {
  await page.clock.install();
  // Someone who has been here before: on a first visit nothing is marked as new.
  await page.addInitScript(() =>
    localStorage.setItem('suhuf.dawah', JSON.stringify({ seen: '2026-01-01T00:00:00Z' })),
  );
  const channel = real.scholars.find((scholar) => scholar.id === 'omar-abdelkafy')?.channels[0]?.id;
  await page.route('**/data/dawah/updates.json', (route) =>
    route.fulfill({
      json: {
        latest: '2099-01-01T08:00:00Z',
        videos: [
          {
            id: 'test-new-01',
            title: 'مقطع وصل الآن',
            published: '2099-01-01',
            added: '2099-01-01T08:00:00Z',
            seconds: 90,
            vertical: false,
            embeds: true,
            channel,
          },
        ],
      },
    }),
  );
  await page.goto('/en/dawah/');
  await hydrated(page, 'article');
  const top = await posts(page).first().textContent();
  await page.clock.fastForward('02:00:00');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const show = page.getByRole('button', { name: 'Show 1 new video' });
  await expect(show).toBeVisible();
  const mark = page.locator('header [data-dawah-new]');
  await expect(mark).toBeVisible();
  await expect(posts(page).first()).toHaveText(top ?? '');
  await show.click();
  await expect(posts(page).first()).toContainText('مقطع وصل الآن');
  await expect(posts(page).first()).toContainText('Omar Abdelkafy');
  await expect(posts(page).first()).toContainText('1:30');
  await expect(posts(page).nth(1)).toHaveText(top ?? '');
  await expect(show).toHaveCount(0);
  await expect(mark).toHaveCount(0);
  await expect(posts(page).first()).toContainText(message('en', 'Dawah.new'));
});

test('what the site has already is never offered as new', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() =>
    localStorage.setItem('suhuf.dawah', JSON.stringify({ seen: '2026-01-01T00:00:00Z' })),
  );
  // The site's own list of the newest thirty, with one more on top; the feed itself has only ten.
  const one = arrival('test-new-01', 'omar-abdelkafy');
  await page.route('**/data/dawah/updates.json', async (route) => {
    const { videos } = await (await route.fetch()).json();
    await route.fulfill({ json: { latest: one.added, videos: [one, ...videos.slice(1)] } });
  });
  await page.goto('/en/dawah/');
  await hydrated(page, 'article');
  await page.clock.fastForward('02:00:00');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByRole('button', { name: 'Show 1 new video' })).toBeVisible();
});

const channelOf = (owner: string) =>
  [...real.scholars, ...real.lists].find((each) => each.id === owner)?.channels[0]?.id ?? '';
/** A video that came just now, on the first channel of this scholar or show. */
const arrival = (id: string, owner: string, more: Partial<Arrival> = {}): Arrival => ({
  id,
  title: `مقطع وصل الآن من ${id}`,
  published: '2099-01-01',
  added: '2099-01-01T08:00:00Z',
  seconds: 90,
  vertical: false,
  embeds: true,
  channel: channelOf(owner),
  ...more,
});

test.describe('the live videos', () => {
  const episode = arrival('test-live-1', 'waie');
  const lesson = arrival('test-live-2', 'omar-abdelkafy', {
    published: '2098-12-31',
    seconds: 754,
  });

  test('join the feed as it opens, and open and play though the site was built without them', async ({
    page,
  }) => {
    const problems = watchConsole(page);
    const youtube = await mockYoutube(page.context());
    const known = real.videos[0]?.id ?? '';
    const asked = await mockLive(
      page.context(),
      () => [episode, lesson, arrival(known, 'waie'), arrival('test-live-3', 'nobody')],
      { since: '2026-12-15', skip: [known] },
    );
    await page.addInitScript(() => {
      if (!localStorage.getItem('suhuf.dawah'))
        localStorage.setItem('suhuf.dawah', JSON.stringify({ seen: '2027-01-01T00:00:00Z' }));
    });
    await page.goto('/en/dawah/');
    await expect(posts(page).nth(0)).toContainText(episode.title);
    await expect(posts(page).nth(0)).toContainText(message('en', 'Dawah.new'));
    await expect(posts(page).nth(1)).toContainText(lesson.title);
    await expect(posts(page).nth(1)).toContainText('12:34');
    await expect(posts(page).nth(1)).toContainText('Omar Abdelkafy');
    // Neither the one the library has nor the one of a channel it hasn't.
    await expect(posts(page).nth(2)).not.toContainText('مقطع وصل الآن');
    await expect(page.getByRole('button', { name: /new video/ })).toHaveCount(0);
    await expect(page.locator('header [data-dawah-new]')).toHaveCount(0);
    expect(asked).toEqual(['/latest.json?since=2026-12-15']);

    // Its page, by the feed's link and by its address alone.
    for (const direct of [false, true]) {
      if (direct) await page.reload();
      else await posts(page).nth(0).getByRole('link', { name: episode.title }).click();
      await expect(page).toHaveURL(/\/en\/dawah\/watch\/\?v=test-live-1&list=waie$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(episode.title);
      // The show it is of, with it first.
      const row = page.locator('ol a[aria-current="true"]');
      await expect(row).toContainText(episode.title);
      await expect(page.locator('ol a').first()).toHaveAttribute('aria-current', 'true');
    }
    expect(youtube).toEqual([]);
    await play(page, episode.title).click();
    await expect(page.locator('iframe')).toHaveAttribute('src', /\/embed\/test-live-1\?/);
    expect(problems).toEqual([]);
  });

  test('wait for a press once someone is reading', async ({ page }) => {
    let videos: Arrival[] = [];
    const asked = await mockLive(page.context(), () => videos);
    await page.clock.install();
    await page.goto('/ar/dawah/');
    await hydrated(page, 'article');
    await expect.poll(() => asked.length).toBe(1);
    const top = (await posts(page).first().textContent()) ?? '';
    await page.mouse.wheel(0, 200);
    videos = [episode];
    const back = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    // Not at every glance: ten minutes apart.
    await page.clock.fastForward('05:00');
    await back();
    expect(asked).toHaveLength(1);
    await page.clock.fastForward('06:00');
    await back();
    const show = page.getByRole('button', { name: 'اعرض مقطعًا جديدًا' });
    await expect(show).toBeVisible();
    await expect(posts(page).first()).toHaveText(top);
    await show.click();
    await expect(posts(page).first()).toContainText(episode.title);
    await expect(show).toHaveCount(0);
  });

  test("are at home, on the scholar's and the show's pages, and in the search", async ({
    page,
  }) => {
    await mockLive(page.context(), () => [
      episode,
      lesson,
      arrival('test-live-4', 'omar-abdelkafy', { seconds: 40 }),
    ]);
    await page.goto('/en/');
    const home = page.getByRole('region', { name: message('en', 'Home.dawahTitle') });
    await expect(home.getByRole('listitem')).toHaveCount(4);
    await expect(home.getByRole('listitem').first()).toContainText(episode.title);

    await page.goto('/en/dawah/scholars/omar-abdelkafy/');
    const scholar = real.scholars.find((each) => each.id === 'omar-abdelkafy');
    const count = scholar?.videos ?? 0;
    await expect(page.locator('main header')).toContainText(`${count + 2} videos`);
    await expect(page.locator('main ul a[href*="watch"]').first()).toContainText(lesson.title);
    const theirs = real.videos.filter((each) => each.scholars.includes('omar-abdelkafy'));
    const tab = (name: string, n: number) =>
      page.getByRole('radio', {
        name: new RegExp(`^${message('en', `Dawah.tabs.${name}`)}.*${n}$`),
      });
    await expect(tab('videos', theirs.filter((v) => !isShort(v)).length + 1)).toHaveCount(1);
    await tab('short', theirs.filter(isShort).length + 1).click({ force: true });
    await expect(page.locator('main ul a[href*="watch"]').first()).toContainText('test-live-4');

    await page.goto('/en/dawah/list/?id=waie');
    await expect(page.locator('ol a').first()).toContainText(episode.title);

    await page.goto('/en/dawah/');
    await page.getByRole('searchbox').fill('وصل الان');
    await expect(page.locator('main ul a[href*="watch"]').first()).toContainText(episode.title);
    await expect(status(page)).toHaveText('3 videos');
  });

  test('without an answer leave every page as it was built', async ({ page }) => {
    let away = true;
    const asked = await mockLive(page.context(), () => (away ? 'away' : [lesson]));
    await page.goto('/en/dawah/');
    await hydrated(page, 'article');
    await expect.poll(() => asked.length).toBe(1);
    await expect(posts(page)).toHaveCount(10);
    await expect(page.locator('main')).not.toContainText(message('en', 'Dawah.loadFailed'));
    // A video of the library needs no answer; one that isn't in it may be new: it doesn't say it is gone.
    await page.goto(`/en/dawah/watch/?v=${real.videos[0]?.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goto('/en/dawah/watch/?v=test-live-2');
    await expect(page.getByText(message('en', 'Dawah.loadFailed'))).toBeVisible();
    away = false;
    await page.getByRole('button', { name: message('en', 'Dawah.retry') }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(lesson.title);
    await page.goto('/en/dawah/watch/?v=test-live-9');
    await expect(page.getByText(message('en', 'Dawah.notFound'))).toBeVisible();
  });

  test('are asked for by the home page and the Dawah pages alone', async ({ page }) => {
    const asked = await mockLive(page.context(), () => []);
    for (const path of ['/en/quran/1/', '/en/hadith/', '/en/reciters/', '/en/about/']) {
      await page.goto(path);
      await hydrated(page, 'header a');
    }
    expect(asked).toEqual([]);
    await page.goto('/en/');
    await expect.poll(() => asked.length).toBe(1);
  });
});

test("the videos' own pictures show on the Dawah pages, until they are turned off", async ({
  page,
}) => {
  const pictures: string[] = [];
  const asked = await mockYoutube(page.context(), pictures);
  // Kept with any other choice while pictures were off at first: nobody chose it.
  await page.addInitScript(() => {
    if (!localStorage.getItem('suhuf.dawah'))
      localStorage.setItem('suhuf.dawah', JSON.stringify({ seen: '2001-01-01', pictures: false }));
  });
  // The home page is about more than videos: its rows are words alone.
  await page.goto('/en/');
  await expect(page.locator('main a[href*="/dawah/watch/"]').first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await hydrated(page, 'body > header');
  expect(pictures).toEqual([]);

  await page.goto('/en/dawah/');
  const first = posts(page)
    .filter({ has: page.locator('button img') })
    .first();
  await expect(first.locator('img')).toBeVisible();
  const { id } = real.videos.find((video) => video.embeds) ?? { id: '' };
  await expect(first.locator('img')).toHaveAttribute(
    'src',
    `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  );
  // As they come near the screen, not all at once; and still no player before Play.
  expect(pictures.length).toBeLessThan(real.videos.length);
  await expect(page.locator('iframe')).toHaveCount(0);
  expect(asked).toEqual([]);

  // Behind one button with the note on where they come from, which every Play points to.
  const options = page.getByRole('button', { name: message('en', 'Dawah.options') });
  await expect(options).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText(message('en', 'Dawah.feedNote'))).toBeHidden();
  await options.click();
  await expect(options).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText(message('en', 'Dawah.feedNote'))).toBeVisible();
  const toggle = page.getByRole('switch', { name: message('en', 'Dawah.pictures') });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(page.locator('main img')).toHaveCount(0);
  pictures.length = 0;
  await page.reload();
  await hydrated(page, 'article');
  await options.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await page.goto(`/en/dawah/scholars/${real.scholars[0]?.id}/`);
  await hydrated(page, 'main button');
  await expect(rows(page).first()).toBeVisible();
  expect(pictures).toEqual([]);
});

test('a picture YouTube lacks in one size is asked for in the other, then left to the ground', async ({
  page,
}) => {
  const pictures: string[] = [];
  const [one, two] = real.videos.filter((video) => video.embeds);
  if (!one || !two) throw new Error('no two videos to play');
  await mockYoutube(page.context(), pictures, new RegExp(`/${one.id}/hqdefault|/${two.id}/`));
  await page.goto('/en/dawah/');
  const post = (video: typeof one) =>
    posts(page).filter({ has: page.locator(`a[href*="${video.id}"]`) });
  await expect(post(one).locator('img')).toHaveAttribute('src', /mqdefault/);
  await expect(post(one).locator('img')).toBeVisible();
  await post(two).scrollIntoViewIfNeeded();
  await expect(post(two).locator('img')).toHaveCount(0);
  expect(pictures.filter((url) => url.includes(two.id))).toHaveLength(2);
  await expect(post(two).getByRole('button', { name: /^Play the video/ })).toBeVisible();
});

test('a row has its length in the picture, and in words where there is none', async ({ page }) => {
  const pictures: string[] = [];
  await mockLibrary(page.context());
  await mockYoutube(page.context(), pictures, new RegExp(videoId('a', 6)));
  await page.goto('/en/dawah/list/?id=PLtest-list-1');
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first().locator('img')).toBeVisible();
  // YouTube has none of the second in either size: the ground stays, with what the row does on it.
  await expect(rows(page).nth(1).locator('img')).toHaveCount(0);
  await expect(rows(page).nth(1).locator('.star-ground svg')).toBeVisible();
  const [first, second] = [rows(page).first(), rows(page).nth(1)];
  await expect(first.locator('.star-ground')).toContainText('10:06');
  await expect(second.locator('.star-ground')).toContainText('10:05');
  // As wide as each other, with a picture or without.
  const widths = await rows(page)
    .locator('.star-ground')
    .evaluateAll((all) => all.map((el) => el.clientWidth));
  expect(new Set(widths).size).toBe(1);
  // Turned off, there is no room kept for them: the length is said with the day.
  await page.evaluate(() => localStorage.setItem('suhuf.dawah', '{"plain":true}'));
  await page.reload();
  await expect(rows(page)).toHaveCount(3);
  await expect(page.locator('main .star-ground')).toHaveCount(0);
  await expect(first).toContainText('10:06');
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
  await expect(posts(page).first()).toContainText(message('en', 'Dawah.new'));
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
