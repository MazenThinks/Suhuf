/**
 * Searching the Hadiths, in the browser: words in Arabic or Latin letters are looked for in the
 * title and the text of the Hadith (ignoring marks, letter variants and punctuation); a number is a
 * number in a collection; a collection's name finds its Hadiths. Matching only: what is shown is
 * always the source's own text.
 */
import { foldArabic, westernDigits } from '@/lib/surah-search';
import type { Collection, HadithFilters, HadithLine, HadithList } from './model';

/** One spelling for matching. The build folds the texts with it, and the browser the query. */
export function foldText(text: string): string {
  return foldArabic(westernDigits(text.normalize('NFKC')).replace(/[\u200b-\u200f\ufeff]/g, ''))
    .normalize('NFD')
    .replace(/[\u0300-\u036f‘’'`´ʿʾʼ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const NAMES: Record<string, Collection> = {
  البخاري: 'bukhari',
  بخاري: 'bukhari',
  bukhari: 'bukhari',
  bukhaari: 'bukhari',
  مسلم: 'muslim',
  muslim: 'muslim',
  الترمذي: 'tirmidhi',
  ترمذي: 'tirmidhi',
  tirmidhi: 'tirmidhi',
  tirmizi: 'tirmidhi',
  النسايي: 'nasai',
  نسايي: 'nasai',
  nasai: 'nasai',
  الدارمي: 'darimi',
  darimi: 'darimi',
  'ابو داود': 'abudawud',
  'ابي داود': 'abudawud',
  'abu dawud': 'abudawud',
  'abu dawood': 'abudawud',
  'abi dawud': 'abudawud',
  'ابن ماجه': 'ibnmajah',
  'ibn majah': 'ibnmajah',
};

/** One of the names above, with its title or article if it has one ("sahih al bukhari"), or a word. */
const WORD = new RegExp(
  `(?<= |^)(?:(?:صحيح|سنن|جامع|sahih|saheeh|sunan|jami) )?(?:(?:al|an|at|ad) )?(${Object.keys(
    NAMES,
  ).join('|')})(?= |$)|\\S+`,
  'gu',
);

export type HadithQuery = {
  /** Words, folded, each to be found: in the text, or as the collection it names. */
  words: { word: string; collection: Collection | null; arabic: boolean }[];
  /** Numbers in a collection: any of the ones named, or any at all. */
  numbers: string[];
  phrase: string;
};

/** The words and numbers asked for; null when there is nothing to search for. */
export function parseHadithQuery(raw: string): HadithQuery | null {
  const phrase = foldText(raw);
  if (!phrase) return null;
  const words: HadithQuery['words'] = [];
  const numbers: string[] = [];
  for (const word of new Set(Array.from(phrase.matchAll(WORD), (m) => m[1] ?? m[0]))) {
    if (/^\d+$/.test(word)) numbers.push(word);
    else
      words.push({ word, collection: NAMES[word] ?? null, arabic: /[\u0600-\u06ff]/.test(word) });
  }
  return { words, numbers, phrase };
}

/** Which texts a query needs: the Arabic ones, the English ones, both, or neither (a number). */
export const textsFor = (query: HadithQuery | null) => ({
  ar: query?.words.some((w) => w.arabic) ?? false,
  en: query?.words.some((w) => !w.arabic) ?? false,
});

const matchesFilters = (line: HadithLine, filters: HadithFilters, narrator: number) =>
  (filters.topic === null || line.topics.includes(filters.topic)) &&
  (filters.collection === null || line.collections.includes(filters.collection)) &&
  (filters.grade === null || line.grade === filters.grade) &&
  (filters.narrator === null || line.narrators.includes(narrator));

/** 3 for the query's words together in the title, 2 for all of them there, 1 together in the text. */
function rank(text: string, query: HadithQuery): number {
  const end = text.indexOf('\n');
  const title = text.slice(0, end);
  const words = query.words.map((w) => w.word);
  const together = words.join(' ');
  if (title.includes(together)) return 3;
  if (words.every((word) => title.includes(word))) return 2;
  return text.includes(together) ? 1 : 0;
}

/**
 * The Hadiths a query and the filters leave, as positions in the list: the closest matches first,
 * then those with a text in the interface's language, then the source's order.
 */
export function searchHadiths(
  list: HadithList,
  texts: { ar: readonly string[] | null; en: readonly string[] | null },
  query: HadithQuery | null,
  filters: HadithFilters,
): number[] {
  const narrator = list.narrators.findIndex((n) => n.key === filters.narrator);
  const named = query?.words.flatMap((w) => (w.collection ? [w.collection] : [])) ?? [];
  const found: { at: number; score: number }[] = [];
  list.hadiths.forEach((line, at) => {
    if (!matchesFilters(line, filters, narrator)) return;
    let score = 0;
    if (query) {
      const ar = texts.ar?.[at] ?? '';
      const en = texts.en?.[at] ?? '';
      const everyWord = query.words.every(
        ({ word, collection, arabic }) =>
          (collection !== null && line.collections.includes(collection)) ||
          (arabic ? ar : en).includes(word),
      );
      const everyNumber = query.numbers.every((number) =>
        line.numbers.some(
          (n) => n.numbers.includes(number) && (named.length === 0 || named.includes(n.collection)),
        ),
      );
      if (!everyWord || !everyNumber) return;
      score = query.words.length > 0 ? Math.max(rank(ar, query), rank(en, query)) : 0;
    }
    found.push({ at, score });
  });
  const own = (at: number) => (list.hadiths[at]?.own ? 0 : 1);
  return found
    .sort((a, b) => b.score - a.score || own(a.at) - own(b.at) || a.at - b.at)
    .map((f) => f.at);
}
