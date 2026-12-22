// Reads one channel export, a JSON file made by youtube_channel_to_json.py, for the Dawah catalogs
// (scripts/dawah-import.mjs brings them in; tests/dawah-import.test.ts tests this). No network, no
// files. Whatever is missing from an export is left missing: nothing is guessed.
import { CHANNEL_ID, hintFor, PLAYLIST_ID, stampOf, VIDEO_ID } from './dawah-catalog.mjs';

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const dayOf = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && !Number.isNaN(Date.parse(value)) ? value : null;
/** YouTube's stand-ins in a playlist for what was deleted or made private. */
const GONE = /^\[(?:private|deleted) video\]$/i;
const unique = (values) => [...new Set(values)];

/** What the export script says when only the dates are missing; anything else is a hole. */
const ONLY_DATES = /before all the dates were read/i;

/**
 * An export as `mergeCatalog` takes it. Throws, in words for the owner, where the file can't be
 * used at all. `complete` is false where the script couldn't read some tab or playlist, so that
 * nothing is taken for deleted; `accept` says it is all there is.
 */
export function readExport(content, { accept = false } = {}) {
  let file;
  try {
    file = JSON.parse(content.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error("isn't whole JSON: the export or the copy may have stopped halfway");
  }
  const { channel, videos, playlists, problems = [] } = file ?? {};
  if (!CHANNEL_ID.test(channel?.id ?? '') || !Array.isArray(videos))
    throw new Error("isn't an export of a channel made by youtube_channel_to_json.py");
  const at = Date.parse(channel.scraped_at ?? '');
  if (Number.isNaN(at)) throw new Error("doesn't say when it was made (channel.scraped_at)");
  if (at > Date.now() + 864e5)
    throw new Error(`says it was made on ${channel.scraped_at}, which is still to come`);

  // Told of a video in a playlist, where the channel's own list leaves it out (a Short's length).
  const inLists = new Map();
  for (const video of (Array.isArray(playlists) ? playlists : []).flatMap((l) => l?.videos ?? []))
    if (video?.duration || video?.date)
      inLists.set(video.id, {
        duration: video.duration ?? inLists.get(video.id)?.duration,
        date: video.date ?? inLists.get(video.id)?.date,
      });

  const found = new Map();
  let unusable = 0;
  for (const video of videos) {
    const title = text(video?.title);
    if (!VIDEO_ID.test(video?.id ?? '') || !title || GONE.test(title)) {
      unusable++;
      continue;
    }
    if (found.has(video.id)) continue;
    const told = inLists.get(video.id);
    const seconds = Math.round(Number(video.duration ?? told?.duration ?? 0));
    found.set(video.id, {
      id: video.id,
      title,
      published: dayOf(video.date) ?? dayOf(told?.date),
      ...(seconds > 0 && { seconds }),
      ...(video.type === 'short' && { vertical: true }),
    });
  }
  if (found.size === 0) throw new Error('has no videos in it');

  const lists = new Map();
  const unread = [];
  for (const list of Array.isArray(playlists) ? playlists : []) {
    const title = text(list?.name);
    if (!PLAYLIST_ID.test(list?.id ?? '') || !title) continue;
    if (!Array.isArray(list.videos)) unread.push(list.id);
    else if (!lists.has(list.id))
      lists.set(list.id, {
        id: list.id,
        title,
        videos: unique(list.videos.map((v) => v?.id).filter((id) => VIDEO_ID.test(id ?? ''))),
      });
  }
  // Without a list of problems or of playlists, it isn't known to be whole.
  const holes = Array.isArray(problems)
    ? problems.map(text).filter((problem) => problem && !ONLY_DATES.test(problem))
    : ['its list of problems is missing'];
  if (!Array.isArray(playlists)) holes.push('its list of playlists is missing');

  const usable = [...found.values()];
  return {
    at,
    via: 'export',
    complete: accept || (holes.length === 0 && unread.length === 0),
    source: { type: 'channel', id: channel.id, title: text(channel.name) },
    videos: usable,
    playlists: [...lists.values()],
    unread,
    /** What the owner should know about the file, for the messages. */
    holes,
    undated: usable.filter((video) => !video.published).length,
    // YouTube's list of Shorts doesn't give their lengths.
    unmeasured: usable.filter((video) => !video.seconds && !video.vertical).length,
    unusable,
  };
}

/** Whether a later export, or a later whole reading, is here already. */
export const isOlder = (previous, at) =>
  stampOf(at) < (previous?.exported ?? '') || stampOf(at).slice(0, 10) < (previous?.complete ?? '');

const ARABIC = /[\u0600-\u06ff]/;
/**
 * YouTube shows some channels' titles translated, unless asked in their own language: Arabic
 * titles that came back without an Arabic letter. Titles are shown as the channel wrote them.
 */
export const translated = (retitled) =>
  retitled.filter(({ from, to }) => ARABIC.test(from) && !ARABIC.test(to));

/** Two of a channel's titles may well change to Latin letters; this many at once is a translation. */
export const TRANSLATED = 3;

/** One line for each thing that came, for the owner to read; `mergeCatalog`'s answer. */
export function report({ catalog, first, added, older, removed, retitled, newLists }) {
  const n = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
  const parts = [
    first ? 'read for the first time' : null,
    added.length > 0 && `${added.length} new`,
    !first && older.length > 0 && n(older.length, 'older one found', 'older ones found'),
    removed.length > 0 && `${removed.length} gone from YouTube`,
    retitled.length > 0 && `${retitled.length} renamed`,
    newLists.length > 0 && n(newLists.length, 'new playlist'),
  ].filter(Boolean);
  return [
    `${catalog.source.title || catalog.source.id}: ${n(catalog.videos.length, 'video')}, ${n(catalog.playlists.length, 'playlist')}${parts.length > 0 ? ` (${parts.join(', ')})` : ', nothing new'}`,
    // For the owner to tag, never tagged here.
    ...newLists.flatMap((list) => {
      const hint = hintFor(list.title);
      return hint ? [`  ${list.id} "${list.title}": a ${hint}, by its title?`] : [];
    }),
  ];
}
