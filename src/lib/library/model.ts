/**
 * My Library (spec §4.6): bookmarks, highlights, playlists and listening history, kept on this device in
 * IndexedDB (lib/library/db.ts). This module is the data model and its checks, with no storage and
 * no catalog, so tests and the backup import can use it directly.
 */

export const BOOKMARK_KINDS = ['ayah', 'surah', 'reciter', 'recitation'] as const;
export type BookmarkKind = (typeof BOOKMARK_KINDS)[number];

/**
 * One bookmark. `key` is what it points at, so the same thing can't be saved twice:
 * - `ayah:2:255`: an Ayah;
 * - `surah:18`: a Surah;
 * - `reciter:mishary-alafasy`: a reciter (mp3quran's reciter code);
 * - `recitation:mishary-alafasy/r1:18`: a Surah in one recording.
 */
export type Bookmark =
  | { key: string; kind: 'ayah'; surah: number; ayah: number; created: number }
  | { key: string; kind: 'surah'; surah: number; created: number }
  | { key: string; kind: 'reciter'; reciter: string; created: number }
  | { key: string; kind: 'recitation'; recitation: string; surah: number; created: number };

export type BookmarkTarget =
  | { kind: 'ayah'; surah: number; ayah: number }
  | { kind: 'surah'; surah: number }
  | { kind: 'reciter'; reciter: string }
  | { kind: 'recitation'; recitation: string; surah: number };

export function bookmarkKey(target: BookmarkTarget): string {
  switch (target.kind) {
    case 'ayah':
      return `ayah:${target.surah}:${target.ayah}`;
    case 'surah':
      return `surah:${target.surah}`;
    case 'reciter':
      return `reciter:${target.reciter}`;
    case 'recitation':
      return `recitation:${target.recitation}:${target.surah}`;
  }
}

export const bookmarkOf = (target: BookmarkTarget, created: number): Bookmark =>
  ({ ...target, key: bookmarkKey(target), created }) as Bookmark;

/**
 * The colours an Ayah can be highlighted in (the owner's twenty-first pass; the theme's --mark-*
 * tokens, globals.css). Stored by name, so a theme can change what they look like.
 */
export const HIGHLIGHT_COLORS = ['gold', 'green', 'blue', 'rose'] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

/** One highlighted Ayah: always a whole Ayah, by its place, so it never depends on the text. */
export type Highlight = {
  /** `2:255`. */
  key: string;
  surah: number;
  ayah: number;
  color: HighlightColor;
  created: number;
};

export const highlightKey = (surah: number, ayah: number) => `${surah}:${ayah}`;

/** A Surah, or Ayahs of it, in one recording: what a playlist holds (like a queue item). */
export type PlaylistItem = { recitation: string; surah: number; from?: number; to?: number };

export type Playlist = {
  id: string;
  name: string;
  items: PlaylistItem[];
  created: number;
  updated: number;
};

/** One listening, for the history: the Surah and recording, and where it stopped. */
export type HistoryEntry = {
  /** `{recitation}:{surah}`: one entry per Surah and recording, updated as it plays. */
  key: string;
  recitation: string;
  surah: number;
  /** Seconds into the file when last saved. */
  position: number;
  /** Per-Ayah files (EveryAyah): the Ayah whose file was playing; the position is within it. */
  ayah?: number;
  /** It played to its end: "Continue" starts it again. */
  finished?: boolean;
  played: number;
};

/** Checks a history entry read back from storage (null if it isn't one). */
export function checkHistoryEntry(
  value: unknown,
  ayahCounts: readonly number[],
): HistoryEntry | null {
  const item = checkPlaylistItem(value, ayahCounts);
  if (!item || item.from !== undefined) return null;
  const v = value as Record<string, unknown>;
  if (!isTime(v.position) || !isTime(v.played) || v.key !== `${item.recitation}:${item.surah}`)
    return null;
  const count = ayahCounts[item.surah - 1] ?? 0;
  const entry: HistoryEntry = {
    key: v.key,
    recitation: item.recitation,
    surah: item.surah,
    position: v.position,
    played: v.played,
  };
  if (v.ayah !== undefined) {
    if (!isInt(v.ayah, 0, count)) return null;
    entry.ayah = v.ayah;
  }
  if (v.finished === true) entry.finished = true;
  return entry;
}

