import surahFile from '@content/surahs.json';
import type { Place } from '@/lib/divisions';
import { comparePlaces, nextPlace } from '@/lib/mushaf';
import { libraryStore } from '@/stores/library';
import { LibraryDb } from './db';
import {
  type Backup,
  type BackupProblem,
  BOOKMARKS_MAX,
  type Bookmark,
  type BookmarkTarget,
  bookmarkKey,
  bookmarkOf,
  checkHighlight,
  checkHistoryEntry,
  checkPlaylistItem,
  checkTarget,
  cleanName,
  HISTORY_MAX,
  type Highlight,
  type HighlightColor,
  type HistoryEntry,
  highlightKey,
  makeBackup,
  PLAYLIST_ITEMS_MAX,
  PLAYLISTS_MAX,
  type Playlist,
  type PlaylistItem,
  parseBackup,
} from './model';

/**
 * My Library's actions (spec §4.6): every change is written to IndexedDB first, then mirrored in
 * the store, so what the interface shows is what is saved. Loaded on demand (stores/library.ts).
 * Other tabs of the site hear of each change (a BroadcastChannel) and read the database again.
 */

/** Saving would pass a limit (BOOKMARKS_MAX, PLAYLISTS_MAX, PLAYLIST_ITEMS_MAX). */
export class LibraryFullError extends Error {
  constructor() {
    super('library: full');
    this.name = 'LibraryFullError';
  }
}

const ayahCounts = (surahFile as { surahs: { ayahCount: number }[] }).surahs.map(
  (s) => s.ayahCount,
);

let db: LibraryDb | null = null;
const set = libraryStore.setState;

function database(): LibraryDb {
  if (!db) throw new Error('library: not open');
  return db;
}

const byUpdated = (a: Playlist, b: Playlist) => b.updated - a.updated;

/** Reads the database into the store. Entries that don't pass the checks are skipped. */
async function read(store: LibraryDb) {
  const [bookmarks, highlights, playlists, history] = await Promise.all([
    store.bookmarks.toArray(),
    store.highlights.toArray(),
    store.playlists.toArray(),
    store.history.orderBy('played').reverse().limit(HISTORY_MAX).toArray(),
  ]);
  const kept: Record<string, Bookmark> = {};
  for (const bookmark of bookmarks) {
    const target = checkTarget(bookmark, ayahCounts);
    if (target && bookmarkKey(target) === bookmark.key) kept[bookmark.key] = bookmark;
  }
  set({
    status: 'ready',
    bookmarks: kept,
    highlights: Object.fromEntries(
      highlights
        .map((entry) => checkHighlight(entry, ayahCounts))
        .filter((entry): entry is Highlight => entry !== null)
        .map((entry) => [entry.key, entry]),
    ),
    playlists: playlists
      .map((p) => ({
        ...p,
        items: p.items.filter((item) => checkPlaylistItem(item, ayahCounts) !== null),
      }))
      .sort(byUpdated),
    history: history
      .map((entry) => checkHistoryEntry(entry, ayahCounts))
      .filter((entry): entry is HistoryEntry => entry !== null),
  });
}

let channel: BroadcastChannel | null = null;

/** Tells the site's other tabs that the library changed. */
function changed() {
  channel?.postMessage('changed');
}

/** Opens the database and reads it into the store; on failure the library is "unavailable". */
export async function open() {
  if (libraryStore.getState().status === 'ready') return;
  set({ status: 'loading' });
  try {
    db = new LibraryDb();
    await read(db);
  } catch {
    db = null;
    set({ status: 'unavailable' });
    return;
  }
  if (typeof BroadcastChannel !== 'undefined' && !channel) {
    channel = new BroadcastChannel('suhuf-library');
    channel.onmessage = () => {
      if (db) void read(db).catch(() => {});
    };
  }
}

/* Highlights ------------------------------------------------------------------------------ */

/**
 * Highlights the Ayahs from one place to another in a colour, in place of any they had; null takes
 * their highlight away.
 */
