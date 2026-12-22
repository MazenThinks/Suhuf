import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { mergeCatalog, worthWriting } from '../scripts/dawah-catalog.mjs';
import { isOlder, readExport } from '../scripts/dawah-export.mjs';
import { checkAll, found, intervalOf, restFor, SPACING } from '../scripts/dawah-latest.mjs';
import { Refused, youtube } from '../scripts/dawah-youtube.mjs';

/*
 * The look for new videos. Nothing here asks YouTube: its answers are made up below. The export is
 * the one of tests/dawah-import.test.ts, made on 2026-12-20 at 10:00.
 */
const whole = readFileSync('tests/fixtures/channel-export.json', 'utf8');
const channel = (letter: string) => `UC${letter.repeat(22)}`;
const id = (n: number) => `test-e-${String(n).padStart(4, '0')}`;
const ids = (list: { id: string }[]) => list.map((item) => item.id);

type Entry = [id: string, title: string, published: string];
const feedOf = (...entries: Entry[]) =>
  `<feed><title>قناة الاختبار</title>${entries
    .map(
      ([video, title, published]) =>
        `<entry><yt:videoId>${video}</yt:videoId><title>${title}</title><published>${published}</published></entry>`,
    )
    .join('')}</feed>`;
const LESSON: Entry = [id(1), 'الدرس الثالث | شرح كتاب الاختبار', '2026-12-19T18:30:00+00:00'];
const FRESH: Entry = ['brand-new-1', 'درس جديد', '2026-12-21T09:00:00+00:00'];

const NOW = Date.parse('2026-12-21T10:00:00Z');
const noWait = async () => {};
/** A YouTube that answers these, in turn, and keeps what it was asked. */
function answering(...answers: (string | { status: number; headers?: object; body?: string })[]) {
  const asked: { url: string; headers: Record<string, string> }[] = [];
  const fetch = async (url: string, { headers }: { headers: Record<string, string> }) => {
    asked.push({ url, headers });
    const answer = answers[asked.length - 1] ?? { status: 500 };
    return typeof answer === 'string'
      ? new Response(answer)
      : new Response(answer.body ?? '', answer as ResponseInit);
  };
  return { asked, fetch: fetch as unknown as typeof globalThis.fetch };
}
const exported = () => {
  const read = readExport(whole);
  return mergeCatalog(null, read, read.at).catalog;
};
const newest = (now: number, ...entries: Entry[]) =>
  youtube({ ...answering(feedOf(...entries)), wait: noWait, key: undefined })
    .latest(channel('a'))
    .then((fetched) => ({ fetched, now }));

