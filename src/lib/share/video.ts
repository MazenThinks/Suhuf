import { wordGroups } from '@/lib/line-breaks';
import type { Bed, Stereo } from './ambience';
import { type AyahSound, SAMPLE_RATE, TooLongError } from './audio';
import { withBed } from './bed';
import { breathe } from './breathe';
import {
  type Card,
  type CardContent,
  type CardFooter,
  type CardShape,
  type CardTheme,
  canvasOf,
  contextOf,
  drawCard,
} from './card';
import type { Recited } from './layout';
import { type AudioTrack, type Sample, type VideoTrack, writeMp4 } from './mp4';
import { eased, WAVE_BARS, waveOf } from './wave';
import { fits } from './word-times';
import { estimateWords, recitedAt, voicedParts, type WordTime } from './words';

/**
 * A short video of some Ayahs (the owner's twenty-first pass): the share card, each Ayah shown while
 * it is recited (from the recording's exact timings or files, never a guess), over the reciter's
 * own sound, with a quiet waveform. Made in this browser and nowhere else: nothing is uploaded.
 *
 * Two ways, by what the browser has (videoSupport):
 * - its encoders (WebCodecs): faster than the recitation itself, in the background too, into a
 *   plain MP4 (H.264) with AAC sound, or Opus where the browser can't write AAC;
 * - its recorder (MediaRecorder), for the others: it records the card as it plays, silently, so it
 *   takes as long as the recitation, with the tab open.
 */

export const FPS = 30;
/** The card stays a moment after the last word. */
const TAIL_S = 0.7;
/** One Ayah fades out just before the next begins, which then fades in: never one over the other. */
const FADE_S = 0.2;
/** The words' colours pass from one to the next over this long. */
const WORD_S = 0.18;
/** The waveform's bars, and how wide the soft edge is between what has played and what hasn't. */
const WAVE = { pitch: 8, bar: 4, tall: 30, edge: 44 };

export type VideoSupport = {
  way: 'encoder' | 'recorder';
  container: 'mp4' | 'webm';
  /** `aac`: every phone and app plays it; `opus`: some apps refuse it in a video. */
  sound: 'aac' | 'opus';
  /** The encoders' codecs, or the recorder's type. */
  picture: string;
  type: string;
};

const PICTURES = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'];
const SOUND = { sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 128_000 };
const pictureConfig = (codec: string, width: number, height: number): VideoEncoderConfig => ({
  codec,
  width,
  height,
  framerate: FPS,
  bitrate: 4_000_000,
  avc: { format: 'avc' },
});

const RECORDINGS = [
  ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'mp4', 'aac'],
  ['video/mp4;codecs=avc1.42e028,mp4a.40.2', 'mp4', 'aac'],
  ['video/mp4;codecs=avc1.640028,opus', 'mp4', 'opus'],
  ['video/webm;codecs=vp9,opus', 'webm', 'opus'],
  ['video/webm;codecs=vp8,opus', 'webm', 'opus'],
] as const;

/** What this browser can make, best first; null when it can't make a video at all. */
export async function videoSupport(): Promise<VideoSupport | null> {
  if (typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined') {
    const picture = await firstSupported(PICTURES, (codec) =>
      VideoEncoder.isConfigSupported(pictureConfig(codec, 1080, 1920)),
    );
    const sound = await firstSupported(['mp4a.40.2', 'opus'], (codec) =>
      AudioEncoder.isConfigSupported({ codec, ...SOUND }),
    );
    if (picture && sound)
      return {
        way: 'encoder',
        container: 'mp4',
        sound: sound === 'opus' ? 'opus' : 'aac',
        picture,
        type: 'video/mp4',
      };
  }
  if (typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype) {
    const found = RECORDINGS.find(([type]) => MediaRecorder.isTypeSupported(type));
    if (found)
      return { way: 'recorder', container: found[1], sound: found[2], picture: '', type: found[0] };
  }
  return null;
}

