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
/** The whole library in one file, for the search: past this, compressed, it should be split. */
const HEAVY = 300 * 1024;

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

const packed = json('out/data/dawah/catalog.json');
if (packed) {
  for (const [id, title] of packed.videos)
    if (!titles.get(id)?.has(title)) failures.push(`video ${id}: its title isn't the channel's`);
  for (const [id, title, , , videos, extra] of packed.lists) {
    if (!extra?.show && !titles.get(id)?.has(title))
      failures.push(`playlist ${id}: its title isn't the channel's`);
    if (videos.some((at) => !packed.videos[at])) failures.push(`list ${id}: a video isn't there`);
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

for (const { source, via, checked, complete } of catalogs) {
  if (!via.startsWith('api')) continue;
  const age = ageInDays(complete ?? checked, Date.now());
  if (age > MAX_AGE_DAYS - 5)
    warnings.push(
      `${source.title}: read from the YouTube API ${age} days ago; it may be kept ${MAX_AGE_DAYS} without being read again (pnpm content:dawah, with a key)`,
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
  `verify-dawah-export: ${packed.videos.length} videos and ${packed.lists.length} playlists and shows of ${scholars.length} scholar${scholars.length === 1 ? '' : 's'}, titles as the channels wrote them; nothing asked of YouTube before Play; ${files.length} files of the hosting's ${MAX_FILES}`,
);
