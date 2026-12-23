import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { credits } from '@/lib/credits';
import {
  chunkCount,
  firstIds,
  getCards,
  getEnglishHadith,
  getHadithChunk,
  getHadithFacets,
  getHadithList,
  getHadiths,
  getHadithTexts,
} from '@/lib/hadith/data';
import { dorarSearchUrl, numberLinks, sourceUrl, sunnahSearchUrl } from '@/lib/hadith/links';
import {
  CHUNK_SIZE,
  cardFileOf,
  chunkOf,
  hubHref,
  NO_FILTERS,
  ranksOf,
  readHub,
} from '@/lib/hadith/model';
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
} from '@/lib/hadith/parse';
import { foldText, parseHadithQuery, searchHadiths, textsFor } from '@/lib/hadith/search';

const read = (name: string) => readFileSync(`content/hadith/${name}`, 'utf8');
type File = { info: string; fields: string[]; rows: (string | string[])[][] };
const snapshot = (language: 'ar' | 'en') => {
  const { fields, rows } = JSON.parse(read(`${language}.json`)) as File;
  return rows.map(
    (row) => Object.fromEntries(fields.map((f, i) => [f, row[i]])) as Record<string, string>,
  );
};
const source = JSON.parse(read('source.json'));

describe('the snapshot of HadeethEnc.com', () => {
  it('is as it was taken', () => {
    for (const [file, sha256] of Object.entries(source.sha256)) {
      expect(createHash('sha256').update(read(file)).digest('hex'), file).toBe(sha256);
    }
  });

  it("keeps the source's version block, which its terms ask for", () => {
    for (const language of ['ar', 'en'] as const) {
      const { info, version } = source.languages[language];
      expect(info).toContain("PLEASE DON'T REMOVE THIS IMPORTANT INFORMATION!");
      expect(info).toContain(`(v${version})`);
      expect((JSON.parse(read(`${language}.json`)) as File).info).toBe(info);
      expect(getHadithChunk(language, 1).source.info).toBe(info);
      expect(getHadithList(language).source.info).toBe(info);
      expect(getHadithTexts(language).source.info).toBe(info);
      expect(getCards(language, 7).sources[0]?.info).toBe(info);
    }
  });

  it('is credited', () => {
    expect(credits.sources.find((c) => c.id === 'hadeethenc')?.url).toBe('https://hadeethenc.com/');
  });
});

describe('the texts passed on', () => {
  it("are the source's, character for character, in Arabic", () => {
    const rows = snapshot('ar');
    expect(getHadiths().length).toBe(rows.length);
    getHadiths().forEach((hadith, i) => {
      const row = rows[i]!;
      expect(hadith.id).toBe(row.id);
      expect(hadith.title).toBe(row.title);
      expect(hadith.text).toBe(row.hadith_text);
      expect(hadith.explanation).toBe(row.explanation);
      expect(hadith.grade).toBe(row.grade);
      expect(hadith.attribution).toBe(row.takhrij);
      expect([row.benefits, '']).toContain(hadith.benefits);
      expect([row.word_meanings, '']).toContain(hadith.wordMeanings);
    });
  });

  it("are the source's in English, and nothing stands in where it has none", () => {
    const rows = new Map(snapshot('en').map((row) => [row.id, row]));
    for (const { id, english } of getHadiths()) {
      const hadith = getEnglishHadith(id);
      const row = rows.get(id);
      expect(english).toBe(row !== undefined);
      expect(hadith?.text).toBe(row?.hadith_text);
      expect(hadith?.explanation).toBe(row?.explanation);
      expect(hadith?.grade).toBe(row?.grade);
    }
    expect(getHadithFacets('en').own).toBe(rows.size);
    expect(rows.size).toBeLessThan(getHadiths().length);
  });

  it("are the source's on the main screen's cards, each Hadith once, where the list says", () => {
    for (const locale of ['ar', 'en'] as const) {
      const rows = {
        ar: new Map(snapshot('ar').map((row) => [row.id, row])),
        en: new Map(snapshot('en').map((row) => [row.id, row])),
      };
      const cards = Array.from({ length: chunkCount() }, (_, i) => getCards(locale, i + 1));
      const all = cards.flatMap((file) => file.hadiths);
      expect(new Set(all.map((card) => card.id)).size).toBe(rows.ar.size);
      for (const card of all) {
        const texts = [[card.ar, rows.ar.get(card.id)]] as const;
        for (const [text, row] of [
          ...texts,
          ...(card.en ? [[card.en, rows.en.get(card.id)]] : []),
        ]) {
          expect(text).toEqual({
            title: (row as Record<string, string>).title,
            text: (row as Record<string, string>).hadith_text,
            grade: (row as Record<string, string>).grade,
            attribution: (row as Record<string, string>).takhrij,
          });
        }
        expect(card.en !== null).toBe(locale === 'en' && rows.en.has(card.id));
        expect(getHadithChunk('ar', card.chunk).hadiths.some((h) => h.id === card.id)).toBe(true);
      }
      for (const { id, rank } of getHadithList(locale).hadiths) {
        expect(cards[cardFileOf(rank) - 1]?.hadiths[rank % CHUNK_SIZE]?.id).toBe(id);
      }
    }
  });

  it("list those in the page's language first, then the others, in the source's order", () => {
    expect(ranksOf('10110')).toEqual([0, 3, 1, 2, 4]);
    expect(ranksOf('111')).toEqual([0, 1, 2]);
    expect(ranksOf('')).toEqual([]);
  });

  it('never show a placeholder as content', () => {
    for (const empty of ['...', '....', '-', '--', '---', '…', ''])
      expect(orNothing(empty)).toBe('');
    expect(orNothing('...يعتكف: يمكث')).toBe('...يعتكف: يمكث');
    for (const { wordMeanings, benefits, explanation } of getHadiths()) {
      for (const text of [wordMeanings, benefits]) expect(text).not.toMatch(/^[.\-\s]+$/);
      expect(explanation).toMatch(/\p{L}/u);
    }
  });
});

