import file from '@content/reciters.json';
import surahFile from '@content/surahs.json';
import { describe, expect, it } from 'vitest';
import { sanitizeSession, serializeSession } from '@/lib/audio/session';
import { sanitizePreferences } from '@/lib/preferences';
import {
  adjacentSurah,
  canFindAyah,
  canFollow,
  coversSurah,
  everyAyahUrl,
  hasTimings,
  parseRanges,
  type Recitation,
  sanitizeRecitation,
  surahFileUrl,
} from '@/lib/reciters';
import {
  defaultRecitation,
  findRecitation,
  followableAlternative,
  recitations,
  recitationsFor,
  resolveRecitation,
} from '@/lib/reciters-catalog';

const data = file as unknown as { default: string; recitations: Recitation[] };

describe('content/reciters.json', () => {
  it('starts with the default recitation, Mishary Alafasy (owner decision)', () => {
    expect(data.default).toBe('mishary-alafasy/r1');
    expect(recitations[0]?.code).toBe('mishary-alafasy/r1');
    expect(defaultRecitation.reciter.code).toBe('mishary-alafasy');
    expect(defaultRecitation.everyAyah).toBe('Alafasy_128kbps');
  });

  it('lists only well-formed recitations, each once, with timings only for Surahs they cover', () => {
    const codes = new Set<string>();
    for (const r of recitations) {
      expect(sanitizeRecitation(r), r.code).toEqual(r);
      expect(codes.has(r.code), r.code).toBe(false);
      codes.add(r.code);
      const covered = parseRanges(r.surahs);
      expect(covered.size, r.code).toBeGreaterThan(0);
      for (const n of parseRanges(r.timed)) expect(covered.has(n), `${r.code} ${n}`).toBe(true);
      for (const n of covered) expect(n >= 1 && n <= 114, `${r.code} ${n}`).toBe(true);
    }
    expect(recitations.length).toBeGreaterThan(200);
  });

  it('marks VBR recordings, none of them matched to per-Ayah files', () => {
    const vbr = recitations.filter((r) => r.vbr);
    // 25 of 236 at the snapshot of 2026-12-13; a refresh may change the count, not the rule.
    expect(vbr.length).toBeGreaterThan(0);
    expect(vbr.filter((r) => r.everyAyah)).toEqual([]);
    expect(defaultRecitation.vbr).toBeUndefined();
  });
});

describe('ranges and coverage', () => {
  it('parses ranges', () => {
    expect([...parseRanges('1-3,7,110-112')]).toEqual([1, 2, 3, 7, 110, 111, 112]);
    expect(parseRanges('').size).toBe(0);
  });

  const partial: Recitation = {
    ...defaultRecitation,
    code: 'test-reciter/r1',
    surahs: '1,67-70,112',
    timed: '67,112',
    everyAyah: undefined,
  };

  it('knows which Surahs a recording covers and can follow', () => {
    expect(coversSurah(partial, 68)).toBe(true);
    expect(coversSurah(partial, 2)).toBe(false);
    expect(hasTimings(partial, 67)).toBe(true);
    expect(canFollow(partial, 68)).toBe(false);
    expect(canFollow({ ...partial, everyAyah: 'Alafasy_128kbps' }, 68)).toBe(true);
    expect(canFollow({ ...partial, everyAyah: 'Alafasy_128kbps' }, 2)).toBe(false);
  });

  it('goes straight to an Ayah only where it can find it exactly (not in a VBR file)', () => {
    expect(canFindAyah(partial, 67)).toBe(true);
    expect(canFindAyah(partial, 68)).toBe(false);
    expect(canFindAyah({ ...partial, vbr: true }, 67)).toBe(false);
    // Still followed, from the start of the file.
    expect(canFollow({ ...partial, vbr: true }, 67)).toBe(true);
    expect(canFindAyah({ ...partial, everyAyah: 'Alafasy_128kbps' }, 68)).toBe(true);
  });

  it('finds the next and previous Surah the recording covers', () => {
    expect(adjacentSurah(partial, 70, 1)).toBe(112);
    expect(adjacentSurah(partial, 112, 1)).toBeNull();
    expect(adjacentSurah(partial, 67, -1)).toBe(1);
    expect(adjacentSurah(partial, 1, -1)).toBeNull();
  });

  it('builds file URLs from codes, never from numeric ids', () => {
    expect(surahFileUrl(defaultRecitation, 1)).toBe('https://server8.mp3quran.net/afs/001.mp3');
    expect(everyAyahUrl('Alafasy_128kbps', 67, 3)).toBe(
      'https://everyayah.com/data/Alafasy_128kbps/067003.mp3',
    );
    expect(everyAyahUrl('Alafasy_128kbps', 67, 0)).toBe(
      'https://everyayah.com/data/Alafasy_128kbps/bismillah.mp3',
    );
  });
});

