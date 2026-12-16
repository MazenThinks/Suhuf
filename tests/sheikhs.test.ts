import { describe, expect, it } from 'vitest';
import { coversSurah, type Recitation } from '@/lib/reciters';
import { recitations } from '@/lib/reciters-catalog';
import { followingIn, preferredRecording, recordingNames, sheikhsOf } from '@/lib/sheikhs';

const make = (code: string, style: Recitation['style'], extra: Partial<Recitation> = {}) =>
  ({
    code,
    reciter: { code: code.split('/')[0] as string, ar: 'ع', en: code.split('/')[0] as string },
    style,
    audio: `https://example.org/${code}/`,
    surahs: '1-114',
    timed: '',
    ...extra,
  }) as Recitation;

describe('sheikhs', () => {
  it('groups the catalog by person, every recording once, none named with its style', () => {
    const sheikhs = sheikhsOf(recitations);
    expect(sheikhs.reduce((n, s) => n + s.recordings.length, 0)).toBe(recitations.length);
    expect(new Set(sheikhs.map((s) => s.code)).size).toBe(sheikhs.length);
    for (const sheikh of sheikhs) {
      for (const r of sheikh.recordings) expect(r.reciter.code).toBe(sheikh.code);
    }
    const minshawi = sheikhs.find((s) => s.code === 'muhammad-minshawi');
    expect(minshawi?.recordings.length).toBeGreaterThan(1);
    expect(new Set(minshawi?.recordings.map((r) => r.style)).size).toBeGreaterThan(1);
  });

  it('keeps only the recordings of a Surah, and the Sheikhs who have one', () => {
    const shuraimi = sheikhsOf(recitations).find((s) => s.code === 'khalid-shuraimi');
    expect(shuraimi).toBeDefined();
    const covers = (n: number) => shuraimi?.recordings.some((r) => coversSurah(r, n));
    const missing = Array.from({ length: 114 }, (_, i) => i + 1).find((n) => !covers(n));
    const covered = Array.from({ length: 114 }, (_, i) => i + 1).find((n) => covers(n));
    if (!missing || !covered) throw new Error('khalid-shuraimi should cover some Surahs, not all');
    expect(sheikhsOf(recitations, missing).some((s) => s.code === 'khalid-shuraimi')).toBe(false);
    const there = sheikhsOf(recitations, covered).find((s) => s.code === 'khalid-shuraimi');
    for (const r of there?.recordings ?? []) expect(coversSurah(r, covered)).toBe(true);
  });

  it('orders a Sheikh’s recordings as mp3quran numbers them (r2 before r10)', () => {
    const [sheikh] = sheikhsOf([make('a/r10', 'murattal'), make('a/r2', 'mujawwad')]);
    expect(sheikh?.recordings.map((r) => r.code)).toEqual(['a/r2', 'a/r10']);
  });

  it('prefers the style listened to before, then the recording best followed', () => {
    const plain = make('a/r1', 'murattal');
    const timed = make('a/r2', 'murattal', { timed: '1-114' });
    const vbr = make('a/r3', 'mujawwad', { timed: '1-114', vbr: true });
    const [sheikh] = sheikhsOf([plain, timed, vbr]);
    if (!sheikh) throw new Error('no sheikh');
    expect(followingIn(plain, 1)).toBe('none');
    expect(followingIn(vbr, 1)).toBe('start');
    expect(followingIn(timed, 1)).toBe('exact');
    expect(preferredRecording(sheikh, 1)?.code).toBe('a/r2');
    expect(preferredRecording(sheikh, 1, 'mujawwad')?.code).toBe('a/r3');
    expect(preferredRecording(sheikh, 1, 'muallim')?.code).toBe('a/r2');
  });

  it('numbers recordings only when a style repeats', () => {
    const names = recordingNames([
      make('a/r1', 'murattal'),
      make('a/r2', 'mujawwad'),
      make('a/r3', 'murattal'),
    ]);
    expect(names.get('a/r1')).toEqual({ style: 'murattal', number: 1 });
    expect(names.get('a/r2')).toEqual({ style: 'mujawwad', number: null });
    expect(names.get('a/r3')).toEqual({ style: 'murattal', number: 2 });
  });
});
