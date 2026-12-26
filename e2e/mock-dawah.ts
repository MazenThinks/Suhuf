import { type BrowserContext, expect, type FrameLocator, type Page } from '@playwright/test';
import { type DawahContent, resolveDawah, type SourceCatalog } from '../src/lib/dawah/data';
import {
  type Arrival,
  type DawahUpdates,
  type Live,
  listPiece,
  newestPiece,
  packCatalog,
  scholarPiece,
  videoPieces,
} from '../src/lib/dawah/model';
import { picture } from './test';

/*
 * A made-up Dawah library for the tests, so that they don't change with what a channel posts: two
 * scholars, each with a channel and a series of his own, who also host a show together (spec §4.8).
 * It goes through the same code as the real one. The ids are placeholders, not anyone's.
 */

const channel = (letter: string) => `UC${letter.repeat(22)}`;
export const videoId = (letter: string, n: number) =>
  `test-${letter}-${String(n).padStart(4, '0')}`;
const DAY = 864e5;
const LONG = 'عنوان طويل يملأ أكثر من سطر على الهاتف حتى نرى كيف يلتف النص ولا يُقطع منه شيء';

const catalog = (
  letter: string,
  title: string,
  count: number,
  playlists: [id: string, title: string, from: number, to: number][],
): SourceCatalog => ({
  source: { type: 'channel', id: channel(letter), title },
  via: 'api',
  checked: '2026-12-22',
  videos: Array.from({ length: count }, (_, i) => ({
    id: videoId(letter, i + 1),
    title: i % 7 === 3 ? `${LONG} ${i + 1}` : `الدرس ${i + 1} من ${title}`,
    published: new Date(Date.UTC(2026, 11, 1) - i * 2 * DAY).toISOString(),
    seconds: 600 + i,
    ...(i === 1 && { embeds: false }),
    ...(i === 2 && { vertical: true, seconds: 50 }),
  })),
  playlists: playlists.map(([id, name, from, to]) => ({
    id,
    title: name,
    // First to last, as a channel orders a course.
    videos: Array.from({ length: to - from + 1 }, (_, i) => videoId(letter, to - i)),
  })),
});

const own = (letter: string) => [{ id: channel(letter), handle: null }];
const content: DawahContent = {
  scholars: [
    // The real one's id, whose page the site has.
    { id: 'amgad-samir', name: { ar: 'الأول', en: 'First' }, bio: {}, channels: own('a') },
    { id: 'second', name: { ar: 'الثاني', en: 'Second' }, bio: {}, channels: own('b') },
  ],
  shows: [
    {
      id: 'shared-show',
      title: { ar: 'برنامج مشترك', en: null },
      kind: 'podcast',
      hosts: ['amgad-samir', 'second'],
      channels: own('s'),
      playlists: [],
    },
  ],
  playlists: {
    'PLtest-book-1': { kind: 'book-explanation', book: { ar: 'كتاب الاختبار', en: null } },
  },
  videos: {},
  catalogs: [
    catalog('a', 'القناة الأولى', 80, [
      ['PLtest-book-1', 'شرح كتاب الاختبار', 5, 20],
      ['PLtest-list-1', 'خواطر متفرقة', 5, 7],
    ]),
    catalog('b', 'القناة الثانية', 6, []),
    catalog('s', 'البرنامج المشترك', 4, []),
  ],
};
export const library = resolveDawah(content);

export async function mockLibrary(context: BrowserContext) {
  await context.route('**/data/dawah/catalog.json', (route) =>
    route.fulfill({ json: packCatalog(library) }),
  );
  await context.route('**/data/dawah/recent.json', (route) =>
    route.fulfill({ json: packCatalog(newestPiece(library, 40)) }),
  );
  await context.route('**/data/dawah/scholars/*.json', (route) =>
    route.fulfill({ json: packCatalog(scholarPiece(library, 'amgad-samir')) }),
  );
  const videos = videoPieces(library);
  await context.route('**/data/dawah/videos/*.json', (route) => {
    const piece = videos[Number.parseInt(route.request().url().split('/').at(-1) ?? '', 10)];
    return piece ? route.fulfill({ json: packCatalog(piece) }) : route.fulfill({ status: 404 });
  });
  await context.route('**/data/dawah/lists/*.json', (route) => {
    const list = library.lists.find((l) => route.request().url().endsWith(`/${l.id}.json`));
    return list
      ? route.fulfill({ json: packCatalog(listPiece(library, list)) })
      : route.fulfill({ status: 404 });
  });
  // The second scholar has no page in the site: a link to it, fetched ahead, isn't an error here.
  await context.route('**/dawah/scholars/second/**', (route) => route.fulfill({ body: '' }));
}