describe('what is read from the source', () => {
  it('names the compilers of an attribution', () => {
    expect(collectionsOf('متفق عليه')).toEqual(['bukhari', 'muslim']);
    expect(collectionsOf('رواه مسلم')).toEqual(['muslim']);
    expect(collectionsOf('رواه أبو داود والترمذي والنسائي في الكبرى وابن ماجه وأحمد')).toEqual([
      'abudawud',
      'tirmidhi',
      'nasai',
      'ibnmajah',
      'ahmad',
    ]);
    expect(collectionsOf('رواه ابن حبان')).toEqual(['other']);
    expect(collectionsOf('رواه الإمام أحمد')).toEqual(['ahmad']);
    // The son of Ahmad is not Ahmad, and Anas ibn Malik not Malik.
    expect(collectionsOf('رواه عبد الله بن الإمام أحمد')).toEqual(['other']);
    expect(collectionsOf('رواه مسلم من حديث أنس بن مالك')).toEqual(['muslim']);
  });

  it('calls a grading sahih or hasan only where the source says that of the whole Hadith', () => {
    for (const grade of ['صحيح', 'صحيح لغيره', 'صحيحان', 'صحيح.'])
      expect(gradeOf(grade)).toBe('sahih');
    for (const grade of ['حسن', 'حسن لغيره']) expect(gradeOf(grade)).toBe('hasan');
    for (const grade of [
      'ضعيف',
      'إسناده صحيح',
      'إسناده حسن',
      'حسن صحيح',
      'صحيح دون ذكر السنين',
      'قال النووي: حديث حسن',
      'حديث أبي ذر ضعيف، وحديث معيقيب صحيح',
      'قال الهيثمي في مجمع الزوائد: رجاله رجال الصحيح',
    ])
      expect(gradeOf(grade), grade).toBe('other');
  });

  it("gives the collections' own numbers, not a commentary's volume and page", () => {
    expect(numbersOf('صحيح البخاري (2/ 74) (1258 - 1259).\nصحيح مسلم (2/ 646) (939).')).toEqual([
      { collection: 'bukhari', number: '1258 - 1259' },
      { collection: 'muslim', number: '939' },
    ]);
    expect(
      numbersOf('إرشاد الساري لشرح صحيح البخاري (6/ 359) (12)، عمدة القاري (17/ 235).'),
    ).toEqual([]);
    // Editions number some narrations 1114م, 4878/ 1 or 2788 و 2789.
    expect(numbersOf('صحيح البخاري (4/ 16) (2788 و 2789)، سنن الترمذي (2/ 414) (1114م).')).toEqual([
      { collection: 'bukhari', number: '2788 و 2789' },
      { collection: 'tirmidhi', number: '1114م' },
    ]);
    expect(numbersOf('صحيح مسلم، تحقيق: محمد فؤاد عبد الباقي، 1374هـ')).toEqual([]);
  });

  it('names the narrators as the text opens with them, or not at all', () => {
    const cases: [string, string[]][] = [
      ['عن أبي هريرة رضي الله عنه قال: قال رسول الله', ['أبي هريرة']],
      ['عَنْ أُمِّ عَطِيَّةَ رَضيَ اللهُ عنها قَالَتْ', ['أُمِّ عَطِيَّةَ']],
      ['عن عائشة وعن أنس أن النبي', ['عائشة', 'أنس']],
      ['عن عائشة رضي الله عنها وعن ابن عمر رضي الله عنهما قالا', ['عائشة', 'ابن عمر']],
      ['عن سعيد بن المسيب، عن أبيه قال', ['سعيد بن المسيب']],
      ['سألت جابرا عن ثمن الكلب', []],
      ['«فراش للرجل، وفراش لامرأته»', []],
    ];
    for (const [text, names] of cases) expect(narratorsIn(text), text).toEqual(names);
    for (const { text } of getHadiths()) {
      for (const name of narratorsIn(text)) expect(text).toContain(name);
    }
  });

  it('labels a name in the nominative, and tells Ubayy from an Abu', () => {
    expect(narratorLabel('أَبِي هُرَيْرَةَ')).toBe('أبو هريرة');
    expect(narratorLabel('أُبَيِّ بْنِ كَعْبٍ')).toBe('أبي بن كعب');
    expect(narratorLabel('عبد الله بن أبي أوفى')).toBe('عبد الله بن أبي أوفى');
  });

  it('separates two narrators but not a name with "Wahb"', () => {
    const known = new Set(['أبو هريرة', 'زيد بن خالد الجهني'].map(narratorKey));
    expect(splitNarrators('أبي هريرة وزيد بن خالد الجهني', known)).toEqual([
      'أبي هريرة',
      'زيد بن خالد الجهني',
    ]);
    expect(splitNarrators('أبي جحيفة وهب بن عبد الله', known)).toEqual([
      'أبي جحيفة وهب بن عبد الله',
    ]);
  });

  it('reads the English narrator, or none', () => {
    expect(narratorInEnglish('Abu Hurayrah (may Allah be pleased with him) reported: The')).toBe(
      'Abu Hurayrah',
    );
    expect(narratorInEnglish("Allah's statement: {So do not attribute}")).toBeNull();
    expect(narratorInEnglish('It was reported that the Prophet')).toBeNull();
  });

  it("takes the Prophet's words to look a Hadith up elsewhere", () => {
    expect(openingWords('عن عمر قال: «إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وإنما لكل امرئ ما نوى»', 'x')).toBe(
      'إنما الأعمال بالنيات وإنما لكل امرئ ما نوى',
    );
    for (const { opening } of getHadiths()) expect(opening).toMatch(/\p{L}/u);
  });
});

