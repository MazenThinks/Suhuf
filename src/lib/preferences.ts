/**
 * The reader's preferences, kept on this device only (localStorage). Pure data and validation:
 * the store is in stores/preferences.ts, the first-paint script in components/preferences-script.
 */

/** The three ways the reader shows a Surah (design system §5, "Ayah display modes"). */
export const AYAH_DISPLAY_MODES = ['lines', 'flow', 'focus'] as const;
export type AyahDisplayMode = (typeof AYAH_DISPLAY_MODES)[number];

/**
 * DigitalKhatt New Madina, the Madinah Mushaf's Naskh, is the default (owner's sixth pass,
 * 2026-12-18; design system §3.1); Scheherazade New and Amiri Quran are the alternatives.
 */
export const QURAN_FONTS = ['madina', 'scheherazade', 'amiri'] as const;
export type QuranFont = (typeof QURAN_FONTS)[number];

export const INDEX_VIEWS = ['list', 'grid'] as const;
export type IndexView = (typeof INDEX_VIEWS)[number];

export const INDEX_GROUPS = ['surah', 'juz', 'hizb'] as const;
export type IndexGroup = (typeof INDEX_GROUPS)[number];

/** The short guides shown to a first-time reader until dismissed (components/ui/hint.tsx). */
export const HINTS = ['mushaf'] as const;
export type HintId = (typeof HINTS)[number];

/** Quran text size the reader can choose, in CSS pixels (design system §3.2). */
export const QURAN_SIZE = { min: 20, max: 44, step: 2 } as const;

export type Preferences = {
  ayahDisplay: AyahDisplayMode;
  /** Al-Quran Cloud edition id of the translation, or null to read without one. */
  translation: string | null;
  quranFont: QuranFont;
  /** Quran text size in px, or null for the default (26px on phones, 30px from 900px). */
  quranSize: number | null;
  indexView: IndexView;
  indexGroup: IndexGroup;
  /** mp3quran v4 recitation code the reader listens to, or null for the default (Alafasy). */
  recitation: string | null;
  /** The Quran workspace's Surahs column on wide screens: shown (true) or collapsed. */
  surahsPanel: boolean;
  /** The translation under the Ayahs (per line, one Ayah); hidden keeps the chosen one. */
  showTranslation: boolean;
  /**
   * Ayah per line: the Ayahs around the one being recited (or, with nothing playing, the one at
   * the middle of the screen) are softly blurred (the owner's thirteenth pass).
   */
  focusBlur: boolean;
  /**
   * Mushaf flow on wide screens: two facing pages side by side, as a printed Mushaf opens (the
   * owner's fifteenth pass), or one page at a time.
   */
  mushafSpread: boolean;
  /** Mushaf flow page by page, turned one at a time (the owner's twenty-fifth pass), or scrolling. */
  mushafSlides: boolean;
  /** Guides the reader has dismissed. */
  hints: HintId[];
};

export const DEFAULT_TRANSLATION = 'en.sahih';

export const DEFAULT_PREFERENCES: Preferences = {
  // The Mushaf, page after page (owner, 2026-12-15).
  ayahDisplay: 'flow',
  translation: DEFAULT_TRANSLATION,
  quranFont: 'madina',
  quranSize: null,
  indexView: 'list',
  indexGroup: 'surah',
  recitation: null,
  surahsPanel: true,
  showTranslation: true,
  focusBlur: false,
  mushafSpread: false,
  mushafSlides: false,
  hints: [],
};

export const PREFERENCES_STORAGE_KEY = 'suhuf.preferences';
/**
 * 2: Scheherazade New became the default face. Version 1 saved `quranFont: 'amiri'` for everyone
 * who changed any setting, chosen or not, so that value is not carried over (migratePreferences).
 * 3: the Mushaf flow became the default mode. Version 2 saved `ayahDisplay: 'lines'` (the old
 * default) for everyone who changed any setting, so that value is not carried over either.
 * 4: the Reciters column started collapsed (its `recitersPanel` setting went with the column in the
 * owner's ninth pass, 2026-12-20; a stored one is ignored).
 * 5: DigitalKhatt New Madina became the default face. Version 4 saved `quranFont: 'scheherazade'`
 * (the old default) for everyone who changed any setting, so that value is not carried over.
 */
export const PREFERENCES_VERSION = 5;

const EDITION_ID = /^[a-z]{2,3}\.[a-z0-9-]+$/;
const RECITATION_CODE = /^[a-z0-9-]+\/r\d+$/;

function oneOf<T extends string>(values: readonly T[], value: unknown, fallback: T): T {
  return values.includes(value as T) ? (value as T) : fallback;
}

/**
 * Stored data can be anything (an older version, a hand edit, another site's leftovers): keep
 * each value only if it is valid, else use the default. Never throws.
 */