export const PLAYLIST_NAME_MAX = 80;
export const PLAYLIST_ITEMS_MAX = 500;
export const PLAYLISTS_MAX = 200;
export const BOOKMARKS_MAX = 5000;
export const HISTORY_MAX = 50;

/* ------------------------------------------------------------------------------------------ */
/* Checks (the backup import and anything read back from storage pass through them)             */
/* ------------------------------------------------------------------------------------------ */

const AYAH_COUNTS_LENGTH = 114;
const RECITATION = /^[a-z0-9-]+\/r\d+$/;
const RECITER = /^[a-z0-9-]+$/;

const isInt = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/**
 * Checks a value as a bookmark target against the Quran's real Ayah counts. Returns the target, or
 * null: nothing invented is ever kept (an Ayah 300 of Al-Fatiha, a code with spaces).
 */
export function checkTarget(value: unknown, ayahCounts: readonly number[]): BookmarkTarget | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const surahOk = isInt(v.surah, 1, AYAH_COUNTS_LENGTH);
  switch (v.kind) {
    case 'ayah':
      return surahOk && isInt(v.ayah, 1, ayahCounts[(v.surah as number) - 1] ?? 0)
        ? { kind: 'ayah', surah: v.surah as number, ayah: v.ayah as number }
        : null;
    case 'surah':
      return surahOk ? { kind: 'surah', surah: v.surah as number } : null;
    case 'reciter':
      return typeof v.reciter === 'string' && RECITER.test(v.reciter)
        ? { kind: 'reciter', reciter: v.reciter }
        : null;
    case 'recitation':
      return surahOk && typeof v.recitation === 'string' && RECITATION.test(v.recitation)
        ? { kind: 'recitation', recitation: v.recitation, surah: v.surah as number }
        : null;
    default:
      return null;
  }
}

/** Checks a value as a highlight against the Quran's real Ayah counts and the colours there are. */
export function checkHighlight(value: unknown, ayahCounts: readonly number[]): Highlight | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (
    !isInt(v.surah, 1, AYAH_COUNTS_LENGTH) ||
    !isInt(v.ayah, 1, ayahCounts[v.surah - 1] ?? 0) ||
    !HIGHLIGHT_COLORS.includes(v.color as HighlightColor) ||
    !isTime(v.created)
  )
    return null;
  return {
    key: highlightKey(v.surah, v.ayah),
    surah: v.surah,
    ayah: v.ayah,
    color: v.color as HighlightColor,
    created: v.created,
  };
}

export function checkPlaylistItem(
  value: unknown,
  ayahCounts: readonly number[],
): PlaylistItem | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.recitation !== 'string' || !RECITATION.test(v.recitation)) return null;
  if (!isInt(v.surah, 1, AYAH_COUNTS_LENGTH)) return null;
  const count = ayahCounts[(v.surah as number) - 1] ?? 0;
  const item: PlaylistItem = { recitation: v.recitation, surah: v.surah as number };
  if (v.from === undefined && v.to === undefined) return item;
  const from = v.from ?? 1;
  const to = v.to ?? count;
  if (!isInt(from, 1, count) || !isInt(to, from as number, count)) return null;
  // Stored only when less than the whole Surah, like a queue item (lib/audio/session.ts).
  if (from === 1 && to === count) return item;
  return { ...item, from: from as number, to: to as number };
}

export const cleanName = (name: string) =>
  name.replace(/\s+/g, ' ').trim().slice(0, PLAYLIST_NAME_MAX);

/* ------------------------------------------------------------------------------------------ */
/* Backup (spec §4.6: export and import as JSON)                                                */
/* ------------------------------------------------------------------------------------------ */

export const BACKUP_FORMAT = 'suhuf-library';
/** 2: highlights (the owner's twenty-first pass). Version 1 files, without them, still load. */
export const BACKUP_VERSION = 2;

export type Backup = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exported: string;
  bookmarks: Bookmark[];
  highlights: Highlight[];
  playlists: Playlist[];
};