/**
 * YouTube's player, played by a page of our own: it says it plays once it is asked to listen, and
 * writes down what it is told, as the real one's messages go. Returns the addresses asked for on
 * any of Google's hosts, whatever asked, but for the videos' pictures, which go to `pictures`.
 */
export async function mockYoutube(
  context: BrowserContext,
  pictures: string[] = [],
  /** Pictures YouTube doesn't have: it answers with a small grey one. */
  missing = /^$/,
): Promise<string[]> {
  const asked: string[] = [];
  await context.route(
    /^https:\/\/([\w.-]+\.)?(youtube(-nocookie)?|ytimg|google|googleapis|gstatic|doubleclick|googlevideo)\.(com|net)\//,
    (route) => {
      const url = route.request().url();
      if (url.startsWith('https://i.ytimg.com/vi/')) {
        pictures.push(url);
        return route.fulfill(missing.test(url) ? picture(120, 404) : picture());
      }
      asked.push(url);
      if (!url.startsWith('https://www.youtube-nocookie.com/embed/'))
        return route.fulfill({
          status: 200,
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
        });
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><title>player</title><p id="told"></p><script>
          const say = (playerState) => parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { playerState } }), '*');
          addEventListener('message', (e) => {
            const { event, func } = JSON.parse(e.data);
            document.getElementById('told').textContent += (func || event) + ' ';
            if (event === 'listening') say(1);
            if (func === 'pauseVideo') say(2);
          });
          addEventListener('click', () => {
            document.getElementById('told').textContent += 'pressed ';
            say(1);
          });
        </script>`,
      });
    },
  );
  return asked;
}

/** The player's page inside the frame. */
export const player = (page: Page) => page.frameLocator('iframe');

/**
 * Play, in the player's own controls. Just after the page has scrolled, the browser may give a press
 * on a frame to the page around it: so it is pressed until the frame has it. What the site then does
 * is for the test to say, once.
 */
export const resume = (frame: FrameLocator) =>
  expect(async () => {
    await frame.locator('body').click();
    await expect(frame.locator('#told')).toContainText('pressed', { timeout: 500 });
  }).toPass();

export const LIVE = 'https://suhuf-live.test';
/**
 * The live videos switched on, whatever content/site.json says, with a Worker of our own that has
 * these videos (`answer` may change them, or fail, later on). Returns what it was asked.
 */
export async function mockLive(
  context: BrowserContext,
  answer: () => Arrival[] | 'away',
  { since = '2026-12-01', skip = [] as string[] } = {},
): Promise<string[]> {
  const live = JSON.stringify({ url: LIVE, since, skip } satisfies Live);
  const inScript = JSON.stringify(live).slice(1, -1);
  await context.route(
    /^http:\/\/localhost:\d+\/(ar|en)\/(dawah\/[^?]*)?(\?.*)?$/,
    async (route) => {
      try {
        const response = await route.fetch();
        const body = (await response.text())
          .replace(/"live":(null|\{"url[^}]*\})/g, () => `"live":${live}`)
          .replace(/\\"live\\":(null|\{\\"url[^}]*\})/g, () => `\\"live\\":${inScript}`);
        await route.fulfill({ response, body });
      } catch {
        // The test ended while a page was fetched ahead.
      }
    },
  );
  const asked: string[] = [];
  await context.route(`${LIVE}/**`, (route) => {
    asked.push(route.request().url().slice(LIVE.length));
    const videos = answer();
    if (videos === 'away') return route.fulfill({ status: 503 });
    const latest =
      videos
        .map((video) => video.added)
        .sort()
        .at(-1) ?? '';
    return route.fulfill({
      json: { latest, videos } satisfies DawahUpdates,
      headers: {
        'access-control-allow-origin': new URL(route.request().headers().origin ?? LIVE).origin,
      },
    });
  });
  return asked;
}