describe('finding a Hadith by its id', () => {
  it('leads to the chunk it is in', () => {
    const starts = firstIds();
    getHadiths().forEach(({ id }, i) => {
      expect(chunkOf(id, starts)).toBe(Math.floor(i / CHUNK_SIZE) + 1);
    });
  });

  it('refuses what is no id', () => {
    for (const id of ['', '0', '1', 'x', '-5', '1e9', '99999999999999'])
      expect(chunkOf(id, firstIds()), id).toBeNull();
  });
});

describe('links to verify a Hadith', () => {
  it('go to a number only where it was confirmed', () => {
    const confirmed = JSON.parse(read('confirmed-numbers.json')).numbers as Record<
      string,
      Record<string, string>
    >;
    let links = 0;
    for (const hadith of getHadiths()) {
      for (const link of numberLinks(hadith)) {
        expect(confirmed[hadith.id]?.[link.collection]).toBe(link.number);
        const given = hadith.numbers.find((n) => n.collection === link.collection);
        expect(given?.number.startsWith(link.number)).toBe(true);
        links += 1;
      }
    }
    expect(links).toBe(Object.values(confirmed).flatMap(Object.values).length);
  });

  it('are plain addresses', () => {
    expect(sourceUrl('1751', 'en')).toBe('https://hadeethenc.com/en/browse/hadith/1751');
    expect(decodeURIComponent(dorarSearchUrl('إنما الأعمال'))).toBe(
      'https://dorar.net/hadith/search?q=إنما الأعمال',
    );
    expect(sunnahSearchUrl('a b')).toBe('https://sunnah.com/search?q=a%20b');
  });
});

