import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getSurahText } from '../src/lib/quran';
import { bannerSvg } from '../src/lib/share/banner';
import {
  ayahSign,
  type CardGroup,
  cardGroups,
  evenLines,
  fillLines,
  fitText,
  LINE_HEIGHT,
  piecesOf,
} from '../src/lib/share/layout';
import { findFrame, frameHeader, id3Length, mp3Part, readStart } from '../src/lib/share/mp3';
import { type Sample, writeMp4 } from '../src/lib/share/mp4';
import { PALETTES } from '../src/lib/share/palettes';
import { quoteAyahs } from '../src/lib/share/text';
import { eased, WAVE_BARS, waveOf } from '../src/lib/share/wave';
import { contrastRatio as contrast } from './lib/contrast';

/** A stand-in for the face's measurements: marks have no width, everything else half an em. */
const measure = (text: string) =>
  Array.from(text).filter((c) => !/[\u064b-\u065f\u0670\u06d6-\u06ed]/.test(c)).length * 0.5;

/** The words of a card's lines, as they are drawn, put back together. */
const drawn = (lines: readonly CardGroup[][]) =>
  lines
    .flat()
    .flatMap((group) => group.tokens)
    .filter(({ token }) => token.kind === 'word')
    .map(({ token }) => token.text)
    .reduce(
      (all, text) => (all === '' || text.startsWith(' ') ? all + text : `${all} ${text}`),
      '',
    );

/** Every Ayah as the reader shows it (the Bismillah heading split off). */
const quran = Array.from({ length: 114 }, (_, i) =>
  getSurahText(i + 1).ayahs.map((text, n) => ({ surah: i + 1, ayah: n + 1, text })),
).flat();

