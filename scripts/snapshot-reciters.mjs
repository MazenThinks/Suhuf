// Snapshot of the recitations the reader offers, from mp3quran.net API v4, with optional EveryAyah
// folders. Writes content/reciters.json; review the diff before keeping it.
//
// - Only recitations in Hafs an Asim alone: the reader shows Tanzil's Hafs text, and mp3quran's
//   Ayah timings count Ayahs the way the recitation's own riwayah does, so a recording in another
//   riwayah could not be followed against this text.
// - Recitation and reciter *codes* are stored, never numeric ids (architecture §3).
// - Ayah timings are listed per Surah (`/recitations/{code}/surahs`), so the reader knows before
//   playing whether a Surah can be followed verse by verse. Each listed Surah's timings are then
//   fetched and kept only if the player can follow them (reciter-timings.mjs): about 45 minutes.
// - EveryAyah folders are matched by hand below: the same reciter in the same style. The engine uses
//   one only for a Surah the mp3quran recording has no timings for (architecture §6).
// - Each recording's encoding is probed (its first, middle and last file): a VBR file (Xing or VBRI
//   header) can't be followed after a seek, because browsers place a seek in it from an approximate
//   table, measured up to 1.3 s off in an 8-minute file (architecture §6). Such recordings get
//   `"vbr": true` and are followed from the start of a file only.
//
// Usage: pnpm content:reciters
import { writeFileSync } from 'node:fs';
import { verifyTimed } from './reciter-timings.mjs';

const API = 'https://api.mp3quran.net/v4';
const EVERYAYAH = 'https://everyayah.com/data/';
const DEFAULT_RECITATION = 'mishary-alafasy/r1'; // owner decision, 2026-12-13 (Alafasy)
const HEADERS = { 'User-Agent': 'suhuf-content-snapshot' };
// mp3quran allows 600 requests a minute per IP; stay well under it.
const SPACING_MS = 150;

/**
 * mp3quran recitation code -> EveryAyah folder of the same reciter in the same style (murattal),
 * checked by name and style against EveryAyah's data/recitations.js, 2026-12-13. Only folders with
 * their own bismillah.mp3: Ayah-1 files leave the Bismillah out, and it must come from the same
 * reciter. Without one (Minshawi, Abdul Basit, Sudais, Basfar, Jibreel, Muaiqly and 17 others,
 * checked 2026-12-13) a folder is not used.
 */
const EVERYAYAH_FOLDERS = {
  'mishary-alafasy/r1': 'Alafasy_128kbps',
  'mahmoud-husary/r1': 'Husary_128kbps',
  'saud-shuraim/r1': 'Saood_ash-Shuraym_128kbps',
  'saad-ghamdi/r1': 'Ghamadi_40kbps',
  'ali-hudhaifi/r1': 'Hudhaify_128kbps',
  'abubakr-shatri/r1': 'Abu_Bakr_Ash-Shaatree_128kbps',
  'hani-rifai/r1': 'Hani_Rifai_192kbps',
  'ali-jaber/r1': 'Ali_Jaber_64kbps',
};

const STYLES = ['murattal', 'mujawwad', 'muallim', 'featured', 'archival'];

function fail(message) {
  console.error(`snapshot-reciters: ${message}`);
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Whether an MP3 file carries a VBR header (Xing or VBRI) in its first frame. "Info" is LAME's
 * header for constant bitrate. Reads the first 16 KB, and past an ID3 tag if there is one.
 */
async function isVbr(url) {
  const read = async (from, to) => {
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(url, { headers: { ...HEADERS, Range: `bytes=${from}-${to}` } });
      if (response.status === 206 || response.status === 200)
        return Buffer.from(await response.arrayBuffer());
      if (attempt >= 3) fail(`${url}: HTTP ${response.status}`);
      await sleep(2000 * attempt);
    }
  };
  let buffer = await read(0, 16383);
  let start = 0;
  if (buffer.toString('latin1', 0, 3) === 'ID3') {
    const size = (buffer[6] << 21) | (buffer[7] << 14) | (buffer[8] << 7) | buffer[9];
    start = 10 + size;
    if (start + 4096 > buffer.length) {
      buffer = await read(start, start + 8191);
      start = 0;
    }
  }
  for (let p = start; p + 4 < buffer.length; p++) {
    if (buffer[p] !== 0xff || (buffer[p + 1] & 0xe6) !== 0xe2) continue; // sync, layer III
    const version = (buffer[p + 1] >> 3) & 3;
    const bitrate = buffer[p + 2] >> 4;
    const sampleRate = (buffer[p + 2] >> 2) & 3;
    if (version === 1 || bitrate === 0 || bitrate === 15 || sampleRate === 3) continue;
    const head = buffer.toString('latin1', p + 4, p + 64);
    return head.includes('Xing') || head.includes('VBRI');
  }
  fail(`${url}: no MPEG audio frame in the first bytes`);
}

async function get(path) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`${API}${path}`, { headers: HEADERS });
    if (response.ok) return response.json();
    if (attempt >= 3 || (response.status !== 429 && response.status < 500))
      fail(`${path}: HTTP ${response.status}`);
    await sleep(2000 * attempt);
  }
}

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

const isSurah = (n) => Number.isInteger(n) && n >= 1 && n <= 114;

const [english, arabic] = await Promise.all([
  get('/recitations?all=true&locale=en'),
  get('/recitations?all=true&locale=ar'),
]);
if (english.data.length !== english.meta.count) fail('the English list is incomplete');
const arabicNames = new Map(arabic.data.map((r) => [r.code, r.reciter.name]));

