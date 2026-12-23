import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { bar, hydrated, message, playSurah } from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

/*
 * The Hadith section (spec §4.12; the owner's twenty-third pass): search, filters and topics; one
 * Hadith with its reference, explanation and where to verify it. The texts on the page are compared
 * with the snapshot of HadeethEnc.com they come from, and the words in an answer are looked up in
 * it rather than written here.
 */

type Locale = 'en' | 'ar';
type Row = Record<string, string>;
const snapshot = (language: Locale) => {
  const { fields, rows } = JSON.parse(readFileSync(`content/hadith/${language}.json`, 'utf8')) as {
    fields: string[];
    rows: string[][];
  };
  return new Map(
    rows.map((row) => [
      row[0] as string,
      Object.fromEntries(fields.map((field, i) => [field, row[i]])) as Row,
    ]),
  );
};
const source = { ar: snapshot('ar'), en: snapshot('en') };
/** Agreed upon, with an English version and confirmed numbers. */
const AGREED = '1751';
/** In Arabic only. */
const ARABIC_ONLY = '3057';

const read = (locale: Locale, id: string) => `/${locale}/hadith/read/?id=${id}`;
const field = (page: Page, locale: Locale = 'en') =>
  page.getByRole('searchbox', { name: message(locale, 'Hadith.searchLabel') });
const filter = (page: Page, name: 'collection' | 'grade') =>
  page.getByRole('combobox', { name: message('en', `Hadith.${name}`) });
const results = (page: Page) => page.locator('main li > a[href*="/hadith/read/"]');
const status = (page: Page) => page.locator('main p[role="status"]');
const verse = (page: Page) => page.getByRole('heading', { level: 1 });

/** The lines the page sets, as the source wrote them. */
const shown = (page: Page) =>
  page
    .locator('[data-hadith-text]')
    .evaluateAll((blocks) =>
      blocks.map((block) => Array.from(block.children, (line) => line.textContent).join('\n')),
    );
/** (Where the source wrote only "..." or dashes there is nothing to show.) */
const something = (text = '') => /[^\s.\-–—…]/.test(text);
const lines = (text = '') =>
  text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .join('\n');

for (const locale of ['en', 'ar'] as const) {
  test(`(${locale}) the hub: in the header, its topics without a search, axe clean`, async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await page.goto(`/${locale}/`);
    const link = page
      .locator('body > header')
      .getByRole('link', { name: message(locale, 'Header.hadith') });
    await link.click();
    await expect(page).toHaveURL(`/${locale}/hadith/`);
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(verse(page)).toHaveText(message(locale, 'Hadith.title'));
    await expect(
      page.getByRole('heading', { name: message(locale, 'Hadith.topics') }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // A topic: its Hadiths, the way back up, and the topics in it.
    const topic = page.locator('main h3 a').last();
    await topic.scrollIntoViewIfNeeded();
    await topic.click();
    await expect(page).toHaveURL(/\/hadith\/\?topic=\d+$/);
    await expect(results(page)).toHaveCount(30);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(
      page.getByRole('navigation', { name: message(locale, 'Hadith.topicPath') }),
    ).toBeVisible();
    await page.getByRole('button', { name: message(locale, 'Hadith.more') }).click();
    await expect(results(page)).toHaveCount(60);
    await expect(results(page).nth(30)).toBeFocused();
    await expectNoAxeViolations(page);
    expect(problems).toEqual([]);
  });

  test(`(${locale}) one Hadith: every text as the source has it, its reference, and where to verify it`, async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await page.goto(read(locale, AGREED));
    const ar = source.ar.get(AGREED) as Row;
    const en = source.en.get(AGREED) as Row;
    const own = locale === 'en' ? en : ar;
    await expect(verse(page)).toHaveText(own.title as string);
    await expect(page).toHaveTitle(
      message(locale, 'Hadith.documentTitle', { title: own.title as string }),
    );
    const arabic = [ar.explanation, ar.benefits, ar.word_meanings];
    const expected =
      locale === 'en'
        ? [ar.hadith_text, en.hadith_text, en.explanation, en.benefits, ...arabic, ar.references]
        : [ar.hadith_text, ...arabic, ar.references];
    expect(await shown(page)).toEqual(expected.filter(something).map(lines));

    const facts = page.locator('main dl');
    await expect(facts).toContainText(own.grade as string);
    await expect(facts).toContainText(own.takhrij as string);
    // A range of numbers runs the way the line does.
    await expect(facts.locator('bdi', { hasText: '1258 - 1259' })).toHaveAttribute(
      'dir',
      locale === 'ar' ? 'rtl' : 'ltr',
    );

    // The same Hadith elsewhere: its source, a search on Dorar, its confirmed numbers.
    const outside = page.locator('main a[target="_blank"]');
    const addresses = await outside.evaluateAll((links) =>
      links.map((a) => ({ href: a.getAttribute('href') ?? '', rel: a.getAttribute('rel') ?? '' })),
    );
    expect(addresses.map((a) => a.href.replace(/q=.*/, 'q='))).toEqual([
      `https://hadeethenc.com/${locale}/browse/hadith/${AGREED}`,
      'https://dorar.net/hadith/search?q=',
      'https://sunnah.com/bukhari:1258',
      'https://sunnah.com/muslim:939',
      'https://sunnah.com/search?q=',
    ]);
    for (const { rel } of addresses) expect(rel).toMatch(/noopener|noreferrer/);
    // The version, which the source's terms ask for.
    await expect(page.locator('main')).toContainText('1.8.0');
    await expectNoAxeViolations(page);
    expect(problems).toEqual([]);
  });
}