describe('the catalog', () => {
  it('resolves a saved recitation, falling back to the default', () => {
    expect(resolveRecitation('mahmoud-husary/r1').reciter.code).toBe('mahmoud-husary');
    expect(resolveRecitation('gone/r9')).toBe(defaultRecitation);
    expect(resolveRecitation(null)).toBe(defaultRecitation);
  });

  it('lists the recitations of a Surah sorted by name in the interface language', () => {
    const list = recitationsFor(67, 'en');
    expect(list.every((r) => coversSurah(r, 67))).toBe(true);
    const names = list.map((r) => r.reciter.en);
    expect(names).toEqual([...names].sort(new Intl.Collator('en').compare));
  });

  it('offers a followable recording for one that is not: the same reciter first', () => {
    const minshawiTeaching = resolveRecitation('muhammad-minshawi/r3');
    expect(minshawiTeaching.code).toBe('muhammad-minshawi/r3');
    expect(canFollow(minshawiTeaching, 1)).toBe(false);
    const alternative = followableAlternative(minshawiTeaching, 1);
    expect(alternative?.reciter.code).toBe('muhammad-minshawi');
    expect(alternative && hasTimings(alternative, 1)).toBe(true);
  });

  it('offers, for a recording that lost its place, one that can find the Ayah exactly', () => {
    for (const r of recitations.filter((x) => x.vbr && x.timed)) {
      for (const surah of parseRanges(r.timed)) {
        const alternative = followableAlternative(r, surah);
        expect(alternative, `${r.code} ${surah}`).not.toBeNull();
        expect(alternative && canFindAyah(alternative, surah), `${r.code} ${surah}`).toBe(true);
      }
    }
  });

  it('finds a recitation by code, or nothing', () => {
    expect(findRecitation('mishary-alafasy/r1')).toBe(defaultRecitation);
    expect(findRecitation('gone/r9')).toBeNull();
  });
});

describe('saved player session', () => {
  const item = { recitation: defaultRecitation, surah: 67 };

  it('round-trips', () => {
    const session = {
      queue: [item, { recitation: defaultRecitation, surah: 68 }],
      index: 1,
      position: 42.5,
      ayah: null,
      volume: 0.6,
      muted: false,
      speed: 1.25,
      repeatRange: Number.POSITIVE_INFINITY,
      repeatVerse: 9,
    };
    expect(sanitizeSession(JSON.parse(serializeSession(session)))).toEqual(session);
  });

  it('keeps the repeat counts, 1 to 9 or endless (saved as 0)', () => {
    const saved = JSON.parse(
      serializeSession({
        queue: [item],
        index: 0,
        position: 0,
        ayah: null,
        volume: 1,
        muted: false,
        speed: 1,
        repeatRange: Number.POSITIVE_INFINITY,
        repeatVerse: 4,
      }),
    );
    expect(saved.repeatRange).toBe(0);
    expect(saved.repeatVerse).toBe(4);
    const session = sanitizeSession(saved);
    expect(session.repeatRange).toBe(Number.POSITIVE_INFINITY);
    expect(session.repeatVerse).toBe(4);
    // A session saved before the counts (repeat, autoAdvance) plays each once.
    const before = sanitizeSession({
      v: 1,
      queue: [item],
      index: 0,
      repeat: 'surah',
      autoAdvance: true,
    });
    expect(before.repeatRange).toBe(1);
    expect(before.repeatVerse).toBe(1);
    expect('repeat' in before).toBe(false);
  });

  it('keeps the VBR mark of a saved recording', () => {
    const vbr = recitations.find((r) => r.vbr) as Recitation;
    const session = sanitizeSession({ v: 1, queue: [{ recitation: vbr, surah: 1 }], index: 0 });
    expect(session.queue[0]?.recitation.vbr).toBe(true);
    expect(sanitizeRecitation({ ...vbr, vbr: false })?.vbr).toBeUndefined();
    expect(sanitizeRecitation({ ...vbr, vbr: 'yes' })).toBeNull();
  });

  it('drops anything malformed, and never throws', () => {
    const bad = {
      v: 1,
      queue: [
        item,
        { recitation: { ...defaultRecitation, audio: 'https://evil.example/' }, surah: 1 },
        { recitation: defaultRecitation, surah: 115 },
      ],
      index: 7,
      position: -3,
      volume: 4,
      speed: 3,
      repeatRange: 10,
      repeatVerse: -1,
    };
    const session = sanitizeSession(bad);
    expect(session.queue).toEqual([item]);
    expect(session.index).toBe(0);
    expect(session.position).toBe(0);
    expect(session.volume).toBe(1);
    expect(session.speed).toBe(1);
    expect(session.repeatRange).toBe(1);
    expect(session.repeatVerse).toBe(1);
    for (const value of [null, 'x', 42, { v: 2, queue: [item] }]) {
      expect(sanitizeSession(value).queue).toEqual([]);
    }
  });
});

describe('the recitation preference', () => {
  it('keeps a well-formed code and drops anything else', () => {
    expect(sanitizePreferences({ recitation: 'mahmoud-husary/r1' }).recitation).toBe(
      'mahmoud-husary/r1',
    );
    for (const value of ['../../x', 42, 'mahmoud-husary', '']) {
      expect(sanitizePreferences({ recitation: value }).recitation).toBeNull();
    }
  });
});

it('every Surah has an Ayah count for the engine', () => {
  const surahs = (surahFile as { surahs: { ayahCount: number }[] }).surahs;
  expect(surahs).toHaveLength(114);
  expect(surahs.reduce((sum, s) => sum + s.ayahCount, 0)).toBe(6236);
});
