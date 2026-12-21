// Converts Tanzil's Quran text and metadata (content/raw/) into the JSON files the site reads:
//   content/quran-uthmani.json  every Ayah, as published, with Tanzil's copyright block
//   content/surahs.json         Surah names, type, Ayah counts, Juz' and Hizb range, from Tanzil's metadata
//   content/quran-divisions.json where each Juz', quarter of a Hizb (rub') and Mushaf page begins:
//                                Juz' and quarters from Tanzil's metadata, checked against the text's
//                                rub el hizb marks; pages from the printed Mushaf's lines
//                                (content/mushaf-lines.json, scripts/mushaf-layout.mjs)
//
// The Quran text is never changed: each Ayah string is copied byte-for-byte; only the file
// format changes. The script refuses to write anything unless every check passes.
//
// Usage: node scripts/build-quran-json.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const TEXT = {
  file: 'content/raw/quran-uthmani.txt',
  url: 'https://tanzil.net/pub/download/index.php?marks=true&sajdah=true&rub=true&quranType=uthmani&outType=txt-2&agree=true',
  downloaded: '2026-12-13',
};
const METADATA = {
  file: 'content/raw/quran-data.xml',
  url: 'https://tanzil.net/res/text/metadata/quran-data.xml',
  downloaded: '2026-12-13',
};
const EXPECTED_SURAHS = 114;
const EXPECTED_AYAHS = 6236;
const EXPECTED_JUZ = 30;
const EXPECTED_QUARTERS = 240;
const EXPECTED_PAGES = 604;
/** The rub el hizb sign Tanzil's text carries at the start of every quarter that is not a Surah's start. */
const RUB_EL_HIZB = '\u06DE';
/**
 * Where the metadata and the text place a quarter's start differently. The text is what the reader
 * sees, its ۞ printed on the Ayah, so playback follows the text; any other disagreement stops the
 * build. Quarter 106: the metadata (version 1.0) says 15:50; the text's ۞ is on 15:49, "نَبِّئْ
 * عِبَادِىٓ", where the Madina Mushaf also begins this quarter.
 */
const QUARTER_CORRECTIONS = [{ quarter: 106, metadata: [15, 50], text: [15, 49] }];
/**
 * The pages follow the Madinah Mushaf as printed today, whose lines the reader sets (the owner's
 * twelfth pass, 2026-12-21): content/mushaf-lines.json, from the King Fahd Complex's QPC2 layout.
 * Tanzil's page metadata (version 1.0) follows an earlier printing; each page whose first Ayah
 * differs is named in the divisions file. Every page of the layout begins at an Ayah's first word.
 */
const LINES = 'content/mushaf-lines.json';

function fail(message) {
  console.error(`build-quran-json: ${message}`);
  process.exit(1);
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function decodeUtf8(bytes, file) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return fail(`${file} is not valid UTF-8`);
  }
}

// --- Metadata -------------------------------------------------------------

function attributes(tag) {
  const entities = { amp: '&', apos: "'", quot: '"', lt: '<', gt: '>' };
  return Object.fromEntries(
    [...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [
      name,
      value.replace(/&(amp|apos|quot|lt|gt);/g, (_, e) => entities[e]),
    ]),
  );
}

const metadataBytes = readFileSync(METADATA.file);
const metadataXml = decodeUtf8(metadataBytes, METADATA.file);

const root = attributes(/<quran\s[^>]*>/.exec(metadataXml)?.[0] ?? '');
if (root.type !== 'metadata') fail(`${METADATA.file}: missing <quran type="metadata">`);

const surahsXml = /<suras[^>]*>([\s\S]*?)<\/suras>/.exec(metadataXml)?.[1] ?? '';
const surahMeta = [...surahsXml.matchAll(/<sura\s[^>]*\/>/g)].map(([tag]) => attributes(tag));
if (surahMeta.length !== EXPECTED_SURAHS)
  fail(`metadata lists ${surahMeta.length} Surahs, expected ${EXPECTED_SURAHS}`);

