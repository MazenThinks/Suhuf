/**
 * What Suhuf reads out of HadeethEnc's own fields, for the filters and the reference card: who
 * narrates (from the text's opening), which compilers report it (from the attribution), which kind of
 * grading it has, and its numbers in the printed collections (from the references).
 *
 * Nothing here is a judgement on a Hadith. Each value is read from what the source wrote, the
 * source's own wording is always shown beside it, and where the wording isn't recognised the answer
 * is "none", never a guess (architecture §3, Hadith). Runs at build time only.
 */
import { foldArabic } from '@/lib/surah-search';
import type { Collection, CollectionNumber, Grade } from './model';

const INVISIBLE = /[\u200b-\u200f\ufeff]/g;
const bare = (text: string) => foldArabic(text.replace(INVISIBLE, ''));

const COMPILERS: [Collection, RegExp][] = [
  ['bukhari', /البخاري|متفق علي/],
  ['muslim', /(^|[\s(])و?(ل|ب)?مسلم|متفق علي/],
  ['abudawud', /اب[وي] داود/],
  ['tirmidhi', /الترمذي/],
  ['nasai', /النساي/],
  ['ibnmajah', /ابن ماجه/],
  ['ahmad', /(^|\s)و?(?<!بن )(?<!بن الامام )احمد/],
  ['malik', /(^|\s)و?(?<!بن )مالك/],
  ['darimi', /الدارمي/],
];

/** The compilers an attribution (التخريج) names; "agreed upon" (متفق عليه) is al-Bukhari and Muslim. */
export function collectionsOf(attribution: string): Collection[] {
  const text = bare(attribution);
  const found = COMPILERS.filter(([, name]) => name.test(text)).map(([key]) => key);
  return found.length > 0 ? found : ['other'];
}

const BY_ROUTES = 'لغيره|بشواهده|لشواهده|لطرقه|بمجموع طرقه|بطرقه وشواهده';
const SAHIH = new RegExp(
  `^(الحديثان )?صحيح(ه|ان)?( (${BY_ROUTES}|بروايتيه|بكل رواياته|علي شرط البخاري))?$`,
);
const HASAN = new RegExp(`^حسن( (${BY_ROUTES}))?$`);

/**
 * The kind of grading (الحكم): sahih or hasan only where that is all the source says of the Hadith.
 * A ruling on the chain alone, on part of the text, on several narrations at once, or quoted from
 * one scholar is "other", to be read in the source's own words.
 */
export function gradeOf(grade: string): Grade {
  const text = bare(grade).replace(/\.$/, '');
  if (SAHIH.test(text)) return 'sahih';
  if (HASAN.test(text)) return 'hasan';
  return 'other';
}

const PRINTED: [Collection, string][] = [
  ['bukhari', 'صحيح البخاري'],
  ['muslim', 'صحيح مسلم'],
  ['abudawud', 'سنن أبي داود'],
  ['tirmidhi', 'سنن الترمذي'],
  ['nasai', 'سنن النسائي'],
  ['ibnmajah', 'سنن ابن ماجه'],
  ['ahmad', 'مسند أحمد'],
  ['darimi', 'سنن الدارمي'],
];

/**
 * The numbers the references give in the collections themselves: "صحيح البخاري (2/ 74) (1258 -
 * 1259)" is volume 2, page 74, numbers 1258 to 1259. A commentary's volume and page ("إرشاد الساري
 * لشرح صحيح البخاري (6/ 359)") are not a number and are skipped.
 */
export function numbersOf(references: string): CollectionNumber[] {
  const numbers: CollectionNumber[] = [];
  for (const [collection, title] of PRINTED) {
    const pattern = new RegExp(
      `(?<!شرح )${title}\\s*\\(\\s*\\d+\\s*/\\s*\\d+\\s*\\)\\s*\\(\\s*(\\d+\\s?م?(?:\\s*[-–،,/و]\\s*م?\\d+)*)\\s*\\)`,
    );
    const match = pattern.exec(references);
    if (match?.[1]) numbers.push({ collection, number: match[1] });
  }
  return numbers;
}

/** Words that end a narrator's name in "عن … قال". */
const NAME_ENDS =
  /^(رضي|رضيا|رضوان|رحمه|رحمها|رحمهم|عليه|عليها|صلي|قال|قالت|قالا|قالوا|يقول|ان|انه|انها|انهم|انهما|عن|كان|كانت|كنا|كنت|يرفعه|مرفوعا|موقوفا|في|قوله|وكان|وكانت|وقد|يبلغ|لما|سمعت|حدثني|حدثنا|ثم|من|اذا|سيل|سال|وهو|وهي|فيما|يذكر|رواه|رايت|دخلت|رجل|اخبره|اخبرته|حدثه|باسناد|قصه|بنحوه|نحوه|مثله|ايضا|مولي|وعن|لان|لا|ما|هذا|بهذا|فذكر|ذكر|حديث)$/;
const PART_OF_NAME = /^[\p{L}\p{M}\u0640'’ٱ]+$/u;
const OPENING = /^[\s\d.\-–—"«“•()\u200b-\u200f]*(?:و)?عَ?ن[ِْ]?\s+/u;

/** The name that starts at `start`, and where it ends; null where no name stands there. */
function nameAt(text: string, start: number): { name: string; end: number } | null {
  let end = start;
  let words = 0;
  for (const token of text.slice(start).matchAll(/\S+/gu)) {
    const from = start + token.index;
    const word = token[0].replace(INVISIBLE, '');
    const clean = /^[^\s\-–—،,:؛.«»"“”()[\]]+/u.exec(word)?.[0] ?? '';
    if (!clean || !PART_OF_NAME.test(clean) || NAME_ENDS.test(bare(clean))) break;
    end = from + token[0].indexOf(clean) + clean.length;
    words += 1;
    if (clean !== word) break;
    if (words > 14) return null;
  }
  return words === 0 ? null : { name: text.slice(start, end), end };
}

/** The words of "رضي الله عنه", between one narrator and "وعن" with the next. */
const HONORIFIC = /^(رضي|الله|تعالي|عنه|عنها|عنهما|عنهم|عنهن)?$/;

/**
 * The narrators as the text's opening names them ("عن أبي هريرة رضي الله عنه قال …", "عن عائشة وعن
 * أنس …"): spans of the source's own text, or none where it doesn't open with "عن" and a name. With
 * a chain ("عن سعيد بن المسيب عن أبيه") it is the first name, the one the text itself starts from.
 */
export function narratorsIn(text: string): string[] {
  const names: string[] = [];
  let start = OPENING.exec(text)?.[0].length ?? null;
  while (start !== null) {
    const found = nameAt(text, start);
    if (!found) break;
    names.push(found.name);
    start = null;
    for (const token of text.slice(found.end).matchAll(/(\S+)\s+/gu)) {
      const word = bare(token[0].replace(/[-–—،,]/g, ''));
      if (word === 'وعن') start = found.end + token.index + token[0].length;
      if (!HONORIFIC.test(word)) break;
    }
  }
  return names;
}

/** The narrator as HadeethEnc's English opens with them: "Abu Hurayrah (may Allah be pleased …". */
export function narratorInEnglish(text: string): string | null {
  const named =
    /^\s*(?:On the authority of |Narrated (?:by )?|It is (?:reported|narrated) (?:from|by|that) )?([^\n:"“«()[\]]{2,90}?)[,\s]*\(\s*may All[aā]h be pleased/iu.exec(
      text,
    ) ?? /^\s*([^\n:"“«()[\]]{2,60}?),? (?:reported|narrated)\b/u.exec(text);
  const name = named?.[1]?.split(/,? (?:reported|narrated|related|said|asked)\b/)[0]?.trim();
  if (!name || !/^[\p{Lu}‘’'`ʿʾ]/u.test(name)) return null;
  if (/^(It|There|The|When|I|We|A|An|He|She|They|In|On|My)\s/.test(`${name} `)) return null;
  return name.split(/\s+/).length <= 14 ? name : null;
}

/** Harakat and the invisible marks, dropped from a name for a label (never from a text shown). */
const plain = (name: string) =>
  name
    .replace(INVISIBLE, '')
    .replace(/[\u0610-\u061a\u064b-\u065f\u0640]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * A narrator's name as a label: "عن أَبِي هُرَيْرَةَ" names him in the genitive, which on its own is
 * "أبو هريرة". (Ubayy ibn Ka'b, "أُبَيّ بن كعب", is not an "أبو".)
 */
export const narratorLabel = (name: string) => plain(name).replace(/^أبي (?!بن )/, 'أبو ');

export const narratorKey = (label: string) => bare(label).replace(/ /g, '-');

/**
 * The people a narrator's name stands for: "أبي هريرة وزيد بن خالد" is two, each found on its own
 * elsewhere (`known`); "أبي جحيفة وهب بن عبد الله" is one.
 */
export function splitNarrators(name: string, known: ReadonlySet<string>): string[] {
  const words = plain(name).split(' ');
  for (let at = 1; at < words.length; at += 1) {
    const word = words[at] ?? '';
    const joined = word === 'و';
    if (!joined && !(word.startsWith('و') && word.length > 3)) continue;
    const before = words.slice(0, at).join(' ');
    const after = [joined ? '' : word.slice(1), ...words.slice(at + 1)].join(' ').trim();
    const rest = splitNarrators(after, known);
    if (known.has(narratorKey(narratorLabel(rest[0] ?? '')))) return [before, ...rest];
  }
  return [words.join(' ')];
}

/** A source writes "...", "-" or "--" where it has nothing to say: that is no content. */
export const orNothing = (text: string) => (/^[\s.\-–—…]*$/.test(text) ? '' : text);

/**
 * The first words of the Hadith to look up on another site: from the first quotation of some length
 * (the Prophet's words, usually), otherwise from the title; no marks and no punctuation.
 */
export function openingWords(text: string, title: string): string {
  const words = (part: string) => plain(part).match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const [, quoted] of text.matchAll(/[«"“]([^»"”]+)/g)) {
    const found = words(quoted ?? '');
    if (found.length >= 4) return found.slice(0, 8).join(' ');
  }
  return words(title).slice(0, 8).join(' ');
}
