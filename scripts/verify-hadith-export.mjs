// Checks the exported Hadith texts against the snapshot of HadeethEnc.com (content/hadith/). Runs
// after `next build` as part of `pnpm build`, and fails the build if a text is missing, doubled, out
// of order, or differs in any character from what the source published: their terms, and ours, allow
// no change (architecture §3, Hadith).
//
// 1. The snapshot itself: each file's SHA-256 is the one written down when it was taken.
// 2. The reader's files, out/data/hadith/{ar,en}-{n}.json, as a browser receives them: every Hadith
//    once, in the snapshot's order, every field equal to the source's, with the source's version
//    block in every file. A field where the source wrote only "..." or dashes is empty here.
// 3. The list and the search texts: a line for every Hadith, with the source's own title.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const content = join(root, 'content', 'hadith');
const out = join(root, 'out', 'data', 'hadith');
const failures = [];
const fail = (message) => failures.push(message);

const source = JSON.parse(readFileSync(join(content, 'source.json'), 'utf8'));
for (const [file, sha256] of Object.entries(source.sha256)) {
  const found = createHash('sha256')
    .update(readFileSync(join(content, file)))
    .digest('hex');
  if (found !== sha256) fail(`content/hadith/${file}: changed since the snapshot was taken`);
}

const rowsOf = (language) => {
  const { fields, rows } = JSON.parse(readFileSync(join(content, `${language}.json`), 'utf8'));
  return rows.map((row) => Object.fromEntries(fields.map((field, i) => [field, row[i]])));
};
const snapshot = { ar: rowsOf('ar'), en: rowsOf('en') };
const nothing = (text) => /^[\s.\-–—…]*$/.test(text);

/** Our field's name, and the source's. */
const FIELDS = {
  ar: {
    title: 'title',
    text: 'hadith_text',
    explanation: 'explanation',
    benefits: 'benefits',
    wordMeanings: 'word_meanings',
    grade: 'grade',
    attribution: 'takhrij',
    references: 'references',
  },
  en: {
    title: 'title',
    text: 'hadith_text',
    explanation: 'explanation',
    benefits: 'benefits',
    grade: 'grade',
    attribution: 'takhrij',
  },
};

const read = (name) => {
  const path = join(out, name);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8'));
};

let texts = 0;
for (const language of ['ar', 'en']) {
  const { info } = source.languages[language];
  const exported = [];
  for (let n = 1; ; n += 1) {
    const chunk = read(`${language}-${n}.json`);
    if (!chunk) break;
    if (chunk.source.info !== info) fail(`${language}-${n}.json: the version block is missing`);
    exported.push(...chunk.hadiths);
  }
  const expected = snapshot[language];
  if (exported.length !== expected.length) {
    fail(`${language}: ${exported.length} Hadiths exported, ${expected.length} in the snapshot`);
  }
  expected.forEach((row, i) => {
    const hadith = exported[i];
    if (hadith?.id !== row.id) {
      fail(`${language}: Hadith ${row.id} is not where it belongs (found ${hadith?.id})`);
      return;
    }
    for (const [ours, theirs] of Object.entries(FIELDS[language])) {
      const wanted = theirs !== 'title' && nothing(row[theirs]) ? '' : row[theirs];
      if (hadith[ours] !== wanted) fail(`${language} ${row.id}: ${ours} differs from the source`);
      texts += 1;
    }
  });

  const list = read(`list-${language}.json`);
  const search = read(`text-${language}.json`);
  if (!list || !search) {
    fail(`${language}: the list or the search texts are missing`);
    continue;
  }
  if (list.source.info !== info || search.source.info !== info) {
    fail(`${language}: the list or the search texts lack the version block`);
  }
  const titles = new Map(expected.map((row) => [row.id, row.title]));
  if (list.ids.length !== snapshot.ar.length || search.texts.length !== snapshot.ar.length) {
    fail(`${language}: the list or the search texts don't have a line for every Hadith`);
  }
  snapshot.ar.forEach((row, i) => {
    if (String(list.ids[i]) !== row.id) fail(`list-${language}: line ${i} is not ${row.id}`);
    if (list.titles[i] !== (titles.get(row.id) ?? row.title)) {
      fail(`list-${language}: the title of ${row.id} differs from the source`);
    }
    if ((search.texts[i] !== '') !== titles.has(row.id)) {
      fail(`text-${language}: ${row.id} has a text it shouldn't, or lacks one`);
    }
  });
}

if (failures.length > 0) {
  console.error(`verify-hadith-export: ${failures.length} problem(s)`);
  for (const failure of failures.slice(0, 20)) console.error(`  ${failure}`);
  process.exit(1);
}
const { ar, en } = source.languages;
console.log(
  `verify-hadith-export: all ${snapshot.ar.length} Hadiths match HadeethEnc.com's text (Arabic v${ar.version}, English v${en.version} for ${snapshot.en.length} of them; ${texts} texts)`,
);
