import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestHarness } from 'wrangler';
import { statements, videoIn } from '../scripts/live-hide.mjs';
import type { DawahUpdates } from '../src/lib/dawah/model';
import type { Database } from '../worker/src/database';
import { CHANNELS } from '../worker/src/look';

/*
 * The Worker of the live videos, as it is put online, in Cloudflare's own runtime on this computer
 * with a database of its own. YouTube is made up below; nothing here asks the real one.
 */
type Env = { DB: Database };
const server = createTestHarness({
  workers: [{ configPath: 'worker/wrangler.jsonc', secrets: { YOUTUBE_API_KEY: 'the-key' } }],
});
const worker = () => server.getWorker<Env>();

const DAY = 864e5;
const NOW = Date.parse('2026-12-22T12:07:00Z');
const at = (days: number) => new Date(NOW - days * DAY).toISOString().replace('.000Z', 'Z');
const id = (n: number) => `test-w-${String(n).padStart(4, '0')}`;
const [first = '', second = ''] = CHANNELS;

type Video = {
  channel: string;
  title: string;
  published: string;
  duration?: string;
  privacy?: string;
  coming?: boolean;
  embeds?: boolean;
  tall?: boolean;
};
/** What the made-up YouTube has, what it answers instead when it won't, and what it was asked. */
let videos: Record<string, Video>;
let refusing: (url: URL) => Response | null;
let asked: { url: URL; key: string | null }[];

const problem = (status: number, reason: string) =>
  Response.json({ error: { errors: [{ reason, message: 'project 123 did it' }] } }, { status });

const youtube = async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  asked.push({ url, key: request.headers.get('x-goog-api-key') });
  const no = refusing(url);
  if (no) return no;
  if (url.pathname.endsWith('/playlistItems')) {
    const channel = `UC${url.searchParams.get('playlistId')?.slice(2)}`;
    return Response.json({
      items: Object.entries(videos)
        .filter(([, video]) => video.channel === channel)
        .sort(([, a], [, b]) => (a.published < b.published ? 1 : -1))
        .slice(0, 50)
        .map(([videoId, { title, published }]) => ({
          snippet: { title, channelTitle: `channel ${CHANNELS.indexOf(channel)}` },
          contentDetails: { videoId, videoPublishedAt: published },
        })),
    });
  }
  return Response.json({
    items: (url.searchParams.get('id') ?? '').split(',').flatMap((videoId) => {
      const video = videos[videoId];
      if (!video) return [];
      return [
        {
          id: videoId,
          snippet: {
            title: video.title,
            publishedAt: video.published,
            liveBroadcastContent: video.coming ? 'upcoming' : 'none',
          },
          contentDetails: { duration: video.duration ?? 'PT10M' },
          status: { privacyStatus: video.privacy ?? 'public', embeddable: video.embeds ?? true },
          player: video.tall
            ? { embedWidth: '405', embedHeight: '720' }
            : { embedWidth: '1280', embedHeight: '720' },
        },
      ];
    }),
  });
};

/** The run of every two hours: the first at noon, or so many after it. */
const look = (runs = 0) =>
  worker().scheduled({ cron: '7 */2 * * *', scheduledTime: new Date(NOW + runs * 72e5) });
const ask = (path: string, init?: RequestInit) => worker().fetch(path, init as never);
const latest = async (since = '') =>
  (await (await ask(`/latest.json${since && `?since=${since}`}`)).json()) as DawahUpdates;
const ids = (updates: DawahUpdates) => updates.videos.map((video) => video.id);
const sql = async (statement: string) => {
  const { DB } = await worker().getEnv();
  await DB.batch([DB.prepare(statement)]);
};
const pathsAsked = () => asked.map(({ url }) => url.pathname.split('/').at(-1));

