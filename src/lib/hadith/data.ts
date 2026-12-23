// The Hadiths, from HadeethEnc's snapshot in content/hadith/ (scripts/hadith-snapshot.py), shaped
// into the files the browser loads (lib/hadith/model.ts). Every text is passed on exactly as the
// source has it; scripts/verify-hadith-export.mjs checks that in the built site.
// Server only: it reads files at build time (node:fs), so importing it from a Client Component fails
// the build.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locale } from '@/i18n/routing';
import {
  type ArabicHadith,
  CHUNK_SIZE,
  COLLECTIONS,
  type Collection,
  chunkOf,
  type EnglishHadith,
  GRADES,
  type Grade,
  type HadithCard,
  type HadithCards,
  type HadithChunk,
  type HadithList,
  type HadithSource,
  type HadithTexts,
  type Narrator,
  type NarratorOption,
  type PackedHadithList,
  ranksOf,
  type Topic,
  unpackList,
} from './model';
import {
  collectionsOf,
  gradeOf,
  narratorInEnglish,
  narratorKey,
  narratorLabel,
  narratorsIn,
  numbersOf,
  openingWords,
  orNothing,
  splitNarrators,
} from './parse';
import { foldText } from './search';

type Row = Record<string, string> & { topics: string[] };
type LanguageFile = { info: string; fields: string[]; rows: (string | string[])[][] };
type SourceFile = {
  languages: Record<Locale, { version: string; updated: string; info: string; count: number }>;
};

const read = <T>(name: string): T =>
  JSON.parse(readFileSync(join(process.cwd(), 'content', 'hadith', `${name}.json`), 'utf8')) as T;

const rowsOf = ({ fields, rows }: LanguageFile) =>
  rows.map((row) => Object.fromEntries(fields.map((field, i) => [field, row[i]])) as Row);

type TopicRow = { id: string; parent: string | null; ar: string; en: string };

type Library = {
  source: Record<Locale, HadithSource>;
  arabic: ArabicHadith[];
  english: Map<string, EnglishHadith>;
  topics: Map<string, TopicRow>;
  /** The filter's narrators: a key, and its names. */
  narrators: Map<string, { ar: string; en: string | null; count: number }>;
};

let library: Library | undefined;