test('a Hadith the source has only in Arabic says so on the English pages, and invents nothing', async ({
  page,
}) => {
  await page.goto(read('en', ARABIC_ONLY));
  const ar = source.ar.get(ARABIC_ONLY) as Row;
  expect(source.en.has(ARABIC_ONLY)).toBe(false);
  await expect(page.getByText(message('en', 'Hadith.noEnglish'))).toBeVisible();
  await expect(
    page.getByRole('heading', { name: message('en', 'Hadith.explanationArabic') }),
  ).toBeVisible();
  expect(await shown(page)).toEqual(
    [ar.hadith_text, ar.explanation, ar.benefits, ar.word_meanings, ar.references]
      .filter(something)
      .map(lines),
  );
  await expect(page.getByRole('link', { name: message('en', 'Hadith.otherLanguage') })).toHaveCount(
    0,
  );
  await expectNoAxeViolations(page);
});

test('an address with no Hadith says so', async ({ page }) => {
  for (const id of ['', '12', 'x']) {
    await page.goto(read('en', id));
    await expect(page.getByText(message('en', 'Hadith.notFound'))).toBeVisible();
  }
});

test('search in English and Arabic, by number, with filters kept in the address', async ({
  page,
}) => {
  const problems = watchConsole(page);
  await page.goto('/en/hadith/');
  await hydrated(page, 'main input');
  await field(page).fill('deeds intentions');
  await expect(page).toHaveURL(/\?q=deeds\+intentions$|\?q=deeds%20intentions$/);
  await expect(results(page).first()).toContainText(/intention/i);

  await field(page).fill('الأعمال بالنيات');
  await expect(results(page).first()).toBeVisible();
  const first = (await results(page).first().getAttribute('href'))?.split('id=')[1] ?? '';
  expect(source.ar.get(first)?.hadith_text?.replace(/[\u064b-\u0652]/g, '')).toContain('بالني');

  await field(page).fill('bukhari 1258');
  await expect(status(page)).toHaveText('1 Hadith');
  await expect(results(page)).toHaveAttribute('href', `/en/hadith/read/?id=${AGREED}`);

  // A filter on top of nothing else, then two; the address alone brings them back.
  await page.getByRole('button', { name: message('en', 'Hadith.clear') }).click();
  await expect(page).toHaveURL('/en/hadith/');
  await expect(field(page)).toBeFocused();
  await filter(page, 'collection').selectOption('malik');
  await expect(status(page)).toHaveText('18 Hadiths');
  await filter(page, 'grade').selectOption('sahih');
  await expect(page).toHaveURL(/collection=malik&grade=sahih/);
  // The address changes at once, the list a moment later.
  await expect(status(page)).not.toHaveText('18 Hadiths');
  const narrowed = await status(page).textContent();
  await page.reload();
  await expect(status(page)).toHaveText(narrowed ?? '');
  await expect(filter(page, 'grade')).toHaveValue('sahih');

  await field(page).fill('zzqx');
  await expect(page.getByText(message('en', 'Hadith.empty'))).toBeVisible();
  await expectNoAxeViolations(page);
  expect(problems).toEqual([]);
});

