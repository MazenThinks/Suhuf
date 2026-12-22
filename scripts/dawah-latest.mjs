// One look at every channel for new videos (scripts/dawah-check.mjs runs it; tests/dawah-check.test.ts
// tests this). No network and no files of its own: they are handed in. What it keeps to: one small
// request a channel, seconds between them, and none at all once YouTube says it is too many.
import { mergeCatalog, worthWriting } from './dawah-catalog.mjs';
import { Refused } from './dawah-youtube.mjs';

const HOUR = 3_600_000;
/** Between two channels. */
export const SPACING = 5_000;
/** This many channels in a row without an answer: it is the connection or YouTube, not a channel. */
export const FAULTS = 3;
export const SHORTEST = HOUR;
const LONGEST = 24 * HOUR;

/** "2h", "90m": in ms. Never more often than every hour, nor less than once a day. */
export function intervalOf(text) {
  const [, count, unit] = /^(\d+(?:\.\d+)?)(h|m)$/.exec(text.trim()) ?? [];
  const ms = Number(count) * (unit === 'h' ? HOUR : HOUR / 60);
  if (!(ms >= SHORTEST && ms <= LONGEST))
    throw new Error(`--every takes 1h to 24h, such as 2h or 90m, not "${text}"`);
  return ms;
}

/** How long to leave YouTube alone: an hour, doubled each time it refuses again, a day at most. */
export const restFor = (refusals, asked = 0) =>
  Math.max(asked, Math.min(LONGEST, HOUR * 2 ** (refusals - 1)));

/**
 * `channels`: ids. `from`: the one to begin with, where the last look stopped, so that the same ones
 * don't always go without. `latest`: asks YouTube for a channel's newest. `write`: takes a changed
 * catalog. Lengths, playlists and what the owner says about them are kept by `mergeCatalog`.
 */
export async function checkAll({ channels, from, latest, catalogOf, write, wait, now = Date.now }) {
  const start = Math.max(0, channels.indexOf(from));
  const order = [...channels.slice(start), ...channels.slice(0, start)];
  const changes = [];
  const failed = [];
  let inARow = 0;
  for (const [i, id] of order.entries()) {
    if (i > 0) await wait(SPACING);
    try {
      const known = new Set(catalogOf(id)?.videos.map((video) => video.id));
      const fetched = await latest(id, known);
      // Read again: an import or a build may have written it while YouTube was answering.
      const previous = catalogOf(id);
      const change = mergeCatalog(previous, fetched, now());
      inARow = 0;
      if (!worthWriting(previous, change.catalog)) continue;
      write(id, change.catalog);
      changes.push({ id, ...change });
    } catch (error) {
      if (error instanceof Refused)
        return { changes, failed, refused: error, next: id, unread: order.slice(i) };
      failed.push({ id, message: error.message });
      if (++inARow === FAULTS && i + 1 < order.length)
        return { changes, failed, next: order[i + 1], unread: order.slice(i + 1) };
    }
  }
  return { changes, failed, unread: [] };
}

/** What a look found, a line each, for the owner: new ones first, with their links. */
export function found(changes) {
  const lines = [];
  for (const { catalog, first, added, older, retitled, gap } of changes) {
    const { title, id } = catalog.source;
    const name = title || id;
    const said = lines.length;
    if (first) lines.push(`${name}: read for the first time, ${catalog.videos.length} videos`);
    else {
      const line = (video) =>
        `${name}: ${video.title}  https://www.youtube.com/watch?v=${video.id}`;
      for (const video of added) lines.push(`NEW  ${line(video)}`);
      for (const video of older) lines.push(`older, found now  ${line(video)}`);
    }
    for (const { from, to } of retitled) lines.push(`renamed  ${name}: "${from}" is now "${to}"`);
    if (gap)
      lines.push(
        `${name}: none of its newest was known, so there may be more than YouTube gave. Export it (pnpm content:dawah lists the command).`,
      );
    // The hour of a video whose day alone was known, or the day of this look after two weeks.
    if (lines.length === said) lines.push(`${name}: nothing new, dates brought up to date`);
  }
  return lines;
}