beforeAll(async () => {
  // Where in the world this computer is: nothing here needs it, and asking takes the network.
  vi.stubEnv('CLOUDFLARE_CF_FETCH_ENABLED', 'false');
  vi.stubGlobal('fetch', youtube);
  await server.listen();
}, 60_000);
beforeEach(async () => {
  await server.reset();
  await worker().applyD1Migrations('DB' as never);
  refusing = () => null;
  asked = [];
  videos = {
    [id(1)]: { channel: first, title: 'الدَّرس الأوّل | «شرح»', published: at(3) },
    [id(2)]: { channel: second, title: 'الثاني', published: at(1), duration: 'PT45S', tall: true },
    [id(3)]: { channel: first, title: 'قديم', published: at(90) },
  };
});
afterAll(() => server.close());

it('has nothing to say before the first look, and says so', async () => {
  expect(await latest()).toEqual({ latest: '', videos: [] });
});

it('looks for the first time when the owner opens /status, and never again for it', async () => {
  videos[id(1)]!.published = new Date(Date.now() - DAY).toISOString().replace(/\.\d+/, '');
  const { key, channels } = (await (await ask('/status')).json()) as {
    key: boolean;
    channels: { looked: string | null }[];
  };
  expect(key).toBe(true);
  expect(channels).toHaveLength(CHANNELS.length);
  expect(channels.every(({ looked }) => looked)).toBe(true);
  expect(ids(await latest())).toContain(id(1));
  asked = [];
  await ask('/status');
  await latest();
  expect(asked).toEqual([]);
});

it('looks every two hours, a small part of the free units of a day', () => {
  const settings = readFileSync('worker/wrangler.jsonc', 'utf8');
  expect(/"crons": \[(.*?)\]/.exec(settings)?.[1]).toBe('"7 */2 * * *"');
  // A unit a channel and two for lengths at most, twelve times a day.
  expect(12 * (CHANNELS.length + 2)).toBeLessThan(10_000 / 10);
});

it('finds what the channels have, in the shape the site uses, and calls none of it new', async () => {
  await look();
  const updates = await latest();
  expect(updates).toEqual({
    latest: at(1),
    videos: [
      {
        id: id(2),
        title: 'الثاني',
        published: '2026-12-21',
        added: at(1),
        seconds: 45,
        vertical: true,
        embeds: true,
        channel: second,
      },
      {
        id: id(1),
        title: 'الدَّرس الأوّل | «شرح»',
        published: '2026-12-19',
        added: at(3),
        seconds: 600,
        vertical: false,
        embeds: true,
        channel: first,
      },
    ],
  });
  // One unit a channel and one for the lengths; the key in a header alone.
  expect(pathsAsked()).toEqual([...CHANNELS.map(() => 'playlistItems'), 'videos']);
  expect(asked.every(({ url, key }) => key === 'the-key' && !url.href.includes('the-key'))).toBe(
    true,
  );
});

it('gives an upload the moment it came, once, and follows what the channel does to it', async () => {
  await look();
  videos[id(4)] = { channel: second, title: 'جديد', published: '2026-12-22T12:20:00Z' };
  await look(1);
  const [upload] = (await latest()).videos;
  expect(upload).toMatchObject({
    id: id(4),
    published: '2026-12-22',
    added: '2026-12-22T14:07:00Z',
  });
  // Since the day the site was built: this one alone.
  expect(ids(await latest('2026-12-22'))).toEqual([id(4)]);

  videos[id(4)] = { ...videos[id(4)]!, title: 'جديد (بعد التصحيح)' };
  await look(2);
  expect((await latest()).videos[0]).toMatchObject({
    title: 'جديد (بعد التصحيح)',
    added: '2026-12-22T14:07:00Z',
    channel: second,
  });

  videos[id(4)]!.privacy = 'private';
  await look(3);
  expect(ids(await latest())).toEqual([id(2), id(1)]);
});

it('waits for a premiere until it is out, and then it is new', async () => {
  videos[id(5)] = { channel: first, title: 'عرض أول', published: at(2), coming: true };
  await look();
  expect(ids(await latest())).not.toContain(id(5));
  videos[id(5)]!.coming = false;
  await look(1);
  expect((await latest('2026-12-22')).videos).toEqual([
    expect.objectContaining({ id: id(5), added: '2026-12-22T14:07:00Z', published: '2026-12-20' }),
  ]);
});

