// Cloudflare's own tool, with the settings of the Worker of the live videos (worker/wrangler.jsonc).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
export const SETTINGS = at('worker/wrangler.jsonc');

/** Runs it as whoever is signed in to it (`pnpm exec wrangler login`); whether it went well. */
export const wrangler = (args, stdio = 'inherit') =>
  spawnSync(
    process.execPath,
    [at('node_modules/wrangler/bin/wrangler.js'), ...args, '--config', SETTINGS],
    { stdio },
  ).status === 0;
