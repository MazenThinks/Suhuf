/**
 * The Hadith section's data as the browser receives it (architecture §3 and §5, Hadith). Written at
 * build time from content/hadith/ by lib/hadith/data.ts, loaded as it is needed:
 *
 * - /data/hadith/card-{locale}-{n}.json: ten Hadiths as the main screen shows them, in its order.
 * - /data/hadith/list-{locale}.json: a line for every Hadith, for the filters and a number's search.
 * - /data/hadith/text-{ar,en}.json: the texts folded for matching, only when something is searched.
 * - /data/hadith/{ar,en}-{n}.json: ten Hadiths whole, for the reader and a card's explanation.
 */

export const COLLECTIONS = [
  'bukhari',
  'muslim',
  'abudawud',
  'tirmidhi',
  'nasai',
  'ibnmajah',
  'ahmad',
  'malik',
  'darimi',
  'other',
] as const;
export type Collection = (typeof COLLECTIONS)[number];

export const GRADES = ['sahih', 'hasan', 'other'] as const;
export type Grade = (typeof GRADES)[number];

/** A number in a printed collection, as the references give it: "1258 - 1259". */
export type CollectionNumber = { collection: Collection; number: string };

/** The same, with the number to link to where a text of that collection confirms it. */
export type CheckedNumber = CollectionNumber & { confirmed: string | null };

/** `key` names the narrator in the filter; `ar` and `en` are the names to show. */
export type Narrator = { key: string; ar: string; en: string | null };

export type HadithSource = { version: string; updated: string; info: string };

/** A Hadith in Arabic, with its references: HadeethEnc's fields, unchanged, and what was read from them. */
export type ArabicHadith = {
  id: string;
  title: string;
  text: string;
  explanation: string;
  benefits: string;
  wordMeanings: string;
  grade: string;
  attribution: string;
  references: string;
  narrators: Narrator[];
  collections: Collection[];
  gradeKind: Grade;
  numbers: CheckedNumber[];
  topics: { id: string; ar: string; en: string }[];
  /** The Hadith's first words, without marks, to look it up elsewhere. */
  opening: string;
  english: boolean;
};

export type EnglishHadith = {
  id: string;
  title: string;
  text: string;
  explanation: string;
  benefits: string;
  grade: string;
  attribution: string;
  narrator: string | null;
};

export type HadithChunk<H> = { source: HadithSource; hadiths: H[] };

/** What a card shows of a Hadith in one language: the source's fields, unchanged. */
export type CardText = { title: string; text: string; grade: string; attribution: string };

/** A Hadith on the main screen. */
export type HadithCard = {
  id: string;
  /** The chunk its explanation is in (`/data/hadith/ar-{chunk}.json`). */
  chunk: number;
  narrators: { key: string; label: string; arabicOnly: boolean }[];
  ar: CardText;
  /** On the English pages, where the source has it; null otherwise. */
  en: CardText | null;
};

/** Ten cards. The English pages' files hold texts of both languages, and so both version blocks. */
export type HadithCards = { sources: HadithSource[]; hadiths: HadithCard[] };

export type Topic = {
  id: string;
  parent: string | null;
  title: string;
  /** The title is Arabic because the source has no other. */
  arabicOnly: boolean;
  count: number;
};

export type NarratorOption = { key: string; label: string; arabicOnly: boolean; count: number };

/** A line of the list: what the filters need, and where its card is. */
export type HadithLine = {
  id: string;
  /** The source has it in the interface's language (otherwise in Arabic only). */
  own: boolean;
  /** Its place on the main screen with no filter, from 0: its card's place in the card files. */
  rank: number;
  /** Positions in the list's `narrators`. */
  narrators: number[];
  collections: Collection[];
  grade: Grade;
  /** The topics it is filed under, and all of those above them. */
  topics: string[];
  numbers: { collection: Collection; numbers: string[] }[];
};

export type HadithList = {
  source: HadithSource;
  narrators: { key: string; label: string; arabicOnly: boolean }[];
  topics: Topic[];
  hadiths: HadithLine[];
};

/**
 * The list as it is sent: a column for each field, in the Hadiths' order, which packs far smaller
 * than a record each. `collections` holds one bit per collection and `topics` positions in the
 * list's topics; a Hadith's numbers read "0:1258,1259;1:939", by the collection's position.
 */
