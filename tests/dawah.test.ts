import { describe, expect, it } from 'vitest';
import {
  type DawahContent,
  getDawah,
  problemsIn,
  readContent,
  resolveDawah,
  type SourceCatalog,
  updatesOf,
} from '@/lib/dawah/data';
import {
  hubHref,
  listsByVideo,
  mainList,
  NO_FILTERS,
  packCatalog,
  readHub,
  unpackCatalog,
  watchHref,
} from '@/lib/dawah/model';
import {
  hintFor,
  looksBroken,
  mergeCatalog,
  parseFeed,
  secondsOf,
  summarize,
  videoFromApi,
  worthWriting,
  writeCatalog,
} from '../scripts/dawah-catalog.mjs';

/*
 * A made-up library in the shape the owner described: two scholars, each with a channel and a
 * podcast of his own, who also host one show together, on a channel of its own and in a playlist on
 * one of theirs. The ids are placeholders, not anyone's.
 */
const channel = (letter: string) => `UC${letter.repeat(22)}`;
const video = (name: string) => name.padEnd(11, '_');
const ids = (names: string[]) => names.map(video);
const source = (
  letter: string,
  videos: [name: string, day: string, extra?: object][],
  playlists: [id: string, title: string, videos: string[]][] = [],
): SourceCatalog => ({
  source: { type: 'channel', id: channel(letter), title: `Channel ${letter}` },
  via: 'api',
  checked: '2026-12-20',
  videos: videos.map(([name, day, extra]) => ({
    id: video(name),
    title: `Title ${name}`,
    published: `2026-${day}T09:00:00Z`,
    ...extra,
  })),
  playlists: playlists.map(([id, title, list]) => ({ id, title, videos: ids(list) })),
});
const own = (letter: string) => ({ id: channel(letter), handle: null });

const content: DawahContent = {
  scholars: [
    { id: 'first', name: { ar: 'الأول', en: 'First' }, bio: {}, channels: [own('a'), own('b')] },
    { id: 'second', name: { ar: 'الثاني', en: 'Second' }, bio: {}, channels: [own('c')] },
    { id: 'guest', name: { ar: 'الضيف', en: 'Guest' }, bio: {}, channels: [] },
  ],
  shows: [
    {
      id: 'shared-show',
      title: { ar: 'برنامج مشترك', en: null },
      kind: 'podcast',
      hosts: ['second', 'first'],
      channels: [own('s')],
      playlists: ['PLshared-on-a'],
    },
  ],
  playlists: {
    'PLbook-on-a': { kind: 'book-explanation', book: { ar: 'كتاب', en: null } },
    'PLsolo-podcast': { kind: 'podcast' },
    'PLhidden-one': { hidden: true },
  },
  videos: {
    [video('hidden')]: { hidden: true },
    [video('s2')]: { scholars: ['guest'], title: { en: 'Written by the owner' } },
  },
  catalogs: [
    source(
      'a',
      [
        ['a1', '01-01'],
        ['a2', '03-01', { vertical: true, seconds: 40 }],
        ['hidden', '03-02'],
        ['old-ep', '02-01'],
      ],
      [
        ['PLbook-on-a', 'شرح كتاب', ['a1', 'b1', 'elsewhere']],
        ['PLshared-on-a', 'الموسم الأول', ['old-ep']],
        ['PLhidden-one', 'Hidden', ['a1']],
        ['PLnothing-here', 'Of others', ['elsewhere']],
      ],
    ),
    source('b', [
      ['b1', '05-01', { embeds: false }],
      ['a1', '01-01'],
    ]),
    source('c', [['c1', '04-01']], [['PLsolo-podcast', 'بودكاست', ['c1']]]),
    source('s', [
      ['s1', '06-01'],
      ['s2', '06-08', { added: '2026-12-20T08:00:00Z' }],
    ]),
    source('z', [['z1', '07-01']]),
  ],
};
const library = resolveDawah(content);
const of = (name: string) => library.videos.find((v) => v.id === video(name));
const list = (id: string) => library.lists.find((l) => l.id === id);
const inList = (id: string) => list(id)?.videos.map((at) => library.videos[at]?.id);