it('believes no empty answer, and lets nothing in without knowing what it is', async () => {
  for (let n = 10; n < 16; n++)
    videos[id(n)] = { channel: first, title: `درس ${n}`, published: at(n) };
  await look();
  expect((await latest()).videos).toHaveLength(8);
  videos[id(4)] = { channel: first, title: 'جديد', published: at(0) };
  // The second request alone goes wrong: first it is empty, then it fails.
  refusing = (url) => (url.pathname.endsWith('/videos') ? Response.json({ items: [] }) : null);
  await look(1);
  expect((await latest()).videos).toHaveLength(8);
  refusing = (url) => (url.pathname.endsWith('/videos') ? problem(400, 'invalidParameter') : null);
  await look(2);
  expect((await latest()).videos).toHaveLength(8);
  expect(JSON.stringify(await (await ask('/status')).json())).toContain(
    'videos: HTTP 400 invalidParameter',
  );
  refusing = () => null;
  await look(3);
  expect(ids(await latest())[0]).toBe(id(4));
});

it('stops at once when the day is used up, keeps what it has, and tries again', async () => {
  await look();
  asked = [];
  refusing = () => problem(403, 'quotaExceeded');
  await look(1);
  expect(asked).toHaveLength(1);
  expect(await latest()).toMatchObject({ latest: at(1) });
  const status = await (await ask('/status')).text();
  expect(status).toContain('HTTP 403 quotaExceeded');
  // YouTube's own words may name the owner's project, and its key never comes near.
  expect(status).not.toContain('project');
  expect(status).not.toContain('the-key');
  refusing = () => null;
  asked = [];
  await look(2);
  expect(asked).toHaveLength(CHANNELS.length + 1);
  // The one that was refused is asked last: it was tried later than the others.
  expect(await (await ask('/status')).json()).toMatchObject({ key: true, videos: 2 });
  expect(await (await ask('/status')).text()).not.toContain('HTTP');
});

it('stops when YouTube is away, and begins with the others next time', async () => {
  const stuck = CHANNELS[3]!;
  refusing = (url) =>
    url.searchParams.get('playlistId') === `UU${stuck.slice(2)}`
      ? problem(503, 'backendError')
      : null;
  await look();
  // The three before it, it twice, and the lengths of what the three have.
  expect(pathsAsked()).toEqual([...Array(5).fill('playlistItems'), 'videos']);
  expect(ids(await latest())).toEqual([id(2), id(1)]);
  asked = [];
  refusing = () => null;
  await look(1);
  expect(asked[0]?.url.searchParams.get('playlistId')).toBe(`UU${CHANNELS[4]!.slice(2)}`);
  expect(asked).toHaveLength(CHANNELS.length + 1);
}, 15_000);

it('goes on without a channel that is gone', async () => {
  const last = CHANNELS.at(-1)!;
  refusing = (url) =>
    url.searchParams.get('playlistId') === `UU${last.slice(2)}`
      ? problem(404, 'playlistNotFound')
      : null;
  await look();
  expect(ids(await latest())).toEqual([id(2), id(1)]);
  const { channels } = (await (await ask('/status')).json()) as {
    channels: { id: string; looked: string | null; error: string | null }[];
  };
  expect(channels).toHaveLength(CHANNELS.length);
  expect(channels.find((channel) => channel.id === last)).toMatchObject({
    looked: null,
    error: 'HTTP 404 playlistNotFound',
  });
});

it('takes a first load of videos in two looks, the newest first', async () => {
  for (let n = 100; n < 260; n++)
    videos[id(n)] = {
      channel: CHANNELS[n % 4]!,
      title: `درس ${n}`,
      published: at(8 + (n - 100) / 4),
    };
  await look();
  expect((await latest()).videos).toHaveLength(100);
  expect(ids(await latest()).slice(0, 3)).toEqual([id(2), id(1), id(100)]);
  await look(1);
  const updates = await latest();
  expect(updates.videos).toHaveLength(162);
  // Late, not new.
  expect(updates.latest).toBe(at(1));
  expect(
    asked
      .filter(({ url }) => url.pathname.endsWith('/videos'))
      .map(({ url }) => url.searchParams.get('id')?.split(',').length),
  ).toEqual([50, 50, 50, 50]);
});