test('from the results to a Hadith, through them, and back to the same place', async ({ page }) => {
  await page.goto('/en/hadith/?narrator=%D8%B9%D8%A7%D9%8A%D8%B4%D9%87&collection=muslim');
  await expect(results(page)).toHaveCount(30);
  await page.getByRole('button', { name: message('en', 'Hadith.more') }).click();
  await expect(results(page)).toHaveCount(60);
  const hrefs = await results(page).evaluateAll((links) =>
    links.map((a) => a.getAttribute('href')),
  );
  await results(page).nth(40).click();
  await expect(page).toHaveURL(hrefs[40] as string);
  await expect(page.locator('main dl')).toContainText('ishah');

  const steps = page.getByRole('navigation', { name: message('en', 'Hadith.stepsLabel') });
  await expect(steps).toContainText('41 of');
  await steps.getByRole('link', { name: message('en', 'Hadith.next') }).click();
  await expect(page).toHaveURL(hrefs[41] as string);
  await expect(verse(page)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(100);
  await steps.getByRole('link', { name: message('en', 'Hadith.previous') }).click();
  await expect(page).toHaveURL(hrefs[40] as string);

  // The browser's own "back" returns to where the reader was; a step starts at the top.
  await steps.scrollIntoViewIfNeeded();
  const left = await page.evaluate(() => window.scrollY);
  expect(left).toBeGreaterThan(300);
  await steps.getByRole('link', { name: message('en', 'Hadith.next') }).click();
  await expect(page).toHaveURL(hrefs[41] as string);
  await page.goBack();
  await expect(page).toHaveURL(hrefs[40] as string);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(left - 100);

  await page.getByRole('link', { name: message('en', 'Hadith.backToResults') }).click();
  await expect(page).toHaveURL(/narrator=.*collection=muslim|collection=muslim.*narrator=/);
  await expect(results(page)).toHaveCount(60);
});

test('the language switch keeps the Hadith, and the search', async ({ page }) => {
  await page.goto(read('en', AGREED));
  await expect(verse(page)).toHaveText(source.en.get(AGREED)?.title as string);
  await page.locator('body > header').getByRole('link', { name: 'العربية' }).click();
  await expect(page).toHaveURL(read('ar', AGREED));
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(verse(page)).toHaveText(source.ar.get(AGREED)?.title as string);
  // And by the link beside the way back.
  await page.getByRole('link', { name: message('ar', 'Hadith.otherLanguage') }).click();
  await expect(page).toHaveURL(read('en', AGREED));

  await page.goto('/en/hadith/?collection=malik');
  await expect(status(page)).toHaveText('18 Hadiths');
  await page.locator('body > header').getByRole('link', { name: 'العربية' }).click();
  await expect(page).toHaveURL('/ar/hadith/?collection=malik');
  await expect(results(page)).toHaveCount(18);
});

test('a file that fails to load says so, and loads when asked again', async ({ page }) => {
  await page.route('**/data/hadith/ar-*.json', (route) => route.abort());
  await page.goto(read('ar', AGREED));
  await expect(page.getByText(message('ar', 'Hadith.loadFailed'))).toBeVisible();
  await page.unroute('**/data/hadith/ar-*.json');
  await page.getByRole('button', { name: message('ar', 'Hadith.retry') }).click();
  await expect(verse(page)).toHaveText(source.ar.get(AGREED)?.title as string);
});

test('a recitation plays on from the Quran to a Hadith', async ({ page, context }) => {
  await mockSources(context);
  await page.goto('/en/quran/67/');
  await hydrated(page);
  await playSurah(page, 67);
  const playing = () =>
    page.evaluate(() => navigator.mediaSession.playbackState === 'playing').catch(() => false);
  await expect.poll(playing).toBe(true);
  const link = page.locator('body > header').getByRole('link', { name: 'Hadith' });
  await link.focus();
  await link.click();
  await field(page).fill('bukhari 1258');
  await results(page).first().click();
  await expect(verse(page)).toHaveText(source.en.get(AGREED)?.title as string);
  expect(await playing()).toBe(true);
  await expect(bar(page)).toBeVisible();
});

test('nothing is asked of another site, and the texts to search only when something is', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.goto('/en/hadith/');
  await hydrated(page, 'main input');
  await page.waitForLoadState('networkidle');
  expect(asked.filter((url) => url.includes('/data/hadith/'))).toEqual([]);
  await field(page).fill('intentions');
  await expect(results(page).first()).toBeVisible();
  await results(page).first().click();
  await expect(page.locator('main dl')).toBeVisible();
  const files = asked
    .filter((url) => url.includes('/data/hadith/'))
    .map((url) => url.split('/').pop());
  expect(files.filter((name) => name?.startsWith('text-'))).toEqual(['text-en.json']);
  const { origin } = new URL(page.url());
  expect(asked.filter((url) => !url.startsWith(origin) && !/^(data|blob):/.test(url))).toEqual([]);
});