describe('scholars, channels and shows', () => {
  it('makes one library, newest first, each video once', () => {
    expect(library.videos.map((v) => v.id)).toEqual(
      ids(['s2', 's1', 'b1', 'c1', 'a2', 'old-ep', 'a1']),
    );
  });

  it("merges a scholar's channels under one profile", () => {
    const first = library.scholars[0];
    expect(first?.channels.map((c) => c.title)).toEqual(['Channel a', 'Channel b']);
    expect(of('a1')?.scholars).toEqual(['first']);
    expect(of('b1')?.scholars).toEqual(['first']);
  });

  it('says where only the latest of a channel are known (the feeds)', () => {
    expect(library.scholars.map((s) => s.partial)).toEqual([true, true, false]);
    const whole = content.catalogs.map((c) => ({ ...c, complete: '2026-12-20' }));
    expect(resolveDawah({ ...content, catalogs: whole }).scholars[0]?.partial).toBe(false);
  });

  it('gives a show and its episodes to every host, beside what is theirs alone', () => {
    expect(list('shared-show')).toMatchObject({
      show: true,
      kind: 'podcast',
      scholars: ['first', 'second'],
    });
    // From its own channel and from a playlist on a host's channel, newest first.
    expect(inList('shared-show')).toEqual(ids(['s2', 's1', 'old-ep']));
    expect(of('s1')?.scholars).toEqual(['first', 'second']);
    expect(of('old-ep')?.scholars).toEqual(['first', 'second']);
    expect(of('c1')?.scholars).toEqual(['second']);
    expect(library.scholars.map((s) => [s.id, s.videos, s.lists])).toEqual([
      ['first', 6, 3],
      ['second', 4, 3],
      ['guest', 1, 0],
    ]);
  });

  it('gathers a series by the words that name it, first lesson first', () => {
    const series = {
      id: 'a-book',
      title: { ar: 'شرح الكتاب', en: null },
      kind: 'book-explanation' as const,
      book: { ar: 'الكتاب', en: null },
      hosts: ['first'],
      channels: [],
      playlists: [],
      titles: ['شرح الكتاب الأول'],
    };
    const lessons = resolveDawah({
      ...content,
      shows: [series],
      catalogs: [
        source('a', [
          ['l2', '02-01', { title: '٢ - باب | شرح الكتاب الاول' }],
          ['l1', '01-01', { title: '١ - المقدمة | شَرح الكتاب الأول' }],
          ['other', '03-01', { title: 'شيء آخر' }],
        ]),
        // The same words on somebody else's channel are somebody else's.
        source('c', [['c1', '04-01', { title: 'شرح الكتاب الأول' }]]),
      ],
    });
    expect(lessons.lists).toHaveLength(1);
    expect(lessons.lists[0]?.videos.map((at) => lessons.videos[at]?.id)).toEqual(ids(['l1', 'l2']));
    expect(lessons.lists[0]?.book?.ar).toBe('الكتاب');
    expect(problemsIn({ ...content, shows: [{ ...series, titles: ['باب'] }] })).toEqual([
      'shows.json, a-book: "باب" would match too many titles',
    ]);
  });

  it('adds whoever the owner names for one video, and their English title', () => {
    expect(of('s2')).toMatchObject({
      scholars: ['first', 'second', 'guest'],
      title: { ar: 'Title s2', en: 'Written by the owner' },
    });
  });

  it("tags lists as the owner says, in the channel's own order, across channels", () => {
    expect(list('PLbook-on-a')).toMatchObject({
      kind: 'book-explanation',
      book: { ar: 'كتاب', en: null },
      title: { ar: 'شرح كتاب', en: null },
    });
    expect(inList('PLbook-on-a')).toEqual(ids(['a1', 'b1']));
    expect(list('PLsolo-podcast')?.kind).toBe('podcast');
    // A show's playlist is a podcast without being told twice.
    expect(list('PLshared-on-a')).toMatchObject({ kind: 'podcast', scholars: ['first', 'second'] });
  });

  it('leaves out what is hidden, lists of others alone, and channels nobody has', () => {
    expect(of('hidden')).toBeUndefined();
    expect(list('PLhidden-one')).toBeUndefined();
    expect(list('PLnothing-here')).toBeUndefined();
    expect(of('z1')).toBeUndefined();
  });

  it('knows the lists of a video, the one that says most first', () => {
    const at = library.videos.findIndex((v) => v.id === video('a1'));
    expect(mainList(listsByVideo(library).get(at))?.id).toBe('PLbook-on-a');
    expect(mainList(undefined)).toBeNull();
  });

  it('reaches the browser whole', () => {
    const packed = JSON.parse(JSON.stringify(packCatalog(library)));
    expect(unpackCatalog(packed)).toEqual(library);
  });

  it('measures "new" by when a video came, not by when it was published', () => {
    expect(updatesOf(library).latest).toBe('2026-12-20T08:00:00Z');
    expect(updatesOf(library).videos[0]?.id).toBe(video('s2'));
  });

  it('names what is wrong in a hand-written file', () => {
    const broken: DawahContent = {
      ...content,
      shows: [
        { ...(content.shows[0] as DawahContent['shows'][number]), id: 'first', hosts: ['nobody'] },
      ],
      videos: { short: {} },
    };
    expect(problemsIn(content)).toEqual([]);
    expect(problemsIn(broken)).toEqual([
      'shows.json: the id "first" is used twice',
      'shows.json, first: no scholar "nobody" in scholars.json',
      "videos.json, short: isn't a video's id",
    ]);
    expect(() => resolveDawah(broken)).toThrow('no scholar "nobody"');
  });
});