export function sanitizePreferences(stored: unknown): Preferences {
  const s = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<
    string,
    unknown
  >;
  const d = DEFAULT_PREFERENCES;
  const size = s.quranSize;
  return {
    ayahDisplay: oneOf(AYAH_DISPLAY_MODES, s.ayahDisplay, d.ayahDisplay),
    translation:
      s.translation === null
        ? null
        : typeof s.translation === 'string' && EDITION_ID.test(s.translation)
          ? s.translation
          : d.translation,
    quranFont: oneOf(QURAN_FONTS, s.quranFont, d.quranFont),
    quranSize:
      typeof size === 'number' &&
      Number.isInteger(size) &&
      size >= QURAN_SIZE.min &&
      size <= QURAN_SIZE.max
        ? size
        : null,
    indexView: oneOf(INDEX_VIEWS, s.indexView, d.indexView),
    indexGroup: oneOf(INDEX_GROUPS, s.indexGroup, d.indexGroup),
    recitation:
      typeof s.recitation === 'string' && RECITATION_CODE.test(s.recitation) ? s.recitation : null,
    surahsPanel: typeof s.surahsPanel === 'boolean' ? s.surahsPanel : d.surahsPanel,
    showTranslation: typeof s.showTranslation === 'boolean' ? s.showTranslation : d.showTranslation,
    focusBlur: typeof s.focusBlur === 'boolean' ? s.focusBlur : d.focusBlur,
    mushafSpread: typeof s.mushafSpread === 'boolean' ? s.mushafSpread : d.mushafSpread,
    mushafSlides: s.mushafSlides === true,
    hints: Array.isArray(s.hints)
      ? HINTS.filter((hint) => (s.hints as unknown[]).includes(hint))
      : [],
  };
}

/** Brings preferences saved by an older version up to date, then validates them. */
export function migratePreferences(stored: unknown, version: number): Preferences {
  const s = (typeof stored === 'object' && stored !== null ? { ...stored } : {}) as Record<
    string,
    unknown
  >;
  if (version < 2 && s.quranFont === 'amiri') delete s.quranFont;
  if (version < 3 && s.ayahDisplay === 'lines') delete s.ayahDisplay;
  if (version < 5 && s.quranFont === 'scheherazade') delete s.quranFont;
  return sanitizePreferences(s);
}

/**
 * Runs in <head> before the first paint: applies the saved Quran face, size, display mode, Surah
 * index layout, workspace columns, the Mushaf's two-page spread and its page by page view to
 * <html>, so a reader who changed them never sees the defaults flash first (the Surahs column is
 * marked when collapsed, the spread and the pages when chosen). It reads the same storage as the store (Zustand's persist format:
 * { state, version }). Keep it in step with `applyPreferencesToDocument` below.
 */
export const preferencesInitScript = `(function(){try{var r=localStorage.getItem(${JSON.stringify(PREFERENCES_STORAGE_KEY)});if(!r)return;var p=JSON.parse(r)||{},s=p.state||{},h=document.documentElement;if((s.quranFont==="amiri"&&p.version>=2)||(s.quranFont==="scheherazade"&&p.version>=5))h.dataset.quranFont=s.quranFont;var z=s.quranSize;if(typeof z==="number"&&z%1===0&&z>=${QURAN_SIZE.min}&&z<=${QURAN_SIZE.max})h.style.setProperty("--quran-user-size",z+"px");if((s.ayahDisplay==="lines"&&p.version>=3)||s.ayahDisplay==="focus")h.dataset.ayahDisplay=s.ayahDisplay;if(s.indexView==="grid")h.dataset.indexView="grid";if(s.indexGroup==="juz"||s.indexGroup==="hizb")h.dataset.indexGroup=s.indexGroup;if(s.surahsPanel===false)h.dataset.surahsPanel="closed";if(s.mushafSpread===true)h.dataset.mushafSpread="";if(s.mushafSlides===true)h.dataset.mushafSlides=""}catch(e){}})()`;

/**
 * Applies the Quran face, size, display mode, index layout, the collapsed Surahs column, the
 * two-page spread and the page by page view to <html> (after hydration and on change).
 */
export function applyPreferencesToDocument(
  p: Pick<
    Preferences,
    | 'quranFont'
    | 'quranSize'
    | 'ayahDisplay'
    | 'indexView'
    | 'indexGroup'
    | 'surahsPanel'
    | 'mushafSpread'
    | 'mushafSlides'
  >,
): void {
  const html = document.documentElement;
  if (p.quranFont === DEFAULT_PREFERENCES.quranFont) delete html.dataset.quranFont;
  else html.dataset.quranFont = p.quranFont;
  if (p.quranSize === null) html.style.removeProperty('--quran-user-size');
  else html.style.setProperty('--quran-user-size', `${p.quranSize}px`);
  if (p.ayahDisplay === 'flow') delete html.dataset.ayahDisplay;
  else html.dataset.ayahDisplay = p.ayahDisplay;
  if (p.indexView === 'list') delete html.dataset.indexView;
  else html.dataset.indexView = p.indexView;
  if (p.indexGroup === 'surah') delete html.dataset.indexGroup;
  else html.dataset.indexGroup = p.indexGroup;
  if (p.surahsPanel) delete html.dataset.surahsPanel;
  else html.dataset.surahsPanel = 'closed';
  if (p.mushafSpread) html.dataset.mushafSpread = '';
  else delete html.dataset.mushafSpread;
  if (p.mushafSlides) html.dataset.mushafSlides = '';
  else delete html.dataset.mushafSlides;
}
