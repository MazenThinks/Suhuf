// The Dawah catalogs' logic, without network or files (scripts/dawah-refresh.mjs has those;
// tests/dawah.test.ts tests this). A catalog is what YouTube says about one source, a channel or a
// playlist: its videos and its playlists, titles unchanged. What the owner says about them (what a
// playlist is, what stays hidden, who takes part) is elsewhere, in content/dawah/*.json, and a
// refresh never touches it.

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

const newestFirst = (a, b) =>
  a.published < b.published ? 1 : a.published > b.published ? -1 : a.id < b.id ? -1 : 1;

/**
 * What a source's catalog becomes. `fetched.complete`: the API gave all of it, so what is gone from
 * YouTube goes from here; otherwise (the feeds) what is known stays and the latest are added.
 * A new upload gets `added`, the moment it came, which is what "new" on the site is measured by. The
 * videos of a source read for the first time don't, nor do old ones found late (`older`: the API
 * gives them all, where the feeds gave the latest 15).
 */
export function mergeCatalog(previous, fetched, now, proposed = null) {
  // Found by an earlier run and not merged yet: it keeps the moment it was first seen.
  const seen = new Map((proposed?.videos ?? []).map((video) => [video.id, video.added]));
  const before = new Map((previous?.videos ?? []).map((video) => [video.id, video]));
  const stamp = new Date(now).toISOString().replace(/\.\d+Z$/, 'Z');
  const videos = new Map();
  if (!fetched.complete) for (const video of before.values()) videos.set(video.id, video);
  const added = [];
  const older = [];
  const retitled = [];
  const isUpload = ({ published }) =>
    previous && Date.parse(published) > Date.parse(previous.checked) - LATE_DAYS * DAY;
  for (const video of fetched.videos) {
    const known = before.get(video.id);
    // The feeds say less than the API did: keep what they leave out.
    const next = { ...(!fetched.complete && known), ...video };
    delete next.added;
    if (known?.added) next.added = known.added;
    if (!known && isUpload(video)) {
      next.added = seen.get(video.id) ?? stamp;
      added.push(next);
    } else if (!known) older.push(next);
    else if (known.title !== video.title)
      retitled.push({ from: known.title, to: video.title, id: video.id });
    videos.set(video.id, next);
  }
  const removed = [...before.values()].filter((video) => !videos.has(video.id));

  const listsBefore = new Map((previous?.playlists ?? []).map((list) => [list.id, list]));
  const lists = new Map(fetched.complete ? [] : listsBefore);
  for (const list of fetched.playlists) {
    const known = fetched.complete ? [] : (listsBefore.get(list.id)?.videos ?? []);
    lists.set(list.id, { ...list, videos: [...new Set([...known, ...list.videos])] });
  }
  const newLists = [...lists.values()].filter((list) => !listsBefore.has(list.id));

  const catalog = {
    source: { ...fetched.source, title: fetched.source.title || previous?.source.title || '' },
    // Once from the API, the 30-day rule holds for what is kept from it.
    via: fetched.complete
      ? 'api'
      : previous?.via === 'api'
        ? 'api and feed'
        : (previous?.via ?? 'feed'),
    checked: stamp.slice(0, 10),
    // The last time all of it was read: a feed renews only its latest 15.
    ...((fetched.complete || previous?.complete) && {
      complete: fetched.complete ? stamp.slice(0, 10) : previous.complete,
    }),
    videos: [...videos.values()].sort(newestFirst),
    playlists: [...lists.values()],
  };
  return { catalog, first: !previous, added, older, removed, retitled, newLists };
}

/** Whether a merged catalog says anything new, or is due to be written again for its date alone. */
export function worthWriting(previous, next) {
  if (!previous) return true;
  const content = ({ checked, complete, ...rest }) => JSON.stringify(rest);
  if (content(previous) !== content(next)) return true;
  return ageInDays(previous.complete ?? previous.checked, Date.parse(next.checked)) >= RECHECK_DAYS;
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
      'Generated by scripts/dawah-refresh.mjs from YouTube. Do not edit by hand: what you say about a video or a playlist goes in videos.json and playlists.json.',
    ...head,
  }).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
  return `{\n${[...fields, `  "videos": ${lines(videos)}`, `  "playlists": ${lines(playlists)}`].join(',\n')}\n}\n`;
}

/** A title from YouTube inside the pull request's text: as code, so nothing in it acts there. */
const quoted = (text) => `\`${text.replace(/[`\r\n]+/g, ' ').trim() || ' '}\``;

/** Words that usually name a book's explanation or a podcast: a hint for the owner, never a tag. */
const HINTS = [
  ['book-explanation', /شرح\s+(كتاب|متن|رسالة|منظومة)|مدارسة|قراءة في كتاب/],
  ['podcast', /بودكاست|podcast/i],
];
export const hintFor = (title) => HINTS.find(([, words]) => words.test(title))?.[0] ?? null;

/** What a refresh found, for the owner to read before merging it. */
export function summarize(changes) {
  const count = (of) => changes.reduce((sum, change) => sum + change[of].length, 0);
  const first = changes.filter((change) => change.first).length;
  const headline =
    count('added') > 0
      ? `${count('added')} new ${count('added') === 1 ? 'video' : 'videos'}`
      : first > 0
        ? `${first} ${first === 1 ? 'source' : 'sources'} read for the first time`
        : count('newLists') + count('removed') + count('retitled') > 0
          ? 'changes on the channels'
          : 'the channels read again';
  const lines = [headline, ''];
  const unchanged = [];
  for (const { catalog, first, added, older, removed, retitled, newLists } of changes) {
    if (!first && [added, older, removed, retitled, newLists].every((list) => list.length === 0)) {
      unchanged.push(quoted(catalog.source.title || catalog.source.id));
      continue;
    }
    lines.push(`### ${quoted(catalog.source.title || catalog.source.id)}`, '');
    if (first)
      lines.push(
        `Read for the first time: ${older.length} videos, ${catalog.playlists.length} playlists.`,
        '',
      );
    else {
      const videoLine = (v) =>
        `- [watch](https://www.youtube.com/watch?v=${v.id}) ${quoted(v.title)} (${v.published.slice(0, 10)})`;
      if (added.length > 0)
        lines.push(`**New videos: ${added.length}**`, '', ...added.map(videoLine), '');
      if (older.length > 0)
        lines.push(`Older videos found: ${older.length} (not shown as new).`, '');
      if (removed.length > 0)
        lines.push(
          `**No longer on YouTube: ${removed.length}**`,
          '',
          ...removed.map((v) => `- ${quoted(v.title)}`),
          '',
        );
      if (retitled.length > 0)
        lines.push(
          `**Renamed: ${retitled.length}**`,
          '',
          ...retitled.map((v) => `- ${quoted(v.from)} → ${quoted(v.to)}`),
          '',
        );
    }
    if (newLists.length > 0) {
      lines.push(
        `**New playlists: ${newLists.length}** (untagged until you say what they are in \`content/dawah/playlists.json\`)`,
        '',
      );
      for (const list of newLists) {
        const hint = hintFor(list.title);
        lines.push(
          `- ${quoted(list.title)}: ${list.videos.length} videos, \`${list.id}\`${hint ? `; its title suggests \`${hint}\`` : ''}`,
        );
      }
      lines.push('');
    }
  }
  if (unchanged.length > 0) lines.push(`Nothing new: ${unchanged.join(', ')}.`, '');
  // GitHub takes 65,536 characters.
  const text = lines.join('\n');
  return text.length > 60_000
    ? `${text.slice(0, text.lastIndexOf('\n', 60_000))}\n\n(and more)`
    : text;
}
