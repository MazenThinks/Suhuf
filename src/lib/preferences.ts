/**
 * The reader's preferences, kept on this device only (localStorage). Pure data and validation:
 * the store is in stores/preferences.ts, the first-paint script in components/preferences-script.
 */

/** The three ways the reader shows a Surah (design system §5, "Ayah display modes"). */
export const AYAH_DISPLAY_MODES = ['lines', 'flow', 'focus'] as const;
export type AyahDisplayMode = (typeof AYAH_DISPLAY_MODES)[number];

/** Scheherazade New is the default (owner, 2026-12-13); Amiri Quran is the alternative. */
export const QURAN_FONTS = ['scheherazade', 'madina', 'amiri'] as const;
export type QuranFont = (typeof QURAN_FONTS)[number];

export const INDEX_VIEWS = ['list', 'grid'] as const;
export type IndexView = (typeof INDEX_VIEWS)[number];

export const INDEX_GROUPS = ['surah', 'juz', 'hizb'] as const;
export type IndexGroup = (typeof INDEX_GROUPS)[number];

/**
 * "Play to the end of…" (spec §4.4): where playing from the reader's place stops. The page, Juz',
 * Hizb and half Hizb are Tanzil's; "quran" plays on, Surah after Surah.
 */
export const PLAY_SCOPES = ['page', 'juz', 'hizb', 'half', 'surah', 'quran'] as const;

/** The short guides shown to a first-time reader until dismissed (components/ui/hint.tsx). */
export const HINTS = ['mushaf', 'range'] as const;
export type HintId = (typeof HINTS)[number];
export type PlayScope = (typeof PLAY_SCOPES)[number];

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
  /**
   * The Quran workspace's side columns on wide screens: shown (true) or collapsed. The Reciters
   * column starts collapsed, so the Mushaf opens clean (owner, 2026-12-18).
   */
  surahsPanel: boolean;
  recitersPanel: boolean;
  /** Where playing from the reader's place stops ("Play to the end of…"). */
  playScope: PlayScope;
  /** The translation under the Ayahs (per line, one Ayah); hidden keeps the chosen one. */
  showTranslation: boolean;
  /** Guides the reader has dismissed. */
  hints: HintId[];
};

export const DEFAULT_TRANSLATION = 'en.sahih';

export const DEFAULT_PREFERENCES: Preferences = {
  // The Mushaf, page after page (owner, 2026-12-15).
  ayahDisplay: 'flow',
  translation: DEFAULT_TRANSLATION,
  quranFont: 'scheherazade',
  quranSize: null,
  indexView: 'list',
  indexGroup: 'surah',
  recitation: null,
  surahsPanel: true,
  recitersPanel: false,
  // On from Ayah to Surah to the end, as playback went before the choice existed.
  playScope: 'quran',
  showTranslation: true,
  hints: [],
};

export const PREFERENCES_STORAGE_KEY = 'suhuf.preferences';
/**
 * 2: Scheherazade New became the default face. Version 1 saved `quranFont: 'amiri'` for everyone
 * who changed any setting, chosen or not, so that value is not carried over (migratePreferences).
 * 3: the Mushaf flow became the default mode. Version 2 saved `ayahDisplay: 'lines'` (the old
 * default) for everyone who changed any setting, so that value is not carried over either.
 * 4: the Reciters column starts collapsed. Version 3 saved `recitersPanel: true` (the old default)
 * for everyone who changed any setting, so only a collapse (false) is carried over.
 */
export const PREFERENCES_VERSION = 4;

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
    recitersPanel: typeof s.recitersPanel === 'boolean' ? s.recitersPanel : d.recitersPanel,
    playScope: oneOf(PLAY_SCOPES, s.playScope, d.playScope),
    showTranslation: typeof s.showTranslation === 'boolean' ? s.showTranslation : d.showTranslation,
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
  if (version < 4 && s.recitersPanel === true) delete s.recitersPanel;
  return sanitizePreferences(s);
}

/**
 * Runs in <head> before the first paint: applies the saved Quran face, size, display mode, Surah
 * index layout and workspace columns to <html>, so a reader who changed them never sees the
 * defaults flash first (the Surahs column is marked when collapsed, the Reciters column when shown,
 * each against its default). It reads the same storage as the store (Zustand's persist format:
 * { state, version }). Keep it in step with `applyPreferencesToDocument` below.
 */
export const preferencesInitScript = `(function(){try{var r=localStorage.getItem(${JSON.stringify(PREFERENCES_STORAGE_KEY)});if(!r)return;var p=JSON.parse(r)||{},s=p.state||{},h=document.documentElement;if(p.version>=${PREFERENCES_VERSION}&&(s.quranFont==="amiri"||s.quranFont==="madina"))h.dataset.quranFont=s.quranFont;var z=s.quranSize;if(typeof z==="number"&&z%1===0&&z>=${QURAN_SIZE.min}&&z<=${QURAN_SIZE.max})h.style.setProperty("--quran-user-size",z+"px");if((s.ayahDisplay==="lines"&&p.version>=3)||s.ayahDisplay==="focus")h.dataset.ayahDisplay=s.ayahDisplay;if(s.indexView==="grid")h.dataset.indexView="grid";if(s.indexGroup==="juz"||s.indexGroup==="hizb")h.dataset.indexGroup=s.indexGroup;if(s.surahsPanel===false)h.dataset.surahsPanel="closed";if(s.recitersPanel===true&&p.version>=4)h.dataset.recitersPanel="open"}catch(e){}})()`;

/**
 * Applies the Quran face, size, display mode, index layout and collapsed workspace columns to
 * <html> (after hydration and on change).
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
    | 'recitersPanel'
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
  if (p.recitersPanel) html.dataset.recitersPanel = 'open';
  else delete html.dataset.recitersPanel;
}
