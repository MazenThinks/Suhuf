// Checks the exported Quran text against Tanzil's (roadmap Phase 4 exit criterion: all 6,236 Ayahs
// verified in the built site). Runs after `next build` as part of `pnpm build`, and fails the build
// if anything is missing, doubled, out of order, or differs in any character from
// content/quran-uthmani.json. It reads the files exactly as a browser receives them.
//
// 1. The Mushaf's chunk files, out/data/mushaf/{1..61}.json (lib/mushaf.ts), which the reader loads
//    as it goes: Tanzil's copyright block, exactly; pages 1 to 604 once each, in order, each as
//    the page divisions split it, with the printed Mushaf's lines (content/mushaf-lines.json: the
//    owner's twelfth pass); every Ayah once, equal to Tanzil's (Ayah 1 with the Bismillah heading
//    split off: heading + " " + rest equals Tanzil's Ayah 1).
// 2. The pages in each language's HTML, before any script runs: out/{locale}/quran/{n}/ for every
//    Surah, and out/{locale}/quran/ (the Mushaf from page 1). The text is rendered in the Mushaf
//    flow: span#ayah-{s}-{a}, its words (each in a span of its own since the owner's eleventh pass,
//    joined by single spaces, so that the reader can fill the lines; a printed line's break, a
//    <br>, between two of them adds no text), a no-break space, the end-of-Ayah sign with the
//    right number. Every Ayah of the Surah must be there once, in order, with its Bismillah heading
//    (div#bismillah-{s}) on every Surah but 1 and 9; Ayahs of the Surahs sharing its first and last
//    pages are checked too.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const outDir = join(root, 'out');
const locales = ['ar', 'en'];
const quran = JSON.parse(readFileSync(join(root, 'content', 'quran-uthmani.json'), 'utf8'));
const divisions = JSON.parse(readFileSync(join(root, 'content', 'quran-divisions.json'), 'utf8'));
const printed = JSON.parse(readFileSync(join(root, 'content', 'mushaf-lines.json'), 'utf8'));
const mushafDigits = new Intl.NumberFormat('ar-u-nu-arab', { useGrouping: false });
const PAGES = 604;
const CHUNK = 10;

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'", '#39': "'", nbsp: ' ' };

/** The text a browser would show for an HTML fragment (tags and comments removed). */
function textOf(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|#x27|#39|nbsp);/g, (_, name) => entities[name]);
}

const failures = [];
const fail = (message) => failures.push(message);
const tanzil = (surah, ayah) => quran.surahs[surah - 1]?.[ayah - 1];
const hasBismillah = (surah) => surah !== 1 && surah !== 9;

// 1. The chunk files.
const seen = new Map();
let expectedPage = 1;
for (let chunk = 1; chunk <= Math.ceil(PAGES / CHUNK); chunk += 1) {
  const file = join(outDir, 'data', 'mushaf', `${chunk}.json`);
  if (!existsSync(file)) {
    fail(`data/mushaf/${chunk}.json: missing`);
    continue;
  }
  const body = JSON.parse(readFileSync(file, 'utf8'));
  if (JSON.stringify(body.tanzilCopyright) !== JSON.stringify(quran.tanzilCopyright)) {
    fail(`data/mushaf/${chunk}.json: Tanzil's copyright block missing or changed`);
  }
  for (const page of body.pages ?? []) {
    const where = `data/mushaf/${chunk}.json page ${page.page}`;
    if (page.page !== expectedPage) fail(`${where}: expected page ${expectedPage}`);
    expectedPage = page.page + 1;
    const [startSurah, startAyah] = divisions.pages[page.page - 1] ?? [];
    const first = page.segments?.[0];
    if (!first || first.surah !== startSurah || first.from !== startAyah) {
      fail(`${where}: does not begin where the Mushaf's page does (${startSurah}:${startAyah})`);
    }
    // Its lines: each segment begins one, and its breaks begin the rest, as printed.
    const lines = (page.segments ?? []).flatMap((segment) => [
      [segment.surah, segment.from, 0],
      ...(segment.breaks ?? []).map(([ayah, word]) => [segment.surah, ayah, word]),
    ]);
    const expected = (printed.pages[page.page - 1] ?? []).filter((line) => Array.isArray(line));
    if (JSON.stringify(lines) !== JSON.stringify(expected)) {
      fail(`${where}: its lines differ from the printed Mushaf's`);
    }
    for (const segment of page.segments ?? []) {
      if (segment.ayahs.length !== segment.to - segment.from + 1) {
        fail(
          `${where}: Surah ${segment.surah} has ${segment.ayahs.length} Ayahs for ${segment.from}–${segment.to}`,
        );
      }
      segment.ayahs.forEach((text, index) => {
        const ayah = segment.from + index;
        const key = `${segment.surah}:${ayah}`;
        seen.set(key, (seen.get(key) ?? 0) + 1);
        const full =
          ayah === 1 && segment.bismillah !== null ? `${segment.bismillah} ${text}` : text;
        if (ayah === 1 && (segment.bismillah !== null) !== hasBismillah(segment.surah)) {
          fail(`${where}: ${key} Bismillah heading ${segment.bismillah ? 'present' : 'missing'}`);
        }
        if (full !== tanzil(segment.surah, ayah)) fail(`${where}: ${key} differs from Tanzil`);
      });
    }
  }
}
if (expectedPage !== PAGES + 1) fail(`data/mushaf: ${expectedPage - 1} pages, expected ${PAGES}`);
for (let surah = 1; surah <= quran.surahs.length; surah += 1) {
  for (let ayah = 1; ayah <= quran.surahs[surah - 1].length; ayah += 1) {
    const count = seen.get(`${surah}:${ayah}`) ?? 0;
    if (count !== 1) fail(`data/mushaf: ${surah}:${ayah} appears ${count} times`);
  }
}
const chunkAyahs = [...seen.values()].filter((count) => count === 1).length;

