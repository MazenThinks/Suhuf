// Snapshot of the translations and the Tafsir the reader offers, from Al-Quran Cloud's edition list.
// Writes content/translations.json; review the diff before keeping it (the owner may remove any
// translation from the file: the reader offers exactly what is listed there).
//
// Usage: pnpm content:translations
import { writeFileSync } from 'node:fs';

const API = 'https://api.alquran.cloud/v1';
const DEFAULT_TRANSLATION = 'en.sahih'; // owner decision, 2026-12-13
const TAFSIR = ['ar.muyassar']; // v1: Al-Muyassar only (owner decision, 2026-12-13)
// The edition list files a few entries under "translation" that are not translations: Arabic
// entries named after reciters, and a transliteration without a language prefix.
const IDENTIFIER = /^[a-z]{2,3}\.[a-z0-9-]+$/;
// Languages the ICU data in Node has no name for.
const LANGUAGE_FALLBACK = { ber: { ar: 'الأمازيغية', en: 'Amazigh (Berber)' } };

function fail(message) {
  console.error(`snapshot-translations: ${message}`);
  process.exit(1);
}

async function editions(type) {
  const response = await fetch(`${API}/edition?type=${type}`, {
    headers: { 'User-Agent': 'suhuf-content-snapshot' },
  });
  if (!response.ok) fail(`${type} editions: HTTP ${response.status}`);
  const body = await response.json();
  if (body.code !== 200 || !Array.isArray(body.data)) fail(`${type} editions: unexpected response`);
  return body.data;
}

const names = {
  ar: new Intl.DisplayNames(['ar'], { type: 'language', fallback: 'none' }),
  en: new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }),
};
function languageName(code) {
  const fallback = LANGUAGE_FALLBACK[code];
  const ar = names.ar.of(code) ?? fallback?.ar;
  const en = names.en.of(code) ?? fallback?.en;
  if (!ar || !en) fail(`no name for language "${code}"; add it to LANGUAGE_FALLBACK`);
  return { ar, en };
}

function entry(edition) {
  const { identifier, language, name, englishName, direction, format } = edition;
  if (format !== 'text') return null;
  if (direction !== 'ltr' && direction !== 'rtl') fail(`${identifier}: direction "${direction}"`);
  if (!englishName?.trim() || !name?.trim()) fail(`${identifier}: missing name`);
  return { id: identifier, language, translator: englishName.trim(), name: name.trim(), direction };
}

const translations = (await editions('translation'))
  .filter((e) => IDENTIFIER.test(e.identifier) && e.language !== 'ar')
  .map(entry)
  .filter(Boolean);
if (!translations.some((t) => t.id === DEFAULT_TRANSLATION))
  fail(`the default translation ${DEFAULT_TRANSLATION} is missing`);

const tafsir = (await editions('tafsir')).filter((e) => TAFSIR.includes(e.identifier)).map(entry);
if (tafsir.length !== TAFSIR.length) fail(`Tafsir missing: expected ${TAFSIR.join(', ')}`);

// English first, then the other languages in English alphabetical order; translators A to Z.
const languages = [...new Set(translations.map((t) => t.language))]
  .map((code) => ({ code, name: languageName(code) }))
  .sort((a, b) =>
    a.code === 'en' ? -1 : b.code === 'en' ? 1 : a.name.en.localeCompare(b.name.en, 'en'),
  );
const order = new Map(languages.map((l, i) => [l.code, i]));
translations.sort(
  (a, b) =>
    (order.get(a.language) ?? 0) - (order.get(b.language) ?? 0) ||
    a.translator.localeCompare(b.translator, 'en'),
);

const file = {
  source: {
    name: 'Al-Quran Cloud',
    url: `${API}/edition`,
    retrieved: new Date().toISOString().slice(0, 10),
    note: 'Translations remain their translators’ copyright; the reader credits the translator by name.',
  },
  defaultTranslation: DEFAULT_TRANSLATION,
  languages,
  translations,
  tafsir,
};
writeFileSync('content/translations.json', `${JSON.stringify(file, null, 2)}\n`);
console.log(
  `snapshot-translations: ${translations.length} translations in ${languages.length} languages, ${tafsir.length} Tafsir; wrote content/translations.json`,
);