/** The most frequent of some names, the first of those equally frequent. */
function commonest(names: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function build(): Library {
  const files = read<SourceFile>('source').languages;
  const source = {
    ar: { version: files.ar.version, updated: files.ar.updated, info: files.ar.info },
    en: { version: files.en.version, updated: files.en.updated, info: files.en.info },
  };
  const confirmed = read<{ numbers: Record<string, Partial<Record<Collection, string>>> }>(
    'confirmed-numbers',
  ).numbers;
  const topics = new Map<string, TopicRow>(
    read<{ rows: [string, string | null, string, string][] }>('topics').rows.map(
      ([id, parent, ar, en]) => [id, { id, parent, ar, en }],
    ),
  );

  const english = new Map<string, EnglishHadith>(
    rowsOf(read<LanguageFile>('en')).map((row) => [
      row.id ?? '',
      {
        id: row.id ?? '',
        title: row.title ?? '',
        text: row.hadith_text ?? '',
        explanation: orNothing(row.explanation ?? ''),
        benefits: orNothing(row.benefits ?? ''),
        grade: row.grade ?? '',
        attribution: row.takhrij ?? '',
        narrator: narratorInEnglish(row.hadith_text ?? ''),
      },
    ]),
  );

  // Who narrates. A name's shorter and fuller forms share the key of the fuller one.
  const label = new Map<string, string>();
  for (const names of read<{ same: string[][] }>('narrators').same) {
    for (const name of names) label.set(narratorKey(name), names[0] ?? name);
  }
  const rows = rowsOf(read<LanguageFile>('ar'));
  const named = rows.map((row) => narratorsIn(row.hadith_text ?? ''));
  const known = new Set(named.flat().map((name) => narratorKey(narratorLabel(name))));
  const people = named.map((names) =>
    names.flatMap((name) => splitNarrators(name, known)).map(narratorLabel),
  );
  const forms = new Map<string, { ar: string[]; en: string[]; count: number }>();
  const keyOf = (name: string) => narratorKey(label.get(narratorKey(name)) ?? name);
  rows.forEach((row, at) => {
    for (const key of new Set((people[at] ?? []).map(keyOf))) {
      const form = forms.get(key) ?? { ar: [], en: [], count: 0 };
      form.count += 1;
      forms.set(key, form);
    }
    const [name, ...others] = people[at] ?? [];
    if (!name) return;
    const form = forms.get(keyOf(name));
    form?.ar.push(name);
    // The English name of the fuller form, where the source uses it, of a Hadith with one narrator.
    const inEnglish = english.get(row.id ?? '')?.narrator;
    const full = !label.has(narratorKey(name)) || label.get(narratorKey(name)) === name;
    if (inEnglish && full && others.length === 0) form?.en.push(inEnglish);
  });
  const narrators = new Map(
    [...forms].map(([key, form]) => [
      key,
      {
        ar: label.get(key) ?? commonest(form.ar) ?? key,
        en: commonest(form.en),
        count: form.count,
      },
    ]),
  );

  const arabic = rows.map((row, at): ArabicHadith => {
    const id = row.id ?? '';
    const text = row.hadith_text ?? '';
    return {
      id,
      title: row.title ?? '',
      text,
      explanation: orNothing(row.explanation ?? ''),
      benefits: orNothing(row.benefits ?? ''),
      wordMeanings: orNothing(row.word_meanings ?? ''),
      grade: row.grade ?? '',
      attribution: row.takhrij ?? '',
      references: orNothing(row.references ?? ''),
      narrators: (people[at] ?? []).map((name): Narrator => {
        const key = keyOf(name);
        return { key, ar: name, en: narrators.get(key)?.en ?? null };
      }),
      collections: collectionsOf(row.takhrij ?? ''),
      gradeKind: gradeOf(row.grade ?? ''),
      numbers: numbersOf(row.references ?? '').map((n) => ({
        ...n,
        confirmed: confirmed[id]?.[n.collection] ?? null,
      })),
      topics: row.topics.flatMap((topic) => {
        const known = topics.get(topic);
        return known ? [{ id: topic, ar: known.ar, en: known.en }] : [];
      }),
      opening: openingWords(text, row.title ?? ''),
      english: english.has(id),
    };
  });
  return { source, arabic, english, topics, narrators };
}

const load = () => {
  library ??= build();
  return library;
};

export const getHadiths = (): readonly ArabicHadith[] => load().arabic;
export const getEnglishHadith = (id: string) => load().english.get(id) ?? null;
export const getHadithSource = (locale: Locale) => load().source[locale];

export const chunkCount = () => Math.ceil(load().arabic.length / CHUNK_SIZE);

/** The first id of each chunk, for the reader to find a Hadith's chunk by its id. */
export const firstIds = () =>
  Array.from({ length: chunkCount() }, (_, i) => Number(load().arabic[i * CHUNK_SIZE]?.id));

/** Chunk `n` (from 1) of the Hadiths, in Arabic, or in English the ones among them that have it. */
export function getHadithChunk(
  language: Locale,
  n: number,
): HadithChunk<ArabicHadith | EnglishHadith> {
  const { source, arabic, english } = load();
  const hadiths = arabic.slice((n - 1) * CHUNK_SIZE, n * CHUNK_SIZE);
  return {
    source: source[language],
    hadiths:
      language === 'ar'
        ? hadiths
        : hadiths.flatMap((h) => {
            const own = english.get(h.id);
            return own ? [own] : [];
          }),
  };
}

/** "1" for each Hadith the source has in this language, "0" for the others, in its order. */
const ownIn = (locale: Locale) =>
  load()
    .arabic.map((h) => (locale === 'ar' || h.english ? '1' : '0'))
    .join('');

/** Narrators as the filter names them: in the interface's language, or in Arabic if it has no other. */
const narratorName = (key: string, locale: Locale) => {
  const { ar, en } = load().narrators.get(key) ?? { ar: key, en: null };
  const label = locale === 'ar' ? ar : en;
  return { key, label: label ?? ar, arabicOnly: label === null };
};

const ordered = new Map<Locale, ArabicHadith[]>();

/** The Hadiths as the main screen lists them. */
function inOrder(locale: Locale): ArabicHadith[] {
  const made = ordered.get(locale);
  if (made) return made;
  const ranks = ranksOf(ownIn(locale));
  const list: ArabicHadith[] = [];
  load().arabic.forEach((hadith, at) => {
    list[ranks[at] ?? at] = hadith;
  });
  ordered.set(locale, list);
  return list;
}

/** Card file `n` (from 1): ten Hadiths as the main screen shows them. */
export function getCards(locale: Locale, n: number): HadithCards {
  const { source, english } = load();
  const starts = firstIds();
  return {
    sources: locale === 'ar' ? [source.ar] : [source.en, source.ar],
    hadiths: inOrder(locale)
      .slice((n - 1) * CHUNK_SIZE, n * CHUNK_SIZE)
      .map((hadith): HadithCard => {
        const text = ({ title, text, grade, attribution }: ArabicHadith | EnglishHadith) => ({
          title,
          text,
          grade,
          attribution,
        });
        const own = locale === 'en' ? english.get(hadith.id) : undefined;
        return {
          id: hadith.id,
          chunk: chunkOf(hadith.id, starts) ?? 1,
          narrators: [...new Set(hadith.narrators.map((one) => one.key))].map((key) =>
            narratorName(key, locale),
          ),
          ar: text(hadith),
          en: own ? text(own) : null,
        };
      }),
  };
}

const lists = new Map<Locale, PackedHadithList>();

/** The list for a language. The texts and titles are in the cards. */
export function getPackedList(locale: Locale): PackedHadithList {
  const made = lists.get(locale);
  if (made) return made;
  const { source, arabic, topics, narrators } = load();

  // Each topic with the Hadiths under it, however deep; one with none is left out.
  const under = new Map<string, Set<string>>();
  for (const hadith of arabic) {
    for (const topic of hadith.topics) {
      for (let at: string | null = topic.id; at; at = topics.get(at)?.parent ?? null) {
        under.set(at, (under.get(at) ?? new Set()).add(hadith.id));
      }
    }
  }
  const topicList = [...topics.values()].flatMap((topic): Topic[] => {
    const count = under.get(topic.id)?.size ?? 0;
    const own = topic[locale];
    return count === 0
      ? []
      : [{ id: topic.id, parent: topic.parent, title: own || topic.ar, arabicOnly: !own, count }];
  });
  const topicAt = new Map(topicList.map((topic, i) => [topic.id, i]));
  const keys = [...narrators.keys()];
  const narratorAt = new Map(keys.map((key, i) => [key, i]));

  const list: PackedHadithList = {
    source: source[locale],
    narratorList: keys.map((key) => narratorName(key, locale)),
    topicList,
    ids: arabic.map((h) => Number(h.id)),
    own: ownIn(locale),
    narrators: arabic.map((h) => [
      ...new Set(h.narrators.flatMap((n) => narratorAt.get(n.key) ?? [])),
    ]),
    collections: arabic.map((h) =>
      h.collections.reduce((bits, name) => bits | (1 << COLLECTIONS.indexOf(name)), 0),
    ),
    grades: arabic.map((h) => GRADES.indexOf(h.gradeKind)).join(''),
    topics: arabic.map((h) => h.topics.flatMap((topic) => topicAt.get(topic.id) ?? [])),
    numbers: arabic.map((h) =>
      h.numbers
        // "4878/ 1" is the first narration under 4878: found by 4878.
        .map(({ collection, number }) => {
          const found = number.replace(/\/\s*م?\d+/g, '').match(/\d+/g) ?? [];
          return `${COLLECTIONS.indexOf(collection)}:${found.join()}`;
        })
        .join(';'),
    ),
  };
  lists.set(locale, list);
  return list;
}

export const getHadithList = (locale: Locale): HadithList => unpackList(getPackedList(locale));

/** What the search looks in: each Hadith's title and text, folded, a line each, in the list's order. */
export function getHadithTexts(language: Locale): HadithTexts {
  const { source, arabic, english } = load();
  return {
    source: source[language],
    texts: arabic.map((h) => {
      const one = language === 'ar' ? h : english.get(h.id);
      return one ? `${foldText(one.title)}\n${foldText(one.text)}` : '';
    }),
  };
}

export type HadithFacets = {
  total: number;
  /** Hadiths with a text in this language. */
  own: number;
  collections: { value: Collection; count: number }[];
  grades: { value: Grade; count: number }[];
  /** Narrators of two Hadiths or more, in the language's alphabetical order. */
  narrators: NarratorOption[];
  topics: (Topic & { children: Topic[] })[];
};

/** What the hub's page is built with: the filters' choices and the main topics, each with its count. */
export function getHadithFacets(locale: Locale): HadithFacets {
  const list = getHadithList(locale);
  const { narrators } = load();
  const collator = new Intl.Collator(locale, { sensitivity: 'base', ignorePunctuation: true });
  return {
    total: list.hadiths.length,
    own: list.hadiths.filter((h) => h.own).length,
    collections: COLLECTIONS.map((value) => ({
      value,
      count: list.hadiths.filter((h) => h.collections.includes(value)).length,
    })),
    grades: GRADES.map((value) => ({
      value,
      count: list.hadiths.filter((h) => h.grade === value).length,
    })),
    narrators: list.narrators
      .map((n) => ({ ...n, count: narrators.get(n.key)?.count ?? 0 }))
      .filter((n) => n.count > 1)
      .sort(
        (a, b) => Number(a.arabicOnly) - Number(b.arabicOnly) || collator.compare(a.label, b.label),
      ),
    topics: list.topics
      .filter((topic) => topic.parent === null)
      .map((topic) => ({
        ...topic,
        children: list.topics
          .filter((child) => child.parent === topic.id)
          .sort((a, b) => b.count - a.count),
      })),
  };
}