describe('addresses', () => {
  it('holds a search and its filters, and nothing it does not know', () => {
    const href = hubHref(' شرح ', { scholar: 'first', type: 'book-explanation' });
    expect(readHub(new URLSearchParams(href.split('?')[1]))).toEqual({
      query: 'شرح',
      filters: { scholar: 'first', type: 'book-explanation' },
    });
    expect(hubHref('', NO_FILTERS)).toBe('/dawah/');
    expect(readHub(new URLSearchParams('type=other')).filters.type).toBeNull();
    expect(watchHref('abc', 'PL1')).toBe('/dawah/watch/?v=abc&list=PL1');
  });
});

const NOW = Date.parse('2026-12-22T10:00:00Z');
const entry = (id: string, title: string, published: string, link = `watch?v=${id}`) =>
  `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId><title>${title}</title>
   <link rel="alternate" href="https://www.youtube.com/${link}"/><published>${published}</published></entry>`;
const feedOf = (...entries: string[]) =>
  `<?xml version="1.0"?><feed xmlns:yt="x"><yt:channelId>${channel('a')}</yt:channelId><title>قناة</title>${entries.join('')}</feed>`;

describe('reading YouTube', () => {
  it('reads a feed: titles as written, Shorts by their link', () => {
    const feed = parseFeed(
      feedOf(
        entry(video('one'), 'سؤال &amp; جواب &#39;1&#39;', '2026-12-21T08:00:00+00:00'),
        entry(video('two'), 'Short', '2026-12-20T08:00:00+00:00', `shorts/${video('two')}`),
      ),
    );
    expect(feed).toEqual({
      title: 'قناة',
      channel: channel('a'),
      videos: [
        { id: video('one'), title: "سؤال & جواب '1'", published: '2026-12-21T08:00:00Z' },
        { id: video('two'), title: 'Short', published: '2026-12-20T08:00:00Z', vertical: true },
      ],
    });
    expect(() => parseFeed('<html>Sorry</html>')).toThrow();
  });

  it("reads the API's videos, without those that aren't public or aren't out yet", () => {
    const item = (change = {}, status = {}) => ({
      id: video('one'),
      snippet: { title: ' T ', publishedAt: '2026-12-01T00:00:00Z', ...change },
      contentDetails: { duration: 'PT1H2M3S' },
      status: { privacyStatus: 'public', embeddable: true, ...status },
      player: { embedHeight: '720', embedWidth: '405' },
    });
    expect(videoFromApi(item())).toEqual({
      id: video('one'),
      title: 'T',
      published: '2026-12-01T00:00:00Z',
      seconds: 3723,
      vertical: true,
    });
    expect(videoFromApi(item({}, { embeddable: false }))?.embeds).toBe(false);
    expect(videoFromApi(item({}, { privacyStatus: 'unlisted' }))).toBeNull();
    expect(videoFromApi(item({ liveBroadcastContent: 'upcoming' }))).toBeNull();
    expect(secondsOf('P1DT1S')).toBe(86401);
    expect(secondsOf('P0D')).toBe(0);
  });
});

