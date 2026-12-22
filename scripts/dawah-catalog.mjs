// The Dawah catalogs' logic, without network or files (scripts/dawah-import.mjs, dawah-check.mjs and
// dawah-refresh.mjs have those; tests/dawah.test.ts tests this). A catalog is what YouTube
// says about one source, a channel or a playlist: its videos and its playlists, titles unchanged.
// What the owner says about them (what a playlist is, what stays hidden, who takes part) is
// elsewhere, in content/dawah/*.json, and nothing here touches it.

export const VIDEO_ID = /^[\w-]{11}$/;
export const CHANNEL_ID = /^UC[\w-]{22}$/;
export const PLAYLIST_ID = /^(?:PL|OL|UU|FL)[\w-]{10,64}$/;

/** YouTube's rule for what its API returns: refreshed or deleted within 30 days. */
export const MAX_AGE_DAYS = 30;
/** Published this long before the last look, a video that turns up is an old one found late. */
const LATE_DAYS = 7;
/** A catalog that only got older is written again after this many days, well within the rule. */
const RECHECK_DAYS = 14;

const DAY = 86_400_000;
export const ageInDays = (checked, now) => Math.floor((now - Date.parse(checked)) / DAY);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const decodeXml = (text) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, dec, hex, name) =>
    dec || hex
      ? String.fromCodePoint(dec ? Number(dec) : Number.parseInt(hex, 16))
      : (ENTITIES[name] ?? whole),
  );

const tag = (xml, name) => {
  const found = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml)?.[1];
  return found === undefined ? null : decodeXml(found).trim();
};

/**
 * YouTube's own feed of a channel or a playlist (no key): its latest 15 entries at most, with
 * neither lengths nor playlists. A Short is told by its link.
 */
export function parseFeed(xml) {
  if (!/<feed[\s>]/.test(xml)) throw new Error('not a YouTube feed');
  const [head = '', ...entries] = xml.split(/<entry>/);
  return {
    title: tag(head, 'title') ?? '',
    /** The channel a playlist belongs to. */
    channel: tag(head, 'yt:channelId'),
    videos: entries.flatMap((entry) => {
      const id = tag(entry, 'yt:videoId');
      const title = tag(entry, 'title');
      const published = tag(entry, 'published');
      if (!id || !VIDEO_ID.test(id) || !title || !published) return [];
      return [
        {
          id,
          title,
          published: new Date(published).toISOString().replace('.000Z', 'Z'),
          ...(entry.includes(`youtube.com/shorts/${id}`) && { vertical: true }),
        },
      ];
    }),
  };
}

/** "PT1H2M3S" in seconds. */
export function secondsOf(duration) {
  const [, d, h, m, s] =
    /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(duration ?? '') ?? [];
  return (Number(d ?? 0) * 24 + Number(h ?? 0)) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0);
}

/** One of the API's videos as a catalog keeps it; null for one that isn't public, or not out yet. */
export function videoFromApi(item) {
  const { snippet = {}, status = {}, contentDetails = {}, player = {} } = item;
  if (!VIDEO_ID.test(item.id ?? '') || !snippet.title || !snippet.publishedAt) return null;
  if (status.privacyStatus && status.privacyStatus !== 'public') return null;
  if (snippet.liveBroadcastContent === 'upcoming') return null;
  const seconds = secondsOf(contentDetails.duration);
  return {
    id: item.id,
    title: snippet.title.trim(),
    published: snippet.publishedAt,
    ...(seconds > 0 && { seconds }),
    ...(Number(player.embedHeight) > Number(player.embedWidth) && { vertical: true }),
    ...(status.embeddable === false && { embeds: false }),
  };
}

/** Those without a date last; the same date leaves them in the order they came in. */
const newestFirst = (a, b) => {
  const [first, second] = [a.published ?? '', b.published ?? ''];
  return first < second ? 1 : first > second ? -1 : 0;
};

/** A feed's entries, at most. Asked for its newest alone, a channel gives at least these. */
const LATEST = 15;

/** A moment as the catalogs write it. */
export const stampOf = (time) => new Date(time).toISOString().replace(/\.\d+Z$/, 'Z');

/** The moment YouTube gave once stays: an export says the day alone, or nothing. */
const publishedOf = (known, next) =>
  known?.published?.includes('T') && !next.published?.includes('T')
    ? known.published
    : (next.published ?? known?.published ?? null);

/**
 * What a source's catalog becomes. `fetched.via`: 'export' (a file from YouTubeChannelsJSONs/),
 * 'api' or 'feed'. `fetched.complete`: it is all of the source, so what is gone from YouTube goes
 * from here; otherwise (the newest alone, by the feeds or the API; an export that stopped halfway)
 * what is known stays and the rest is added. A new upload gets `added`, the moment it came, which
 * is what "new" on the site is measured by. The videos of a source read for the first time don't,
 * nor do old ones found late (`older`: an export has them all, where the feeds gave the latest 15),
 * nor those without a date.
 */
