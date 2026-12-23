import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { watchConsole } from './console';
import { bar, hydrated, message, playSurah } from './helpers';
import { mockSources } from './mock-sources';
import { expect, test } from './test';

/*
 * The Hadith section (spec §4.12; the owner's twenty-third pass, its main screen of the thirtieth):
 * the Hadiths themselves on the main screen, with search, filters and topics; one Hadith with its
 * reference, explanation and where to verify it. The texts on the page are compared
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
const filter = (page: Page, name: 'grade' | 'narrator') =>
  page.getByRole('combobox', { name: message('en', `Hadith.${name}`) });
/** The cards on the main screen, and the title of each, a link to the Hadith's own page. */
const cards = (page: Page) => page.locator('main article');
const results = (page: Page) => cards(page).locator('h3 a');
/** A collection or a topic to press: the pill around its radio button. */
const choice = (page: Page, group: string, name: string | RegExp) =>
  page
    .getByRole('group', { name: group, exact: true })
    .locator('label')
    .filter({ has: page.getByRole('radio', { name }) });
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

/** Every card's texts are the source's, whole, in the languages of the page. */
async function expectWhole(page: Page, locale: Locale) {
  const found = await cards(page).evaluateAll((list) =>
    list.map((card) => ({
      id: card.id.replace('hadith-', ''),
      title: card.querySelector('h3')?.textContent,
      texts: Array.from(card.querySelectorAll('[data-hadith-text]'), (text) =>
        Array.from(text.children, (line) => line.textContent).join('\n'),
      ),
    })),
  );
  expect(found.length).toBeGreaterThan(0);
  for (const { id, title, texts } of found) {
    const ar = source.ar.get(id) as Row;
    const en = locale === 'en' ? source.en.get(id) : undefined;
    expect(title, id).toBe((en ?? ar).title);
    expect(texts, id).toEqual([ar.hadith_text, ...(en ? [en.hadith_text] : [])].map(lines));
  }
}