type Fetched = Parameters<typeof mergeCatalog>[1];
const fetched = (
  complete: boolean,
  names: [name: string, day: string, title?: string][],
  playlists: { id: string; title: string; videos: string[] }[] = [],
): Fetched => ({
  complete,
  source: { type: 'channel', id: channel('a'), title: 'قناة' },
  videos: names.map(([name, day, title = name]) => ({
    id: video(name),
    title,
    published: `2026-${day}T00:00:00Z`,
  })),
  playlists,
});
const names = (videos: { id: string }[]) => videos.map((v) => v.id.replace(/_+$/, ''));

describe('refreshing a catalog', () => {
  const first = mergeCatalog(
    null,
    fetched(true, [
      ['a', '12-01'],
      ['b', '11-01'],
    ]),
    NOW - 864e5,
  );

  it('reads a channel for the first time without calling anything new', () => {
    expect(first.first).toBe(true);
    expect(names(first.older)).toEqual(['a', 'b']);
    expect(first.added).toEqual([]);
    expect(first.catalog.videos.some((v: { added?: string }) => v.added)).toBe(false);
  });

  it('marks a new upload with when it came, and keeps the mark', () => {
    const next = mergeCatalog(
      first.catalog,
      fetched(true, [
        ['c', '12-22'],
        ['a', '12-01', 'renamed'],
      ]),
      NOW,
    );
    expect(names(next.added)).toEqual(['c']);
    expect(next.catalog.videos[0].added).toBe('2026-12-22T10:00:00Z');
    expect(names(next.removed)).toEqual(['b']);
    expect(next.retitled).toEqual([{ id: video('a'), from: 'a', to: 'renamed' }]);
    const later = mergeCatalog(
      next.catalog,
      fetched(true, [
        ['c', '12-22'],
        ['a', '12-01', 'renamed'],
      ]),
      NOW + 864e5,
    );
    expect(later.catalog.videos[0].added).toBe('2026-12-22T10:00:00Z');
    expect(later.added).toEqual([]);
  });

  it('forgets nothing when only the latest are known (the feeds)', () => {
    const list = { id: 'PLone-list-a', title: 'L', videos: ids(['a']) };
    const before = mergeCatalog(
      null,
      fetched(
        true,
        [
          ['a', '12-01'],
          ['b', '11-01'],
        ],
        [list],
      ),
      NOW,
    );
    const next = mergeCatalog(
      before.catalog,
      fetched(false, [['c', '12-22']], [{ ...list, videos: ids(['c']) }]),
      NOW + 864e5,
    );
    expect(names(next.catalog.videos)).toEqual(['c', 'a', 'b']);
    expect(next.catalog.playlists[0].videos).toEqual(ids(['a', 'c']));
    expect(next.catalog.via).toBe('api and feed');
    // What came from the API is as old as the last time the API was asked.
    expect(next.catalog.complete).toBe('2026-12-22');
  });

  it("doesn't call a channel's old videos new when the API finds them after the feeds", () => {
    const feeds = mergeCatalog(null, fetched(false, [['a', '12-01']]), NOW - 864e5);
    const all = mergeCatalog(
      feeds.catalog,
      fetched(true, [
        ['c', '12-22'],
        ['a', '12-01'],
        ['old', '02-01'],
      ]),
      NOW,
    );
    expect(names(all.added)).toEqual(['c']);
    expect(names(all.older)).toEqual(['old']);
  });

  it('keeps the moment a video was first proposed until it is merged', () => {
    const next = fetched(true, [
      ['c', '12-22'],
      ['a', '12-01'],
      ['b', '11-01'],
    ]);
    const proposed = mergeCatalog(first.catalog, next, NOW);
    const again = mergeCatalog(first.catalog, next, NOW + 6 * 36e5, proposed.catalog);
    expect(again.catalog.videos[0].added).toBe('2026-12-22T10:00:00Z');
  });

  it('writes only what says something, or before the 30 days are near', () => {
    const same = fetched(true, [
      ['a', '12-01'],
      ['b', '11-01'],
    ]);
    const soon = mergeCatalog(first.catalog, same, NOW + 3 * 864e5);
    const late = mergeCatalog(first.catalog, same, NOW + 20 * 864e5);
    expect(worthWriting(first.catalog, soon.catalog)).toBe(false);
    expect(worthWriting(first.catalog, late.catalog)).toBe(true);
    expect(worthWriting(null, first.catalog)).toBe(true);
    expect(JSON.parse(writeCatalog(first.catalog))).toMatchObject(first.catalog);
  });

  it('takes a sudden loss for a fault', () => {
    const many = { videos: Array.from({ length: 20 }) };
    expect(looksBroken(many, { videos: Array.from({ length: 9 }) })).toBe(true);
    expect(looksBroken(many, { videos: Array.from({ length: 15 }) })).toBe(false);
    expect(looksBroken(null, { videos: [] })).toBe(false);
  });

  it("tells the owner what came, with nothing in a title acting on GitHub's page", () => {
    const next = mergeCatalog(
      first.catalog,
      fetched(
        true,
        [
          ['c', '12-22', '@someone `x` <img src=a>'],
          ['a', '12-01'],
          ['b', '11-01'],
        ],
        [{ id: 'PLbook-list1', title: 'شرح كتاب كذا', videos: ids(['a']) }],
      ),
      NOW,
    );
    const text = summarize([next]);
    expect(text.split('\n')[0]).toBe('1 new video');
    expect(text).toContain('`@someone  x  <img src=a>`');
    expect(text).toContain('its title suggests `book-explanation`');
    expect(hintFor('دروس متفرقة')).toBeNull();
  });

  it('names a channel with nothing new in one line, not under a heading of its own', () => {
    const now = source('a', [['a1', '12-01']]);
    const text = summarize([mergeCatalog(now, source('a', [['a1', '12-01']]), NOW)]);
    expect(text).toContain('Nothing new: `Channel a`.');
    expect(text).not.toContain('###');
  });
});

describe('content/dawah', () => {
  it('has nothing wrong in the hand-written files', () => {
    expect(problemsIn(readContent())).toEqual([]);
  });

  it('starts with Amgad Samir, both channels under one profile', () => {
    const [scholar] = getDawah().scholars;
    expect(scholar?.id).toBe('amgad-samir');
    expect(scholar?.channels.map((c) => c.id)).toEqual([
      'UC_FFy2YxiElNMba-t-6VwTA',
      'UCoFflcHXUS78RlNMQJDbNGw',
    ]);
  });
});
