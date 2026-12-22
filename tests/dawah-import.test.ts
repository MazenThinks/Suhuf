import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { looksBroken, mergeCatalog, parseFeed, worthWriting } from '../scripts/dawah-catalog.mjs';
import { isOlder, readExport, report, translated } from '../scripts/dawah-export.mjs';

/*
 * Channel exports, as youtube_channel_to_json.py writes them: the two fixtures are its own output,
 * run against a stand-in for YouTube with a made-up channel (nothing was asked of YouTube). In the
 * whole one: four videos, a Short, a live stream, an unlisted video known from a playlist only, a
 * private one and another channel's in a playlist. In the partial one the streams and a playlist
 * couldn't be read, nor two of the dates.
 */
const whole = readFileSync('tests/fixtures/channel-export.json', 'utf8');
const partial = readFileSync('tests/fixtures/channel-export-partial.json', 'utf8');
type Export = {
  channel: Record<string, unknown>;
  videos: Record<string, unknown>[];
  playlists: Record<string, unknown>[];
  problems: string[];
};
const changed = (change: (file: Export) => void, of = whole) => {
  const file = JSON.parse(of) as Export;
  change(file);
  return JSON.stringify(file);
};
const id = (n: number) => `test-e-${String(n).padStart(4, '0')}`;
const ids = (list: { id: string }[]) => list.map((item) => item.id);
const bring = (previous: Parameters<typeof mergeCatalog>[0], content: string, options = {}) => {
  const read = readExport(content, options);
  return mergeCatalog(previous, read, read.at);
};

