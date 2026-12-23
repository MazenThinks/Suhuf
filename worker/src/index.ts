/**
 * Suhuf's live videos (docs/LIVE_UPDATES_PLAN.md, step 1): a look at the chosen channels every two
 * hours, and one answer for the Dawah pages, "what came since the site was built?". It keeps nothing
 * about a visitor and writes no logs, and the site works without it.
 */
import type { DawahUpdates } from '../../src/lib/dawah/model';
import type { Database } from './database';
import { latestSince } from './latest';
import { look } from './look';

export type Env = {
  DB: Database;
  /** The sites whose pages may read the answer (wrangler.jsonc). */
  SITES: string[];
  /** A secret of Cloudflare's: `wrangler secret put`. */
  YOUTUBE_API_KEY?: string;
};

const LOCAL = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;

/** What lets a page of Suhuf's, or of a computer it is worked on, read an answer from here. */
function sharing(request: Request, { SITES }: Env): Record<string, string> {
  const origin = request.headers.get('origin') ?? '';
  return {
    vary: 'Origin',
    ...((SITES.includes(origin) || LOCAL.test(origin)) && {
      'access-control-allow-origin': origin,
    }),
  };
}

/** For the owner. Before the first look ever, with the key there, it makes that look itself. */
async function status({ DB, YOUTUBE_API_KEY }: Env) {
  if (YOUTUBE_API_KEY && !(await DB.prepare('SELECT 1 FROM channels LIMIT 1').first()))
    await look(DB, YOUTUBE_API_KEY, Date.now());
  const [{ results: channels }, { videos }]: [{ results: unknown[] }, DawahUpdates] =
    await Promise.all([
      DB.prepare('SELECT id, title, tried, looked, error FROM channels ORDER BY title').all(),
      latestSince(DB, ''),
    ]);
  return { key: Boolean(YOUTUBE_API_KEY), videos: videos.length, channels };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = sharing(request, env);
    if (request.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: { ...headers, 'access-control-allow-methods': 'GET' },
      });
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return new Response(null, { status: 405, headers: { ...headers, allow: 'GET' } });
    const { pathname, searchParams } = new URL(request.url);
    try {
      if (pathname === '/latest.json') {
        const since = searchParams.get('since') ?? '';
        const body = await latestSince(env.DB, /^\d{4}-\d\d-\d\d$/.test(since) ? since : '');
        return Response.json(body, {
          headers: { ...headers, 'cache-control': 'public, max-age=60' },
        });
      }
      if (pathname === '/status')
        return new Response(`${JSON.stringify(await status(env), null, 2)}\n`, {
          headers: {
            ...headers,
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
          },
        });
    } catch {
      // The database is away, over its day's limit or not made yet.
      return new Response(null, {
        status: 503,
        headers: { ...headers, 'cache-control': 'no-store' },
      });
    }
    return new Response(null, { status: 404, headers });
  },

  async scheduled({ scheduledTime }: { scheduledTime: number }, env: Env): Promise<void> {
    if (env.YOUTUBE_API_KEY) await look(env.DB, env.YOUTUBE_API_KEY, scheduledTime);
  },
};
