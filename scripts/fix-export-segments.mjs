// Works around a Next.js 16.5 static-export bug on Windows.
//
// Next names each segment-prefetch file by replacing "/" with "." in the segment's
// path, but on Windows it builds that path with "\", so `__next.$d$locale.__PAGE__.txt`
// is written as a folder `__next.$d$locale\` holding `__PAGE__.txt`. The browser asks
// for the flat name and gets a 404 (navigation still works, but the console shows
// errors). See `collectSegmentPaths` in next/dist/export/index.js.
//
// This moves such files to their flat names. A correct export never contains a
// folder whose name starts with `__next.`, so on Linux and macOS (CI, Cloudflare
// Pages) it changes nothing. Remove it once Next.js fixes the bug.
//
// Usage: node scripts/fix-export-segments.mjs [dir]   (default: out)
import { readdir, rename, rm } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const root = process.argv[2] ?? 'out';
let moved = 0;

async function filesUnder(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await filesUnder(path)));
    else files.push(path);
  }
  return files;
}

async function fix(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(dir, entry.name);
    if (!entry.name.startsWith('__next.')) {
      await fix(path);
      continue;
    }
    for (const file of await filesUnder(path)) {
      const flatName = [entry.name, ...relative(path, file).split(sep)].join('.');
      await rename(file, join(dir, flatName));
      moved += 1;
    }
    await rm(path, { recursive: true });
  }
}

await fix(root);
if (moved > 0)
  console.log(`fix-export-segments: renamed ${moved} segment prefetch file(s) in ${root}/`);
