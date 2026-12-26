import type { Bed, Stereo } from './ambience';
import { type AyahSound, LONGEST, SAMPLE_RATE, TooLongError } from './audio';
import { withBed } from './bed';
import { breathe } from './breathe';
import { type AudioTrack, type Sample, type VideoTrack, writeMp4 } from './mp4';
import { FPS, timelineOf } from './plan';
import { AyahTooLongError, type Scene, type SceneRequest, sceneOf, stillOf } from './scene';

/**
 * A short video of some Ayahs (the owner's twenty-first pass): each Ayah shown while it is recited
 * (from the recording's exact timings or files, never a guess), over the reciter's own sound; what it
 * shows is scene.ts. Made in this browser and nowhere else: nothing is uploaded.
 *
 * Two ways, by what the browser has (videoSupport):
 * - its encoders (WebCodecs): faster than the recitation itself, in the background too, into a
 *   plain MP4 (H.264) with AAC sound, or Opus where the browser can't write AAC;
 * - its recorder (MediaRecorder), for the others: it records the card as it plays, silently, so it
 *   takes as long as the recitation, with the tab open.
 */

export type VideoSupport = {
  way: 'encoder' | 'recorder';
  container: 'mp4' | 'webm';
  /** `aac`: every phone and app plays it; `opus`: some apps refuse it in a video. */
  sound: 'aac' | 'opus';
  /** The encoders' codecs, or the recorder's type. */
  picture: string;
  type: string;
};

/** Enough for a fine lattice that moves: the apps make their own, smaller copies of it. */
const BITRATE = 6_000_000;
const PICTURES = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'];
const SOUND = { sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 128_000 };
const pictureConfig = (codec: string, width: number, height: number): VideoEncoderConfig => ({
  codec,
  width,
  height,
  framerate: FPS,
  bitrate: BITRATE,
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

export { AyahTooLongError, stillOf, TooLongError };

/** With its opening and its ending, longer than a video may be. */
export class WholeTooLongError extends Error {}

export type VideoRequest = SceneRequest & {
  /** The recitation of the content's Ayahs (audio.ts ayahSound). */
  getSound: (signal: AbortSignal) => Promise<AyahSound>;
  /** The sounds under it, each with its level; none, and the recitation is alone. */
  bed: Bed;
  support: VideoSupport;
  signal: AbortSignal;
  /** 'sound': the recitation is on its way; then how much of the video is done, 0 to 1. */
  onProgress: (step: 'sound' | 'video', done: number) => void;
};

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

async function encoded(
  { support, signal, onProgress }: VideoRequest,
  { canvas, draw, timeline: { frames } }: Scene,
  heardAs: Stereo,
): Promise<Blob> {
  const { width, height } = canvas;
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
      draw(n / FPS);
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

async function recorded(
  { support, signal, onProgress }: VideoRequest,
  { canvas, draw, timeline: { frames } }: Scene,
  heardAs: Stereo,
): Promise<Blob> {
  draw(0);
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
      videoBitsPerSecond: BITRATE,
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
    const total = frames / FPS;
    try {
      for (let time = 0; time < total; time = context.currentTime - began) {
        signal.throwIfAborted();
        draw(time);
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
 * Makes the video. It throws TooLongError (audio.ts) past the longest a recitation may be,
 * WholeTooLongError where its opening and ending pass it, AyahTooLongError where an Ayah doesn't fit
 * the shape (before anything is made), the signal's reason when it is given up, and whatever the
 * network or the encoders do.
 */
export async function makeVideo(request: VideoRequest): Promise<Blob> {
  const { bed, look, signal, onProgress, support } = request;
  onProgress('sound', 0);
  const sound = await request.getSound(signal);
  signal.throwIfAborted();
  const { frames, voiceAt, total } = timelineOf(sound.duration, look.opening, look.ending);
  // Past three minutes the apps take it for another kind of video, or cut it.
  if ((look.opening || look.ending) && total > LONGEST) throw new WholeTooLongError();
  const scene = await sceneOf(request, sound);
  try {
    signal.throwIfAborted();
    const at = Math.round(voiceAt * SAMPLE_RATE);
    const heardAs = await withBed(sound, bed, Math.round((frames / FPS) * SAMPLE_RATE), at);
    signal.throwIfAborted();
    onProgress('video', 0);
    const video = await (support.way === 'encoder' ? encoded : recorded)(request, scene, heardAs);
    onProgress('video', 1);
    return video;
  } finally {
    scene.free();
  }
}