export function mergeCatalog(previous, fetched, now) {
  const before = new Map((previous?.videos ?? []).map((video) => [video.id, video]));
  const stamp = stampOf(now);
  const day = stamp.slice(0, 10);
  // An export made before the newest videos were last read (`latest`: when, and how far back): of
  // those, what is known since stands, however often the same export is brought in again. For the
  // rest, the export is right.
  const { latest } = previous ?? {};
  const late = latest ? stamp < latest.read : day < (previous?.checked ?? '');
  const stands = (video) => late && (video.published ?? '') >= (latest?.since ?? '');
  const videos = new Map();
  for (const video of before.values())
    if (!fetched.complete || stands(video) || (video.published ?? '') > stamp)
      videos.set(video.id, video);
  const added = [];
  const older = [];
  const retitled = [];
  const isUpload = ({ published }) =>
    previous &&
    published &&
    !late &&
    Date.parse(published) > Date.parse(previous.checked) - LATE_DAYS * DAY;
  for (const video of fetched.videos) {
    const known = before.get(video.id);
    // Only the API, asked for everything, says all there is of a video: from the others, what they
    // leave out (a length, that it doesn't play elsewhere) is kept.
    const next = {
      ...(!(fetched.via === 'api' && fetched.complete) && known),
      ...video,
      ...(known && stands(known) && { title: known.title }),
      published: publishedOf(known, video),
    };
    delete next.added;
    if (known?.added) next.added = known.added;
    if (!known && isUpload(video)) {
      next.added = stamp;
      added.push(next);
    } else if (!known) older.push(next);
    else if (known.title !== next.title)
      retitled.push({ from: known.title, to: next.title, id: video.id });
    videos.set(video.id, next);
  }
  const removed = [...before.values()].filter((video) => !videos.has(video.id));

  const listsBefore = new Map((previous?.playlists ?? []).map((list) => [list.id, list]));
  const lists = new Map(fetched.complete && !late ? [] : listsBefore);
  for (const list of fetched.playlists) {
    // A feed has a playlist's latest 15; an export or the API, all of it, in its order.
    const known = listsBefore.get(list.id)?.videos ?? [];
    const all =
      fetched.via === 'feed'
        ? [...known, ...list.videos]
        : [...list.videos, ...(late ? known : [])];
    lists.set(list.id, { ...list, videos: [...new Set(all)] });
  }
  // Its name alone was read this time: its videos are those of the last time.
  for (const id of fetched.unread ?? []) {
    const list = listsBefore.get(id);
    if (list && !lists.has(id)) lists.set(id, list);
  }
  const newLists = [...lists.values()].filter((list) => !listsBefore.has(list.id));

  // The newest alone were read. If none of them was known, there may be more between them and the
  // rest than YouTube gave: until all of it is read again, it isn't known to be whole.
  const newest = !fetched.complete && fetched.via !== 'export';
  const gap =
    newest &&
    before.size > 0 &&
    fetched.videos.length >= LATEST &&
    !fetched.videos.some((video) => before.has(video.id));
  const complete = fetched.complete ? day : gap ? null : previous?.complete;
  const readTo = newest
    ? { read: stamp, since: fetched.videos.map((v) => v.published ?? '').sort()[0] ?? stamp }
    : late && latest;
  // The API's rule holds for as long as anything it gave is kept (MAX_AGE_DAYS): asked for the
  // newest alone, the rest is as old as it was.
  const api = fetched.via === 'api' && (fetched.complete || !previous?.api) ? day : previous?.api;
  const exported = fetched.via === 'export' ? stamp : previous?.exported;
  const catalog = {
    source: { ...fetched.source, title: fetched.source.title || previous?.source.title || '' },
    // How it was last read, and when.
    via: fetched.via,
    checked: late ? previous.checked : day,
    // The last time all of it was read.
    ...(complete && { complete }),
    ...(api && { api }),
    ...(exported && { exported }),
    // The last time its newest videos alone were read, and the oldest of those.
    ...(readTo && { latest: readTo }),
    videos: [...videos.values()].sort(newestFirst),
    playlists: [...lists.values()],
  };
  return { catalog, first: !previous, added, older, removed, retitled, newLists, gap };
}

/**
 * Whether a merged catalog says anything new. An export's date is news of its own (the site says
 * when the channels were last read); another reading of the same is written only once it is a
 * while old, so that the API's rule is kept without a change for every look.
 */
export function worthWriting(previous, next) {
  if (!previous) return true;
  const content = ({ $comment, via, checked, complete, api, latest, ...rest }) =>
    JSON.stringify(rest);
  if (content(previous) !== content(next)) return true;
  // Another date for the API's data only where all of it was asked for again.
  const since = next.api === previous.api ? previous.checked : (previous.api ?? previous.checked);
  return ageInDays(since, Date.parse(next.checked)) >= RECHECK_DAYS;
}

/** A sudden loss is more likely a fault on the way than a scholar emptying a channel. */
export const looksBroken = (previous, next) =>
  (previous?.videos.length ?? 0) >= 10 && next.videos.length < previous.videos.length / 2;

/** One video and one playlist to a line, so that a refresh reads as a diff. */
export function writeCatalog({ videos, playlists, ...head }) {
  const lines = (items) =>
    items.length === 0
      ? '[]'
      : `[\n${items.map((i) => `    ${JSON.stringify(i)}`).join(',\n')}\n  ]`;
  const fields = Object.entries({
    $comment:
      "From YouTube, by pnpm content:dawah (the channel's export), pnpm content:dawah-check (its newest videos) or pnpm content:dawah-feeds; `via` says how it was last read. Do not edit by hand: what you say about a video or a playlist goes in videos.json and playlists.json.",
    ...head,
  }).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
  return `{\n${[...fields, `  "videos": ${lines(videos)}`, `  "playlists": ${lines(playlists)}`].join(',\n')}\n}\n`;
}

/** Words that usually name a book's explanation or a podcast: a hint for the owner, never a tag. */
const HINTS = [
  ['book-explanation', /شرح\s+(كتاب|متن|رسالة|منظومة)|مدارسة|قراءة في كتاب/],
  ['podcast', /بودكاست|podcast/i],
];
export const hintFor = (title) => HINTS.find(([, words]) => words.test(title))?.[0] ?? null;