async function firstSupported(
  codecs: readonly string[],
  test: (codec: string) => Promise<{ supported?: boolean }>,
): Promise<string | null> {
  for (const codec of codecs) {
    const { supported } = await test(codec).catch(() => ({ supported: false }));
    if (supported) return codec;
  }
  return null;
}

export { TooLongError };

/** An Ayah too long for the card: it says which, so fewer or another shape can be chosen. */
export class AyahTooLongError extends Error {
  constructor(readonly ayah: number) {
    super(`share: Ayah ${ayah} doesn't fit`);
  }
}

export type VideoRequest = {
  /** The recitation of the content's Ayahs (audio.ts ayahSound). */
  getSound: (signal: AbortSignal) => Promise<AyahSound>;
  /** The sounds under it, each with its level; none, and the recitation is alone. */
  bed: Bed;
  /** The reciter's name as the card shows it. */
  reciter: string;
  content: CardContent;
  shape: Exclude<CardShape, 'wide'>;
  theme: CardTheme;
  /** Follow the recitation word by word (words.ts); otherwise the whole Ayah shows as it is. */
  byWord: boolean;
  wave: boolean;
  mark: boolean;
  /** The card rounded, in its frame; otherwise it fills the picture. */
  frame: boolean;
  support: VideoSupport;
  signal: AbortSignal;
  /** 'sound': the recitation is on its way; then how much of the video is done, 0 to 1. */
  onProgress: (step: 'sound' | 'video', done: number) => void;
};

/** A colour between two (`#rrggbb`), `share` of the way from the first to the second. */
const mixed = (one: string, other: string, share: number) => {
  const part = (color: string, n: number) => Number.parseInt(color.slice(n, n + 2), 16);
  const parts = [1, 3, 5].map((n) => part(one, n) + (part(other, n) - part(one, n)) * share);
  return `rgb(${parts.map(Math.round).join(' ')})`;
};

