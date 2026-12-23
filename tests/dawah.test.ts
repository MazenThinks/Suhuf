import { describe, expect, it } from 'vitest';
import { frontWith, profileWith, rowsWith, withArrivals } from '@/lib/dawah/arrivals';
import {
  type DawahContent,
  frontOf,
  getDawah,
  homeOf,
  liveOf,
  problemsIn,
  profileOf,
  readContent,
  resolveDawah,
  type SourceCatalog,
  updatesOf,
} from '@/lib/dawah/data';
import { dawahFeed } from '@/lib/dawah/feed';
import { followsVideo, isFollowed, withFollow } from '@/lib/dawah/follows';
import {
  type Arrival,
  hubHref,
  isOfType,
  isShort,
  kindOf,
  listEntry,
  listPiece,
  listsByVideo,
  mainList,
  NO_FILTERS,
  NO_PROFILE_FILTERS,
  newestPiece,
  packCatalog,
  profileHref,
  readHub,
  readProfile,
  scholarPiece,
  unpackCatalog,
  VIDEO_FILES,
  videoEntry,
  videoFile,
  videoPieces,
  watchHref,
} from '@/lib/dawah/model';
import { isNamed, searchDawah } from '@/lib/dawah/search';
import {
  looksBroken,
  mergeCatalog,
  parseFeed,
  secondsOf,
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
// Whatever content/site.json says now: these are the rules without the live videos.
const library = resolveDawah(content, false);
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

  it('has the playlist of a series it gathers inside it, not beside it', () => {
    const series = {
      id: 'a-book',
      title: { ar: 'شرح الكتاب', en: null },
      kind: 'book-explanation' as const,
      hosts: ['first'],
      channels: [],
      playlists: [],
      titles: ['شرح الكتاب الأول'],
    };
    const withTags = (playlists: DawahContent['playlists']) =>
      resolveDawah({
        ...content,
        shows: [series],
        playlists,
        catalogs: [
          source(
            'a',
            [
              ['l2', '02-01', { title: '٢ - باب | شرح الكتاب الاول' }],
              ['l1', '01-01', { title: '١ - المقدمة | شَرح الكتاب الأول' }],
              ['intro', '01-02', { title: 'قبل أن نبدأ' }],
              ['other', '03-01', { title: 'شيء آخر' }],
            ],
            [
              ['PLthe-book-1', 'سلسلة شرح الكتاب الأول كاملة', ['l1', 'intro', 'l2']],
              ['PLsomething', 'خواطر', ['other']],
            ],
          ),
        ],
      }).lists.map((l) => [l.id, l.videos.length]);
    // What its playlist has beside those named so joins it too.
    expect(withTags({})).toEqual([
      ['PLsomething', 1],
      ['a-book', 3],
    ]);
    // Said something about by the owner, it stands for itself.
    expect(withTags({ 'PLthe-book-1': { kind: 'book-explanation' } })).toHaveLength(3);
  });

  it('puts videos without a day last, never new and in no feed', () => {
    const undated = resolveDawah({
      ...content,
      shows: [],
      catalogs: [
        source('c', [
          ['none', '01-01', { published: null }],
          ['c1', '04-01'],
          ['same', '04-01', { published: '2026-04-01T09:00:00Z' }],
        ]),
      ],
    });
    expect(undated.videos.map((v) => [v.id, v.published, v.added])).toEqual([
      [video('c1'), '2026-04-01', '2026-04-01'],
      [video('same'), '2026-04-01', '2026-04-01'],
      [video('none'), null, ''],
    ]);
    expect(unpackCatalog(packCatalog(undated))).toEqual(undated);
    expect(dawahFeed(undated, null, 'x')).not.toContain(video('none'));
    expect(updatesOf(undated).latest).toBe('2026-04-01');
  });

  it("knows a show's own channels, and whether all of them is here", () => {
    expect(list('shared-show')).toMatchObject({
      channels: [{ id: channel('s'), title: 'Channel s' }],
      partial: true,
    });
    expect(frontOf(library)).toMatchObject({ partial: true });
    expect(frontOf(library).channels.map((c) => c.title)).toEqual(
      ['a', 'b', 'c', 's'].map((letter) => `Channel ${letter}`),
    );
  });

  it('is cut into pieces that say what the whole says', () => {
    const pieces = videoPieces(library);
    expect(pieces).toHaveLength(VIDEO_FILES);
    const lists = listsByVideo(library);
    library.videos.forEach((whole, at) => {
      const piece = pieces[videoFile(whole.id)]!;
      const here = piece.videos.findIndex((v) => v.id === whole.id);
      const inPiece = listsByVideo(piece);
      expect(videoEntry(piece, inPiece, here)).toEqual(videoEntry(library, lists, at));
      expect(inPiece.get(here)?.map((l) => l.id)).toEqual(lists.get(at)?.map((l) => l.id));
      expect(unpackCatalog(packCatalog(piece))).toEqual(piece);
      // In no list: the latest of theirs come along, to stand below it.
      if (!lists.has(at))
        for (const v of library.videos
          .filter((v) => v.scholars.includes(whole.scholars[0]!))
          .slice(0, 7))
          expect(piece.videos.map((p) => p.id)).toContain(v.id);
    });
    for (const list of library.lists) {
      const piece = listPiece(library, list);
      expect(piece.lists).toHaveLength(1);
      expect(piece.lists[0]?.videos.map((at) => piece.videos[at]?.id)).toEqual(
        list.videos.map((at) => library.videos[at]?.id),
      );
      expect(piece.scholars.map((s) => s.id)).toEqual(
        expect.arrayContaining(piece.lists[0]!.scholars),
      );
    }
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

describe('what is a Short', () => {
  const short = (title: string, seconds: number | null, vertical = false) =>
    isShort({ title: { ar: title, en: null }, seconds, vertical });

  it('goes by the length where it is known', () => {
    expect(short('درس', 60)).toBe(true);
    expect(short('درس', 61)).toBe(false);
    // Up to three minutes, when YouTube says so or its title does; never longer.
    expect(short('درس', 180, true)).toBe(true);
    expect(short('درس', 181, true)).toBe(false);
    expect(short('خاطرة #shorts', 170)).toBe(true);
    expect(short('خاطرة #shorts', 600)).toBe(false);
  });

  it("goes by YouTube's word or the title's until then, and is an ordinary video without either", () => {
    expect(short('درس', null, true)).toBe(true);
    expect(short('خاطرة #Shorts', null)).toBe(true);
    expect(short('#short خاطرة', null)).toBe(true);
    expect(short('درس', null)).toBe(false);
    expect(short('#shortsighted', null)).toBe(false);
    expect(short('shorts', null)).toBe(false);
  });

  it('is what the filter, the label and the home page go by', () => {
    const at = library.videos.findIndex((v) => v.id === video('a2'));
    expect(searchDawah(library, '', { scholar: null, type: 'short' }).videos).toEqual([at]);
    expect(kindOf(videoEntry(library, listsByVideo(library), at)[0]!)).toBe('short');
    const { all, noShorts } = homeOf(library);
    expect(all.map((v) => v.id)).toEqual(library.videos.slice(0, 4).map((v) => v.id));
    expect(noShorts).toHaveLength(4);
    expect(noShorts.some(isShort)).toBe(false);
  });
});

describe('the feed and the pages of scholars', () => {
  it('knows the channel of every video, and whose the videos of a channel are', () => {
    expect(of('a2')?.channel).toBe(channel('a'));
    expect(of('s1')?.channel).toBe(channel('s'));
    expect(library.channels).toEqual([
      { id: channel('a'), title: 'Channel a', scholars: ['first'] },
      { id: channel('b'), title: 'Channel b', scholars: ['first'] },
      { id: channel('c'), title: 'Channel c', scholars: ['second'] },
      { id: channel('s'), title: 'Channel s', scholars: ['first', 'second'] },
    ]);
  });

  it('starts with the newest, each named with its list as in the whole library', () => {
    const lists = listsByVideo(library);
    for (const count of [1, 3, library.videos.length]) {
      const piece = newestPiece(library, count);
      expect(unpackCatalog(packCatalog(piece))).toEqual(piece);
      const here = listsByVideo(piece);
      expect(piece.videos.flatMap((_, at) => videoEntry(piece, here, at))).toEqual(
        library.videos.slice(0, count).flatMap((_, at) => videoEntry(library, lists, at)),
      );
    }
    expect(unpackCatalog(frontOf(library).first)).toEqual(newestPiece(library, 10));
  });

  it("gives a scholar's page everything of theirs, and lists whole", () => {
    for (const { id } of library.scholars) {
      const piece = scholarPiece(library, id);
      const theirs = (catalog: typeof library) =>
        catalog.videos.filter((v) => v.scholars.includes(id)).map((v) => v.id);
      expect(theirs(piece)).toEqual(theirs(library));
      expect(piece.lists.map((l) => listEntry(piece, l))).toEqual(
        library.lists.filter((l) => l.scholars.includes(id)).map((l) => listEntry(library, l)),
      );
    }
    const front = profileOf(library, 'first');
    expect(front?.tabs).toEqual([
      { tab: 'videos', count: 5 },
      { tab: 'short', count: 1 },
      { tab: 'book-explanation', count: 1 },
      { tab: 'podcast', count: 2 },
    ]);
    // The show's channel too, which is theirs with someone else.
    expect(front?.channels.map((c) => [c.title, c.videos])).toEqual([
      ['Channel a', 3],
      ['Channel b', 1],
      ['Channel s', 2],
    ]);
    expect(front?.videos.some(isShort)).toBe(false);
    expect(profileOf(library, 'nobody')).toBeNull();
  });

  it('offers scholars and shows with a channel of their own, the latest to post first', () => {
    expect(frontOf(library).sources.map((s) => [s.href, s.follow, s.videos])).toEqual([
      ['/dawah/scholars/first/', ['first'], 6],
      ['/dawah/scholars/second/', ['second'], 4],
      ['/dawah/scholars/guest/', ['guest'], 1],
      // With an episode from a playlist on a host's channel.
      ['/dawah/list/?id=shared-show', [channel('s')], 3],
    ]);
  });
});

describe('following', () => {
  const { channels } = library;
  const [a, b, c, s] = channels.map(({ id }) => id) as [string, string, string, string];
  const follow = (follows: string[], id: string) => withFollow(follows, id, true, channels).sort();
  const leave = (follows: string[], id: string) => withFollow(follows, id, false, channels).sort();
  const seen = (follows: string[]) =>
    library.videos.filter((v) => followsVideo(follows, v)).map((v) => v.id);

  it('a scholar brings every channel of theirs, a guest appearance too', () => {
    expect(seen(['first'])).toEqual(
      library.videos.filter((v) => v.scholars.includes('first')).map((v) => v.id),
    );
    expect(seen(['guest'])).toEqual([video('s2')]);
    for (const id of [a, b, s]) expect(isFollowed(['first'], id, channels)).toBe(true);
    expect(isFollowed(['first'], c, channels)).toBe(false);
    expect(isFollowed(['first'], 'second', channels)).toBe(false);
  });

  it('a channel brings that one alone', () => {
    expect(seen([s])).toEqual(ids(['s2', 's1']));
    expect(isFollowed([s], 'first', channels)).toBe(false);
  });

  it('one channel left out of a scholar leaves the others; the last one makes the scholar', () => {
    expect(leave(['first'], b)).toEqual([a, s].sort());
    expect(follow([a, s], b)).toEqual(['first']);
    // Shared with someone followed: leaving it leaves it for both.
    expect(leave(['first', 'second'], s)).toEqual([a, b, c].sort());
  });

  it('the scholar replaces their channels, and leaving them leaves none behind', () => {
    expect(follow([b, c], 'first')).toEqual([c, 'first'].sort());
    expect(leave(['first', c], 'first')).toEqual([c]);
    expect(leave([a, c], 'first')).toEqual([c]);
    expect(follow(['first'], 'first')).toEqual(['first']);
  });
});

describe('what came after the pages were made', () => {
  const arrival = (id: string, from: string, day: string, title = 'جديد'): Arrival => ({
    id: video(id),
    title,
    published: day,
    added: `${day}T10:00:00Z`,
    seconds: null,
    vertical: false,
    embeds: true,
    channel: channel(from),
  });

  it('takes its place by date, and everything else keeps its own', () => {
    const now = withArrivals(library, [arrival('new', 'c', '2026-05-15')]);
    expect(now.videos.map((v) => v.id)).toEqual(
      ids(['s2', 's1', 'new', 'b1', 'c1', 'a2', 'old-ep', 'a1']),
    );
    expect(now.videos[2]).toMatchObject({
      title: { ar: 'جديد', en: null },
      scholars: ['second'],
      kind: null,
    });
    const names = (catalog: typeof library) =>
      catalog.lists.map((l) => [l.id, l.videos.map((at) => catalog.videos[at]?.id)]);
    expect(names(now)).toEqual(names(library));
  });

  it("is the show's latest where the channel is a show's", () => {
    const now = withArrivals(library, [arrival('ep', 's', '2026-12-21')]);
    const at = now.lists.find((l) => l.id === 'shared-show')?.videos ?? [];
    expect(at.map((i) => now.videos[i]?.id)).toEqual(ids(['ep', 's2', 's1', 'old-ep']));
    expect(videoEntry(now, listsByVideo(now), 0)[0]?.list?.id).toBe('shared-show');
    expect(now.videos[0]?.scholars).toEqual(['first', 'second']);
  });

  it('changes nothing for a video it has, a channel it lacks, or the same one twice', () => {
    expect(withArrivals(library, [])).toBe(library);
    expect(withArrivals(library, updatesOf(library).videos)).toBe(library);
    expect(withArrivals(library, [arrival('z2', 'z', '2026-12-21')])).toBe(library);
    const twice = [arrival('new', 'c', '2026-12-21'), arrival('new', 'c', '2026-12-21')];
    expect(withArrivals(library, twice).videos).toHaveLength(library.videos.length + 1);
  });

  it('is named whole on the hub, whoever its newest few are of', () => {
    const piece = withArrivals(newestPiece(library, 1), [
      arrival('new', 'c', '2026-12-21'),
      arrival('ep', 's', '2026-12-21'),
    ]);
    expect(piece.scholars).toEqual(library.scholars);
    expect(videoEntry(piece, listsByVideo(piece), 1)[0]?.list?.id).toBe('shared-show');
  });

  it('counts in the numbers and days the hub shows', () => {
    const front = frontOf(library);
    const now = frontWith(front, [
      arrival('new', 'c', '2026-12-21'),
      arrival('ep', 's', '2026-12-22'),
      arrival('z2', 'z', '2026-12-23'),
    ]);
    const numbers = (f: typeof front) =>
      Object.fromEntries(f.sources.map((s) => [s.follow.join(), [s.videos, s.latest]]));
    const [a, b] = [numbers(front), numbers(now)];
    expect(b.first).toEqual([Number(a.first?.[0]) + 1, '2026-12-22']);
    expect(b.second).toEqual([Number(a.second?.[0]) + 2, '2026-12-22']);
    expect(b[channel('s')]).toEqual([Number(a[channel('s')]?.[0]) + 1, '2026-12-22']);
    const show = (f: typeof front) =>
      f.lists.flatMap((group) => group.first).find((list) => list.id === 'shared-show');
    expect(show(now)).toEqual({
      ...show(front),
      count: (show(front)?.count ?? 0) + 1,
      last: '2026-12-22',
      // The newest stands for it.
      cover: video('ep'),
      on: channel('s'),
    });
    // How much the site's own files have: what the feed loads goes by it.
    expect(now.total).toBe(front.total);
    expect(frontWith(front, [])).toBe(front);
  });

  it("joins a scholar's page: rows, tabs, channels and the day of the last", () => {
    const front = profileOf(library, 'second');
    if (!front) throw new Error('no such scholar');
    const count = (f: typeof front, tab: string) => f.tabs.find((t) => t.tab === tab)?.count ?? 0;
    const now = profileWith(front, [
      arrival('new', 'c', '2026-12-21'),
      { ...arrival('brief', 'c', '2026-12-22'), seconds: 30 },
      arrival('ep', 's', '2026-12-21'),
      arrival('a9', 'a', '2026-12-22'),
    ]);
    expect(now.videos.slice(0, 2).map((v) => [v.id, v.list?.id])).toEqual([
      [video('new'), undefined],
      [video('ep'), 'shared-show'],
    ]);
    expect(now.videos).toHaveLength(front.videos.length + 2);
    expect(count(now, 'videos')).toBe(count(front, 'videos') + 2);
    expect(count(now, 'short')).toBe(count(front, 'short') + 1);
    expect(now.total).toBe(front.total + 3);
    expect(now.latest).toBe('2026-12-22');
    expect(now.channels.find((c) => c.id === channel('c'))?.videos).toBe(
      (front.channels.find((c) => c.id === channel('c'))?.videos ?? 0) + 2,
    );
    expect(profileWith(front, [arrival('a9', 'a', '2026-12-22')])).toBe(front);
  });

  it('takes its place among the rows at home', () => {
    const { all, channels, shows } = homeOf(library);
    const rows = rowsWith(
      all,
      [arrival('new', 'c', '2026-12-21'), arrival('old', 'c', '2020-01-01')],
      channels,
      shows,
    );
    expect(rows.map((row) => row.id)).toEqual([
      video('new'),
      ...all.map((row) => row.id),
      video('old'),
    ]);
  });
});

describe('the live videos', () => {
  const url = 'https://suhuf-live.someone.workers.dev';

  it('are asked for only where the owner has put their address', () => {
    expect(liveOf(content, null)).toBeNull();
    expect(liveOf(content, url)?.url).toBe(url);
    expect(liveOf(content, 'http://localhost:8787')?.url).toBe('http://localhost:8787');
    for (const wrong of [
      `${url}/`,
      'suhuf-live.someone.workers.dev',
      'http://a.example',
      '',
      `${url}/x`,
    ])
      expect(() => liveOf(content, wrong), wrong).toThrow('content/site.json: "live"');
  });

  it('from the day the library goes to, without what it has or the owner hides', () => {
    const read = (letter: string, checked: string, videos: [string, string, object?][]) => ({
      ...source(letter, videos),
      checked,
    });
    const asked = liveOf(
      {
        ...content,
        videos: { [video('bad')]: { hidden: true }, [video('b1')]: { kind: 'podcast' } },
        catalogs: [
          read('a', '2026-12-20', [
            ['a1', '12-19'],
            ['a2', '12-05'],
            ['a3', '11-01'],
            ['a4', '01-01', { published: null }],
          ]),
          read('b', '2026-12-10', [['b1', '12-03']]),
        ],
      },
      url,
    );
    expect(asked?.since).toBe('2026-12-10');
    // Some days before it too: the Worker may have found one late.
    expect(asked?.skip).toEqual(ids(['a1', 'a2', 'a4', 'b1', 'bad']));
    // No further back than the Worker goes.
    const old = liveOf(
      { ...content, catalogs: [read('a', '2026-12-20', []), read('b', '2026-01-10', [])] },
      url,
    );
    expect(old?.since).toBe('2026-10-21');
  });

  it('call nothing new a second time once the catalogs have it', () => {
    // s2 was published on one day and came to a catalog later.
    const added = (live: boolean) =>
      resolveDawah(content, live).videos.find((v) => v.id === video('s2'));
    expect(added(false)?.added).toBe('2026-12-20T08:00:00Z');
    expect(added(true)?.added).toBe(`${added(true)?.published}T09:00:00Z`);
  });
});

describe('who and what the hub names', () => {
  const front = frontOf(library);
  const entry = (id: string) =>
    front.lists.flatMap((group) => group.first).find((each) => each.id === id);

  it('says of a show what it is and whose; of a scholar nothing', () => {
    const show = front.sources.find((each) => each.id === 'shared-show');
    expect([show?.kind, show?.hosts]).toEqual(['podcast', ['first', 'second']]);
    const scholar = front.sources.find((each) => each.id === 'first');
    expect([scholar?.kind, scholar?.hosts]).toEqual([null, []]);
  });

  it('keeps someone whose channel was not read yet, last', () => {
    const waiting = resolveDawah(
      {
        ...content,
        scholars: [
          { id: 'new', name: { ar: 'جديد', en: 'New' }, bio: {}, channels: [own('n')] },
          ...content.scholars,
        ],
      },
      false,
    );
    const last = frontOf(waiting).sources.at(-1);
    expect(last).toMatchObject({ videos: 0, latest: null });
    expect(frontOf(waiting).sources.map((each) => each.id)).toContain('new');
    const page = profileOf(waiting, 'new');
    expect([page?.total, page?.latest, page?.videos]).toEqual([0, null, []]);
    // Its name isn't known yet: the owner's stands for it.
    expect(page?.channels).toMatchObject([{ id: channel('n'), title: 'جديد' }]);
  });

  it("has a list's newest video stand for it, and the channel that is on", () => {
    expect(entry('shared-show')).toMatchObject({ cover: video('s2'), on: channel('s') });
    expect(entry('PLbook-on-a')).toMatchObject({ cover: video('b1'), on: channel('b') });
  });

  it('finds people by name, however it is spelled, and by every word asked for', () => {
    const name = { ar: 'أحمد عامر', en: 'Ahmed Amer' };
    for (const query of ['احمد', 'amer AHMED', 'عامر']) expect(isNamed(name, query)).toBe(true);
    for (const query of ['', '  ', 'ahmed samir']) expect(isNamed(name, query)).toBe(false);
  });

  it('counts a video as of a type by itself, by a list it is in, or as a Short', () => {
    const lists = listsByVideo(library);
    const are = (type: Parameters<typeof isOfType>[2]) =>
      library.videos.filter((v, at) => isOfType(v, lists.get(at), type)).map((v) => v.id);
    expect(are('short')).toEqual(library.videos.filter(isShort).map((v) => v.id));
    for (const type of ['book-explanation', 'podcast'] as const)
      expect(are(type)).toEqual(
        searchDawah(library, '', { scholar: null, type }).videos.map(
          (at) => library.videos[at]?.id,
        ),
      );
    expect(are('book-explanation')).toContain(video('b1'));
  });
});

describe('addresses', () => {
  it("holds a scholar's tab, search, channel and order", () => {
    const filters = { tab: 'short', channel: channel('a'), oldest: true } as const;
    const href = profileHref('first', ' شرح ', filters);
    expect(href.startsWith('/dawah/scholars/first/?tab=short&q=')).toBe(true);
    expect(readProfile(new URLSearchParams(href.split('?')[1]))).toEqual({ query: 'شرح', filters });
    expect(profileHref('first', '', NO_PROFILE_FILTERS)).toBe('/dawah/scholars/first/');
    expect(readProfile(new URLSearchParams('tab=other')).filters).toEqual(NO_PROFILE_FILTERS);
  });

  it('holds a search and its filters, and nothing it does not know', () => {
    const href = hubHref(' شرح ', { scholar: 'first', type: 'book-explanation' });
    expect(readHub(new URLSearchParams(href.split('?')[1]))).toEqual({
      query: 'شرح',
      filters: { scholar: 'first', type: 'book-explanation', view: null },
    });
    expect(hubHref('', NO_FILTERS)).toBe('/dawah/');
    // Who there is to follow is a view of its own, until something is asked for.
    expect(hubHref('', { view: 'discover' })).toBe('/dawah/?view=discover');
    expect(hubHref('شرح', { view: 'discover' })).not.toContain('view');
    expect(readHub(new URLSearchParams('view=discover')).filters.view).toBe('discover');
    expect(readHub(new URLSearchParams('view=other')).filters.view).toBeNull();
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
  via: complete ? 'api' : 'feed',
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
    expect(next.catalog.via).toBe('feed');
    // What came from the API is as old as the last time the API was asked.
    expect(next.catalog).toMatchObject({ api: '2026-12-22', complete: '2026-12-22' });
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

  it('has everyone the owner chose, and something of each whose channel was read', () => {
    const { catalogs, scholars, shows } = readContent();
    const read = new Set(catalogs.filter((c) => c.videos.length > 0).map((c) => c.source.id));
    const real = getDawah();
    const { sources } = frontOf(real);
    // Waiting for a channel's export stops nothing: its owner is there, and says so.
    for (const { id } of scholars)
      expect(
        sources.find((s) => s.id === id),
        id,
      ).toBeDefined();
    for (const { id, channels } of [...scholars, ...shows])
      if (channels.some((channel) => read.has(channel.id)))
        expect(sources.find((s) => s.id === id)?.videos, id).toBeGreaterThan(0);
    // A podcast with a channel of its own is on the page of each of its hosts.
    for (const { id, hosts } of shows) {
      const show = real.lists.find((l) => l.id === id);
      if (show) expect(new Set(show.scholars), id).toEqual(new Set(hosts));
    }
    expect(shows.find((s) => s.id === 'waie')?.hosts).toContain('ahmed-amer');
    expect(shows.find((s) => s.id === 'eh-el-moshkla')?.hosts).toContain('mohamed-elghaleez');
  });
});