const juzXml = /<juzs[^>]*>([\s\S]*?)<\/juzs>/.exec(metadataXml)?.[1] ?? '';
const juzStarts = [...juzXml.matchAll(/<juz\s[^>]*\/>/g)].map(([tag]) => {
  const a = attributes(tag);
  return { index: Number(a.index), surah: Number(a.sura), ayah: Number(a.aya) };
});
if (juzStarts.length !== EXPECTED_JUZ)
  fail(`metadata lists ${juzStarts.length} Juz', expected ${EXPECTED_JUZ}`);
juzStarts.forEach((juz, i) => {
  if (juz.index !== i + 1) fail(`Juz' ${i + 1} is out of order in the metadata`);
});

/** The starts of a list of numbered divisions (<quarter index sura aya />, …), checked in order. */
function divisionStarts(container, tag, expected) {
  const xml =
    new RegExp(`<${container}[^>]*>([\\s\\S]*?)</${container}>`).exec(metadataXml)?.[1] ?? '';
  const starts = [...xml.matchAll(new RegExp(`<${tag}\\s[^>]*/>`, 'g'))].map(([found]) => {
    const a = attributes(found);
    return { index: Number(a.index), surah: Number(a.sura), ayah: Number(a.aya) };
  });
  if (starts.length !== expected)
    fail(`metadata lists ${starts.length} ${tag}s, expected ${expected}`);
  starts.forEach((start, i) => {
    if (start.index !== i + 1) fail(`${tag} ${i + 1} is out of order in the metadata`);
    const previous = starts[i - 1];
    if (
      previous &&
      (start.surah < previous.surah ||
        (start.surah === previous.surah && start.ayah <= previous.ayah))
    ) {
      fail(`${tag} ${i + 1} does not come after ${tag} ${i}`);
    }
  });
  if (starts[0].surah !== 1 || starts[0].ayah !== 1) fail(`${tag} 1 does not start at 1:1`);
  return starts;
}
const quarterStarts = divisionStarts('hizbs', 'quarter', EXPECTED_QUARTERS);
const metadataPageStarts = divisionStarts('pages', 'page', EXPECTED_PAGES);
const pageStarts = JSON.parse(readFileSync(LINES, 'utf8')).pages.map((lines, i) => {
  const first = lines.find((line) => Array.isArray(line));
  if (!first) fail(`${LINES}: page ${i + 1} has no line of text`);
  const [surah, ayah, word] = first;
  if (word !== 0) fail(`${LINES}: page ${i + 1} begins inside Ayah ${surah}:${ayah}`);
  return { index: i + 1, surah, ayah };
});
if (pageStarts.length !== EXPECTED_PAGES)
  fail(`${LINES} has ${pageStarts.length} pages, expected ${EXPECTED_PAGES}`);
pageStarts.forEach((start, i) => {
  const previous = pageStarts[i - 1];
  if (
    previous &&
    (start.surah < previous.surah ||
      (start.surah === previous.surah && start.ayah <= previous.ayah))
  )
    fail(`${LINES}: page ${i + 1} does not come after page ${i}`);
});
const PAGE_DIFFERENCES = pageStarts.flatMap((start, i) => {
  const metadata = metadataPageStarts[i];
  return metadata.surah === start.surah && metadata.ayah === start.ayah
    ? []
    : [
        {
          page: start.index,
          mushaf: [start.surah, start.ayah],
          metadata: [metadata.surah, metadata.ayah],
        },
      ];
});
juzStarts.forEach((juz) => {
  const quarter = quarterStarts[(juz.index - 1) * 8];
  if (quarter.surah !== juz.surah || quarter.ayah !== juz.ayah)
    fail(`Juz' ${juz.index} does not start with quarter ${quarter.index}`);
});

/** Juz' containing a given Ayah: the last Juz' that starts at or before it. */
function juzOf(surah, ayah) {
  let found = 0;
  for (const juz of juzStarts) {
    if (juz.surah < surah || (juz.surah === surah && juz.ayah <= ayah)) found = juz.index;
  }
  return found;
}

// --- Text -----------------------------------------------------------------

const textBytes = readFileSync(TEXT.file);
const text = decodeUtf8(textBytes, TEXT.file);
if (text.charCodeAt(0) === 0xfeff) fail(`${TEXT.file} starts with a byte-order mark`);

const surahs = surahMeta.map(() => []);
const copyright = [];
let ayahTotal = 0;
let previous = { surah: 1, ayah: 0 };