describe('asking for the newest', () => {
  it('asks each feed once, and tries again where it answers 404 for a channel that is there', async () => {
    const { asked, fetch } = answering({ status: 404 }, feedOf(LESSON));
    const waits: number[] = [];
    const reader = youtube({
      key: undefined,
      fetch,
      tries: 2,
      retry: 10_000,
      wait: async (ms: number) => void waits.push(ms),
    });
    const { videos, via, complete } = await reader.latest(channel('a'));
    expect({ via, complete, ids: ids(videos) }).toEqual({
      via: 'feed',
      complete: false,
      ids: [id(1)],
    });
    expect(asked.map(({ url }) => url)).toEqual(
      Array(2).fill(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel('a')}`),
    );
    expect(waits).toEqual([10_000]);
  });

  it('stops at once when YouTube says it is too many, and hears for how long', async () => {
    for (const status of [429, 403]) {
      const { asked, fetch } = answering({ status, headers: { 'retry-after': '7200' } });
      const refusal = await youtube({ key: undefined, fetch, tries: 2, wait: noWait })
        .latest(channel('a'))
        .catch((error: unknown) => error);
      expect(refusal).toBeInstanceOf(Refused);
      expect((refusal as Refused).after).toBe(7_200_000);
      expect(asked).toHaveLength(1);
    }
    const quota = { error: { errors: [{ reason: 'quotaExceeded', message: 'used up' }] } };
    const api = answering({ status: 403, body: JSON.stringify(quota) });
    await expect(
      youtube({ key: 'k', fetch: api.fetch, wait: noWait }).latest(channel('a')),
    ).rejects.toBeInstanceOf(Refused);
    // A key that isn't allowed is no reason to rest: it is one to look at the key.
    const forbidden = { error: { errors: [{ reason: 'forbidden', message: 'no' }] } };
    const wrong = answering({ status: 403, body: JSON.stringify(forbidden) });
    await expect(
      youtube({ key: 'k', fetch: wrong.fetch, wait: noWait }).latest(channel('a')),
    ).rejects.not.toBeInstanceOf(Refused);
  });

  it('costs one unit of the API, and one more only for the lengths of what is new', async () => {
    const upload = ([video, title, published]: Entry) => ({
      snippet: { title, channelTitle: 'قناة الاختبار' },
      contentDetails: { videoId: video, videoPublishedAt: published.replace('+00:00', 'Z') },
    });
    const uploads = JSON.stringify({ items: [upload(FRESH), upload(LESSON)] });
    const details = JSON.stringify({
      items: [
        {
          id: FRESH[0],
          snippet: { title: FRESH[1], publishedAt: '2026-12-21T09:00:00Z' },
          contentDetails: { duration: 'PT20M5S' },
          status: { privacyStatus: 'public', embeddable: true },
        },
      ],
    });
    const { asked, fetch } = answering(uploads, details, uploads);
    const reader = youtube({ key: 'a-key', fetch, wait: noWait });
    const before = exported();
    const fetched = await reader.latest(channel('a'), new Set(ids(before.videos)));
    expect(asked.map(({ url }) => new URL(url).pathname)).toEqual([
      '/youtube/v3/playlistItems',
      '/youtube/v3/videos',
    ]);
    expect(asked[0]?.url).toContain(`playlistId=UU${'a'.repeat(22)}`);
    expect(asked.some(({ url }) => url.includes('a-key'))).toBe(false);

    const { catalog, added } = mergeCatalog(before, fetched, NOW);
    expect(added).toMatchObject([{ id: FRESH[0], seconds: 1205 }]);
    // What the short answer doesn't say of a known one stays.
    expect(catalog.videos.find((v: { id: string }) => v.id === id(1))).toMatchObject({
      seconds: 601,
      published: '2026-12-19T18:30:00Z',
    });
    await reader.latest(channel('a'), new Set(ids(catalog.videos)));
    expect(reader.requests()).toBe(3);
  });
});

describe('one look at every channel', () => {
  // Its latest lesson with the hour, as a look before this one left it.
  const seen = exported();
  Object.assign(seen.videos[0], { published: '2026-12-19T18:30:00Z' });
  const look = (answers: Record<string, () => Promise<unknown>>, from?: string) => {
    const waits: number[] = [];
    const asked: string[] = [];
    const written = new Map<string, unknown>();
    return checkAll({
      channels: Object.keys(answers),
      from,
      latest: (channelId: string) => {
        asked.push(channelId);
        return answers[channelId]?.();
      },
      catalogOf: () => seen,
      write: (channelId: string, catalog: unknown) => written.set(channelId, catalog),
      wait: async (ms: number) => void waits.push(ms),
      now: () => NOW,
    }).then((result) => ({ result, waits, asked, written }));
  };
  const answer =
    (...entries: Entry[]) =>
    async () =>
      (await newest(NOW, ...entries)).fetched;
  const nothing = async () => {
    throw new Error('HTTP 500');
  };
  const refusing = async () => {
    throw new Refused('HTTP 429', 0);
  };

  it('writes the channel with something new, seconds after the last, and names it', async () => {
    const { result, waits, written } = await look({
      a: answer(LESSON, FRESH),
      b: nothing,
      c: answer(LESSON),
    });
    expect(waits).toEqual([SPACING, SPACING]);
    // Of the third, only what was known came.
    expect([...written.keys()]).toEqual(['a']);
    expect(found(result.changes)).toEqual([
      'NEW  قناة الاختبار: درس جديد  https://www.youtube.com/watch?v=brand-new-1',
    ]);
    expect(result.failed).toEqual([{ id: 'b', message: 'HTTP 500' }]);
    expect(result.unread).toEqual([]);
  });

  it('says so where only dates changed', async () => {
    const { result } = await look({
      a: answer([id(2), 'الدرس الثاني | شرح كتاب الاختبار', '2026-12-18T20:00:00Z']),
    });
    expect(found(result.changes)).toEqual(['قناة الاختبار: nothing new, dates brought up to date']);
  });

  it('asks nothing more once refused, and begins there the next time', async () => {
    const answers = { a: answer(LESSON), b: refusing, c: answer(LESSON), d: answer(LESSON) };
    const { result, asked } = await look(answers);
    expect(asked).toEqual(['a', 'b']);
    expect(result).toMatchObject({ next: 'b', unread: ['b', 'c', 'd'] });
    const again = await look({ ...answers, b: answer(LESSON) }, result.next);
    expect(again.asked).toEqual(['b', 'c', 'd', 'a']);
    expect(again.result.next).toBeUndefined();
  });

  it('takes three channels in a row without an answer for a lost connection', async () => {
    const { result, asked } = await look({ a: nothing, b: nothing, c: nothing, d: nothing });
    expect(asked).toEqual(['a', 'b', 'c']);
    expect(result).toMatchObject({ next: 'd', unread: ['d'] });
  });

  it('rests an hour, two, four, a day at most, or as long as YouTube asked', () => {
    const hour = 3_600_000;
    expect([1, 2, 3, 6, 20].map((n) => restFor(n) / hour)).toEqual([1, 2, 4, 24, 24]);
    expect(restFor(1, 5 * hour) / hour).toBe(5);
  });

  it('looks every hour at the most', () => {
    expect(['1h', '90m', '2h', '1.5h'].map((text) => intervalOf(text) / 60_000)).toEqual([
      60, 90, 120, 90,
    ]);
    for (const text of ['30m', '0h', '25h', '2', 'often', ''])
      expect(() => intervalOf(text)).toThrow('--every takes 1h to 24h');
  });
});

describe('a look and an export, together', () => {
  const merge = async (
    previous: ReturnType<typeof exported> | null,
    at: string,
    ...entries: Entry[]
  ) => {
    const { fetched, now } = await newest(Date.parse(at), ...entries);
    return mergeCatalog(previous, fetched, now);
  };
  const bring = (previous: unknown, change?: (file: { videos: object[] }) => void) => {
    const file = JSON.parse(whole);
    change?.(file);
    const read = readExport(JSON.stringify(file));
    return mergeCatalog(previous as ReturnType<typeof exported>, read, read.at);
  };

  it('adds the new one and leaves lengths, playlists, days and the whole as they were', async () => {
    const before = exported();
    const { catalog, added, removed } = await merge(before, '2026-12-21T10:00:00Z', FRESH, LESSON);
    expect(ids(added)).toEqual([FRESH[0]]);
    expect(removed).toEqual([]);
    expect(catalog.playlists).toEqual(before.playlists);
    expect(catalog).toMatchObject({ complete: '2026-12-20', exported: '2026-12-20T10:00:00Z' });
    expect(catalog.videos.slice(2)).toEqual(before.videos.slice(1));
    expect(catalog.videos[1]).toMatchObject({ id: id(1), seconds: 601 });
  });

  it('stands when the same export is brought in again, as every build does', async () => {
    // On the export's own day, with one renamed and one made public that the export didn't have.
    const { catalog } = await merge(
      exported(),
      '2026-12-20T15:00:00Z',
      ['same-day-01', 'مساء اليوم', '2026-12-20T14:00:00+00:00'],
      [id(1), 'العنوان بعد تعديله', '2026-12-19T18:30:00+00:00'],
      ['public-late', 'كان خاصا', '2026-12-18T12:00:00+00:00'],
    );
    expect(isOlder(catalog, Date.parse('2026-12-20T10:00:00Z'))).toBe(false);
    const again = bring(catalog);
    expect(again.catalog.videos).toEqual(catalog.videos);
    expect(again.removed).toEqual([]);
    expect(worthWriting(catalog, again.catalog)).toBe(false);
  });

  it('lets an export made just before a look still say what is gone of the older ones', async () => {
    const { catalog } = await merge(exported(), '2026-12-21T10:00:00Z', FRESH, LESSON);
    const later = bring({ ...catalog, exported: '2026-12-01T10:00:00Z' }, (file) => {
      file.videos = file.videos.filter((v) => ![id(1), id(3)].includes((v as { id: string }).id));
    });
    // The look has read the first since, and it was there; of the other the export knows best.
    expect(ids(later.removed)).toEqual([id(3)]);
  });

  it('says when there may be more than YouTube gave, and no longer calls it whole', async () => {
    const many = Array.from(
      { length: 15 },
      (_, n): Entry => [`flood-${String(n).padStart(5, '0')}`, `درس ${n}`, FRESH[2]],
    );
    const { catalog, gap, ...rest } = await merge(exported(), '2026-12-21T10:00:00Z', ...many);
    expect(gap).toBe(true);
    expect(catalog).not.toHaveProperty('complete');
    expect(found([{ catalog, gap, ...rest }]).at(-1)).toContain('Export it');
    expect((await merge(exported(), '2026-12-21T10:00:00Z', FRESH)).gap).toBe(false);
  });

  it("leaves the API's day as old as the rest of what it gave", async () => {
    const before = { ...exported(), api: '2026-12-01' };
    const { catalog } = mergeCatalog(
      before,
      { ...(await newest(NOW, FRESH)).fetched, via: 'api' },
      NOW,
    );
    expect(catalog.api).toBe('2026-12-01');
    // A look every two hours with nothing new is written once in two weeks, not every day.
    const at = (day: number) =>
      mergeCatalog(catalog, { ...fetchedAgain, via: 'api' }, NOW + day * 864e5).catalog;
    const { fetched: fetchedAgain } = await newest(NOW, FRESH);
    expect(worthWriting(catalog, at(5))).toBe(false);
    expect(worthWriting(catalog, at(14))).toBe(true);
  });
});

describe('the checker, with a folder of its own', () => {
  const root = mkdtempSync(join(tmpdir(), 'suhuf-dawah-check-'));
  const catalog = join(root, `content/dawah/catalog/${channel('a')}.json`);
  const log = join(root, 'YouTubeChannelsJSONs/new-videos.log');
  const run = (script: string, ...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      ['--import', './youtube.mjs', resolve(`scripts/${script}.mjs`), ...args],
      { cwd: root, encoding: 'utf8', env: { ...process.env, YOUTUBE_API_KEY: '' } },
    );
    return { status, said: `${stdout}${stderr}` };
  };
  const answer = (body: string, status = 200) =>
    writeFileSync(
      join(root, 'youtube.mjs'),
      `globalThis.fetch = async () => new Response(${JSON.stringify(body)}, { status: ${status} });`,
    );
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  beforeEach(() => {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(join(root, 'content/dawah'), { recursive: true });
    mkdirSync(join(root, 'YouTubeChannelsJSONs'));
    writeFileSync(
      join(root, 'content/dawah/scholars.json'),
      JSON.stringify({
        scholars: [{ id: 'a', name: { ar: 'أ', en: 'A' }, channels: [{ id: channel('a') }] }],
      }),
    );
    writeFileSync(join(root, 'content/dawah/shows.json'), '{"shows":[]}');
    writeFileSync(join(root, 'YouTubeChannelsJSONs/a.json'), whole);
    answer('', 500);
  });

  it('finds what is new after an export, once, and a build leaves it there', () => {
    expect(run('dawah-import').status).toBe(0);
    const before = readFileSync(catalog, 'utf8');
    answer(feedOf(FRESH, LESSON));
    const dry = run('dawah-check', '--dry-run');
    expect(dry.said).toContain('NEW  قناة الاختبار: درس جديد');
    expect(dry.said).toContain('nothing was written');
    expect(readFileSync(catalog, 'utf8')).toBe(before);
    expect(existsSync(log)).toBe(false);

    const first = run('dawah-check');
    expect(first).toMatchObject({ status: 0 });
    expect(first.said).toContain('1 new video; 1 of 1 channels read, requests used: 1');
    expect(readFileSync(log, 'utf8')).toContain('watch?v=brand-new-1');
    const after = readFileSync(catalog, 'utf8');
    expect(JSON.parse(after).videos).toHaveLength(8);
    expect(JSON.parse(after).playlists).toEqual(JSON.parse(before).playlists);

    expect(run('dawah-check').said).toContain('no new videos');
    expect(run('dawah-import', '--build')).toEqual({ status: 0, said: '' });
    expect(readFileSync(catalog, 'utf8')).toBe(after);
  });

  it('leaves YouTube alone after a refusal, the next run too', () => {
    answer('', 429);
    const refused = run('dawah-check');
    expect(refused.status).toBe(1);
    expect(refused.said).toContain('nothing more is asked before');
    // Were it asked, it would answer now.
    answer(feedOf(LESSON));
    const resting = run('dawah-check');
    expect(resting.status).toBe(0);
    expect(resting.said).toContain('YouTube asked for fewer requests');
    expect(existsSync(catalog)).toBe(false);
    rmSync(join(root, 'node_modules'), { recursive: true });
    expect(run('dawah-check').said).toContain('read for the first time, 1 videos');
  });
});
