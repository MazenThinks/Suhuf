import { describe, expect, it } from 'vitest';
import featured from '../content/featured.json';
import catalog from '../content/reciters.json';
import {
  coverageOf,
  followingOf,
  getFeaturedReciters,
  getReciter,
  getReciters,
  summarize,
} from '../src/lib/reciter-library';
import {
  groupByInitial,
  initialOf,
  matchesReciter,
  parseReciterQuery,
  sortReciters,
} from '../src/lib/reciter-search';
import type { Recitation } from '../src/lib/reciters';

const recitations = (catalog as unknown as { recitations: Recitation[] }).recitations;

const recording = (overrides: Partial<Recitation>): Recitation => ({
  code: 'test-reciter/r1',
  reciter: { code: 'test-reciter', ar: 'قارئ', en: 'Reciter' },
  style: 'murattal',
  audio: 'https://server.mp3quran.net/test/',
  surahs: '1-114',
  timed: '1-114',
  ...overrides,
});

describe('reciters library', () => {
  it('groups every recording under its reciter, once', () => {
    const reciters = getReciters();
    expect(reciters.length).toBe(new Set(recitations.map((r) => r.reciter.code)).size);
    const listed = reciters.flatMap((entry) => entry.recordings.map((r) => r.code));
    expect(listed.sort()).toEqual(recitations.map((r) => r.code).sort());
  });

  it('keeps one name per reciter and an address-safe code', () => {
    for (const entry of getReciters()) {
      expect(entry.code).toMatch(/^[a-z0-9-]+$/);
      for (const r of entry.recordings) {
        expect(r.reciter).toEqual({ code: entry.code, ar: entry.ar, en: entry.en });
      }
    }
  });

  it('orders a reciter’s recordings r1, r2, …', () => {
    const minshawi = getReciter('muhammad-minshawi');
    expect(minshawi?.recordings.map((r) => r.code)).toEqual([
      'muhammad-minshawi/r1',
      'muhammad-minshawi/r2',
      'muhammad-minshawi/r3',
      'muhammad-minshawi/r4',
    ]);
    expect(getReciter('no-such-reciter')).toBeNull();
  });

  it('lists the featured reciters in the owner’s order, Alafasy first, each once', () => {
    const list = getFeaturedReciters();
    expect(list.map((entry) => entry.code)).toEqual(featured.reciters);
    expect(list[0]?.code).toBe('mishary-alafasy');
    expect(new Set(featured.reciters).size).toBe(featured.reciters.length);
  });

  it('labels how each recording can be followed', () => {
    expect(followingOf(recording({}))).toBe('exact');
    expect(followingOf(recording({ timed: '' }))).toBe('none');
    expect(followingOf(recording({ timed: '', everyAyah: 'Folder' }))).toBe('exact');
    expect(followingOf(recording({ timed: '1-100' }))).toBe('some');
    expect(followingOf(recording({ timed: '1-100', everyAyah: 'Folder' }))).toBe('exact');
    expect(followingOf(recording({ vbr: true }))).toBe('start');
    expect(followingOf(recording({ vbr: true, timed: '' }))).toBe('none');
    // Only the Surahs a recording covers count.
    expect(followingOf(recording({ surahs: '1,78-114', timed: '1,78-114' }))).toBe('exact');
    expect(coverageOf(recording({ surahs: '1-10', timed: '1-5' }))).toEqual({
      surahs: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      followed: 5,
    });
  });

  it('summarizes a reciter by the best of their recordings', () => {
    const maher = getReciter('maher-muaiqly');
    if (!maher) throw new Error('maher-muaiqly is in the catalog');
    expect(summarize(maher)).toEqual({
      code: 'maher-muaiqly',
      ar: maher.ar,
      en: maher.en,
      styles: ['murattal', 'muallim', 'mujawwad'],
      following: 'exact',
      surahCount: 114,
      recordings: maher.recordings.length,
    });
    expect(maher.recordings.length).toBeGreaterThan(1);
    const counts = getReciters().map(summarize);
    expect(counts.every((s) => s.surahCount >= 1 && s.surahCount <= 114)).toBe(true);
  });
});

describe('finding reciters', () => {
  const alafasy = { code: 'mishary-alafasy', ar: 'مشاري العفاسي', en: 'Mishary Alafasi' };
  const sudais = { code: 'abdulrahman-sudais', ar: 'عبدالرحمن السديس', en: 'Abdulrahman Alsudaes' };
  const matches = (reciter: typeof alafasy, query: string) =>
    matchesReciter(reciter, parseReciterQuery(query));

  it('matches spellings in Latin letters, by name or code', () => {
    for (const query of ['alafasy', 'Alafasi', 'mishary', 'MISHARI ALAFASY', 'afasi']) {
      expect(matches(alafasy, query), query).toBe(true);
    }
    for (const query of ['sudais', 'Sudaes', 'abdul rahman sudais', 'abdulrahman']) {
      expect(matches(sudais, query), query).toBe(true);
    }
    expect(matches(alafasy, 'sudais')).toBe(false);
    expect(matches(alafasy, 'mishary sudais')).toBe(false);
  });

  it('matches Arabic without marks or letter variants, word by word', () => {
    for (const query of ['العفاسي', 'عفاسي', 'مشارى', 'مشاري العفاسي', 'مُشاري']) {
      expect(matches(alafasy, query), query).toBe(true);
    }
    expect(matches(sudais, 'السديس عبدالرحمن')).toBe(true);
    expect(matches(alafasy, 'السديس')).toBe(false);
  });

  it('matches everyone for an empty query', () => {
    expect(parseReciterQuery('   ')).toBeNull();
    expect(matches(alafasy, '')).toBe(true);
  });

  it('sorts and groups by the first letter in the interface language', () => {
    const all = getReciters();
    for (const locale of ['ar', 'en'] as const) {
      const groups = groupByInitial(all, locale);
      const initials = groups.map((g) => g.initial);
      expect(new Set(initials).size, `${locale}: each letter once`).toBe(initials.length);
      expect(groups.flatMap((g) => g.reciters)).toEqual(sortReciters(all, locale));
      for (const group of groups) {
        for (const reciter of group.reciters)
          expect(initialOf(reciter, locale)).toBe(group.initial);
      }
    }
    expect(initialOf(alafasy, 'en')).toBe('M');
    expect(initialOf(alafasy, 'ar')).toBe('م');
    expect(initialOf({ code: 'x', ar: 'أحمد', en: 'Ahmad' }, 'ar')).toBe('ا');
  });
});
