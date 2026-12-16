// Verifies the Surahs a recitation snapshot lists as timed: fetches each Surah's published Ayah
// timings and keeps the Surah only if they pass the player's own checks (src/lib/audio/sync.ts:
// marked complete, every Ayah of Tanzil's count exactly once, in order). mp3quran's Surah list says
// which Surahs *have* timings, not whether they are complete: the Phase 6 smoke check found
// recordings whose Al-Fatiha timings are marked incomplete (Ayah 1 missing), which the player
// rightly refuses, while the library labelled them "followed verse by verse".
//
// Used by snapshot-reciters.mjs, and on its own (verify-reciter-timings.mjs) for the snapshot in
// content/reciters.json.
import { readFileSync } from 'node:fs';
import { TimingsError, validateTimings } from '../src/lib/audio/sync.ts';

const API = 'https://api.mp3quran.net/v4';
const HEADERS = { 'User-Agent': 'suhuf-content-snapshot' };
// mp3quran allows 600 requests a minute per IP: start one every 125 ms (480 a minute at most).
const START_EVERY_MS = 125;
const IN_FLIGHT = 8;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ayahCounts = JSON.parse(readFileSync('content/surahs.json', 'utf8')).surahs.map(
  (s) => s.ayahCount,
);

/** Parses "1-5,7" into [1, 2, 3, 4, 5, 7]. */
export function parseRanges(text) {
  const numbers = [];
  for (const part of text ? text.split(',') : []) {
    const [from, to = from] = part.split('-').map(Number);
    for (let n = from; n <= to; n++) numbers.push(n);
  }
  return numbers;
}

/** Why a Surah's timings can't be followed, or null when they pass. Network trouble throws. */
async function problemWith(code, surah) {
  const url = `${API}/recitations/${code}/surahs/${surah}/ayah-timings`;
  for (let attempt = 1; ; attempt++) {
    let response;
    try {
      response = await fetch(url, { headers: HEADERS });
    } catch (error) {
      if (attempt >= 4) throw new Error(`${url}: ${error.message}`);
      await sleep(3000 * attempt);
      continue;
    }
    if (response.status === 404) return 'no timings (404)';
    if (response.ok) {
      try {
        validateTimings(await response.json(), surah, ayahCounts[surah - 1]);
        return null;
      } catch (error) {
        if (error instanceof TimingsError) return error.message;
        throw error;
      }
    }
    if (attempt >= 4 || (response.status !== 429 && response.status < 500))
      throw new Error(`${url}: HTTP ${response.status}`);
    await sleep(3000 * attempt);
  }
}

/**
 * For each recitation ({ code, timed }), the timed Surahs whose timings pass. Returns
 * Map<code, { timed: number[], dropped: [surah, reason][] }>.
 */
export async function verifyTimed(recitations, { log = () => {} } = {}) {
  const jobs = recitations.flatMap((r) =>
    parseRanges(r.timed).map((surah) => ({ code: r.code, surah })),
  );
  const results = new Map(recitations.map((r) => [r.code, { timed: [], dropped: [] }]));
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      const problem = await problemWith(job.code, job.surah);
      const result = results.get(job.code);
      if (problem) result.dropped.push([job.surah, problem]);
      else result.timed.push(job.surah);
      done++;
      if (done % 500 === 0) log(`  ${done} of ${jobs.length} Surah timings checked`);
      await sleep(START_EVERY_MS * IN_FLIGHT);
    }
  };
  const workers = [];
  for (let i = 0; i < IN_FLIGHT; i++) {
    workers.push(worker());
    await sleep(START_EVERY_MS);
  }
  await Promise.all(workers);
  for (const result of results.values()) {
    result.timed.sort((a, b) => a - b);
    result.dropped.sort((a, b) => a[0] - b[0]);
  }
  return results;
}
