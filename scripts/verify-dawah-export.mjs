// Checks the exported Dawah section. Runs after `next build` as part of `pnpm build`.
//
// Fails the build where:
// 1. a video's or a playlist's title differs from what YouTube gave (content/dawah/catalog/): titles
//    are the channels' own, never rewritten; a list points at a video that isn't there; a page or a
//    feed is missing;
// 2. a page asks anything of YouTube or Google by itself (spec §4.8: nothing before Play);
// 3. the site nears what the free hosting takes (20,000 files; 25 MiB a file).
// Warns where a hand-written entry names a video or a playlist that is gone (a channel may delete one
// at any time), where the library file grows heavy for phones, and where what the YouTube API gave nears the
// 30 days it may be kept without being asked for again.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ageInDays, MAX_AGE_DAYS } from './dawah-catalog.mjs';

const MAX_FILES = 20_000;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** The whole library in one file, for the search alone: past this, compressed, it should be split. */
const HEAVY = 600 * 1024;

const failures = [];
const warnings = [];
const read = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    failures.push(`missing: ${path}`);
    return null;
  }
};
const json = (path) => JSON.parse(read(path) ?? 'null');

const { scholars } = json('content/dawah/scholars.json');
const catalogs = readdirSync('content/dawah/catalog')
  .filter((name) => name.endsWith('.json'))
  .map((name) => json(join('content/dawah/catalog', name)));
const titles = new Map();
for (const { videos, playlists } of catalogs)
  for (const { id, title } of [...videos, ...playlists]) {
    if (!titles.has(id)) titles.set(id, new Set());
    titles.get(id).add(title);
  }

const checkTitles = (where, { videos, lists }) => {
  for (const [id, title] of videos)
    if (!titles.get(id)?.has(title))
      failures.push(`${where}, video ${id}: its title isn't the channel's`);
  for (const [id, title, , , inList, extra] of lists) {
    if (!extra?.show && !titles.get(id)?.has(title))
      failures.push(`${where}, playlist ${id}: its title isn't the channel's`);
    if (inList.some((at) => !videos[at])) failures.push(`${where}, ${id}: a video isn't there`);
  }
};
const packed = json('out/data/dawah/catalog.json');
if (packed) {
  checkTitles('catalog.json', packed);
  // The pieces a video's or a list's page loads: all of it is in them.
  const inPieces = new Set();
  for (const name of readdirSync('out/data/dawah/videos')) {
    const piece = json(join('out/data/dawah/videos', name));
    checkTitles(`videos/${name}`, piece);
    for (const [id] of piece.videos) inPieces.add(id);
  }
  for (const [id] of packed.videos)
    if (!inPieces.has(id)) failures.push(`video ${id}: in none of data/dawah/videos/`);
  for (const [id, , , , videos] of packed.lists) {
    const piece = json(`out/data/dawah/lists/${id}.json`);
    if (!piece) continue;
    checkTitles(`lists/${id}.json`, piece);
    const order = (from, list) => list.map((at) => from.videos[at]?.[0]).join();
    if (order(packed, videos) !== order(piece, piece.lists[0]?.[4] ?? []))
      failures.push(`lists/${id}.json: not the list's videos in its order`);
  }
  // What a scholar's page loads: every video and list of theirs, none missing.
  for (const { id: scholar } of scholars) {
    const piece = json(`out/data/dawah/scholars/${scholar}.json`);
    if (!piece) continue;
    checkTitles(`scholars/${scholar}.json`, piece);
    const theirs = ({ scholars: named, videos, lists }) => {
      const at = named.findIndex(({ id }) => id === scholar);
      const ids = (rows) => rows.filter((row) => row[3].includes(at)).map(([id]) => id);
      return JSON.stringify([ids(videos), ids(lists)]);
    };
    if (theirs(packed) !== theirs(piece))
      failures.push(`scholars/${scholar}.json: not all of the scholar's videos, newest first`);
  }
  // What the feed loads first: the beginning of the library.
  const recent = json('out/data/dawah/recent.json');
  if (recent) {
    checkTitles('recent.json', recent);
    const ids = ({ videos }) => videos.map(([id]) => id);
    if (ids(recent).join() !== ids(packed).slice(0, recent.videos.length).join())
      failures.push('recent.json: not the newest videos');
  }
  const size = gzipSync(JSON.stringify(packed)).length;
  if (size > HEAVY)
    warnings.push(
      `the library file is ${Math.round(size / 1024)} KB compressed: time to split it (docs/TECHNICAL_ARCHITECTURE.md §12)`,
    );
}
const updates = json('out/data/dawah/updates.json');
if (packed && updates && updates.videos.length !== Math.min(30, packed.videos.length))
  failures.push('updates.json: not the newest 30');

for (const name of ['dawah', ...scholars.map((s) => `dawah-${s.id}`)]) {
  const feed = read(`out/feeds/${name}.xml`);
  if (feed && !(feed.startsWith('<?xml') && feed.trimEnd().endsWith('</feed>')))
    failures.push(`feeds/${name}.xml: not a feed`);
}

// Nothing on a page that a browser fetches by itself. (Links to YouTube are only followed.)
const FETCHED = /<(?:script|img|iframe|link|source|video)\b[^>]*(?:youtube|ytimg|google)[^>]*>/i;
for (const locale of ['ar', 'en'])
  for (const page of [
    '',
    'dawah/',
    'dawah/watch/',
    'dawah/list/',
    ...scholars.map((s) => `dawah/scholars/${s.id}/`),
  ]) {
    const path = `out/${locale}/${page}index.html`;
    const found = FETCHED.exec(read(path) ?? '')?.[0];
    if (found) failures.push(`${path}: asks YouTube by itself: ${found.slice(0, 120)}`);
  }

const files = readdirSync('out', { recursive: true, withFileTypes: true }).filter((f) =>
  f.isFile(),
);
if (files.length > MAX_FILES)
  failures.push(`${files.length} files: the hosting takes ${MAX_FILES}`);
for (const file of files) {
  const path = join(file.parentPath, file.name);
  if (statSync(path).size > MAX_FILE_BYTES) failures.push(`${path}: over 25 MiB`);
}

for (const [file, key] of [
  ['playlists.json', 'playlists'],
  ['videos.json', 'videos'],
])
  for (const id of Object.keys(json(`content/dawah/${file}`)[key]))
    if (!titles.has(id)) warnings.push(`${file}: ${id} isn't on any of the channels`);

for (const { source, api } of catalogs) {
  if (!api) continue;
  const age = ageInDays(api, Date.now());
  if (age > MAX_AGE_DAYS - 5)
    warnings.push(
      `${source.title}: read from the YouTube API ${age} days ago; it may be kept ${MAX_AGE_DAYS} without being read again (pnpm content:dawah-feeds, with a key)`,
    );
}

for (const warning of warnings)
  console.warn(`${process.env.GITHUB_ACTIONS ? '::warning::' : ''}verify-dawah-export: ${warning}`);
if (failures.length > 0) {
  console.error(`verify-dawah-export: ${failures.length} problems`);
  for (const failure of failures.slice(0, 20)) console.error(`  ${failure}`);
  process.exit(1);
}
console.log(
  `verify-dawah-export: ${packed.videos.length} videos and ${packed.lists.length} playlists and shows of ${scholars.length} scholar${scholars.length === 1 ? '' : 's'}, titles as the channels wrote them; no page asks YouTube for anything in its HTML; ${files.length} files of the hosting's ${MAX_FILES}`,
);