describe('the text on a share card', () => {
  it('is Tanzil’s, character for character, for every Ayah', () => {
    const hash = createHash('sha256');
    const original = createHash('sha256');
    let count = 0;
    for (const { ayah, text } of quran) {
      const measured = cardGroups([{ number: ayah, text }], measure);
      hash.update(`${drawn(fillLines(measured, 12))}\n`);
      original.update(`${text}\n`);
      count++;
    }
    expect(count).toBe(6236);
    expect(hash.digest('hex')).toBe(original.digest('hex'));
  });

  it('keeps a pause mark with its word and the sign with the last word', () => {
    const { groups } = cardGroups([{ number: 2, text: 'ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى' }], measure);
    const texts = groups.map((group) => group.tokens.map(({ token }) => token.text));
    expect(texts).toContainEqual(['رَيْبَ', ' ۛ']);
    expect(texts.at(-1)).toEqual(['هُدًى', ayahSign(2)]);
  });

  it('fills even lines, no wider than asked, and shrinks to fit or says it can’t', () => {
    const long = quran.find((a) => a.surah === 2 && a.ayah === 282);
    const measured = cardGroups([{ number: 282, text: long?.text ?? '' }], measure);
    const width = (line: CardGroup[]) => piecesOf(line, measured.gap).width;
    const filled = fillLines(measured, 40);
    const even = evenLines(measured, 40);
    expect(even).toHaveLength(filled.length);
    for (const line of [...filled, ...even]) expect(width(line)).toBeLessThanOrEqual(40 + 1e-9);
    const spread = (lines: CardGroup[][]) =>
      Math.max(...lines.map(width)) - Math.min(...lines.map(width));
    expect(spread(even)).toBeLessThanOrEqual(spread(filled));
    const room = { width: 940, height: 1010, min: 10, max: 92 };
    const fit = fitText(measured, room);
    expect(fit && fit.lines.length * LINE_HEIGHT * fit.size).toBeLessThanOrEqual(1010);
    expect(fit?.width).toBeLessThanOrEqual(940);
    expect(fitText(measured, { ...room, min: 80 })).toBeNull();
  });

  it('reads on both palettes', () => {
    for (const colors of Object.values(PALETTES)) {
      expect(contrast(colors.ink, colors.ground)).toBeGreaterThanOrEqual(7);
      expect(contrast(colors.ink, colors.cartouche)).toBeGreaterThanOrEqual(7);
      expect(contrast(colors.quiet, colors.ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.sign, colors.cartouche)).toBeGreaterThanOrEqual(4.5);
      // A video's words, told apart by their own colour: recited, being recited, and still to come
      // (dimmed, and as large text still 3:1 on the card).
      expect(contrast(colors.played, colors.ground)).toBeGreaterThanOrEqual(7);
      expect(contrast(colors.now, colors.ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.ahead, colors.ground)).toBeGreaterThanOrEqual(3);
      expect(contrast(colors.played, colors.ahead)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('the quotation', () => {
  it('puts the Ayahs, unchanged, between Quranic brackets with their reference', () => {
    const eight = quran.find((a) => a.surah === 2 && a.ayah === 8)?.text ?? '';
    const nine = quran.find((a) => a.surah === 2 && a.ayah === 9)?.text ?? '';
    expect(quoteAyahs([{ number: 8, text: eight }], 'Al-Baqara: 8')).toBe(
      `﴿${eight}﴾ [Al-Baqara: 8]`,
    );
    expect(
      quoteAyahs(
        [
          { number: 8, text: eight },
          { number: 9, text: nine },
        ],
        'البقرة: ٨–٩',
      ),
    ).toBe(`﴿${eight} ۝٨ ${nine}﴾ [البقرة: ٨–٩]`);
  });
});

describe('the banner', () => {
  it('holds the Surah’s calligraphy as it is, at every width', () => {
    const title = readFileSync('public/surah-names/002.svg', 'utf8');
    const outline = /<path d="[^"]+"/.exec(title)?.[0] ?? 'none';
    for (const [width, height] of [
      [1396, 156],
      [960, 126],
    ] as const) {
      const svg = bannerSvg({
        width,
        height,
        title,
        titleWidth: 7029,
        titleHeight: 3157,
        colors: PALETTES.light,
      });
      expect(svg).toContain(outline);
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
});

/** A constant-bitrate MP3's frames, empty but with real headers: 128 kbps, 44.1 kHz, stereo. */
function mp3(frames: number, { tag = 0, info = false } = {}): Uint8Array {
  const parts: Uint8Array[] = [];
  if (tag) {
    const id3 = new Uint8Array(tag);
    id3.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, (tag - 10) >> 7, (tag - 10) & 0x7f]);
    parts.push(id3);
  }
  let written = 0;
  const count = frames + (info ? 1 : 0);
  for (let i = 0; i < count; i++) {
    // 417.96 bytes to a frame: one in most has a byte of padding.
    const exact = ((i + 1) * 144 * 128000) / 44100;
    const pad = Math.floor(exact) - written > 417 ? 1 : 0;
    const frame = new Uint8Array(417 + pad);
    frame.set([0xff, 0xfb, 0x90 | (pad << 1), 0]);
    if (info && i === 0) frame.set([0x49, 0x6e, 0x66, 0x6f], 36);
    else new DataView(frame.buffer).setUint32(200, i - (info ? 1 : 0));
    written += frame.length;
    parts.push(frame);
  }
  return Uint8Array.from(parts.flatMap((part) => [...part]));
}

describe('the part of an MP3 that holds an Ayah', () => {
  it('reads frame headers and tags', () => {
    const file = mp3(4, { tag: 300 });
    expect(id3Length(file)).toBe(300);
    expect(frameHeader(file, 300)).toMatchObject({
      bitrate: 128000,
      sampleRate: 44100,
      samples: 1152,
      length: 417,
      mono: false,
    });
    expect(frameHeader(file, 0)).toBeNull();
    expect(findFrame(file, 0)).toBe(300);
    expect(readStart(file.slice(300), 300)?.audio).toBe(300);
    const vbr = mp3(4, { info: true });
    vbr.set([0x58, 0x69, 0x6e, 0x67], 36);
    expect(readStart(vbr, 0)).toBeNull();
  });

  it.each([
    ['answers with the part', true],
    ['sends the whole file', false],
  ])('finds the right frame when the server %s', async (_, ranges) => {
    const file = mp3(3000, { tag: 1200, info: true });
    const sent: number[] = [];
    const fetched = globalThis.fetch;
    globalThis.fetch = (async (_url: string, init?: RequestInit) => {
      const range = /bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('range') ?? '');
      if (!ranges || !range) return new Response(Uint8Array.from(file), { status: 200 });
      const body = file.slice(Number(range[1]), Number(range[2]) + 1);
      sent.push(body.length);
      return new Response(body, { status: 206 });
    }) as typeof fetch;
    try {
      const part = await mp3Part('x', 40, 42, new AbortController().signal);
      const number = new DataView(part.bytes.buffer).getUint32(200);
      const second = (number * 1152) / 44100;
      expect(part.from).toBeCloseTo(second, 6);
      expect(second).toBeLessThan(40);
      expect(second).toBeGreaterThan(39.5);
      expect(part.bytes.length).toBeGreaterThan(2 * 16000);
      // Two seconds of a 78-second file, not all of it.
      if (ranges) expect(sent.reduce((a, b) => a + b, 0)).toBeLessThan(65_000);
    } finally {
      globalThis.fetch = fetched;
    }
  });
});

describe('a video’s waveform', () => {
  /** Bursts of voice with silences between them, the last half as loud: a hard case to draw smoothly. */
  const voice = Float32Array.from({ length: 48_000 }, (_, i) =>
    i % 8000 < 5000 ? (i < 40_000 ? 0.4 : 0.2) * Math.sin(i / 5) : 0,
  );

  it('follows how loud the sound is, no bar jumping away from its neighbours', () => {
    const wave = waveOf(voice);
    expect(wave).toHaveLength(WAVE_BARS);
    const at = (sample: number) => wave[Math.floor((sample / voice.length) * WAVE_BARS)] ?? 0;
    expect(at(18_500)).toBeGreaterThan(0.9);
    expect(at(22_500)).toBe(0);
    // Half as loud: 6 of the 22 decibels lower.
    expect(at(42_500)).toBeCloseTo((1 - 6.02 / 22) ** 1.6, 1);
    for (const level of wave) {
      expect(level).toBeGreaterThanOrEqual(0);
      expect(level).toBeLessThanOrEqual(1);
    }
    // Even from full voice into silence, in one sample, the bars go down in steps.
    const steps = wave.slice(1).map((level, i) => Math.abs(level - (wave[i] ?? 0)));
    expect(Math.max(...steps)).toBeLessThan(0.45);
  });

  it('is flat in silence, however short', () => {
    expect(waveOf(new Float32Array(1000), 5)).toEqual([0, 0, 0, 0, 0]);
    expect(waveOf(new Float32Array(3), 5)).toEqual([0, 0, 0, 0, 0]);
  });

  it('eases without a jolt', () => {
    expect([-1, 0, 0.5, 1, 2].map(eased)).toEqual([0, 0, 0.5, 1, 1]);
    expect(eased(0.01)).toBeLessThan(0.001);
  });
});

describe('the MP4 file', () => {
  const samples = (count: number, step: number, size: number, offset = 0): Sample[] =>
    Array.from({ length: count }, (_, i) => ({
      data: new Uint8Array(size).fill(i + 1 + offset),
      timestamp: i * step,
      duration: step,
      key: i % 30 === 0,
    }));
  const boxes = (bytes: Uint8Array, from = 0, to = bytes.length) => {
    const view = new DataView(bytes.buffer);
    const found: { type: string; from: number; to: number }[] = [];
    for (let at = from; at < to; ) {
      const size = view.getUint32(at);
      found.push({
        type: String.fromCharCode(...bytes.subarray(at + 4, at + 8)),
        from: at + 8,
        to: at + size,
      });
      at += size;
    }
    return found;
  };
  const inside = (bytes: Uint8Array, path: string[]) => {
    let range = { from: 0, to: bytes.length };
    for (const type of path) {
      const next = boxes(bytes, range.from, range.to).find((box) => box.type === type);
      if (!next) throw new Error(`no ${type}`);
      range = next;
    }
    return range;
  };

  it('has its index first, and every sample where the index says', () => {
    const video = samples(60, 1e6 / 30, 50);
    const audio = samples(100, 20_000, 7, 100);
    const file = writeMp4(
      {
        width: 1080,
        height: 1080,
        fps: 30,
        avcC: new Uint8Array([1, 100, 0, 40]),
        color: { primaries: 1, transfer: 13, matrix: 1, full: true },
        samples: video,
      },
      {
        codec: 'aac',
        sampleRate: 48000,
        channels: 2,
        bitrate: 128000,
        config: new Uint8Array([0x11, 0x90]),
        samples: audio,
      },
    );
    expect(boxes(file).map((box) => box.type)).toEqual(['ftyp', 'moov', 'mdat']);
    const moov = inside(file, ['moov']);
    const tracks = boxes(file, moov.from, moov.to).filter((box) => box.type === 'trak');
    expect(tracks).toHaveLength(2);
    const view = new DataView(file.buffer);
    for (const [i, track] of tracks.entries()) {
      const table = (type: string) => {
        let range = track;
        for (const step of ['mdia', 'minf', 'stbl', type])
          range = boxes(file, range.from, range.to).find((box) => box.type === step) ?? range;
        return range.from;
      };
      const all = i === 0 ? video : audio;
      expect(view.getUint32(table('stsz') + 8)).toBe(all.length);
      // Each chunk's samples, read back at the positions the index gives.
      const chunks = view.getUint32(table('stco') + 4);
      const runs = Array.from({ length: view.getUint32(table('stsc') + 4) }, (_, n) => ({
        first: view.getUint32(table('stsc') + 8 + n * 12),
        count: view.getUint32(table('stsc') + 12 + n * 12),
      }));
      let sample = 0;
      for (let chunk = 1; chunk <= chunks; chunk++) {
        let at = view.getUint32(table('stco') + 8 + (chunk - 1) * 4);
        const count = runs.findLast((run) => run.first <= chunk)?.count ?? 0;
        for (let n = 0; n < count; n++, sample++) {
          const { data } = all[sample] as Sample;
          expect(file.slice(at, at + data.length)).toEqual(data);
          at += data.length;
        }
      }
      expect(sample).toBe(all.length);
    }
  });
});
