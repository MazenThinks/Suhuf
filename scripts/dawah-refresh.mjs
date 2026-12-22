// Reads the Dawah section's channels from YouTube into content/dawah/catalog/ (one file a source).
//
//   pnpm content:dawah                      every channel and show in content/dawah/
//   pnpm content:dawah --only UC…           one source
//   pnpm content:dawah --summary FILE       also writes what changed, for the pull request
//   pnpm content:dawah --proposed DIR       the catalogs of a refresh not merged yet (the workflow)
//   pnpm content:dawah --accept-loss        write even if over half of a source's videos are gone
//
// With YOUTUBE_API_KEY (YouTube Data API v3, free: 10,000 units a day), everything: all videos,
// their lengths, all playlists. Without it, YouTube's public feeds: the latest 15 videos of each
// channel, and of each playlist already known or tagged. Nothing is taken from YouTube's pages, and
// no video, sound or picture is downloaded. What the API gives may be kept 30 days unrefreshed
// (YouTube's rule): scripts/verify-dawah-export.mjs says when that nears.
//
// One request at a time. A source that fails keeps its catalog, and the script ends with an error
// after the others.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import {
  CHANNEL_ID,
  looksBroken,
  mergeCatalog,
  PLAYLIST_ID,
  parseFeed,
  summarize,
  videoFromApi,
  worthWriting,
  writeCatalog,
} from './dawah-catalog.mjs';

const { values: options } = parseArgs({
  options: {
    only: { type: 'string' },
    summary: { type: 'string' },
    proposed: { type: 'string' },
    'accept-loss': { type: 'boolean', default: false },
  },
});
const key = process.env.YOUTUBE_API_KEY?.trim();
const folder = 'content/dawah';
const read = (name) => JSON.parse(readFileSync(join(folder, name), 'utf8'));
const catalogPath = (id) => join(folder, 'catalog', `${id}.json`);
const readCatalog = (id, path = catalogPath(id)) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

/** No more than this from one source: 100 pages of the API (2 units each) and a file Git can diff. */
const MAX_VIDEOS = 5000;

let requests = 0;
async function get(url, headers = {}) {
  for (let attempt = 1; ; attempt++) {
    if (requests++ > 0) await wait(150);
    const problem = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) }).then(
      async (response) => {
        if (response.ok) return { body: await response.text() };
        const { reason, message } =
          (await response.json().catch(() => null))?.error?.errors?.[0] ?? {};
        return {
          // Busy or a passing fault: worth another try. A used-up quota or a bad key isn't.
          again: response.status === 429 || response.status >= 500,
          message: `HTTP ${response.status}${reason ? ` (${reason}: ${message})` : ''}`,
        };
      },
      (error) => ({ again: true, message: error.cause?.message ?? error.message }),
    );
    if ('body' in problem) return problem.body;
    if (!problem.again || attempt === 4)
      throw new Error(`${new URL(url).pathname}: ${problem.message}`);
    await wait(1000 * 2 ** attempt);
  }
}

