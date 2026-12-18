import localFont from 'next/font/local';

// All faces are self-hosted under the SIL Open Font License (licenses in src/fonts/).
// The CSS variables they define are mapped to Tailwind utilities in globals.css.
//
// The Quran faces use font-display: block: until the face has loaded (or for up to about three
// seconds), the browser keeps the Quran text invisible instead of drawing it in a fallback face
// first, so the reader never sees the text change shape (design system §3.1). UI faces swap.

/**
 * The reader's alternative Quran face (font setting), and the face that draws the two marks
 * DigitalKhatt New Madina lacks (U+06EA, U+06EB). SIL's own web file from the Scheherazade New
 * 4.500 release, unmodified ("Scheherazade" is a Reserved Font Name).
 */
const scheherazade = localFont({
  src: '../fonts/ScheherazadeNew-Regular.woff2',
  variable: '--font-face-scheherazade',
  weight: '400',
  display: 'block',
  preload: false,
});

/**
 * The wordmark, and the reader's alternative Quran face (font setting). The exact file verified in
 * spike S1 (Amiri Quran 1.003, byte-identical to the official release).
 */
const amiri = localFont({
  src: '../fonts/AmiriQuran.ttf',
  variable: '--font-face-amiri',
  weight: '400',
  display: 'block',
  preload: false,
});

/**
 * The default Quran face (the owner's sixth pass, 2026-12-18), in the Madinah Mushaf's Naskh:
 * DigitalKhatt New Madina, the portable web build from DigitalKhatt's typesetting release
 * fonts-v0.1.0, unmodified (OFL, no Reserved Font Name). Preloaded: every page shows Quran text or
 * Surah names in it. It has no glyphs for U+06EA and U+06EB (one word each in the Quran, 11:41 and
 * 12:11): those marks fall back to Scheherazade New (globals.css), not to the metric-adjusted Arial
 * next/font would add, so no fallback face is generated here.
 */
const madina = localFont({
  src: '../fonts/DigitalKhattNewMadina-VF.woff2',
  variable: '--font-face-madina',
  weight: '400',
  display: 'block',
  preload: true,
  adjustFontFallback: false,
});

/**
 * Surah names (the owner's seventh pass, 2026-12-18): Reem Kufi 2.0, a Fatimid-style Kufi by Khaled
 * Hosny (OFL; its Reserved Font Name is "Josefin Sans", for its Latin, so the subset keeps its own
 * name). Subset from google/fonts' variable build to the 35 letters the 114 names in
 * content/surahs.json use (and the space), weights 400 to 700: 9.7 KB, preloaded with
 * font-display: block, so a name is never drawn first in another face (design system §3.1).
 */
const kufi = localFont({
  src: '../fonts/ReemKufi-SurahNames.woff2',
  variable: '--font-face-kufi',
  weight: '400 700',
  display: 'block',
  preload: true,
  adjustFontFallback: false,
});

const uiArabic = localFont({
  src: [
    { path: '../fonts/IBMPlexSansArabic-Regular.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/IBMPlexSansArabic-SemiBold.woff2', weight: '600', style: 'normal' },
  ],
  variable: '--font-face-ui-ar',
  display: 'swap',
});

const uiLatin = localFont({
  src: [
    { path: '../fonts/IBMPlexSans-Regular.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/IBMPlexSans-SemiBold.woff2', weight: '600', style: 'normal' },
  ],
  variable: '--font-face-ui-en',
  display: 'swap',
});

export const fontVariables = [
  scheherazade.variable,
  amiri.variable,
  madina.variable,
  kufi.variable,
  uiArabic.variable,
  uiLatin.variable,
].join(' ');