// 2. The HTML.
const AYAH =
  /<span id="ayah-(\d+)-(\d+)"[^>]*>([\s\S]*?)<span[^>]* aria-hidden="true"[^>]*>([^<]*)<\/span>/g;
const SR_ONLY = /<span[^>]*class="sr-only"[^>]*>[\s\S]*?<\/span>/g;

/** The Ayahs a page's HTML shows, in order, each checked against Tanzil. */
function checkHtml(html, where) {
  const shown = [];
  for (const match of html.matchAll(AYAH)) {
    const surah = Number(match[1]);
    const ayah = Number(match[2]);
    const key = `${surah}:${ayah}`;
    if (match[4] !== `۝${mushafDigits.format(ayah)}`) {
      fail(`${where}: ${key} end-of-Ayah sign missing or wrong`);
      continue;
    }
    const words = textOf(match[3].replace(SR_ONLY, ''));
    if (!words.endsWith(' ')) {
      fail(`${where}: ${key} no no-break space before the end-of-Ayah sign`);
      continue;
    }
    const text = words.slice(0, -1);
    let full = text;
    if (ayah === 1 && hasBismillah(surah)) {
      const heading = new RegExp(
        `<div id="bismillah-${surah}"[^>]*><p [^>]*>([\\s\\S]*?)</p>`,
      ).exec(html);
      if (!heading) {
        fail(`${where}: ${key} Bismillah heading missing`);
        continue;
      }
      full = `${textOf(heading[1])} ${text}`;
    }
    if (full !== tanzil(surah, ayah)) {
      fail(`${where}: ${key} differs from Tanzil`);
      continue;
    }
    shown.push([surah, ayah]);
  }
  return shown;
}

let checked = 0;
for (const locale of locales) {
  for (let surah = 1; surah <= quran.surahs.length; surah += 1) {
    const where = `${locale}/quran/${surah}`;
    const file = join(outDir, locale, 'quran', String(surah), 'index.html');
    if (!existsSync(file)) {
      fail(`${where}: page missing`);
      continue;
    }
    const own = checkHtml(readFileSync(file, 'utf8'), where).filter(([s]) => s === surah);
    const count = quran.surahs[surah - 1].length;
    if (own.length !== count || own.some(([, ayah], index) => ayah !== index + 1)) {
      fail(`${where}: ${own.length} of its ${count} Ayahs, in order`);
    } else checked += count;
  }
  const opening = join(outDir, locale, 'quran', 'index.html');
  if (!existsSync(opening)) fail(`${locale}/quran: page missing`);
  else if (checkHtml(readFileSync(opening, 'utf8'), `${locale}/quran`).length === 0) {
    fail(`${locale}/quran: no Ayahs`);
  }
}

const total = quran.ayahCount * locales.length;
if (failures.length > 0 || checked !== total || chunkAyahs !== quran.ayahCount) {
  console.error(
    `verify-quran-export: ${failures.length} problem(s); ${checked} of ${total} Ayahs match in the pages, ${chunkAyahs} of ${quran.ayahCount} in the chunk files.`,
  );
  for (const failure of failures.slice(0, 50)) console.error(`  ${failure}`);
  process.exit(1);
}
console.log(
  `verify-quran-export: all ${quran.ayahCount} Ayahs match Tanzil in the ${Math.ceil(PAGES / CHUNK)} Mushaf chunk files and in ${locales.length} languages (${quran.surahs.length} Surah pages each).`,
);