it('keeps a video for sixty days, and nothing YouTube has stopped speaking of', async () => {
  await look();
  await look(12 * 58);
  // 61 days after it came out.
  expect(ids(await latest())).toEqual([id(2)]);
  refusing = () => problem(403, 'quotaExceeded');
  await look(12 * 58 + 1);
  expect(ids(await latest())).toEqual([id(2)]);
});

it('hides a video at once, for good, and shows it again', async () => {
  await look();
  for (const statement of statements(id(2), false, NOW)) await sql(statement);
  expect(ids(await latest())).toEqual([id(1)]);
  await look(1);
  expect(ids(await latest())).toEqual([id(1)]);
  for (const statement of statements(id(2), true, NOW)) await sql(statement);
  expect(await latest()).toMatchObject({
    latest: at(1),
    videos: [{ id: id(2), added: at(1) }, {}],
  });
});

it('is told which video by its id or any address with it', () => {
  for (const text of [
    'test-w-0001',
    'https://www.youtube.com/watch?v=test-w-0001&t=5s',
    'https://youtu.be/test-w-0001?si=abc',
    'https://www.youtube.com/shorts/test-w-0001',
    'https://suhuff.vercel.app/ar/dawah/watch/?v=test-w-0001&list=waie',
  ])
    expect(videoIn(text), text).toBe('test-w-0001');
  for (const text of [undefined, '', 'x', "test-w-000'", 'https://www.youtube.com/@Waie'])
    expect(videoIn(text), text).toBeNull();
});

it('shares its answer with Suhuf and with a computer it is worked on, and with no other site', async () => {
  const allowed = async (origin: string, path = '/latest.json') =>
    (await ask(path, { headers: { origin } })).headers.get('access-control-allow-origin');
  for (const origin of [
    'https://suhuff.vercel.app',
    'http://localhost:3000',
    'http://localhost:4173',
    'http://127.0.0.1:3000',
  ])
    expect(await allowed(origin)).toBe(origin);
  for (const origin of [
    'https://suhuff.vercel.app.evil.example',
    'http://suhuff.vercel.app',
    'https://other.vercel.app',
    'http://localhost.evil.example',
    'null',
  ])
    expect(await allowed(origin), origin).toBeNull();
  const answer = await ask('/latest.json?since=2026-12-22');
  expect(answer.headers.get('cache-control')).toBe('public, max-age=60');
  expect(answer.headers.get('vary')).toBe('Origin');
  expect(answer.headers.get('set-cookie')).toBeNull();
});

it('answers nothing else', async () => {
  expect((await ask('/')).status).toBe(404);
  expect((await ask('/latest.json', { method: 'POST', body: '{}' })).status).toBe(405);
  expect((await ask('/latest.json', { method: 'OPTIONS' })).status).toBe(204);
  await sql('DROP TABLE ready');
  const away = await ask('/latest.json', { headers: { origin: 'http://localhost:3000' } });
  expect(away.status).toBe(503);
  expect(away.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
});

it('keeps nothing about a visitor, and writes nothing down', async () => {
  await look();
  await latest();
  const all = async () => {
    const { DB } = await worker().getEnv();
    const tables = ['channels', 'videos', 'hidden', 'ready'];
    return Promise.all(tables.map((table) => DB.prepare(`SELECT * FROM ${table}`).all()));
  };
  const contents = async () => (await all()).map(({ results }) => results);
  const before = await contents();
  server.clearLogs();
  await ask('/latest.json?since=2026-12-20', {
    headers: { origin: 'https://suhuff.vercel.app', cookie: 'a=b', 'user-agent': 'someone' },
  });
  await ask('/status');
  expect(await contents()).toEqual(before);
  expect(server.getLogs()).toEqual([]);
});