export async function setHighlight(from: Place, to: Place, color: HighlightColor | null) {
  const created = Date.now();
  const entries: Highlight[] = [];
  for (let at: Place | null = from; at && comparePlaces(at, to) <= 0; at = nextPlace(at)) {
    const [surah, ayah] = at;
    entries.push({
      key: highlightKey(surah, ayah),
      surah,
      ayah,
      color: color ?? 'gold',
      created,
    });
  }
  const highlights = { ...libraryStore.getState().highlights };
  if (color) {
    await database().highlights.bulkPut(entries);
    for (const entry of entries) highlights[entry.key] = entry;
  } else {
    await database().highlights.bulkDelete(entries.map((entry) => entry.key));
    for (const entry of entries) delete highlights[entry.key];
  }
  set({ highlights });
  changed();
}

/* Bookmarks ------------------------------------------------------------------------------- */

/** Saves the target, or removes it if it was saved. Returns whether it is saved now. */
export async function toggleBookmark(target: BookmarkTarget): Promise<boolean> {
  const key = bookmarkKey(target);
  const saved = libraryStore.getState().bookmarks[key];
  if (saved) {
    await database().bookmarks.delete(key);
    const { [key]: _, ...rest } = libraryStore.getState().bookmarks;
    set({ bookmarks: rest });
    changed();
    return false;
  }
  if (Object.keys(libraryStore.getState().bookmarks).length >= BOOKMARKS_MAX) {
    throw new LibraryFullError();
  }
  const bookmark = bookmarkOf(target, Date.now());
  await database().bookmarks.put(bookmark);
  set({ bookmarks: { ...libraryStore.getState().bookmarks, [key]: bookmark } });
  changed();
  return true;
}

export async function removeBookmark(key: string) {
  await database().bookmarks.delete(key);
  const { [key]: _, ...rest } = libraryStore.getState().bookmarks;
  set({ bookmarks: rest });
  changed();
}

/* Playlists ------------------------------------------------------------------------------- */

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

async function savePlaylist(playlist: Playlist) {
  await database().playlists.put(playlist);
  const others = libraryStore.getState().playlists.filter((p) => p.id !== playlist.id);
  set({ playlists: [playlist, ...others].sort(byUpdated) });
  changed();
  return playlist;
}

const findPlaylist = (id: string) => {
  const found = libraryStore.getState().playlists.find((p) => p.id === id);
  if (!found) throw new Error(`library: no playlist ${id}`);
  return found;
};

const checkedItems = (items: readonly PlaylistItem[]) =>
  items
    .map((item) => checkPlaylistItem(item, ayahCounts))
    .filter((item): item is PlaylistItem => item !== null);

/** A new playlist; the name is tidied, and an empty name is refused (returns null). */
export async function createPlaylist(name: string, items: readonly PlaylistItem[] = []) {
  const clean = cleanName(name);
  if (!clean) return null;
  if (libraryStore.getState().playlists.length >= PLAYLISTS_MAX) throw new LibraryFullError();
  const now = Date.now();
  return savePlaylist({
    id: newId(),
    name: clean,
    items: checkedItems(items).slice(0, PLAYLIST_ITEMS_MAX),
    created: now,
    updated: now,
  });
}

export async function renamePlaylist(id: string, name: string) {
  const clean = cleanName(name);
  if (!clean) return null;
  return savePlaylist({ ...findPlaylist(id), name: clean, updated: Date.now() });
}

export async function deletePlaylist(id: string) {
  await database().playlists.delete(id);
  set({ playlists: libraryStore.getState().playlists.filter((p) => p.id !== id) });
  changed();
}

/** Appends items. A playlist that would pass PLAYLIST_ITEMS_MAX gets none of them (LibraryFullError). */
export async function addToPlaylist(id: string, items: readonly PlaylistItem[]) {
  const playlist = findPlaylist(id);
  const added = checkedItems(items);
  if (playlist.items.length + added.length > PLAYLIST_ITEMS_MAX) throw new LibraryFullError();
  if (added.length === 0) return 0;
  await savePlaylist({ ...playlist, items: [...playlist.items, ...added], updated: Date.now() });
  return added.length;
}

export async function moveItem(id: string, index: number, step: -1 | 1) {
  const playlist = findPlaylist(id);
  const target = index + step;
  if (target < 0 || target >= playlist.items.length) return;
  const items = [...playlist.items];
  [items[index], items[target]] = [items[target] as PlaylistItem, items[index] as PlaylistItem];
  await savePlaylist({ ...playlist, items, updated: Date.now() });
}

