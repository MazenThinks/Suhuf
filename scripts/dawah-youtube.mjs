// Asking YouTube, for scripts/dawah-check.mjs (what is newest), scripts/dawah-refresh.mjs (everything
// it gives) and the Worker (worker/src/look.ts, so nothing of Node's here). Two ways, neither of them
// its pages: the YouTube Data API v3 with a free key, or each channel's public feed. One request at a
// time. No video, sound or picture is downloaded.
import { parseFeed, videoFromApi } from './dawah-catalog.mjs';

/** YouTube asked for fewer requests, or won't answer for now. `after`: ms it asked for, or 0. */
export class Refused extends Error {
  constructor(message, after = 0) {
    super(message);
    this.after = after;
  }
}

/** The API's words for a limit reached; any other 403 is about the request itself. */
const LIMIT = /quota|limit/i;

/** A Retry-After header in ms: seconds, or a date. */
const askedFor = (header, now) => {
  if (!header) return 0;
  const ms = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - now;
  return Math.max(0, ms || 0);
};

/**
 * `pause`: ms between requests; `retry`: ms before the second try, doubled for each after it;
 * `insist`: try again even after a 429 (a long reading by hand), instead of stopping at once.
 */
export function youtube({
  key,
  pause = 150,
  tries = 4,
  retry = 2000,
  insist = false,
  fetch = globalThis.fetch,
  wait = (ms) => new Promise((done) => setTimeout(done, ms)),
}) {
  let requests = 0;

  async function get(url, headers = {}) {
    const isFeed = !headers['X-Goog-Api-Key'];
    for (let attempt = 1; ; attempt++) {
      if (requests++ > 0 && attempt === 1) await wait(pause);
      const answer = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) }).then(
        async (response) => {
          if (response.ok) return { body: await response.text() };
          const { status } = response;
          const { reason, message } =
            (await response.json().catch(() => null))?.error?.errors?.[0] ?? {};
          return {
            refused: status === 429 || (status === 403 && (isFeed || LIMIT.test(reason ?? ''))),
            after: askedFor(response.headers.get('retry-after'), Date.now()),
            // Busy or a passing fault: worth another try. A used-up quota or a bad key isn't. The feeds
            // answer 404 at times for channels that are there.
            again: status === 429 || status >= 500 || (isFeed && status === 404),
            message: `HTTP ${status}${reason ? ` (${reason}: ${message})` : ''}`,
          };
        },
        (error) => ({ again: true, message: error.cause?.message ?? error.message }),
      );
      if ('body' in answer) return answer.body;
      const last = attempt >= tries || !answer.again;
      const message = `${new URL(url).pathname}: ${answer.message}`;
      if (answer.refused && (last || !insist)) throw new Refused(message, answer.after);
      if (last) throw new Error(message);
      await wait(retry * 2 ** (attempt - 1));
    }
  }

  // The key goes in a header, so that no address, log or error ever holds it.
  const api = async (path, params) =>
    JSON.parse(
      await get(
        `https://youtube.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`,
        { 'X-Goog-Api-Key': key },
      ),
    );

  const feed = async (kind, id) =>
    parseFeed(
      await get(`https://www.youtube.com/feeds/videos.xml?${kind}_id=${encodeURIComponent(id)}`),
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
        // What `videoFromApi` reads, and no descriptions.
        fields:
          'items(id,snippet(title,publishedAt,liveBroadcastContent),contentDetails(duration),status(privacyStatus,embeddable),player(embedHeight,embedWidth))',
      });
      videos.push(...items.flatMap((item) => videoFromApi(item) ?? []));
    }
    return videos;
  }

  /**
   * A channel's latest 50 uploads as it lists them, for one unit: no lengths, and those still to come
   * among them (`videosById` tells both).
   */
  async function uploads(id) {
    // They are a playlist whose id is the channel's own, with UU for UC.
    const { items = [] } = await api('playlistItems', {
      part: 'snippet,contentDetails',
      playlistId: `UU${id.slice(2)}`,
      maxResults: 50,
      fields: 'items(snippet(title,channelTitle),contentDetails(videoId,videoPublishedAt))',
    });
    return {
      title: items[0]?.snippet.channelTitle ?? '',
      videos: items.flatMap(({ snippet, contentDetails }) =>
        contentDetails?.videoPublishedAt
          ? [
              {
                id: contentDetails.videoId,
                title: snippet.title.trim(),
                published: contentDetails.videoPublishedAt,
              },
            ]
          : [],
      ),
    };
  }

  /**
   * A channel's newest videos and nothing else, as `mergeCatalog` takes them. The feed: one request,
   * the latest 15. The API: one unit for the latest 50, and one more where some aren't `known` yet,
   * for their lengths.
   */
  async function latest(id, known = new Set()) {
    const answer = (via, title, videos) => ({
      via,
      complete: false,
      source: { type: 'channel', id, title },
      videos,
      playlists: [],
    });
    if (!key) {
      const { title, videos } = await feed('channel', id);
      return answer('feed', title, videos);
    }
    const { title, videos } = await uploads(id);
    const unknown = videos.flatMap((video) => (known.has(video.id) ? [] : [video.id]));
    return answer('api', title, [
      ...videos.filter((video) => known.has(video.id)),
      ...(unknown.length > 0 ? await videosById(unknown) : []),
    ]);
  }

  return { api, feed, videosById, uploads, latest, requests: () => requests };
}