/** Everything a frame needs: the card of the Ayah being recited, and the sound's shape. */
async function scene(request: VideoRequest, sound: AyahSound) {
  const { content, shape, theme, mark, frame, reciter, wave, byWord } = request;
  const footer: CardFooter = { mark, reciter };
  const cards = new Map<number, Promise<Card>>();
  const cardOf = (i: number) => {
    let card = cards.get(i);
    if (!card) {
      const ayah = content.ayahs[i] as CardContent['ayahs'][number];
      card = drawCard({ surah: content.surah, bismillah: null, ayahs: [ayah] }, footer, {
        shape,
        theme,
        frame,
        forVideo: true,
      }).then((drawn) => {
        if (!drawn) throw new AyahTooLongError(ayah.number);
        return drawn;
      });
      card.catch(() => {});
      cards.set(i, card);
      cards.delete(i - 2);
    }
    return card;
  };
  const first = await cardOf(0);
  const { width, height } = first.canvas;
  const canvas = canvasOf(width, height);
  const context = contextOf(canvas);
  const { foot } = first.layout;
  const bars = new Path2D();
  const waveWidth = WAVE_BARS * WAVE.pitch;
  const waveX = (width - waveWidth) / 2;
  if (wave)
    waveOf(sound.channels[0]).forEach((level, n) => {
      const x = waveX + (n + 0.5) * WAVE.pitch;
      // Its round ends reach half its width further. A line of no length would not be drawn.
      const half = Math.max(0.1, level * WAVE.tall);
      bars.moveTo(x, foot.y - 78 - half);
      bars.lineTo(x, foot.y - 78 + half);
    });

  // The card as it was at the last word, and as it is at this one: a frame draws one over the other.
  const layers = [canvasOf(width, height), canvasOf(width, height)].map((layer) => ({
    canvas: layer,
    context: contextOf(layer),
    holds: '',
  }));
  const timed = new Map<number, { words: readonly WordTime[]; count: number }>();
  const wordsOf = (i: number) => {
    let found = timed.get(i);
    if (!found) {
      const { number, text } = content.ayahs[i] as CardContent['ayahs'][number];
      const from = sound.starts[i]?.at ?? 0;
      const to = sound.starts[i + 1]?.at ?? sound.duration;
      const published = sound.words?.get(number);
      found = {
        words:
          published && fits(published, text)
            ? published
            : estimateWords(text, voicedParts(sound.channels[0], SAMPLE_RATE, from, to)),
        count: wordGroups(text).length,
      };
      timed.set(i, found);
    }
    return found;
  };
  /** The card with its words as they are at `recited`, on a canvas kept for it. */
  const layerOf = (card: Card, i: number, recited: Recited) => {
    const holds = `${i}/${recited.now}/${recited.reached}`;
    const held = layers.find((layer) => layer.holds === holds);
    if (held) return held.canvas;
    const layer = layers.shift() as (typeof layers)[number];
    layers.push(layer);
    layer.context.drawImage(card.canvas, 0, 0);
    card.recite(layer.context, recited);
    layer.holds = holds;
    return layer.canvas;
  };
  const drawWords = (card: Card, i: number, time: number) => {
    const { words, count } = wordsOf(i);
    const recited = recitedAt(words, count, time);
    // When this state began: a word's start, or the last one's end.
    const n = words.findLastIndex((word) => word.start <= time + 1e-6);
    const began = recited.now < 0 ? words[n]?.end : words[n]?.start;
    if (recited.reached >= 0 && began !== undefined) {
      // Done before the next word begins, however short this one is.
      const next = words[n + 1]?.start ?? Number.POSITIVE_INFINITY;
      const since = (time - began) / Math.min(WORD_S, Math.max(next - began, 1 / FPS));
      if (since < 1) {
        const before = recitedAt(words, count, began - 1e-3);
        context.drawImage(layerOf(card, i, before), 0, 0);
        context.globalAlpha = eased(since);
      }
    }
    context.drawImage(layerOf(card, i, recited), 0, 0);
    context.globalAlpha = 1;
  };

  /** Draws the video at `time` seconds. */
  const draw = async (time: number) => {
    const i = Math.max(
      0,
      sound.starts.findLastIndex(({ at }) => at <= time + 1e-6),
    );
    const card = await cardOf(i);
    const { colors, fonts, area } = card;
    if (byWord) drawWords(card, i, time);
    else context.drawImage(card.canvas, 0, 0);
    // How much of the Ayah shows: it comes in at its start, and goes just before the next one's.
    const since = i > 0 ? (time - (sound.starts[i]?.at ?? 0)) / FADE_S : 1;
    const left = ((sound.starts[i + 1]?.at ?? Number.POSITIVE_INFINITY) - time) / FADE_S;
    const shown = Math.min(1, since, left);
    if (shown < 1) {
      context.globalAlpha = 1 - eased(shown);
      context.fillStyle = colors.ground;
      context.fillRect(area.x, area.y, area.width, area.height);
      context.globalAlpha = 1;
    }
    context.fillStyle = colors.quiet;
    context.font = `600 34px ${fonts.ui}`;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.direction = /[\u0600-\u06ff]/.test(reciter) ? 'rtl' : 'ltr';
    context.fillText(reciter, width / 2, foot.y + 6);
    if (!wave) return;
    // It fills as the recitation plays, evenly from picture to picture, behind a soft edge.
    const played = Math.min(1, time / sound.duration);
    const from = waveX - WAVE.edge + played * (waveWidth + WAVE.edge);
    const fill = context.createLinearGradient(from, 0, from + WAVE.edge, 0);
    for (let n = 0; n <= 6; n++)
      fill.addColorStop(n / 6, mixed(colors.wave, colors.waveRest, eased(n / 6)));
    context.strokeStyle = fill;
    context.lineCap = 'round';
    context.lineWidth = WAVE.bar;
    context.stroke(bars);
  };
  // The first pictures are ready before anything is encoded or recorded.
  await Promise.all(content.ayahs.slice(1, 2).map((_, n) => cardOf(n + 1)));
  return { canvas, draw, width, height };
}