// The API. The key goes in a header, so that no address, log or error ever holds it.
const api = async (path, params) =>
  JSON.parse(
    await get(`https://youtube.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, {
      'X-Goog-Api-Key': key,
    }),
  );

async function allPages(path, params, limit = MAX_VIDEOS) {
  const items = [];
  let pageToken = '';
  do {
    const page = await api(path, { ...params, maxResults: 50, ...(pageToken && { pageToken }) });
    items.push(...(page.items ?? []));
    pageToken = page.nextPageToken ?? '';
  } while (pageToken && items.length < limit);
  if (pageToken) console.warn(`${path}: more than ${limit}; the rest is left out`);
  return items;
}

const idsIn = async (playlistId) =>
  (await allPages('playlistItems', { part: 'contentDetails', playlistId })).map(
    (item) => item.contentDetails.videoId,
  );

async function videosById(ids) {
  const videos = [];
  for (let i = 0; i < ids.length; i += 50) {
    const { items = [] } = await api('videos', {
      part: 'snippet,contentDetails,status,player',
      id: ids.slice(i, i + 50).join(','),
      // With a height asked for, the API says how wide the player is: how a vertical video is told.
      maxHeight: 720,
      maxResults: 50,
    });
    videos.push(...items.flatMap((item) => videoFromApi(item) ?? []));
  }
  return videos;
}

async function fromApi(source) {
  if (source.type === 'playlist') {
    const { items = [] } = await api('playlists', { part: 'snippet', id: source.id });
    if (!items[0]) throw new Error('no such public playlist');
    const { title } = items[0].snippet;
    const ids = [...new Set(await idsIn(source.id))];
    return {
      complete: true,
      source: { ...source, title },
      videos: await videosById(ids),
      playlists: [{ id: source.id, title, videos: ids }],
    };
  }
  const { items = [] } = await api('channels', { part: 'snippet,contentDetails', id: source.id });
  if (!items[0]) throw new Error('no such channel');
  const uploads = await idsIn(items[0].contentDetails.relatedPlaylists.uploads);
  const playlists = [];
  for (const list of await allPages('playlists', { part: 'snippet', channelId: source.id }, 500)) {
    playlists.push({
      id: list.id,
      title: list.snippet.title.trim(),
      videos: [...new Set(await idsIn(list.id))],
    });
  }
  return {
    complete: true,
    source: { ...source, title: items[0].snippet.title },
    videos: await videosById([...new Set(uploads)]),
    playlists,
  };
}

// The feeds.
const feed = async (kind, id) =>
  parseFeed(
    await get(`https://www.youtube.com/feeds/videos.xml?${kind}_id=${encodeURIComponent(id)}`),
  );

const playlistFeeds = new Map();
const playlistFeed = (id) => {
  const known =
    playlistFeeds.get(id) ??
    feed('playlist', id).catch((error) => {
      console.warn(`  playlist ${id}: ${error.message}`);
      return null;
    });
  playlistFeeds.set(id, known);
  return known;
};

async function fromFeeds(source, previous) {
  const main = await feed(source.type, source.id);
  const asList = (id, { title, videos }) => ({ id, title, videos: videos.map((v) => v.id) });
  if (source.type === 'playlist') {
    return {
      complete: false,
      source: { ...source, title: main.title },
      videos: main.videos,
      playlists: [asList(source.id, main)],
    };
  }
  const playlists = [];
  for (const { id } of previous?.playlists ?? []) {
    const list = await playlistFeed(id);
    if (list) playlists.push(asList(id, list));
  }
  // A playlist the owner tagged that no catalog has yet: its feed names its channel.
  for (const id of tagged) {
    const list = playlists.some((known) => known.id === id) ? null : await playlistFeed(id);
    if (list?.channel === source.id) playlists.push(asList(id, list));
  }
  return {
    complete: false,
    source: { ...source, title: main.title },
    videos: main.videos,
    playlists,
  };
}

const { scholars } = read('scholars.json');
const { shows } = read('shows.json');
const tagged = Object.keys(read('playlists.json').playlists);
const channels = [...scholars, ...shows].flatMap((owner) => owner.channels.map((c) => c.id));
const sources = new Map();
for (const id of channels) {
  if (!CHANNEL_ID.test(id)) throw new Error(`not a channel id: ${id}`);
  sources.set(id, { type: 'channel', id });
}

const changes = [];
const failed = [];
mkdirSync(join(folder, 'catalog'), { recursive: true });

async function refresh(source) {
  const previous = readCatalog(source.id);
  try {
    const fetched = key ? await fromApi(source) : await fromFeeds(source, previous);
    const change = mergeCatalog(
      previous,
      fetched,
      Date.now(),
      options.proposed ? readCatalog(source.id, join(options.proposed, `${source.id}.json`)) : null,
    );
    if (looksBroken(previous, change.catalog) && !options['accept-loss']) {
      throw new Error(
        `${change.catalog.videos.length} videos instead of ${previous.videos.length}; if that is right, run again with --accept-loss`,
      );
    }
    const write = worthWriting(previous, change.catalog);
    if (write) {
      writeFileSync(catalogPath(source.id), writeCatalog(change.catalog));
      changes.push(change);
    }
    console.log(
      `${change.catalog.source.title || source.id}: ${change.catalog.videos.length} videos, ${change.catalog.playlists.length} playlists; ${change.added.length} new, ${change.older.length} older, ${change.removed.length} gone${write ? '' : ' (nothing to write)'}`,
    );
  } catch (error) {
    failed.push(`${source.id}: ${error.message}`);
    console.error(`${source.id}: ${error.message}`);
  }
}

const wanted = (id) => !options.only || options.only === id;
for (const source of sources.values()) if (wanted(source.id)) await refresh(source);

// A show's playlist on a channel that isn't here (a network's, a guest's) is read by itself.
const inChannels = new Set(
  channels.flatMap((id) => readCatalog(id)?.playlists.map((list) => list.id) ?? []),
);
for (const id of new Set(shows.flatMap((show) => show.playlists))) {
  if (!PLAYLIST_ID.test(id)) throw new Error(`not a playlist id: ${id}`);
  if (!inChannels.has(id) && wanted(id)) await refresh({ type: 'playlist', id });
}

if (options.summary) {
  const problems =
    failed.length > 0
      ? ['### Not read this time', '', ...failed.map((f) => `- ${f.replace(/[`@<>]/g, ' ')}`), '']
      : [];
  writeFileSync(options.summary, [summarize(changes), ...problems].join('\n'));
}
console.log(
  `${key ? 'YouTube Data API' : 'YouTube feeds (no key: the latest 15 of each)'}: ${requests} requests`,
);
if (failed.length > 0) process.exitCode = 1;