text.split('\n').forEach((line, i) => {
  const where = `${TEXT.file}:${i + 1}`;
  if (line === '') return;
  if (line.startsWith('#')) {
    copyright.push(line);
    return;
  }
  const match = /^(\d+)\|(\d+)\|(.+)$/.exec(line);
  if (!match) fail(`${where}: unexpected line`);
  const surah = Number(match[1]);
  const ayah = Number(match[2]);
  const isNext =
    (surah === previous.surah && ayah === previous.ayah + 1) ||
    (surah === previous.surah + 1 && ayah === 1);
  if (!isNext)
    fail(`${where}: ${surah}:${ayah} does not follow ${previous.surah}:${previous.ayah}`);
  if (surah > EXPECTED_SURAHS) fail(`${where}: Surah ${surah} does not exist`);
  surahs[surah - 1].push(match[3]);
  previous = { surah, ayah };
  ayahTotal += 1;
});

if (ayahTotal !== EXPECTED_AYAHS) fail(`found ${ayahTotal} Ayahs, expected ${EXPECTED_AYAHS}`);
if (
  !copyright.some((line) => line.includes('PLEASE DO NOT REMOVE OR CHANGE THIS COPYRIGHT BLOCK'))
) {
  fail(`${TEXT.file}: Tanzil's copyright block is missing`);
}
const edition = copyright
  .find((line) => line.includes('Tanzil Quran Text'))
  ?.replace(/^#\s*/, '')
  .trim();
if (!edition) fail(`${TEXT.file}: the copyright block does not name the edition`);

// --- Quarters against the text's rub el hizb marks ------------------------

for (const [s, ayahs] of surahs.entries()) {
  for (const [a, ayahText] of ayahs.entries()) {
    const at = ayahText.indexOf(RUB_EL_HIZB);
    if (at > 0 || ayahText.indexOf(RUB_EL_HIZB, at + 1) > 0)
      fail(`${s + 1}:${a + 1}: a rub el hizb sign that does not begin the Ayah`);
  }
}
const marked = (surah, ayah) => surahs[surah - 1]?.[ayah - 1]?.startsWith(RUB_EL_HIZB) ?? false;
const quarters = quarterStarts.map((q) => {
  const correction = QUARTER_CORRECTIONS.find((c) => c.quarter === q.index);
  if (correction) {
    const [ms, ma] = correction.metadata;
    const [ts, ta] = correction.text;
    if (q.surah !== ms || q.ayah !== ma || marked(ms, ma) || !marked(ts, ta))
      fail(`quarter ${q.index}: the known difference between metadata and text has changed`);
    return [ts, ta];
  }
  // A Surah's first Ayah carries no sign; every other quarter starts on a marked Ayah.
  if (q.ayah === 1 ? marked(q.surah, 1) : !marked(q.surah, q.ayah))
    fail(`quarter ${q.index} (${q.surah}:${q.ayah}) does not match the text's rub el hizb signs`);
  return [q.surah, q.ayah];
});
let marks = 0;
for (const ayahs of surahs)
  for (const ayahText of ayahs) if (ayahText.startsWith(RUB_EL_HIZB)) marks++;
const unmarkedQuarters = quarters.filter(([, ayah]) => ayah === 1).length;
if (marks + unmarkedQuarters !== EXPECTED_QUARTERS)
  fail(
    `the text has ${marks} rub el hizb signs, the metadata ${EXPECTED_QUARTERS - unmarkedQuarters} quarters that need one`,
  );
for (const { surah, ayah, index } of pageStarts) {
  if (ayah < 1 || ayah > (surahs[surah - 1]?.length ?? 0))
    fail(`page ${index} starts at ${surah}:${ayah}, which does not exist`);
}

/** Hizb containing a given Ayah: Hizb n is quarters 4n-3 to 4n. */
function hizbOf(surah, ayah) {
  let found = 0;
  quarters.forEach(([s, a], i) => {
    if (s < surah || (s === surah && a <= ayah)) found = Math.floor(i / 4) + 1;
  });
  return found;
}

let start = 0;
const surahList = surahMeta.map((meta, i) => {
  const number = i + 1;
  const ayahCount = surahs[i].length;
  if (Number(meta.index) !== number) fail(`metadata Surah ${number} is out of order`);
  if (Number(meta.ayas) !== ayahCount) {
    fail(`Surah ${number}: the text has ${ayahCount} Ayahs, the metadata ${meta.ayas}`);
  }
  if (Number(meta.start) !== start)
    fail(`Surah ${number}: metadata start ${meta.start}, expected ${start}`);
  if (meta.type !== 'Meccan' && meta.type !== 'Medinan')
    fail(`Surah ${number}: unknown type "${meta.type}"`);
  start += ayahCount;
  return {
    number,
    name: meta.name,
    transliteration: meta.tname,
    meaning: meta.ename,
    type: meta.type,
    revelationOrder: Number(meta.order),
    ayahCount,
    juz: [juzOf(number, 1), juzOf(number, ayahCount)],
    hizb: [hizbOf(number, 1), hizbOf(number, ayahCount)],
  };
});

// --- Write ----------------------------------------------------------------

const quranJson = {
  tanzilCopyright: copyright,
  source: {
    edition,
    publisher: 'Tanzil Project',
    url: 'https://tanzil.net/',
    license: 'CC BY 3.0',
    download: TEXT.url,
    downloaded: TEXT.downloaded,
    rawFile: TEXT.file,
    sha256: sha256(textBytes),
  },
  surahCount: surahs.length,
  ayahCount: ayahTotal,
  surahs,
};

const surahsJson = {
  tanzilMetadata: {
    title: `Tanzil Quran Metadata, version ${root.version}`,
    copyright: root.copyright,
    license: 'CC BY 3.0',
    url: 'https://tanzil.net/',
    download: METADATA.url,
    downloaded: METADATA.downloaded,
    rawFile: METADATA.file,
    sha256: sha256(metadataBytes),
  },
  surahs: surahList,
  /** Where each of the 30 Juz' begins, from the same metadata. */
  juz: juzStarts.map(({ index, surah, ayah }) => ({ number: index, surah, ayah })),
};

const divisionsJson = {
  tanzilMetadata: surahsJson.tanzilMetadata,
  about: [
    "Where each division of the Quran begins, as [surah, ayah], in order: Juz' and quarters from Tanzil's metadata, pages from the Madinah Mushaf as printed today (content/mushaf-lines.json).",
    "juz: the 30 Juz'. quarters: the 240 quarters of a Hizb (rub'); Hizb n is quarters 4n-3 to 4n, Half Hizb n quarters 2n-1 to 2n. pages: the 604 pages of the Madina Mushaf.",
    "Quarters are checked against the rub el hizb signs (U+06DE) in Tanzil's text, which begins every quarter that is not a Surah's start. Where the two differ the text is used: " +
      QUARTER_CORRECTIONS.map(
        (c) => `quarter ${c.quarter} at ${c.text.join(':')} (metadata: ${c.metadata.join(':')})`,
      ).join('; ') +
      '.',
    `Pages begin as the printed Mushaf's lines do; Tanzil's page metadata, from an earlier printing, begins ${PAGE_DIFFERENCES.length} of them at another Ayah (scripts/build-quran-json.mjs lists them).`,
  ],
  juz: juzStarts.map(({ surah, ayah }) => [surah, ayah]),
  quarters,
  pages: pageStarts.map(({ surah, ayah }) => [surah, ayah]),
};

writeFileSync('content/quran-uthmani.json', `${JSON.stringify(quranJson, null, 2)}\n`);
writeFileSync('content/surahs.json', `${JSON.stringify(surahsJson, null, 2)}\n`);
// One division per line: compact, and still readable in a diff.
writeFileSync(
  'content/quran-divisions.json',
  `${JSON.stringify(divisionsJson, null, 2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g, '[$1, $2]')}\n`,
);
for (const d of PAGE_DIFFERENCES)
  console.log(
    `build-quran-json: page ${d.page} begins at ${d.mushaf.join(':')} (Tanzil's page metadata: ${d.metadata.join(':')})`,
  );
console.log(
  `build-quran-json: ${surahs.length} Surahs, ${ayahTotal} Ayahs (${edition}); wrote content/quran-uthmani.json, content/surahs.json and content/quran-divisions.json (${quarters.length} quarters, ${marks} rub el hizb signs, ${pageStarts.length} pages)`,
);