export async function removeItem(id: string, index: number) {
  const playlist = findPlaylist(id);
  await savePlaylist({
    ...playlist,
    items: playlist.items.filter((_, i) => i !== index),
    updated: Date.now(),
  });
}

/* History --------------------------------------------------------------------------------- */

/**
 * Notes where a Surah of a recording stopped (one entry per Surah and recording): seconds into its
 * file, and for per-Ayah files the Ayah too. The engine calls it as it saves its session.
 */
export async function recordListening(
  recitation: string,
  surah: number,
  position: number,
  details: { ayah?: number | null; finished?: boolean } = {},
) {
  const entry = checkHistoryEntry(
    {
      key: `${recitation}:${surah}`,
      recitation,
      surah,
      position: Math.max(0, Math.round(position * 10) / 10),
      played: Date.now(),
      ...(details.ayah != null && { ayah: details.ayah }),
      ...(details.finished && { finished: true }),
    },
    ayahCounts,
  );
  if (!entry) return;
  await database().history.put(entry);
  const history = [entry, ...libraryStore.getState().history.filter((h) => h.key !== entry.key)];
  const dropped = history.slice(HISTORY_MAX);
  if (dropped.length) await database().history.bulkDelete(dropped.map((h) => h.key));
  set({ history: history.slice(0, HISTORY_MAX) });
  changed();
}

export async function removeHistoryEntry(key: string) {
  await database().history.delete(key);
  set({ history: libraryStore.getState().history.filter((h) => h.key !== key) });
  changed();
}

export async function clearHistory() {
  await database().history.clear();
  set({ history: [] });
  changed();
}

/* Backup ---------------------------------------------------------------------------------- */

export function exportBackup(): Backup {
  const { bookmarks, highlights, playlists } = libraryStore.getState();
  return makeBackup(
    {
      bookmarks: Object.values(bookmarks).sort((a, b) => a.created - b.created),
      highlights: Object.values(highlights).sort((a, b) =>
        comparePlaces([a.surah, a.ayah], [b.surah, b.ayah]),
      ),
      playlists,
    },
    new Date(),
  );
}

export type ImportResult =
  | { ok: true; bookmarks: number; highlights: number; playlists: number }
  | { ok: false; problem: BackupProblem };

/**
 * Adds a backup's bookmarks, highlights and playlists to the library. Nothing is removed: bookmarks
 * and highlights already here stay as they are, and a playlist already here is replaced only by a newer copy of itself.
 * A file with anything invalid in it is refused whole (model.ts, parseBackup).
 */
export async function importBackup(text: string): Promise<ImportResult> {
  const parsed = parseBackup(text, ayahCounts);
  if (!parsed.ok) return parsed;
  const state = libraryStore.getState();
  const newBookmarks = parsed.bookmarks.filter((b) => !state.bookmarks[b.key]);
  const newHighlights = parsed.highlights.filter((h) => !state.highlights[h.key]);
  const current = new Map(state.playlists.map((p) => [p.id, p]));
  const newPlaylists = parsed.playlists.filter(
    (p) => !current.has(p.id) || (current.get(p.id)?.updated ?? 0) < p.updated,
  );
  const addedPlaylists = newPlaylists.filter((p) => !current.has(p.id)).length;
  if (
    Object.keys(state.bookmarks).length + newBookmarks.length > BOOKMARKS_MAX ||
    state.playlists.length + addedPlaylists > PLAYLISTS_MAX
  ) {
    return { ok: false, problem: 'library-full' };
  }
  const store = database();
  await store.transaction('rw', store.bookmarks, store.highlights, store.playlists, async () => {
    await store.bookmarks.bulkPut(newBookmarks);
    await store.highlights.bulkPut(newHighlights);
    await store.playlists.bulkPut(newPlaylists);
  });
  const bookmarks = { ...state.bookmarks };
  for (const b of newBookmarks) bookmarks[b.key] = b;
  const highlights = { ...state.highlights };
  for (const h of newHighlights) highlights[h.key] = h;
  for (const p of newPlaylists) current.set(p.id, p);
  set({ bookmarks, highlights, playlists: [...current.values()].sort(byUpdated) });
  changed();
  return {
    ok: true,
    bookmarks: newBookmarks.length,
    highlights: newHighlights.length,
    playlists: newPlaylists.length,
  };
}
