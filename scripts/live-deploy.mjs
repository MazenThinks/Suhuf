// Puts the Worker of the live videos online, with its database (pnpm live:deploy): the first time it
// makes both, later it brings them up to date. Steps and reasons: docs/LIVE_UPDATES_PLAN.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { SETTINGS, wrangler } from './live-wrangler.mjs';

// The tool writes the id of the database it made into the settings and reformats them. It finds the
// database by its name as well, so the file stays as it is in Git: without anyone's ids.
const settings = readFileSync(SETTINGS);
const online = wrangler(['deploy']);
if (!readFileSync(SETTINGS).equals(settings)) {
  writeFileSync(SETTINGS, settings);
  console.log('worker/wrangler.jsonc is as it was: the database is found by its name.');
}
if (!online || !wrangler(['d1', 'migrations', 'apply', 'suhuf-live', '--remote'])) {
  console.error('\nNot finished: see above. It can be run again: pnpm live:deploy');
  process.exit(1);
}
