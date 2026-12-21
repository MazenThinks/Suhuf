// Where each line of the printed Madinah Mushaf begins, as places in Tanzil's text: writes
// content/mushaf-lines.json (the owner's twelfth pass, 2026-12-21; TECHNICAL_ARCHITECTURE §3).
//
// The source is the QPC2 layout of zonetecde/mushaf-layout: the King Fahd Complex's Madinah Mushaf
// as Quran.com lays it out, 15 lines a page (8 on pages 1 and 2), one JSON file a page. Only
// positions are taken from it: which word of which Ayah begins each line, and where a Surah's
// title and Basmala stand. Its words are read to count them, never copied: the reader's text stays
// Tanzil's, byte for byte.
//
// Run by hand, with a clone of the source at the pinned commit (the files' SHA-256 is checked):
//   git clone --branch v2 --filter=blob:none https://github.com/zonetecde/mushaf-layout <dir>
//   git -C <dir> checkout d826d1b6640483ae02707a050774e6b0665ffce2
//   node scripts/mushaf-layout.mjs <dir>
// then `pnpm content:quran`, which takes the page divisions from the result.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const COMMIT = 'd826d1b6640483ae02707a050774e6b0665ffce2';
/** SHA-256 of mushaf/QPC2/page-001.json to page-604.json, read in order as one stream. */
const SHA256 = 'ffef9d58a62b015372fb68d1a30da06867d709e97259957f45507b40da703ca4';
const PAGES = 604;

function fail(message) {
  console.error(`mushaf-layout: ${message}`);
  process.exit(1);
}

const dir = process.argv[2];
if (!dir) fail('usage: node scripts/mushaf-layout.mjs <clone of zonetecde/mushaf-layout>');

const hash = createHash('sha256');
const files = [];
for (let page = 1; page <= PAGES; page++) {
  const bytes = readFileSync(
    join(dir, 'mushaf', 'QPC2', `page-${String(page).padStart(3, '0')}.json`),
  );
  hash.update(bytes);
  files.push(JSON.parse(bytes.toString('utf8')));
}
const sha256 = hash.digest('hex');
if (sha256 !== SHA256)
  fail(`the source files differ from the pinned ones (SHA-256 ${sha256}): review them first`);

// Tanzil's text, grouped into words as lib/line-breaks.ts wordGroups does: a pause mark
// (U+06D6–U+06DC) or the sajdah sign (U+06E9) belongs to the word before it, the rub el hizb
// (U+06DE) to the word after it. In a Surah's Ayah 1 the Bismillah heading's four words are not
// counted (lib/bismillah.ts), except in Surahs 1 and 9.
const quran = JSON.parse(readFileSync('content/quran-uthmani.json', 'utf8'));
const WITH_PREVIOUS = /^[ۖ-ۜ۩]+$/;
const WITH_NEXT = /^۞$/;
function groupCount(text) {
  let count = 0;
  let last;
  for (const token of text.split(' ')) {
    if (!(last !== undefined && (WITH_PREVIOUS.test(token) || WITH_NEXT.test(last)))) count++;
    last = token;
  }
  return count;
}
function wordsOf(surah, ayah) {
  const text = quran.surahs[surah - 1]?.[ayah - 1];
  if (text === undefined) fail(`no Ayah ${surah}:${ayah} in Tanzil's text`);
  if (ayah !== 1 || surah === 1 || surah === 9) return groupCount(text);
  const parts = text.split(' ');
  return groupCount(parts.slice(4).join(' '));
}

// A source word is one Quran.com word: its text, with the Ayah's number after a space on its last
// word when the end-of-Ayah sign shares its line, or alone when the sign begins the next line.
// Quran.com counts as one word what Tanzil writes as two in three places ("بَعْدَ مَا" at 2:181,
// 8:6 and 13:37), and writes 37:130's "إِلْ يَاسِينَ" as one: so Tanzil's words are counted in each
// source word's text, tokens with an Arabic letter, not the source's words.
const LETTER = /[\u0621-\u064A\u0671-\u06D3]/;
const NUMBER = /^[\u0660-\u0669]+$/;
const MARKS = /[\u200E\u200F]/g;

