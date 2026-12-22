import { describe, expect, it } from 'vitest';
import surahFile from '../content/surahs.json';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  bookmarkKey,
  bookmarkOf,
  checkHighlight,
  checkPlaylistItem,
  checkTarget,
  cleanName,
  HIGHLIGHT_COLORS,
  type Highlight,
  makeBackup,
  type Playlist,
  parseBackup,
} from '../src/lib/library/model';

const counts = surahFile.surahs.map((s) => s.ayahCount);

const playlist = (overrides: Partial<Playlist> = {}): Playlist => ({
  id: 'p1',
  name: 'Evening',
  items: [
    { recitation: 'mishary-alafasy/r1', surah: 67 },
    { recitation: 'mahmoud-husary/r1', surah: 2, from: 255, to: 257 },
  ],
  created: 1,
  updated: 2,
  ...overrides,
});

const highlight = (): Highlight => ({
  key: '2:255',
  surah: 2,
  ayah: 255,
  color: 'green',
  created: 12,
});

describe('bookmarks', () => {
  it('keys each target once', () => {
    expect(bookmarkKey({ kind: 'ayah', surah: 2, ayah: 255 })).toBe('ayah:2:255');
    expect(bookmarkKey({ kind: 'surah', surah: 18 })).toBe('surah:18');
    expect(bookmarkKey({ kind: 'reciter', reciter: 'mishary-alafasy' })).toBe(
      'reciter:mishary-alafasy',
    );
    expect(bookmarkKey({ kind: 'recitation', recitation: 'mishary-alafasy/r1', surah: 18 })).toBe(
      'recitation:mishary-alafasy/r1:18',
    );
  });

  it('accepts only real Ayahs, Surahs and codes', () => {
    expect(checkTarget({ kind: 'ayah', surah: 2, ayah: 286 }, counts)).toEqual({
      kind: 'ayah',
      surah: 2,
      ayah: 286,
    });
    for (const bad of [
      { kind: 'ayah', surah: 1, ayah: 8 },
      { kind: 'ayah', surah: 115, ayah: 1 },
      { kind: 'ayah', surah: 2, ayah: 0 },
      { kind: 'ayah', surah: 2, ayah: 1.5 },
      { kind: 'surah', surah: '2' },
      { kind: 'reciter', reciter: 'Mishary Alafasy' },
      { kind: 'recitation', recitation: 'mishary-alafasy', surah: 1 },
      { kind: 'note', surah: 1 },
      null,
      'ayah:2:255',
    ]) {
      expect(checkTarget(bad, counts), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe('playlist items', () => {
  it('keeps a range only when it is less than the whole Surah', () => {
    const item = { recitation: 'mishary-alafasy/r1', surah: 1 };
    expect(checkPlaylistItem({ ...item, from: 1, to: 7 }, counts)).toEqual(item);
    expect(checkPlaylistItem({ ...item, from: 2, to: 7 }, counts)).toEqual({
      ...item,
      from: 2,
      to: 7,
    });
    expect(checkPlaylistItem({ ...item, from: 5, to: 3 }, counts)).toBeNull();
    expect(checkPlaylistItem({ ...item, to: 8 }, counts)).toBeNull();
    expect(checkPlaylistItem({ ...item, recitation: 'x y/r1' }, counts)).toBeNull();
  });

  it('tidies names', () => {
    expect(cleanName('  Morning   Surahs \n')).toBe('Morning Surahs');
    expect(cleanName('x'.repeat(200))).toHaveLength(80);
  });
});

describe('highlights', () => {
  it('keeps an Ayah of the Quran in one of the four colours, and nothing else', () => {
    expect(checkHighlight(highlight(), counts)).toEqual(highlight());
    expect(HIGHLIGHT_COLORS).toHaveLength(4);
    for (const bad of [
      { ...highlight(), ayah: 287 },
      { ...highlight(), surah: 115 },
      { ...highlight(), color: 'red' },
      { ...highlight(), created: 'now' },
      null,
    ])
      expect(checkHighlight(bad, counts), JSON.stringify(bad)).toBeNull();
    // The key always follows the Ayah, whatever a file says.
    expect(checkHighlight({ ...highlight(), key: '1:1' }, counts)?.key).toBe('2:255');
  });
});

describe('backup', () => {
  const bookmarks = [
    bookmarkOf({ kind: 'ayah', surah: 2, ayah: 255 }, 10),
    bookmarkOf({ kind: 'reciter', reciter: 'mishary-alafasy' }, 11),
  ];

  const highlights = [highlight()];

  it('round-trips bookmarks, highlights and playlists', () => {
    const backup = makeBackup(
      { bookmarks, highlights, playlists: [playlist()] },
      new Date('2026-12-13T10:00:00Z'),
    );
    expect(backup).toMatchObject({ format: BACKUP_FORMAT, version: BACKUP_VERSION });
    expect(parseBackup(JSON.stringify(backup), counts)).toEqual({
      ok: true,
      bookmarks,
      highlights,
      playlists: [playlist()],
    });
  });

  it('still reads a version 1 file, from before highlights', () => {
    const { highlights: _, ...old } = makeBackup(
      { bookmarks, highlights: [], playlists: [playlist()] },
      new Date(),
    );
    expect(parseBackup(JSON.stringify({ ...old, version: 1 }), counts)).toEqual({
      ok: true,
      bookmarks,
      highlights: [],
      playlists: [playlist()],
    });
    // A version 2 file always says its highlights, even none.
    expect(parseBackup(JSON.stringify(old), counts)).toEqual({
      ok: false,
      problem: 'not-a-backup',
    });
  });

  it('says why a file is refused, and never half-imports', () => {
    const valid = makeBackup({ bookmarks, highlights, playlists: [playlist()] }, new Date());
    const refuse = (text: string) => parseBackup(text, counts);
    expect(refuse('{not json')).toEqual({ ok: false, problem: 'not-json' });
    expect(refuse('[]')).toEqual({ ok: false, problem: 'not-a-backup' });
    expect(refuse(JSON.stringify({ ...valid, format: 'other' }))).toEqual({
      ok: false,
      problem: 'not-a-backup',
    });
    expect(refuse(JSON.stringify({ ...valid, version: BACKUP_VERSION + 1 }))).toEqual({
      ok: false,
      problem: 'newer-version',
    });
    expect(refuse(JSON.stringify({ ...valid, bookmarks: 'none' }))).toEqual({
      ok: false,
      problem: 'not-a-backup',
    });
    // One bad entry refuses the whole file.
    const oneBad = {
      ...valid,
      bookmarks: [...valid.bookmarks, { kind: 'ayah', surah: 1, ayah: 99, created: 1 }],
    };
    expect(refuse(JSON.stringify(oneBad))).toEqual({ ok: false, problem: 'invalid-entries' });
    const badColor = { ...valid, highlights: [{ ...highlight(), color: 'mauve' }] };
    expect(refuse(JSON.stringify(badColor))).toEqual({ ok: false, problem: 'invalid-entries' });
    const badItem = {
      ...valid,
      playlists: [playlist({ items: [{ recitation: 'mishary-alafasy/r1', surah: 200 }] })],
    };
    expect(refuse(JSON.stringify(badItem))).toEqual({ ok: false, problem: 'invalid-entries' });
    const twoIds = { ...valid, playlists: [playlist(), playlist()] };
    expect(refuse(JSON.stringify(twoIds))).toEqual({ ok: false, problem: 'invalid-entries' });
    const noName = { ...valid, playlists: [playlist({ name: '   ' })] };
    expect(refuse(JSON.stringify(noName))).toEqual({ ok: false, problem: 'invalid-entries' });
    expect(refuse(' '.repeat(5 * 1024 * 1024 + 1))).toEqual({ ok: false, problem: 'too-large' });
  });

  it('drops a repeated bookmark instead of refusing the file', () => {
    const twice = makeBackup(
      { bookmarks: [...bookmarks, bookmarks[0]!], highlights: [], playlists: [] },
      new Date(),
    );
    const result = parseBackup(JSON.stringify(twice), counts);
    expect(result.ok && result.bookmarks).toEqual(bookmarks);
  });
});