const hafs = english.data.filter(
  (r) => r.riwayahs.length === 1 && r.riwayahs[0].code === 'hafs_an_asim',
);
if (!hafs.some((r) => r.code === DEFAULT_RECITATION))
  fail(`the default recitation ${DEFAULT_RECITATION} is missing`);

const recitations = [];
for (const r of hafs) {
  if (!/^[a-z0-9-]+\/r\d+$/.test(r.code)) fail(`${r.code}: unexpected code`);
  if (!STYLES.includes(r.style)) fail(`${r.code}: unknown style ${r.style}`);
  if (r.audio?.files?.original !== '{surah:03d}.mp3') fail(`${r.code}: unexpected file pattern`);
  if (!/^https:\/\/[a-z0-9.-]+\.mp3quran\.net\/[^?#]+\/$/.test(r.audio.base ?? ''))
    fail(`${r.code}: unexpected audio base ${r.audio.base}`);
  const ar = arabicNames.get(r.code)?.trim();
  const en = r.reciter.name?.trim();
  if (!ar || !en) fail(`${r.code}: missing name`);
  const surahs = r.coverage.surahs;
  if (!surahs.every(isSurah) || surahs.length === 0) fail(`${r.code}: bad coverage`);

  let timed = [];
  if (r.has_ayah_timings) {
    await sleep(SPACING_MS);
    const list = await get(`/recitations/${r.code}/surahs?all=true`);
    timed = list.data.filter((s) => s.timings?.includes('ayah')).map((s) => s.surah);
    if (!timed.every((n) => surahs.includes(n))) fail(`${r.code}: timings outside coverage`);
  }
  const entry = {
    code: r.code,
    reciter: { code: r.reciter.code, ar, en },
    style: r.style,
    audio: r.audio.base,
    surahs: ranges(surahs),
    timed: ranges(timed),
  };
  const probes = [...new Set([surahs[0], surahs[Math.floor(surahs.length / 2)], surahs.at(-1)])];
  for (const surah of probes) {
    await sleep(SPACING_MS);
    if (await isVbr(`${r.audio.base}${String(surah).padStart(3, '0')}.mp3`)) {
      entry.vbr = true;
      break;
    }
  }
  const folder = EVERYAYAH_FOLDERS[r.code];
  if (folder) entry.everyAyah = folder;
  recitations.push(entry);
}

const unknown = Object.keys(EVERYAYAH_FOLDERS).filter(
  (c) => !recitations.some((r) => r.code === c),
);
if (unknown.length)
  fail(`EveryAyah matches for recitations not in the list: ${unknown.join(', ')}`);

// Each matched folder must exist and hold its Bismillah and the first and last Ayah files.
const catalogue = await (await fetch(`${EVERYAYAH}recitations.js`, { headers: HEADERS })).text();
for (const folder of new Set(Object.values(EVERYAYAH_FOLDERS))) {
  if (!catalogue.includes(`"subfolder":"${folder}"`)) fail(`EveryAyah has no folder ${folder}`);
  for (const file of ['bismillah.mp3', '001001.mp3', '114006.mp3']) {
    const response = await fetch(`${EVERYAYAH}${folder}/${file}`, {
      method: 'HEAD',
      headers: HEADERS,
    });
    if (!response.ok) fail(`${folder}/${file}: HTTP ${response.status}`);
  }
}

// Only Surahs whose published timings the player can follow count as timed.
const verified = await verifyTimed(recitations, { log: console.log });
for (const r of recitations) {
  const result = verified.get(r.code);
  r.timed = ranges(result.timed);
  for (const [surah, reason] of result.dropped) console.log(`  ${r.code} ${surah}: ${reason}`);
}

recitations.sort((a, b) =>
  a.code === DEFAULT_RECITATION
    ? -1
    : b.code === DEFAULT_RECITATION
      ? 1
      : a.code.localeCompare(b.code),
);

const output = {
  $comment:
    'Generated by scripts/snapshot-reciters.mjs from mp3quran.net API v4 and EveryAyah. Do not edit by hand; review the diff after each refresh.',
  source: {
    api: API,
    catalogueVersion: english.meta.catalogue_version,
    everyAyah: EVERYAYAH,
    fetched: new Date().toISOString().slice(0, 10),
    timingsVerified: new Date().toISOString().slice(0, 10),
  },
  default: DEFAULT_RECITATION,
  recitations,
};
writeFileSync('content/reciters.json', `${JSON.stringify(output, null, 2)}\n`);

const untimed = recitations.filter((r) => r.timed === '');
const partial = recitations.filter((r) => r.timed !== '' && r.timed !== r.surahs);
console.log(
  `snapshot-reciters: ${recitations.length} Hafs recitations by ${new Set(recitations.map((r) => r.reciter.code)).size} reciters (of ${english.data.length}); ` +
    `${recitations.length - untimed.length} with Ayah timings (${partial.length} not for every Surah they cover), ` +
    `${recitations.filter((r) => r.everyAyah).length} matched to EveryAyah folders, ` +
    `${recitations.filter((r) => r.vbr).length} VBR (followed from the start of a file only).`,
);
for (const r of recitations.filter((r) => r.vbr && r.everyAyah))
  fail(`${r.code}: VBR and matched to EveryAyah; decide how per-Ayah files should combine first`);
for (const r of [...untimed, ...partial])
  console.log(
    `  ${r.code} (${r.style}): covers ${r.surahs}; timed ${r.timed || 'none'}${r.everyAyah ? `; EveryAyah ${r.everyAyah}` : ''}`,
  );