export type PackedHadithList = {
  source: HadithSource;
  narratorList: HadithList['narrators'];
  topicList: Topic[];
  ids: number[];
  own: string;
  narrators: number[][];
  collections: number[];
  grades: string;
  topics: number[][];
  numbers: string[];
};

/**
 * Each Hadith's place on the main screen: those in the interface's language, then the others, in the
 * source's order. `own` has "1" or "0" for each, in that order.
 */
export function ranksOf(own: string): number[] {
  let mine = 0;
  let others = own.split('1').length - 1;
  return Array.from(own, (one) => (one === '1' ? mine++ : others++));
}

export function unpackList(packed: PackedHadithList): HadithList {
  const ranks = ranksOf(packed.own);
  const parents = new Map(packed.topicList.map((topic) => [topic.id, topic.parent]));
  const paths = packed.topicList.map((topic) => {
    const path: string[] = [];
    for (let at: string | null | undefined = topic.id; at; at = parents.get(at)) path.push(at);
    return path;
  });
  return {
    source: packed.source,
    narrators: packed.narratorList,
    topics: packed.topicList,
    hadiths: packed.ids.map((id, i) => ({
      id: String(id),
      own: packed.own[i] === '1',
      rank: ranks[i] ?? 0,
      narrators: packed.narrators[i] ?? [],
      collections: COLLECTIONS.filter((_, bit) => (packed.collections[i] ?? 0) & (1 << bit)),
      grade: GRADES[Number(packed.grades[i])] ?? 'other',
      topics: [...new Set((packed.topics[i] ?? []).flatMap((topic) => paths[topic] ?? []))],
      numbers: (packed.numbers[i] ?? '').split(';').flatMap((part) => {
        const [collection, numbers] = part.split(':');
        const name = COLLECTIONS[Number(collection)];
        return numbers && name ? [{ collection: name, numbers: numbers.split(',') }] : [];
      }),
    })),
  };
}

/** One entry per Hadith, in the list's order: its title and text, folded, on two lines; or "". */
export type HadithTexts = { source: HadithSource; texts: string[] };

export type HadithFilters = {
  topic: string | null;
  collection: Collection | null;
  grade: Grade | null;
  narrator: string | null;
};

export const NO_FILTERS: HadithFilters = {
  topic: null,
  collection: null,
  grade: null,
  narrator: null,
};

/** Hadiths in a reader chunk, and cards in a file: few, since each one read may be in another. */
export const CHUNK_SIZE = 10;

/** The file a card is in, by its place on the main screen (`rank`). */
export const cardFileOf = (rank: number) => Math.floor(rank / CHUNK_SIZE) + 1;

/** The chunk (from 1) a Hadith is in, given each chunk's first id; null if no Hadith has this id. */
export function chunkOf(id: string, firstIds: readonly number[]): number | null {
  if (!/^\d{1,9}$/.test(id)) return null;
  const wanted = Number(id);
  let low = 0;
  let high = firstIds.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((firstIds[middle] ?? 0) <= wanted) low = middle + 1;
    else high = middle;
  }
  return low === 0 ? null : low;
}

export const readerHref = (id: string) => `/hadith/read/?id=${id}`;

/** The hub's address for a search and its filters: what the reader can share or go back to. */
export function hubHref(query: string, filters: HadithFilters): string {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  for (const key of ['topic', 'collection', 'grade', 'narrator'] as const) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  const search = params.toString();
  return search ? `/hadith/?${search}` : '/hadith/';
}

/** The search and filters an address holds; anything unknown is left out. */
export function readHub(params: URLSearchParams): { query: string; filters: HadithFilters } {
  const one = <T extends string>(key: string, known: readonly T[]) => {
    const value = params.get(key);
    return known.find((item) => item === value) ?? null;
  };
  const topic = params.get('topic');
  return {
    query: params.get('q') ?? '',
    filters: {
      topic: topic && /^\d{1,6}$/.test(topic) ? topic : null,
      collection: one('collection', COLLECTIONS),
      grade: one('grade', GRADES),
      narrator: params.get('narrator') || null,
    },
  };
}
