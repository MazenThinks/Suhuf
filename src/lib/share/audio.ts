import { timingOf } from '@/lib/audio/sync';
import { fetchTimings } from '@/lib/audio/timings';
import {
  canFindAyah,
  coversSurah,
  everyAyahUrl,
  hasTimings,
  type Recitation,
  surahFileUrl,
} from '@/lib/reciters';
import { mp3Part } from './mp3';
import { fetchWords, type SurahWords } from './word-times';

/**
 * The recitation of some Ayahs as samples, for a video's sound (the owner's twenty-first pass): the
 * listener's own recording, cut at the published timings, or its per-Ayah files, one after another.
 * Nothing is estimated: a recording that can't be cut exactly isn't offered (canExport).
 */

export const SAMPLE_RATE = 48000;
/** The longest video, in seconds. */
export const LONGEST = 180;

export class TooLongError extends Error {}

export type AyahSound = {
  /** Two channels at SAMPLE_RATE. */
  channels: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];
  /** When each Ayah begins, in seconds. */
  starts: { ayah: number; at: number }[];
  duration: number;
  /** Each Ayah's words, where the recording's word times are published (word-times.ts). */
  words?: SurahWords;
};

/** Whether a video can have this recording's sound for a Surah's Ayahs. */
export const canExport = (r: Recitation, surah: number) => canFindAyah(r, surah);

const decode = (bytes: ArrayBuffer) =>
  new OfflineAudioContext(2, 1, SAMPLE_RATE).decodeAudioData(bytes);

/** A decoded piece from `from` to `to` seconds, as two channels, its edges eased over 6 ms. */
function cut(buffer: AudioBuffer, from: number, to: number): AyahSound['channels'] {
  const start = Math.max(0, Math.round(from * SAMPLE_RATE));
  const end = Math.min(buffer.length, Math.round(to * SAMPLE_RATE));
  const channel = (n: number) => {
    const samples = buffer
      .getChannelData(Math.min(n, buffer.numberOfChannels - 1))
      .slice(start, end);
    const ease = Math.min(288, samples.length >> 1);
    for (let i = 0; i < ease; i++) {
      samples[i] = (samples[i] as number) * (i / ease);
      const j = samples.length - 1 - i;
      samples[j] = (samples[j] as number) * (i / ease);
    }
    return samples;
  };
  return [channel(0), channel(1)];
}

function joined(pieces: AyahSound['channels'][]): AyahSound['channels'] {
  const length = pieces.reduce((sum, [left]) => sum + left.length, 0);
  const all = [new Float32Array(length), new Float32Array(length)] as AyahSound['channels'];
  let at = 0;
  for (const [left, right] of pieces) {
    all[0].set(left, at);
    all[1].set(right, at);
    at += left.length;
  }
  return all;
}

async function fromTimings(
  r: Recitation,
  surah: number,
  from: number,
  to: number,
  signal: AbortSignal,
): Promise<AyahSound> {
  // The player may be fetching the same timings, and give up on them: then once more.
  const timings = await fetchTimings(r.code, surah).catch(() => fetchTimings(r.code, surah));
  const first = timingOf(timings, from);
  const last = timingOf(timings, to);
  if (!first || !last) throw new Error('share: no timings');
  const start = first.start / 1000;
  const end = last.end / 1000;
  if (end - start > LONGEST) throw new TooLongError();
  const [part, words] = await Promise.all([
    mp3Part(surahFileUrl(r, surah), start, end, signal),
    fetchWords(r, surah, from, to),
  ]);
  const buffer = await decode(part.bytes.buffer);
  const channels = cut(buffer, start - part.from, end - part.from);
  return {
    channels,
    starts: timings
      .filter((t) => t.ayah >= from && t.ayah <= to)
      .map((t) => ({ ayah: t.ayah, at: t.start / 1000 - start })),
    duration: channels[0].length / SAMPLE_RATE,
    words: new Map(
      [...(words ?? [])].map(([ayah, times]) => [
        ayah,
        times.map((word) => ({ ...word, start: word.start - start, end: word.end - start })),
      ]),
    ),
  };
}

async function fromFiles(
  folder: string,
  surah: number,
  from: number,
  to: number,
  signal: AbortSignal,
): Promise<AyahSound> {
  const pieces: AyahSound['channels'][] = [];
  const starts: AyahSound['starts'] = [];
  let at = 0;
  for (let ayah = from; ayah <= to; ayah++) {
    const response = await fetch(everyAyahUrl(folder, surah, ayah), { signal });
    if (!response.ok) throw new Error(`share: ${response.status} for the recording`);
    const buffer = await decode(await response.arrayBuffer());
    starts.push({ ayah, at });
    pieces.push(cut(buffer, 0, buffer.duration));
    at += buffer.duration;
    if (at > LONGEST) throw new TooLongError();
  }
  const channels = joined(pieces);
  return { channels, starts, duration: channels[0].length / SAMPLE_RATE };
}

/** The Ayahs' sound; TooLongError past LONGEST. */
export async function ayahSound(
  r: Recitation,
  surah: number,
  from: number,
  to: number,
  signal: AbortSignal,
): Promise<AyahSound> {
  if (!coversSurah(r, surah)) throw new Error('share: not in this recording');
  // As the player does: the recording's own file where its timings are published, else the files.
  if (hasTimings(r, surah) && !r.vbr) {
    try {
      return await fromTimings(r, surah, from, to, signal);
    } catch (error) {
      if (signal.aborted || error instanceof TooLongError || !r.everyAyah) throw error;
    }
  }
  if (!r.everyAyah) throw new Error('share: no exact Ayahs in this recording');
  return fromFiles(r.everyAyah, surah, from, to, signal);
}

/** How loud each of `count` equal parts is, from 0 to 1, against the loudest: a video's waveform. */
export function loudness(samples: Float32Array, count: number): number[] {
  const size = samples.length / count;
  const parts = Array.from({ length: count }, (_, i) => {
    const from = Math.floor(i * size);
    const to = Math.max(from + 1, Math.floor((i + 1) * size));
    let sum = 0;
    for (let j = from; j < to; j++) sum += (samples[j] ?? 0) ** 2;
    return Math.sqrt(sum / (to - from));
  });
  const most = Math.max(...parts, 1e-6);
  return parts.map((part) => part / most);
}
