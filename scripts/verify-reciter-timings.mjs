// Re-checks the timed Surahs of the snapshot in content/reciters.json (see reciter-timings.mjs)
// and writes back only those whose published timings the player can follow. Review the diff.
// snapshot-reciters.mjs does the same for a new snapshot.
//
// Usage: pnpm content:reciters-timings (about 45 minutes: some 22,000 requests at 8 a second)
import { readFileSync, writeFileSync } from 'node:fs';
import { verifyTimed } from './reciter-timings.mjs';

/** "1-5,7,9-114" for [1,2,3,4,5,7,9,…,114]. */
function ranges(numbers) {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(i === j ? `${sorted[i]}` : `${sorted[i]}-${sorted[j]}`);
    i = j + 1;
  }
  return parts.join(',');
}

const file = 'content/reciters.json';
const snapshot = JSON.parse(readFileSync(file, 'utf8'));
const verified = await verifyTimed(snapshot.recitations, { log: console.log });
let dropped = 0;
for (const r of snapshot.recitations) {
  const result = verified.get(r.code);
  r.timed = ranges(result.timed);
  dropped += result.dropped.length;
  if (result.dropped.length > 0) {
    console.log(`${r.code}: ${result.dropped.length} Surah(s) dropped`);
    for (const [surah, reason] of result.dropped) console.log(`  ${surah}: ${reason}`);
  }
}
snapshot.source.timingsVerified = new Date().toISOString().slice(0, 10);
writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(
  `verify-reciter-timings: ${dropped} Surah timing(s) dropped; ` +
    `${snapshot.recitations.filter((r) => r.timed !== '').length} of ${snapshot.recitations.length} recitations keep timings.`,
);
