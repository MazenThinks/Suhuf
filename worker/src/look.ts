import scholars from '../../content/dawah/scholars.json';
import shows from '../../content/dawah/shows.json';
import { stampOf } from '../../scripts/dawah-catalog.mjs';
import { Refused, youtube } from '../../scripts/dawah-youtube.mjs';
import { LATE_DAYS, LIVE_DAYS } from '../../src/lib/dawah/model';
import type { Database } from './database';
import { prepareAnswer } from './latest';

/** Whose videos are looked for: the channels the owner chose, as they were when it was deployed. */
export const CHANNELS = [
  ...new Set([...scholars.scholars, ...shows.shows].flatMap((s) => s.channels.map((c) => c.id))),
];

const DAY = 86_400_000;
/** YouTube's API gives 50 videos to a request; two requests a run at most. */
const PAGE = 50;
const VIDEOS_A_RUN = 100;
/** With a second try for each, and the videos' own requests, inside the 50 a free run may make. */
const CHANNELS_A_RUN = 20;

type Known = { id: string; seconds: number | null; read: string };
type Seen = { id: string; tried: string; looked: string | null };
type Found = {
  id: string;
  title: string;
  published: string;
  seconds?: number;
  vertical?: boolean;
  embeds?: boolean;
};

/** Not `localeCompare`: loading its rules takes half the 10 ms a free run may compute. */
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** What went wrong, in a word: YouTube's own sentences may name the owner's project. */
const inShort = (error: unknown) =>
  /HTTP \d+(?: \(\w+)?/.exec(error instanceof Error ? error.message : '')?.[0].replace('(', '') ??
  'no answer';

/**
 * One look, every half hour: each channel's latest uploads, then length and shape of those not known
 * yet, and again of some that are, so that a title changed or a video taken down is followed within
 * hours. Nothing is written until YouTube has answered; what fails is tried again at the next look.
 */
export async function look(db: Database, key: string, now: number) {
  const stamp = stampOf(now);
  const oldest = stampOf(now - LIVE_DAYS * DAY);
  const yt = youtube({ key, tries: 2, pause: 0 });

  const [{ results: seen }, { results: known }, { results: hidden }] = await Promise.all([
    db.prepare('SELECT id, tried, looked FROM channels').all<Seen>(),
    db
      .prepare('SELECT id, seconds, read FROM videos ORDER BY seconds IS NOT NULL, read')
      .all<Known>(),
    db.prepare('SELECT id FROM hidden').all<{ id: string }>(),
  ]);
  const before = new Map(seen.map((channel) => [channel.id, channel]));
  const tried = (id: string) => before.get(id)?.tried ?? '';
  const due = [...CHANNELS].sort((a, b) => order(tried(a), tried(b)));

  const looks: { id: string; title: string; looked: string | null; error: string | null }[] = [];
  const passed = new Set([...known, ...hidden].map((video) => video.id));
  const fresh = new Map<string, { channel: string; published: string }>();
  let refused = false;
  for (const id of due.slice(0, CHANNELS_A_RUN)) {
    try {
      const { title, videos } = await yt.uploads(id);
      for (const video of videos)
        if (video.published >= oldest && !passed.has(video.id) && !fresh.has(video.id))
          fresh.set(video.id, { channel: id, published: video.published });
      looks.push({ id, title, looked: stamp, error: null });
    } catch (error) {
      looks.push({ id, title: '', looked: null, error: inShort(error) });
      // Asked for fewer requests, or the day's are used up: nothing more until the next look.
      refused = error instanceof Refused;
      // YouTube itself is away, twice: the other channels are the first ones next time.
      if (refused || !looks.at(-1)?.error?.startsWith('HTTP 4')) break;
    }
  }

  // The new ones, the newest first; the rest of the request for those whose length isn't known yet,
  // then for those asked for longest ago.
  const wanted = [...fresh.keys()]
    .sort((a, b) => order(fresh.get(b)?.published ?? '', fresh.get(a)?.published ?? ''))
    .slice(0, VIDEOS_A_RUN);
  const room = Math.max(PAGE, Math.ceil(wanted.length / PAGE) * PAGE) - wanted.length;
  const again = known.slice(0, room).map((video) => video.id);
  let found: Found[] = [];
  let answered = false;
  if (wanted.length + again.length > 0 && !refused)
    try {
      found = await yt.videosById([...wanted, ...again]);
      // Not one of many is a fault on the way, not everyone taking their videos down at once.
      answered = found.length > 0 || again.length <= 3;
    } catch (error) {
      // The new ones wait for the next look: without this answer, one to come would pass for one out.
      for (const each of looks) each.error ??= `videos: ${inShort(error)}`;
    }

  const there = new Set(found.map((video) => video.id));
  const gone = answered ? again.filter((id) => !there.has(id)) : [];
  const rows = found.map((video) => {
    const channel = fresh.get(video.id)?.channel;
    const last = before.get(channel ?? '')?.looked;
    return {
      ...video,
      channel: channel ?? '',
      // A channel looked at for the first time has nothing new, only what it has.
      added:
        last && Date.parse(video.published) > Date.parse(last) - LATE_DAYS * DAY
          ? stamp
          : video.published,
    };
  });

  await db.batch([
    // One known already keeps its channel and when it came.
    db
      .prepare(
        `INSERT INTO videos (id, channel, title, published, added, seconds, vertical, embeds, read)
         SELECT v ->> 'id', v ->> 'channel', v ->> 'title', v ->> 'published', v ->> 'added',
           v ->> 'seconds', coalesce(v ->> 'vertical', 0), coalesce(v ->> 'embeds', 1), ?2
         FROM (SELECT value AS v FROM json_each(?1)) WHERE true
         ON CONFLICT (id) DO UPDATE SET title = excluded.title, published = excluded.published,
           seconds = excluded.seconds, vertical = excluded.vertical, embeds = excluded.embeds,
           read = excluded.read`,
      )
      .bind(JSON.stringify(rows), stamp),
    db
      .prepare(
        `DELETE FROM videos WHERE published < ?1 OR read < ?2
           OR id IN (SELECT value FROM json_each(?3))
           OR channel NOT IN (SELECT value FROM json_each(?4))`,
      )
      // YouTube's rule: what its API gave isn't kept 30 days without asking again.
      .bind(oldest, stampOf(now - 29 * DAY), JSON.stringify(gone), JSON.stringify(CHANNELS)),
    db
      .prepare(
        `INSERT INTO channels (id, title, tried, looked, error)
         SELECT c ->> 'id', c ->> 'title', ?2, c ->> 'looked', c ->> 'error'
         FROM (SELECT value AS c FROM json_each(?1)) WHERE true
         ON CONFLICT (id) DO UPDATE SET tried = excluded.tried, error = excluded.error,
           looked = coalesce(excluded.looked, looked),
           title = CASE excluded.title WHEN '' THEN title ELSE excluded.title END`,
      )
      .bind(JSON.stringify(looks), stamp),
    db
      .prepare('DELETE FROM channels WHERE id NOT IN (SELECT value FROM json_each(?1))')
      .bind(JSON.stringify(CHANNELS)),
    db.prepare('DELETE FROM ready'),
  ]);
  await prepareAnswer(db);
}