for (const locale of ['en', 'ar'] as const) {
  test(`(${locale}) the main screen shows the Hadiths themselves, whole and unchanged; a topic narrows them`, async ({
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
    // The credit and the version the source's terms ask for.
    await expect(page.getByRole('link', { name: 'HadeethEnc.com' })).toBeVisible();
    await expect(page.locator('main')).toContainText('1.8.0');
    await expect(cards(page)).toHaveCount(10);
    await expectWhole(page, locale);
    await expectNoAxeViolations(page);

    // "Show more": the next ones, from the first of them.
    await page.getByRole('button', { name: message(locale, 'Hadith.more') }).click();
    await expect(cards(page)).toHaveCount(30);
    await expect(results(page).nth(10)).toBeFocused();
    await expectWhole(page, locale);

    // A topic, chosen from beside them, then one under it: the Hadiths begin again at the top.
    await cards(page).nth(20).scrollIntoViewIfNeeded();
    const topics = message(locale, 'Hadith.topics');
    const all = await status(page).textContent();
    await choice(page, topics, /./).last().click();
    await expect(page).toHaveURL(/\/hadith\/\?topic=\d+$/);
    await expect(status(page)).not.toHaveText(all ?? '');
    await expect(cards(page)).toHaveCount(10);
    const box = await cards(page).first().boundingBox();
    expect(box?.y).toBeGreaterThan(0);
    expect(box?.y).toBeLessThan(400);
    const wide = await status(page).textContent();
    const inside = page.getByRole('group').filter({
      has: page.getByRole('radio', { name: message(locale, 'Hadith.allWithin'), exact: true }),
    });
    await inside.locator('label').nth(1).click();
    await expect(status(page)).not.toHaveText(wide ?? '');
    await expectWhole(page, locale);
    await expectNoAxeViolations(page);
    // Back out of it.
    await choice(page, topics, message(locale, 'Hadith.allTopics')).click();
    await expect(page).toHaveURL(`/${locale}/hadith/`);
    await expect(status(page)).toHaveText(all ?? '');
    expect(problems).toEqual([]);
  });

  test(`(${locale}) a card opens its explanation where it stands, and leads to the whole Hadith`, async ({
    page,
  }) => {
    const problems = watchConsole(page);
    await page.goto(`/${locale}/hadith/?q=${locale === 'ar' ? 'البخاري' : 'bukhari'}+1258`);
    await expect(cards(page)).toHaveCount(1);
    const card = cards(page).first();
    const row = source[locale].get(AGREED) as Row;
    // The attribution and the grading, in the source's words.
    await expect(card).toContainText(row.takhrij as string);
    await expect(card).toContainText(row.grade as string);
    const before = (await shown(page)).length;
    const explain = card.getByRole('button', {
      name: message(locale, 'Hadith.explanation'),
      exact: true,
    });
    await explain.click();
    await expect(explain).toHaveAttribute('aria-expanded', 'true');
    const expected = [
      row.explanation,
      row.benefits,
      ...(locale === 'ar' ? [row.word_meanings] : []),
    ];
    await expect
      .poll(async () => (await shown(page)).slice(before))
      .toEqual(expected.filter(something).map(lines));
    await expectNoAxeViolations(page);
    await explain.click();
    await expect.poll(async () => (await shown(page)).length).toBe(before);
    await card.getByRole('link', { name: message(locale, 'Hadith.details') }).click();
    await expect(page).toHaveURL(read(locale, AGREED));
    await expect(verse(page)).toHaveText(row.title as string);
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
    // The source's own page, first under "Check it elsewhere", names it; the notes under the grading
    // and at the end are gone (the owner's thirty-first pass), the credit with the version numbers
    // staying under the main page's heading.
    await expect(page.locator('main a[href^="https://hadeethenc.com/"]')).toHaveCount(1);
    await expect(page.locator('main')).not.toContainText('1.8.0');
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
  await expect(cards(page).first()).toContainText(/intention/i);

  const english = await status(page).textContent();
  await field(page).fill('الأعمال بالنيات');
  await expect(status(page)).not.toHaveText(english ?? '');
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
  await choice(page, message('en', 'Hadith.collection'), /^Malik/).click();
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
  await expect(results(page)).toHaveCount(10);
  for (const count of [30, 50]) {
    await page.getByRole('button', { name: message('en', 'Hadith.more') }).click();
    await expect(results(page)).toHaveCount(count);
  }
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
  await expect(results(page)).toHaveCount(50);
  // At the Hadith the reader had come to.
  await expect(results(page).nth(40)).toBeInViewport();
});

test('from the main screen with nothing asked: through all of them, and back to the same card', async ({
  page,
}) => {
  await page.goto('/en/hadith/');
  await hydrated(page, 'main input');
  await page.getByRole('button', { name: message('en', 'Hadith.more') }).click();
  await expect(cards(page)).toHaveCount(30);
  const hrefs = await results(page).evaluateAll((links) =>
    links.map((a) => a.getAttribute('href')),
  );
  await results(page).nth(24).click();
  await expect(page).toHaveURL(hrefs[24] as string);
  const steps = page.getByRole('navigation', { name: message('en', 'Hadith.stepsLabel') });
  await expect(steps).toContainText('25 of 3,582');
  await steps.getByRole('link', { name: message('en', 'Hadith.next') }).click();
  await expect(page).toHaveURL(hrefs[25] as string);
  await page.getByRole('link', { name: message('en', 'Hadith.backToHub') }).click();
  await expect(page).toHaveURL('/en/hadith/');
  await expect(cards(page)).toHaveCount(30);
  await expect(results(page).nth(25)).toBeInViewport();
  // Stepped past the last one shown: as far as it.
  await results(page).nth(29).click();
  await steps.getByRole('link', { name: message('en', 'Hadith.next') }).click();
  await expect(steps).toContainText('31 of 3,582');
  const past = await verse(page).textContent();
  await page.getByRole('link', { name: message('en', 'Hadith.backToHub') }).click();
  await expect(cards(page)).toHaveCount(50);
  await expect(results(page).nth(30)).toHaveText(past ?? '');
  await expect(results(page).nth(30)).toBeInViewport();
  // The browser's own "back" too.
  await results(page).nth(25).click();
  await expect(page).toHaveURL(hrefs[25] as string);
  await expect(page.locator('main dl')).toBeVisible();
  await page.goBack();
  await expect(cards(page)).toHaveCount(50);
  await expect(results(page).nth(25)).toBeInViewport();
});

test('before its scripts arrive the page has the first Hadiths, but not as the answer to a search', async ({
  page,
}) => {
  await page.route('**/_next/static/chunks/**', (route) =>
    route.request().resourceType() === 'script' ? route.abort() : route.continue(),
  );
  await page.goto('/ar/hadith/');
  await expect(cards(page)).toHaveCount(10);
  await expect(cards(page).first()).toBeVisible();
  await expectWhole(page, 'ar');
  await page.goto('/ar/hadith/?topic=5');
  await expect(cards(page).first()).toBeHidden();
  await expect(field(page, 'ar')).toBeVisible();
});

test('a long Hadith is folded, all of it there, and opens', async ({ page }) => {
  // The longest texts of both languages, by the words their titles begin with.
  const [id, row] = [...source.en].reduce((a, b) =>
    (b[1].hadith_text?.length ?? 0) > (a[1].hadith_text?.length ?? 0) ? b : a,
  );
  await page.goto(`/en/hadith/?q=${encodeURIComponent((row.title ?? '').slice(0, 60))}`);
  const card = page.locator(`#hadith-${id}`);
  await expect(card).toBeVisible();
  await expectWhole(page, 'en');
  const height = async () => (await card.boundingBox())?.height ?? 0;
  const folded = await height();
  expect(folded).toBeLessThan(900);
  const whole = card.getByRole('button', { name: message('en', 'Hadith.showWhole') });
  await expect(whole).toHaveAttribute('aria-expanded', 'false');
  await whole.click();
  expect(await height()).toBeGreaterThan(3 * folded);
  await card.getByRole('button', { name: message('en', 'Hadith.showLess') }).click();
  expect(await height()).toBeCloseTo(folded, 0);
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
  await expect(status(page)).toHaveText('١٨ حديثًا');
  await expect(cards(page)).toHaveCount(10);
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
  // The first ten Hadiths come with the page.
  await expect(cards(page)).toHaveCount(10);
  expect(asked.filter((url) => url.includes('/data/hadith/'))).toEqual([]);
  await field(page).fill('intentions');
  await expect(status(page)).toHaveText(/^\d{1,2} Hadiths$/);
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