/** Waits while an encoder has much to do. */
async function until(ready: () => boolean) {
  while (!ready()) await new Promise((resolve) => setTimeout(resolve, 4));
}

const COLOR_CODES: Record<string, number> = {
  bt709: 1,
  bt470bg: 5,
  smpte170m: 6,
  'iec61966-2-1': 13,
  linear: 8,
  rgb: 0,
  bt2020: 9,
  'bt2020-ncl': 9,
};

const bytesOf = (data: AllowSharedBufferSource) =>
  ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice()
    : new Uint8Array(data).slice();

function sampleOf(chunk: EncodedVideoChunk | EncodedAudioChunk, duration: number): Sample {
  const data = new Uint8Array(chunk.byteLength);
  chunk.copyTo(data);
  return { data, timestamp: chunk.timestamp, duration, key: chunk.type === 'key' };
}

/** How many pictures a recitation's video has: its length and the moment after it. */
const framesOf = (sound: AyahSound) => Math.ceil((sound.duration + TAIL_S) * FPS);

async function encoded(request: VideoRequest, sound: AyahSound, heardAs: Stereo): Promise<Blob> {
  const { support, signal, onProgress } = request;
  const { canvas, draw, width, height } = await scene(request, sound);
  const frames = framesOf(sound);
  let failure: unknown = null;
  const failed = (error: unknown) => {
    failure ??= error;
  };
  const check = () => {
    signal.throwIfAborted();
    if (failure) throw failure;
  };

  const heard: Sample[] = [];
  let soundConfig: Uint8Array | null = null;
  const audio = new AudioEncoder({
    output: (chunk, metadata) => {
      const description = metadata?.decoderConfig?.description;
      if (description) soundConfig = bytesOf(description);
      heard.push(sampleOf(chunk, chunk.duration ?? 0));
    },
    error: failed,
  });
  const seen: Sample[] = [];
  let picture: Pick<VideoTrack, 'avcC' | 'color'> | null = null;
  const video = new VideoEncoder({
    output: (chunk, metadata) => {
      const config = metadata?.decoderConfig;
      if (config?.description) {
        const space = config.colorSpace;
        picture = {
          avcC: bytesOf(config.description),
          color: {
            primaries: COLOR_CODES[space?.primaries ?? ''] ?? 1,
            transfer: COLOR_CODES[space?.transfer ?? ''] ?? 1,
            matrix: COLOR_CODES[space?.matrix ?? ''] ?? 1,
            full: space?.fullRange === true,
          },
        };
      }
      seen.push(sampleOf(chunk, 1e6 / FPS));
    },
    error: failed,
  });
  try {
    audio.configure({ codec: support.sound === 'aac' ? 'mp4a.40.2' : 'opus', ...SOUND });
    video.configure(pictureConfig(support.picture, width, height));

    // The sound, in pieces of a second, then silence while the card stays.
    const length = Math.round((frames / FPS) * SAMPLE_RATE);
    for (let at = 0; at < length; at += SAMPLE_RATE) {
      const count = Math.min(SAMPLE_RATE, length - at);
      const data = new Float32Array(count * 2);
      heardAs.forEach((channel, n) => {
        data.set(channel.subarray(at, at + count), n * count);
      });
      const piece = new AudioData({
        format: 'f32-planar',
        sampleRate: SAMPLE_RATE,
        numberOfFrames: count,
        numberOfChannels: 2,
        timestamp: Math.round((at / SAMPLE_RATE) * 1e6),
        data,
      });
      audio.encode(piece);
      piece.close();
    }

    for (let n = 0; n < frames; n++) {
      check();
      await draw(n / FPS);
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((n * 1e6) / FPS),
        duration: Math.round(1e6 / FPS),
      });
      video.encode(frame, { keyFrame: n % (FPS * 2) === 0 });
      frame.close();
      if (n % 5 === 0) {
        onProgress('video', n / frames);
        await breathe();
      }
      if (video.encodeQueueSize > 10) await until(() => video.encodeQueueSize < 5 || !!failure);
    }
    await Promise.all([video.flush(), audio.flush()]);
    check();
  } finally {
    for (const encoder of [audio, video]) if (encoder.state !== 'closed') encoder.close();
  }
  const pictureTrack = picture as Pick<VideoTrack, 'avcC' | 'color'> | null;
  if (!pictureTrack || seen.length === 0 || heard.length === 0)
    throw new Error('share: the encoders gave nothing');
  const track: AudioTrack = {
    codec: support.sound,
    sampleRate: SAMPLE_RATE,
    channels: 2,
    bitrate: SOUND.bitrate,
    config: soundConfig,
    samples: heard,
  };
  const file = writeMp4({ width, height, fps: FPS, ...pictureTrack, samples: seen }, track);
  return new Blob([file], { type: 'video/mp4' });
}

