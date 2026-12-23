// Brings the channel exports in YouTubeChannelsJSONs/ (made by youtube_channel_to_json.py) into
// content/dawah/catalog/, one file a channel: what the site is built from, and what is committed.
//
//   pnpm content:dawah             every export in the folder
//   pnpm content:dawah --accept    take them as they are: write even if over half of a channel's
//                                  videos are gone or its titles came translated
//
// `pnpm build` starts with it too (--build), so an export dropped in is on the site after a build;
// there, and only there, a file that can't be used is a warning. No network. A channel without an
// export keeps the catalog it has, and one with a partial export loses nothing (docs/CONTENT_GUIDE.md).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { looksBroken, mergeCatalog, worthWriting, writeCatalog } from './dawah-catalog.mjs';
import { isOlder, readExport, report, TRANSLATED, translated } from './dawah-export.mjs';

const EXPORTS = 'YouTubeChannelsJSONs';
const CATALOGS = 'content/dawah/catalog';

const { values: options } = parseArgs({
  options: {
    accept: { type: 'boolean', default: false },
    build: { type: 'boolean', default: false },
  },
});
const say = (message) => console.log(`dawah-import: ${message}`);
const problems = [];
const problem = (message) => {
  problems.push(message);
  console.warn(`dawah-import: ${message}`);
};

const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const catalogPath = (id) => join(CATALOGS, `${id}.json`);
const catalogOf = (id) => (existsSync(catalogPath(id)) ? json(catalogPath(id)) : null);

const owned = [
  ...json('content/dawah/scholars.json').scholars.map((s) => ({ ...s, name: s.name.en })),
  ...json('content/dawah/shows.json').shows.map((s) => ({ ...s, name: s.title.en ?? s.title.ar })),
].flatMap(({ name, channels }) => channels.map((channel) => ({ ...channel, name })));

const names = existsSync(EXPORTS)
  ? readdirSync(EXPORTS)
      .filter((name) => /\.json$/i.test(name))
      .sort()
  : [];

// The newest export of each channel.
const exports = new Map();
for (const name of names) {
  try {
    const read = { ...readExport(readFileSync(join(EXPORTS, name), 'utf8'), options), name };
    const { id, title } = read.source;
    const other = exports.get(id);
    if (!owned.some((channel) => channel.id === id)) {
      problem(
        `${name}: "${title}" (${id}) is no channel of scholars.json or shows.json, so it stays out`,
      );
    } else if (other) {
      const [newest, second] = read.at > other.at ? [read, other] : [other, read];
      say(`${second.name}: ${newest.name} is a newer export of the same channel`);
      exports.set(id, newest);
    } else exports.set(id, read);
  } catch (error) {
    problem(`${name}: ${error.message}. Its channel, if known, keeps what it has.`);
  }
}

let written = 0;
for (const [id, read] of exports) {
  const previous = catalogOf(id);
  if (isOlder(previous, read.at)) {
    say(`${read.name}: older than what is here already (${previous.checked}), left alone`);
    continue;
  }
  const change = mergeCatalog(previous, read, read.at);
  if (!options.accept) {
    const inOtherWords = translated(change.retitled);
    if (inOtherWords.length >= TRANSLATED) {
      const [{ from, to }] = inOtherWords;
      problem(
        `${read.name}: ${inOtherWords.length} Arabic titles came back translated ("${from}" as "${to}"). Export it again with --lang ar. The channel keeps what it has.`,
      );
      continue;
    }
    if (looksBroken(previous, change.catalog)) {
      problem(
        `${read.name}: ${change.catalog.videos.length} videos instead of ${previous.videos.length}, more likely a fault than a channel emptied. Export it again; if it is right, pnpm content:dawah --accept. The channel keeps what it has.`,
      );
      continue;
    }
  }
  const write = worthWriting(previous, change.catalog);
  if (write) {
    mkdirSync(CATALOGS, { recursive: true });
    writeFileSync(catalogPath(id), writeCatalog(change.catalog));
    written++;
  }
  // A build says only what changed; by hand, everything about the file.
  if (options.build && !write) continue;
  for (const line of report(change)) say(line);
  if (!read.complete)
    say(
      `  only part of it could be read, so nothing was removed: ${read.holes[0] ?? `${read.unread.length} playlists`}${read.holes.length > 1 ? ` (and ${read.holes.length - 1} more)` : ''}`,
    );
  if (read.undated > 0)
    say(`  ${read.undated} without a date: run the same export again, it goes on from the rest`);
  if (read.unmeasured > 0)
    say(
      `  ${read.unmeasured} without a length${read.unmeasured === read.videos.filter((v) => !v.vertical).length ? ': made with an older export script, run it again' : ''}`,
    );
  if (read.unusable > 0) say(`  ${read.unusable} entries without an id or a title, left out`);
}

if (!options.build) {
  const missing = owned.filter(({ id }) => !exports.has(id));
  if (missing.length > 0) {
    say(`${missing.length} of ${owned.length} channels have no export in ${EXPORTS}/:`);
    for (const { id, handle, name } of missing) {
      const have = catalogOf(id);
      const file = `${EXPORTS}/${(handle ?? id).replace(/^@/, '')}.json`;
      say(
        `  ${name}: ${have ? `${have.complete ? 'the' : 'only the latest'} ${have.videos.length} videos read on ${have.checked}` : 'nothing yet'}`,
      );
      // In quotes: PowerShell reads a bare @name as something of its own.
      console.log(`    python youtube_channel_to_json.py "${handle ?? id}" --lang ar -o "${file}"`);
    }
    say('  every channel, one after the other, each with its whole archive:');
    console.log('    python youtube_channel_to_json.py --all');
  }
  if (problems.length > 0) process.exitCode = 1;
}
if (written > 0)
  say(`${written} written to ${CATALOGS}/: look through the changes and commit them`);