const used = new Map(); // "surah:ayah" -> Tanzil words placed on lines so far
const ended = new Set(); // "surah:ayah" whose end-of-Ayah sign has been placed
const pages = files.map((file, index) => {
  const page = index + 1;
  if (file.page !== page) fail(`page-${page}.json is page ${file.page}`);
  return file.lines.map((line, n) => {
    if (line.line !== n + 1) fail(`page ${page}: line ${n + 1} is numbered ${line.line}`);
    if (line.type === 'surah-header') return 'title';
    if (line.type === 'basmala') return 'basmala';
    if (line.type !== 'text') fail(`page ${page} line ${n + 1}: unknown type ${line.type}`);
    let start = null;
    for (const { location, word } of line.words) {
      const [surah, ayah] = location.split(':').map(Number);
      const key = `${surah}:${ayah}`;
      const tokens = word
        .replace(MARKS, '')
        .split(' ')
        .filter((token) => token !== '');
      const hasEnd = tokens.length > 0 && NUMBER.test(tokens.at(-1));
      const words = (hasEnd ? tokens.slice(0, -1) : tokens).filter((t) => LETTER.test(t)).length;
      if (ended.has(key)) fail(`page ${page} line ${n + 1}: ${key} continues after its end`);
      const before = used.get(key) ?? 0;
      start ??= [surah, ayah, before];
      used.set(key, before + words);
      if (before + words > wordsOf(surah, ayah))
        fail(`page ${page} line ${n + 1}: more words of ${key} than Tanzil has`);
      if (hasEnd) {
        if (before + words !== wordsOf(surah, ayah))
          fail(`page ${page} line ${n + 1}: ${key} ends after ${before + words} words`);
        if (Number(tokens.at(-1).replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660)) !== ayah)
          fail(`page ${page} line ${n + 1}: ${key} ends with another number`);
        ended.add(key);
      }
    }
    if (!start) fail(`page ${page} line ${n + 1}: a text line without words`);
    return start;
  });
});

quran.surahs.forEach((ayahs, s) => {
  ayahs.forEach((_, a) => {
    const key = `${s + 1}:${a + 1}`;
    if (!ended.has(key) || used.get(key) !== wordsOf(s + 1, a + 1))
      fail(`${key} is not placed exactly once, word for word`);
  });
});

const output = {
  $comment:
    'Written by scripts/mushaf-layout.mjs from the source below. Do not edit by hand: lib/quran.ts reads it, tests/mushaf-layout.test.ts checks it against Tanzil’s text.',
  source: {
    name: 'mushaf-layout (zonetecde), QPC2: the King Fahd Glorious Quran Printing Complex’s Madinah Mushaf (Hafs), as Quran.com lays out its 604 pages',
    url: `https://github.com/zonetecde/mushaf-layout/tree/${COMMIT}/mushaf/QPC2`,
    commit: COMMIT,
    license:
      'ISC (the repository’s package.json); the layout itself is the King Fahd Complex’s, compiled from Quran.com’s API',
    sha256,
  },
  about: [
    'The lines of each page of the Madinah Mushaf, top to bottom: 15 a page, 8 on pages 1 and 2.',
    '"title": a Surah’s title (the Surah whose text follows, on this page or the next). "basmala": its Bismillah. [surah, ayah, word]: a line of text that begins at that word of the Ayah, counted from 0 as lib/line-breaks.ts wordGroups counts Tanzil’s words (in a Surah’s Ayah 1, after the Bismillah heading; Surahs 1 and 9 have none). A word equal to the Ayah’s word count: the line begins with its end-of-Ayah sign.',
    'Only positions come from the source; the text is Tanzil’s (content/quran-uthmani.json).',
  ],
  pages,
};

writeFileSync(
  'content/mushaf-lines.json',
  `${JSON.stringify(output, null, 2)
    // One page per line: compact, and still readable in a diff.
    .replace(/\[\s+(\d+),\s+(\d+),\s+(\d+)\s+\]/g, '[$1, $2, $3]')
    .replace(
      /\[\n\s+((?:"title"|"basmala"|\[\d+, \d+, \d+\])(?:,\n\s+(?:"title"|"basmala"|\[\d+, \d+, \d+\]))*)\n\s+\]/g,
      (_, list) => `[${list.replace(/,\n\s+/g, ', ')}]`,
    )}\n`,
);
const lines = pages.flat();
console.log(
  `mushaf-layout: ${pages.length} pages, ${lines.length} lines (${lines.filter((l) => Array.isArray(l)).length} of text); all 6,236 Ayahs placed word for word; source SHA-256 ${sha256}`,
);
