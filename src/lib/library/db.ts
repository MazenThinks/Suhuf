import Dexie, { type Table } from 'dexie';
import type { Bookmark, Highlight, HistoryEntry, Playlist } from './model';

/**
 * My Library's IndexedDB database (spec §4.6, architecture §7), through Dexie. Loaded on demand
 * with lib/library/actions.ts, never with a page. Bump the version and add a migration when a
 * table changes; never reuse a version number.
 */
export class LibraryDb extends Dexie {
  bookmarks!: Table<Bookmark, string>;
  highlights!: Table<Highlight, string>;
  playlists!: Table<Playlist, string>;
  history!: Table<HistoryEntry, string>;

  constructor() {
    super('suhuf-library');
    this.version(1).stores({
      bookmarks: 'key, kind, created',
      playlists: 'id, updated',
      history: 'key, played',
    });
    // The owner's twenty-first pass: highlighted Ayahs. A new table: nothing saved changes.
    this.version(2).stores({ highlights: 'key' });
  }
}
