// Looks for new videos on the Dawah section's channels, lightly: their newest alone, never the whole
// of a channel. What is new goes into content/dawah/catalog/, for the owner to look through and
// commit; lengths, playlists and tags already there stay (scripts/dawah-catalog.mjs, the same
// merging as an export's).
//
//   pnpm content:dawah-check                 one look, by hand or by the computer's scheduler
//   pnpm content:dawah-check --every 2h      a look every two hours, until Ctrl+C (1h at the least)
//   pnpm content:dawah-check --dry-run       says what is new and writes nothing
//
// With YOUTUBE_API_KEY, by the YouTube Data API (one unit a channel, of 10,000 a day; lengths too).
// Without it, by each channel's public feed, which YouTube's robots.txt closes to automated readers:
// docs/CONTENT_GUIDE.md. If YouTube refuses, it is left alone for an hour, then two, four, up to a
// day, across runs. Nothing on the site or in a build runs this.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { CHANNEL_ID, writeCatalog } from './dawah-catalog.mjs';
import { checkAll, found, intervalOf, restFor, SPACING } from './dawah-latest.mjs';
import { youtube } from './dawah-youtube.mjs';

const { values: options } = parseArgs({
  options: { every: { type: 'string' }, 'dry-run': { type: 'boolean', default: false } },
});
const every = options.every === undefined ? null : intervalOf(options.every);
const key = process.env.YOUTUBE_API_KEY?.trim();
const via = key ? 'api' : 'feed';

const CATALOGS = 'content/dawah/catalog';
/** Beside the exports and like them not in Git: what was found, for a run nobody watched. */
const LOG = 'YouTubeChannelsJSONs/new-videos.log';
/** Between runs: until when YouTube is left alone, and where the last look stopped. */
const STATE = 'node_modules/.cache/dawah-check.json';

const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const catalogPath = (id) => join(CATALOGS, `${id}.json`);
const catalogOf = (id) => (existsSync(catalogPath(id)) ? json(catalogPath(id)) : null);
const say = (message) => console.log(`dawah-check: ${message}`);
const clock = (time) =>
  new Date(time).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' });

function readState() {
  try {
    const state = json(STATE);
    // A refusal of the feeds says nothing of the API, nor the other way round.
    return state.via === via ? state : {};
  } catch {
    return {};
  }
}
function writeState(state) {
  mkdirSync(dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify({ via, ...state }));
}

/** In one step, so that a build never reads half a file. */
function write(id, catalog) {
  if (options['dry-run']) return;
  mkdirSync(CATALOGS, { recursive: true });
  writeFileSync(`${catalogPath(id)}.part`, writeCatalog(catalog));
  renameSync(`${catalogPath(id)}.part`, catalogPath(id));
}

function log(lines) {
  if (options['dry-run'] || lines.length === 0) return;
  mkdirSync(dirname(LOG), { recursive: true });
  appendFileSync(LOG, lines.map((line) => `${clock(Date.now())}  ${line}\n`).join(''));
}

/** One look. Says until when to rest, if YouTube asked for it, and whether all went well. */
async function look() {
  const state = readState();
  if (Date.now() < state.until) {
    say(`YouTube asked for fewer requests: nothing is asked before ${clock(state.until)}`);
    return { until: state.until, fine: true };
  }
  const owners = [...json('content/dawah/scholars.json').scholars];
  owners.push(...json('content/dawah/shows.json').shows);
  const channels = [...new Set(owners.flatMap((owner) => owner.channels.map((c) => c.id)))];
  const wrong = channels.find((id) => !CHANNEL_ID.test(id));
  if (wrong) throw new Error(`not a channel id: ${wrong}`);

  const reader = youtube({ key, tries: 2, retry: 2 * SPACING });
  const { changes, failed, refused, next, unread } = await checkAll({
    channels,
    from: state.next,
    latest: reader.latest,
    catalogOf,
    write,
    wait,
  });
  const name = (id) => catalogOf(id)?.source.title || id;
  const lines = found(changes);
  for (const { id, message } of failed)
    lines.push(`${name(id)}: no answer this time (${message}); it keeps what it has`);
  const refusals = refused ? (state.refusals ?? 0) + 1 : 0;
  const until = refused ? Date.now() + restFor(refusals, refused.after) : undefined;
  if (refused)
    lines.push(
      `YouTube asks for fewer requests (${refused.message}): nothing more is asked before ${clock(until)}`,
    );
  writeState({ refusals, until, next });

  for (const line of lines) say(line);
  const added = changes.reduce((sum, change) => sum + change.added.length, 0);
  say(
    `${added || 'no'} new ${added === 1 ? 'video' : 'videos'}; ${channels.length - failed.length - unread.length} of ${channels.length} channels read, ${key ? 'API units' : 'requests'} used: ${reader.requests()}`,
  );
  if (changes.length > 0)
    say(
      options['dry-run']
        ? 'nothing was written (--dry-run)'
        : `written to ${CATALOGS}/: look through the changes, then commit them.${key ? '' : " Lengths and playlists come with a channel's next export."}`,
    );
  log(lines);
  return { until, fine: failed.length === 0 && !refused };
}

if (every === null) {
  const { fine } = await look();
  if (!fine) process.exitCode = 1;
} else {
  for (;;) {
    let until = 0;
    try {
      until = (await look()).until ?? 0;
    } catch (error) {
      // A file being edited, say: the next look may find it whole.
      say(error.message);
    }
    const next = Math.max(Date.now() + every, until);
    say(`next look at ${clock(next)}; Ctrl+C stops`);
    // By the clock, not one long wait: a computer that slept looks soon after it wakes.
    while (Date.now() < next) await wait(Math.min(60_000, next - Date.now()));
  }
}