export function makeBackup(
  { bookmarks, highlights, playlists }: Pick<Backup, 'bookmarks' | 'highlights' | 'playlists'>,
  now: Date,
): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported: now.toISOString(),
    bookmarks,
    highlights,
    playlists,
  };
}

/** Why a file can't be imported; the interface turns each into a plain sentence. */
export type BackupProblem =
  | 'not-json'
  | 'not-a-backup'
  | 'newer-version'
  | 'too-large'
  | 'invalid-entries'
  /** Valid, but with what is already saved it would pass the library's limits. */
  | 'library-full';

export type BackupResult =
  | { ok: true; bookmarks: Bookmark[]; highlights: Highlight[]; playlists: Playlist[] }
  | { ok: false; problem: BackupProblem };

/** Backups larger than this are refused before parsing (a full library is far smaller). */
export const BACKUP_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Reads a backup file's text. All or nothing: a file with any entry that isn't valid is refused
 * whole, so an import never half-applies or keeps invented data.
 */
export function parseBackup(text: string, ayahCounts: readonly number[]): BackupResult {
  if (text.length > BACKUP_MAX_BYTES) return { ok: false, problem: 'too-large' };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, problem: 'not-json' };
  }
  if (!data || typeof data !== 'object' || (data as { format?: unknown }).format !== BACKUP_FORMAT)
    return { ok: false, problem: 'not-a-backup' };
  const backup = data as Record<string, unknown>;
  if (!Number.isInteger(backup.version)) return { ok: false, problem: 'not-a-backup' };
  if ((backup.version as number) > BACKUP_VERSION) return { ok: false, problem: 'newer-version' };
  // Version 1 had no highlights.
  const highlightList = backup.version === 1 ? [] : backup.highlights;
  if (
    !Array.isArray(backup.bookmarks) ||
    !Array.isArray(highlightList) ||
    !Array.isArray(backup.playlists)
  )
    return { ok: false, problem: 'not-a-backup' };
  if (backup.bookmarks.length > BOOKMARKS_MAX || backup.playlists.length > PLAYLISTS_MAX)
    return { ok: false, problem: 'too-large' };

  const bookmarks: Bookmark[] = [];
  const keys = new Set<string>();
  for (const entry of backup.bookmarks as unknown[]) {
    const target = checkTarget(entry, ayahCounts);
    const created = (entry as { created?: unknown } | null)?.created;
    if (!target || !isTime(created)) return { ok: false, problem: 'invalid-entries' };
    const bookmark = bookmarkOf(target, created);
    if (keys.has(bookmark.key)) continue;
    keys.add(bookmark.key);
    bookmarks.push(bookmark);
  }

  // One per Ayah: the last of two for the same Ayah is the one kept, as in the reader.
  const highlights = new Map<string, Highlight>();
  for (const entry of highlightList as unknown[]) {
    const highlight = checkHighlight(entry, ayahCounts);
    if (!highlight) return { ok: false, problem: 'invalid-entries' };
    highlights.set(highlight.key, highlight);
  }

  const playlists: Playlist[] = [];
  const ids = new Set<string>();
  for (const entry of backup.playlists as unknown[]) {
    if (!entry || typeof entry !== 'object') return { ok: false, problem: 'invalid-entries' };
    const p = entry as Record<string, unknown>;
    const name = typeof p.name === 'string' ? cleanName(p.name) : '';
    if (
      typeof p.id !== 'string' ||
      !/^[\w-]{1,64}$/.test(p.id) ||
      ids.has(p.id) ||
      name === '' ||
      !isTime(p.created) ||
      !isTime(p.updated) ||
      !Array.isArray(p.items) ||
      p.items.length > PLAYLIST_ITEMS_MAX
    ) {
      return { ok: false, problem: 'invalid-entries' };
    }
    const items: PlaylistItem[] = [];
    for (const raw of p.items as unknown[]) {
      const item = checkPlaylistItem(raw, ayahCounts);
      if (!item) return { ok: false, problem: 'invalid-entries' };
      items.push(item);
    }
    ids.add(p.id);
    playlists.push({ id: p.id, name, items, created: p.created, updated: p.updated });
  }
  return { ok: true, bookmarks, highlights: [...highlights.values()], playlists };
}
