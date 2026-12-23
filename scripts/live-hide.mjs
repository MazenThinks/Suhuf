// Takes one video out of the live videos at once, or puts it back (pnpm live:hide, pnpm live:show):
//   pnpm live:hide https://www.youtube.com/watch?v=XXXXXXXXXXX
// It writes to the Worker's database with Cloudflare's own tool, as whoever is signed in to it
// (docs/LIVE_UPDATES_PLAN.md). The library itself is hidden from in content/dawah/videos.json, by hand.
import { VIDEO_ID } from './dawah-catalog.mjs';
import { wrangler } from './live-wrangler.mjs';

/** A video's id, from itself or from any address with it: YouTube's or Suhuf's. */
export function videoIn(text = '') {
  if (VIDEO_ID.test(text)) return text;
  const url = URL.parse(text);
  const id = url?.searchParams.get('v') ?? url?.pathname.split('/').filter(Boolean).at(-1) ?? '';
  return VIDEO_ID.test(id) ? id : null;
}

/** `id` is letters, digits, - and _ (`videoIn`): nothing in it can end the quotes. */
export const statements = (id, show, now) => [
  show
    ? `DELETE FROM hidden WHERE id = '${id}'`
    : `INSERT OR IGNORE INTO hidden (id, since) VALUES ('${id}', '${new Date(now).toISOString()}')`,
  // The answer kept ready is made again without it, or with it, for the next visitor.
  'DELETE FROM ready',
];

if (import.meta.main) {
  const args = process.argv.slice(2);
  const show = args.includes('--show');
  // For trying it out: the database of `wrangler dev` on this computer.
  const where = args.includes('--local') ? '--local' : '--remote';
  const id = videoIn(args.find((arg) => !arg.startsWith('--')));
  if (!id) {
    console.error(`Which video? Its id or its link: pnpm live:${show ? 'show' : 'hide'} <link>`);
    process.exit(1);
  }
  const command = `${statements(id, show, Date.now()).join('; ')};`;
  const done = wrangler(
    ['d1', 'execute', 'suhuf-live', where, '--yes', '--command', command],
    ['inherit', 'ignore', 'inherit'],
  );
  if (!done) {
    console.error('Not done: see above. Signed in? pnpm exec wrangler login');
    process.exit(1);
  }
  console.log(
    show
      ? `${id} is back among the live videos, within a minute or two. If content/dawah/videos.json hides it too, take it out there.`
      : `${id} is out of the live videos, within a minute or two. To keep it out of the library as well, add this to "videos" in content/dawah/videos.json, commit and push:\n\n    "${id}": { "hidden": true }\n`,
  );
}