describe('searching', () => {
  const texts = { ar: getHadithTexts('ar').texts, en: getHadithTexts('en').texts };
  const list = getHadithList('en');
  const find = (query: string, filters = NO_FILTERS) =>
    searchHadiths(list, texts, parseHadithQuery(query), filters).map((at) => list.hadiths[at]!);

  it('ignores marks, letter variants, punctuation and case', () => {
    expect(foldText('إِنَّمَا الأَعْمَالُ، بِالنِّيَّاتِ')).toBe('انما الاعمال بالنيات');
    expect(foldText('‘Ā’ishah — Qur’ān')).toBe('aishah quran');
    expect(foldText('٢:٢٥٥')).toBe('2 255');
  });

  it('finds words in Arabic and in English, with only the texts each needs', () => {
    expect(textsFor(parseHadithQuery('النيات'))).toEqual({ ar: true, en: false });
    expect(textsFor(parseHadithQuery('intentions'))).toEqual({ ar: false, en: true });
    expect(textsFor(parseHadithQuery('1258'))).toEqual({ ar: false, en: false });
    const arabic = find('إنما الأعمال بالنيات');
    const english = find('deeds intentions');
    expect(arabic.length).toBeGreaterThan(0);
    expect(english.map((h) => h.id)).toEqual(expect.arrayContaining(arabic.map((h) => h.id)));
  });

  it("finds a number in a collection, by its name in either language, with either script's digits", () => {
    for (const query of [
      'bukhari 1258',
      'Sahih al-Bukhari 1258',
      'البخاري ١٢٥٨',
      'صحيح البخاري 1258',
      'muslim 939',
    ])
      expect(
        find(query).map((h) => h.id),
        query,
      ).toEqual(['1751']);
    expect(find('muslim 1258').map((h) => h.id)).not.toContain('1751');
    for (const query of ['abu dawud 4878', 'أبو داود ٤٨٧٨', 'سنن أبي داود 4878'])
      expect(
        find(query).map((h) => h.id),
        query,
      ).toEqual(['4229']);
    expect(find('ibn majah').every((h) => h.collections.includes('ibnmajah'))).toBe(true);
  });

  it('keeps to the filters, a topic with all those under it', () => {
    const topic = list.topics.find((t) => t.parent === null)!;
    const inTopic = find('', { ...NO_FILTERS, topic: topic.id });
    expect(inTopic.length).toBe(topic.count);
    expect(new Set(inTopic.flatMap((h) => h.topics)).size).toBeGreaterThan(1);
    const narrowed = find('', {
      ...NO_FILTERS,
      topic: topic.id,
      collection: 'muslim',
      grade: 'sahih',
    });
    expect(narrowed.length).toBeGreaterThan(0);
    for (const h of narrowed) {
      expect(h.collections).toContain('muslim');
      expect(h.grade).toBe('sahih');
      expect(h.topics).toContain(topic.id);
    }
    const [narrator] = getHadithFacets('en').narrators.filter((n) => n.label === 'Abu Hurayrah');
    expect(find('', { ...NO_FILTERS, narrator: narrator!.key }).length).toBe(narrator!.count);
  });

  it('puts what is in English first on the English pages', () => {
    const own = find('').map((h) => h.own);
    expect(own.indexOf(false)).toBe(own.lastIndexOf(true) + 1);
  });

  it('finds nothing for nonsense, or an unknown narrator', () => {
    expect(find('zzqx')).toEqual([]);
    expect(find('', { ...NO_FILTERS, narrator: 'nobody' })).toEqual([]);
  });

  it('keeps what is asked for in the address', () => {
    const filters = {
      topic: '3',
      collection: 'muslim',
      grade: 'sahih',
      narrator: 'ابو-هريره',
    } as const;
    const href = hubHref(' الصلاة ', filters);
    expect(readHub(new URLSearchParams(href.split('?')[1]))).toEqual({ query: 'الصلاة', filters });
    expect(hubHref('', NO_FILTERS)).toBe('/hadith/');
    expect(readHub(new URLSearchParams('collection=x&grade=y&topic=z')).filters).toEqual(
      NO_FILTERS,
    );
  });
});