describe('reading an export', () => {
  it('takes the titles, days, lengths, Shorts and playlists, and nothing else', () => {
    const read = readExport(whole);
    expect(read.complete).toBe(true);
    expect(read.source).toEqual({
      type: 'channel',
      id: `UC${'a'.repeat(22)}`,
      title: 'قناة الاختبار',
    });
    expect(read.videos[0]).toEqual({
      id: id(1),
      title: 'الدرس الثالث | شرح كتاب الاختبار',
      published: '2026-12-19',
      seconds: 601,
    });
    expect(read.videos.find((v) => v.id === id(5))).toMatchObject({ vertical: true });
    // The unlisted introduction, which the channel put in its own playlist.
    expect(ids(read.videos)).toContain(id(7));
    expect(read.playlists).toEqual([
      { id: 'PLtest-export-book', title: 'شرح كتاب الاختبار', videos: [7, 4, 2, 1].map(id) },
      { id: 'PLtest-export-mix1', title: 'مختارات', videos: [5, 3, 8].map(id) },
    ]);
    expect(read).toMatchObject({ undated: 0, unmeasured: 0, unusable: 0, unread: [] });
  });

  it('knows a partial one, and what it lacks', () => {
    const read = readExport(partial);
    expect(read.complete).toBe(false);
    expect(read.unread).toEqual(['PLtest-export-book']);
    expect(read.undated).toBe(2);
    expect(read.videos.find((v) => v.id === id(4))?.published).toBeNull();
    expect(read.holes[0]).toContain('streams');
    expect(readExport(partial, { accept: true }).complete).toBe(true);
    // Dates that are still to come leave nothing out.
    const undated = changed((file) => {
      file.problems = ['Stopped before all the dates were read. Run the same command again.'];
    });
    expect(readExport(undated).complete).toBe(true);
  });

  it('takes an export made before lengths were in it, and one saved with a byte-order mark', () => {
    const old = changed((file) => {
      for (const list of [file.videos, ...file.playlists.map((p) => p.videos)])
        for (const video of list as Record<string, unknown>[]) delete video.duration;
    });
    const read = readExport(`\uFEFF${old}`);
    expect(read.videos.some((v) => 'seconds' in v)).toBe(false);
    expect(read.unmeasured).toBe(6);
  });

  it('refuses what is no export, in words', () => {
    expect(() => readExport(whole.slice(0, 900))).toThrow(/isn't whole JSON/);
    expect(() => readExport('[]')).toThrow(/isn't an export of a channel/);
    expect(() => readExport('null')).toThrow(/isn't an export of a channel/);
    expect(() => readExport(changed((f) => void delete f.channel.scraped_at))).toThrow(
      /when it was/,
    );
    expect(() => readExport(changed((f) => void f.videos.splice(0)))).toThrow(/no videos/);
    // One bad entry isn't the whole file.
    const read = readExport(
      changed((file) => {
        file.videos[0] = { id: 'not an id', title: 'x' };
        file.videos[1] = { ...file.videos[1], title: '  ' };
      }),
    );
    expect([read.videos.length, read.unusable]).toEqual([5, 2]);
  });
});

describe('bringing an export in', () => {
  const feedXml = `<feed><title>قناة الاختبار</title>
    <entry><yt:videoId>${id(1)}</yt:videoId><title>الدرس الثالث | شرح كتاب الاختبار</title><published>2026-12-19T18:30:00+00:00</published></entry>
    <entry><yt:videoId>${id(3)}</yt:videoId><title>خاطرة قصيرة العنوان</title><published>2026-12-17T10:00:00+00:00</published></entry></feed>`;
  const source = { type: 'channel', id: `UC${'a'.repeat(22)}`, title: '' };
  const seed = (day: string) =>
    mergeCatalog(
      null,
      { ...parseFeed(feedXml), via: 'feed', complete: false, source, playlists: [] },
      Date.parse(`${day}T08:00:00Z`),
    ).catalog;

  it('completes what the feeds had, keeping the exact time where the day alone came', () => {
    const { catalog, added, older } = bring(seed('2026-12-20'), whole);
    expect(catalog).toMatchObject({
      via: 'export',
      checked: '2026-12-20',
      complete: '2026-12-20',
      exported: '2026-12-20T10:00:00Z',
      source: { title: 'قناة الاختبار' },
    });
    expect(catalog.videos.map((v: { published: string | null }) => v.published)).toEqual([
      '2026-12-19T18:30:00Z',
      '2026-12-18',
      '2026-12-17T10:00:00Z',
      '2026-12-16',
      '2026-12-15',
      '2026-12-14',
      '2026-12-13',
    ]);
    expect(catalog.playlists).toHaveLength(2);
    // Published since a week before the last look: new here. (The feeds would have had them.)
    expect(ids(added)).toContain(id(2));
    expect(added.length + older.length).toBe(5);
  });

  it('gives the same result a second time, and then writes nothing', () => {
    const once = bring(seed('2026-12-20'), whole).catalog;
    const twice = bring(once, whole).catalog;
    expect(twice).toEqual(once);
    expect(worthWriting(once, twice)).toBe(false);
    // As read back from its file, with the comment in it.
    expect(worthWriting({ $comment: '…', ...once }, twice)).toBe(false);
  });

  it('loses nothing to a partial export: videos, days, lengths and playlists stay', () => {
    const before = bring(null, whole).catalog;
    const later = changed((file) => {
      file.channel.scraped_at = '2026-12-22T10:00:00+00:00';
    }, partial);
    const { catalog, removed } = bring(before, later);
    expect(removed).toEqual([]);
    expect(catalog.videos).toEqual(before.videos);
    expect(new Set(ids(catalog.playlists))).toEqual(new Set(ids(before.playlists)));
    expect(catalog.playlists.find((l: { id: string }) => l.id === 'PLtest-export-book')).toEqual(
      before.playlists[0],
    );
    expect(catalog.complete).toBe('2026-12-20');
  });

  it('takes away what a whole export no longer has', () => {
    const before = bring(null, whole).catalog;
    const later = changed((file) => {
      file.channel.scraped_at = '2026-12-22T10:00:00+00:00';
      file.videos.splice(2, 1);
      file.playlists.splice(1, 1);
    });
    const { catalog, removed } = bring(before, later);
    expect(ids(removed)).toEqual([id(3)]);
    expect(catalog.playlists).toHaveLength(1);
  });

  it('adds from an export older than the feeds, without undoing them', () => {
    const { catalog, added, removed, retitled } = bring(
      {
        ...seed('2026-12-22'),
        videos: [
          { id: 'since-then1', title: 'أحدث', published: '2026-12-21T10:00:00Z' },
          { id: id(1), title: 'العنوان بعد تعديله', published: '2026-12-19T18:30:00Z' },
        ],
      },
      whole,
    );
    expect(catalog.checked).toBe('2026-12-22');
    expect(ids(catalog.videos).slice(0, 2)).toEqual(['since-then1', id(1)]);
    expect(catalog.videos[1]).toMatchObject({ title: 'العنوان بعد تعديله', seconds: 601 });
    expect(catalog.videos).toHaveLength(8);
    expect([added, removed, retitled]).toEqual([[], [], []]);
    expect(isOlder(catalog, Date.parse('2026-12-19'))).toBe(true);
    expect(isOlder(seed('2026-12-22'), Date.parse('2026-12-19'))).toBe(false);
  });

  it('marks as new what came between two exports, never what has no day', () => {
    const before = bring(
      null,
      changed((file) => {
        file.videos.splice(0, 1);
        file.videos.splice(4, 1);
      }),
    ).catalog;
    const { catalog, added } = bring(
      before,
      changed((file) => {
        file.channel.scraped_at = '2026-12-22T10:00:00+00:00';
        file.videos[5] = { ...file.videos[5], date: null };
        (file.playlists[0]?.videos as unknown[]).length = 0;
      }),
    );
    expect(ids(added)).toEqual([id(1)]);
    expect(catalog.videos[0]?.added).toBe('2026-12-22T10:00:00Z');
    expect(catalog.videos.at(-1)).toMatchObject({ published: null });
    expect(catalog.videos.at(-1)).not.toHaveProperty('added');
  });

  it('knows titles that came back translated', () => {
    const { retitled } = bring(
      bring(null, whole).catalog,
      changed((file) => {
        for (const video of file.videos) video.title = `Lesson ${video.id}`;
      }),
    );
    expect(translated(retitled)).toHaveLength(7);
    expect(translated([{ from: 'درس', to: 'درس ثان' }])).toEqual([]);
  });

  it('says what came, and asks about playlists that look like a book or a podcast', () => {
    const lines = report(bring(null, whole));
    expect(lines).toEqual([
      'قناة الاختبار: 7 videos, 2 playlists (read for the first time, 2 new playlists)',
      '  PLtest-export-book "شرح كتاب الاختبار": a book-explanation, by its title?',
    ]);
    const again = bring(bring(null, whole).catalog, whole);
    expect(report(again)).toEqual(['قناة الاختبار: 7 videos, 2 playlists, nothing new']);
    expect(looksBroken({ videos: Array(20) }, { videos: Array(7) })).toBe(true);
  });
});

describe('the importer, with a folder of its own', () => {
  const root = mkdtempSync(join(tmpdir(), 'suhuf-dawah-'));
  const script = resolve('scripts/dawah-import.mjs');
  const catalog = join(root, `content/dawah/catalog/UC${'a'.repeat(22)}.json`);
  const drop = (name: string, content: string) =>
    writeFileSync(join(root, 'YouTubeChannelsJSONs', name), content);
  const run = (...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], {
      cwd: root,
      encoding: 'utf8',
    });
    return { status, said: `${stdout}${stderr}` };
  };
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  beforeEach(() => {
    for (const folder of ['content', 'YouTubeChannelsJSONs'])
      rmSync(join(root, folder), { recursive: true, force: true });
    mkdirSync(join(root, 'content/dawah'), { recursive: true });
    mkdirSync(join(root, 'YouTubeChannelsJSONs'));
    const owner = (letter: string, handle: string | null) => ({
      id: `owner-${letter}`,
      name: { ar: letter, en: `Owner ${letter}` },
      channels: [{ id: `UC${letter.repeat(22)}`, handle }],
    });
    writeFileSync(
      join(root, 'content/dawah/scholars.json'),
      JSON.stringify({ scholars: [owner('a', '@test_export'), owner('b', null)] }),
    );
    writeFileSync(join(root, 'content/dawah/shows.json'), '{"shows":[]}');
  });

  it('writes the catalog, says which channels have no export, and is quiet the second time', () => {
    drop('test_export.json', whole);
    drop('test_export.json.part', 'half a file');
    const first = run();
    expect(first.status).toBe(0);
    expect(first.said).toContain('7 videos, 2 playlists');
    expect(first.said).toContain('1 of 2 channels have no export');
    expect(first.said).toContain(
      `python youtube_channel_to_json.py "UC${'b'.repeat(22)}" --lang ar -o "YouTubeChannelsJSONs/UC${'b'.repeat(22)}.json"`,
    );
    const written = readFileSync(catalog, 'utf8');
    expect(JSON.parse(written).videos).toHaveLength(7);
    expect(run('--build')).toEqual({ status: 0, said: '' });
    expect(readFileSync(catalog, 'utf8')).toBe(written);
  });

  it('builds without the folder, and past files it cannot use', () => {
    drop('broken.json', whole.slice(0, 500));
    drop('stranger.json', whole.replaceAll('a'.repeat(22), 'c'.repeat(22)));
    const build = run('--build');
    expect(build.status).toBe(0);
    expect(build.said).toContain("broken.json: isn't whole JSON");
    expect(build.said).toContain('stranger.json: "قناة الاختبار"');
    expect(existsSync(catalog)).toBe(false);
    // By hand it ends with an error, so that it isn't missed.
    expect(run().status).toBe(1);
    rmSync(join(root, 'YouTubeChannelsJSONs'), { recursive: true });
    expect(run('--build')).toEqual({ status: 0, said: '' });
  });

  it('takes the newest of two exports of a channel, and refuses a translated or an emptied one', () => {
    drop('a.json', whole);
    drop(
      'b.json',
      changed((file) => {
        file.channel.scraped_at = '2026-12-19T10:00:00+00:00';
        file.videos.length = 1;
      }),
    );
    expect(run().said).toContain('b.json: a.json is a newer export of the same channel');
    const written = readFileSync(catalog, 'utf8');
    const later = (file: Export) => {
      file.channel.scraped_at = '2026-12-22T10:00:00+00:00';
    };
    drop(
      'a.json',
      changed((file) => {
        later(file);
        for (const video of file.videos) video.title = `Lesson ${video.id}`;
      }),
    );
    const refused = run();
    expect(refused.status).toBe(1);
    expect(refused.said).toContain('Export it again with --lang ar');
    expect(readFileSync(catalog, 'utf8')).toBe(written);
    expect(run('--accept').status).toBe(0);
    expect(readFileSync(catalog, 'utf8')).toContain('Lesson');
  });

  it("never touches the owner's files", () => {
    cpSync('content/dawah/playlists.json', join(root, 'content/dawah/playlists.json'));
    drop('a.json', whole);
    const files = ['scholars', 'shows', 'playlists'].map((n) =>
      join(root, `content/dawah/${n}.json`),
    );
    const before = files.map((path) => readFileSync(path, 'utf8'));
    execFileSync(process.execPath, [script], { cwd: root });
    expect(files.map((path) => readFileSync(path, 'utf8'))).toEqual(before);
  });
});
