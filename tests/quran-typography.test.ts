import quran from '@content/quran-uthmani.json';
import surahFile from '@content/surahs.json';
import { describe, expect, it } from 'vitest';
import ar from '@/messages/ar.json';
import { fontCharacters } from './lib/font-cmap';

/**
 * The tashkeel audit (the owner's seventh pass, 2026-12-18; design system §3.1): what the stored
 * text holds, and that the faces the site bundles draw every character of it. quran-content.test.ts
 * proves the text is Tanzil's byte for byte; the browser side (which face draws each Ayah, light
 * and dark) is checked in e2e/quran.spec.ts.
 */

const ayahs = quran.surahs.flatMap((texts, s) =>
  texts.map((text, a) => ({ where: `${s + 1}:${a + 1}`, text })),
);
const hex = (c: string) => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
const used = new Set(ayahs.flatMap(({ text }) => [...text]));

// Every character in Tanzil's Uthmani text (70): 36 letters with tatweel, small waw and small yeh;
// harakat, shadda, sukun, maddah, hamza above, superscript alef; the pause signs and the Mushaf's
// other small marks (U+06D6 to U+06ED); the Hizb and sajdah signs; the space.
const INVENTORY = [
  ' ',
  ...'ءأؤإئابةتثجحخدذرزسشصضطظعغـفقكلمنهوىي',
  ...'\u064b\u064c\u064d\u064e\u064f\u0650\u0651\u0652\u0653\u0654\u0670\u0671',
  ...'\u06d6\u06d7\u06d8\u06d9\u06da\u06db\u06dc\u06de\u06df\u06e0\u06e2\u06e3\u06e5\u06e6\u06e7',
  ...'\u06e8\u06e9\u06ea\u06eb\u06ec\u06ed',
];
// Pause signs Tanzil writes as a word of their own, after a space (ۖ ۗ ۘ ۙ ۚ ۛ ۜ).
const PAUSES = new Set([...'\u06d6\u06d7\u06d8\u06d9\u06da\u06db\u06dc']);

describe('the Quran text as stored (6,236 Ayahs)', () => {
  it('holds only Arabic letters, their marks and signs, and the space', () => {
    expect([...used].sort().map(hex)).toEqual([...INVENTORY].sort().map(hex));
    // No direction marks, joiners or other invisible characters; no digits; nothing left to right.
    expect(ayahs.filter(({ text }) => /[\p{Cc}\p{Cf}\p{N}\p{Script=Latin}]/u.test(text))).toEqual(
      [],
    );
    expect(ayahs.filter(({ text }) => /^ | $| {2}/.test(text))).toEqual([]);
  });

  it('puts every haraka on a letter: only the pause signs stand alone', () => {
    const alone = new Map<string, number>();
    for (const { where, text } of ayahs) {
      for (const word of text.split(' ')) {
        if (!/^\p{Mn}/u.test(word)) continue;
        if (word.length !== 1 || !PAUSES.has(word)) throw new Error(`${where}: "${word}"`);
        alone.set(hex(word), (alone.get(hex(word)) ?? 0) + 1);
      }
    }
    expect([...alone.values()].reduce((a, b) => a + b, 0)).toBe(4364);
  });

  it("keeps Tanzil's order of marks, which Unicode normalization would change", () => {
    // NFC reorders marks (shadda before a haraka, and so on) in most Ayahs: nothing may normalize
    // the text (CLAUDE.md), and the stored file is not normalized.
    const changed = ayahs.filter(({ text }) => text.normalize('NFC') !== text);
    expect(changed).toHaveLength(5782);
  });

  it('has the two marks the Madinah face lacks once each: 11:41 and 12:11', () => {
    expect(ayahs.filter(({ text }) => text.includes('\u06ea')).map((a) => a.where)).toEqual([
      '11:41',
    ]);
    expect(ayahs.filter(({ text }) => text.includes('\u06eb')).map((a) => a.where)).toEqual([
      '12:11',
    ]);
  });
});

describe('the bundled faces draw every character', () => {
  const font = (file: string) => fontCharacters(new URL(`../src/fonts/${file}`, import.meta.url));
  const missing = (chars: Set<number>, text: Iterable<string>) =>
    [...new Set(text)].filter((c) => !chars.has(c.codePointAt(0)!)).map(hex);

  it('DigitalKhatt New Madina: all but U+06EA and U+06EB, which Scheherazade New draws', () => {
    expect(missing(font('DigitalKhattNewMadina-VF.woff2'), used)).toEqual(['U+06EA', 'U+06EB']);
    // The end-of-Ayah sign and the Mushaf's digits, which the reader adds. (The no-break space
    // before the sign has no glyph of its own: browsers draw it with the face's space.)
    expect(missing(font('DigitalKhattNewMadina-VF.woff2'), '۝٠١٢٣٤٥٦٧٨٩')).toEqual([]);
    expect(missing(font('DigitalKhattNewMadina-VF.woff2'), ' \u00a0')).toEqual(['U+00A0']);
    expect(missing(font('ScheherazadeNew-Regular.woff2'), '\u06ea\u06eb')).toEqual([]);
  });

  it("the reader's other faces: Scheherazade New and Amiri Quran, every character", () => {
    expect(missing(font('ScheherazadeNew-Regular.woff2'), [...used, ...'۝٠١٢٣٤٥٦٧٨٩'])).toEqual([]);
    expect(missing(font('AmiriQuran.ttf'), [...used, ...'۝٠١٢٣٤٥٦٧٨٩'])).toEqual([]);
  });

  it('the Thuluth subset (Suhuf Surah Names): every Surah name, and the Arabic heading around it', () => {
    const names = surahFile.surahs.map((s) => ar.Reader.heading.replace('{name}', s.name));
    expect(missing(font('SuhufSurahNames.woff2'), names.join(''))).toEqual([]);
  });
});