async function recorded(request: VideoRequest, sound: AyahSound, heardAs: Stereo): Promise<Blob> {
  const { support, signal, onProgress } = request;
  const { canvas, draw } = await scene(request, sound);
  await draw(0);
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  try {
    await context.resume();
    const buffer = context.createBuffer(2, heardAs[0].length, SAMPLE_RATE);
    heardAs.forEach((channel, n) => {
      buffer.copyToChannel(channel, n);
    });
    const source = context.createBufferSource();
    source.buffer = buffer;
    // To the recorder alone: it makes no sound here.
    const out = context.createMediaStreamDestination();
    source.connect(out);
    const stream = new MediaStream([
      ...canvas.captureStream(FPS).getVideoTracks(),
      ...out.stream.getAudioTracks(),
    ]);
    const recorder = new MediaRecorder(stream, {
      mimeType: support.type,
      videoBitsPerSecond: 4_000_000,
      audioBitsPerSecond: SOUND.bitrate,
    });
    const parts: Blob[] = [];
    recorder.ondataavailable = (event) => parts.push(event.data);
    const stopped = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error('share: the recorder failed'));
    });
    recorder.start(1000);
    const began = context.currentTime;
    source.start();
    const total = framesOf(sound) / FPS;
    try {
      for (let time = 0; time < total; time = context.currentTime - began) {
        signal.throwIfAborted();
        await draw(time);
        onProgress('video', time / total);
        await new Promise((resolve) => setTimeout(resolve, 1000 / FPS));
      }
    } finally {
      if (recorder.state !== 'inactive') recorder.stop();
      for (const track of stream.getTracks()) track.stop();
    }
    await stopped;
    return new Blob(parts, { type: support.type.split(';')[0] });
  } finally {
    void context.close();
  }
}

/**
 * Makes the video. It throws TooLongError (audio.ts) past the longest a video may be,
 * AyahTooLongError where an Ayah doesn't fit the card, the signal's reason when it is given up, and
 * whatever the network or the encoders do.
 */
export async function makeVideo(request: VideoRequest): Promise<Blob> {
  const { bed, signal, onProgress, support } = request;
  onProgress('sound', 0);
  const sound = await request.getSound(signal);
  signal.throwIfAborted();
  const length = Math.round((framesOf(sound) / FPS) * SAMPLE_RATE);
  const heardAs = await withBed(sound, bed, length);
  signal.throwIfAborted();
  onProgress('video', 0);
  const video = await (support.way === 'encoder' ? encoded : recorded)(request, sound, heardAs);
  onProgress('video', 1);
  return video;
}
