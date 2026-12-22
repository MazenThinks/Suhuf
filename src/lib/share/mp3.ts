/**
 * Just the part of a Surah's MP3 that holds some Ayahs (the owner's twenty-first pass: a video of
 * Ayat al-Kursi shouldn't download the two hours of Al-Baqara). A constant-bitrate file has the
 * same number of bytes in every second, so where a published timing lies in it is exact, to the
 * MP3 frame (26 ms, cut to the sample after decoding). Variable-bitrate files have no such rule
 * and are never offered here (lib/reciters canFindAyah).
 */

export type FrameHeader = {
  /** In bits per second. */
  bitrate: number;
  sampleRate: number;
  /** Samples a frame holds, and its length in bytes. */
  samples: number;
  length: number;
  mono: boolean;
  /** MPEG-1, or its lower-rate extensions. */
  mpeg1: boolean;
};

const KBPS_1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBPS_2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES = [44100, 48000, 32000];

/** Reads an MPEG Layer III frame header at `at`; null when there is none. */
export function frameHeader(bytes: Uint8Array, at: number): FrameHeader | null {
  const [a, b, c, d] = [bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]];
  if (a !== 0xff || b === undefined || c === undefined || d === undefined) return null;
  if ((b & 0xe0) !== 0xe0) return null;
  const version = (b >> 3) & 3; // 3: MPEG-1, 2: MPEG-2, 0: MPEG-2.5
  const layer = (b >> 1) & 3; // 1: Layer III
  const rate = RATES[(c >> 2) & 3];
  const mpeg1 = version === 3;
  const kbps = (mpeg1 ? KBPS_1 : KBPS_2)[c >> 4];
  if (version === 1 || layer !== 1 || !rate || !kbps) return null;
  const sampleRate = mpeg1 ? rate : version === 2 ? rate / 2 : rate / 4;
  const samples = mpeg1 ? 1152 : 576;
  const bitrate = kbps * 1000;
  const length = Math.floor((samples / 8) * (bitrate / sampleRate)) + ((c >> 1) & 1);
  return { bitrate, sampleRate, samples, length, mono: d >> 6 === 3, mpeg1 };
}

/** The bytes of an ID3v2 tag at the start of a file (0: none). */
export function id3Length(bytes: Uint8Array): number {
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return 0;
  const size = [6, 7, 8, 9].reduce((sum, i) => sum * 128 + ((bytes[i] ?? 0) & 0x7f), 0);
  return 10 + size + ((bytes[5] ?? 0) & 0x10 ? 10 : 0);
}

const same = (a: FrameHeader, b: FrameHeader | null) =>
  b !== null && a.bitrate === b.bitrate && a.sampleRate === b.sampleRate && a.samples === b.samples;

/** The first frame at or after `from` that the next one confirms; -1 when there is none. */
export function findFrame(bytes: Uint8Array, from: number, like?: FrameHeader): number {
  for (let at = from; at + 4 <= bytes.length; at++) {
    const header = frameHeader(bytes, at);
    if (!header || (like && !same(like, header))) continue;
    const next = at + header.length;
    if (next + 4 > bytes.length || same(header, frameHeader(bytes, next))) return at;
  }
  return -1;
}

export type Mp3Start = {
  header: FrameHeader;
  /** Where the sound begins in the file: after its tag and its information frame, if it has them. */
  audio: number;
};

/** What the start of a file says about the rest: null if it isn't a constant-bitrate MP3. */
export function readStart(bytes: Uint8Array, offset: number): Mp3Start | null {
  const first = findFrame(bytes, 0);
  const header = first < 0 ? null : frameHeader(bytes, first);
  if (!header) return null;
  // An information frame sits where the first frame's side information would end.
  const side = first + 4 + (header.mpeg1 ? (header.mono ? 17 : 32) : header.mono ? 9 : 17);
  const tag = String.fromCharCode(...bytes.subarray(side, side + 4));
  if (tag === 'Xing' || String.fromCharCode(...bytes.subarray(first + 36, first + 40)) === 'VBRI')
    return null;
  return { header, audio: offset + first + (tag === 'Info' ? header.length : 0) };
}

/**
 * Bytes `from` to `to` of a file. Where a server answers with the whole file, or a browser may not
 * ask it for a part (an older one checks first, and the server may not answer that), the file is
 * read from its start and dropped as it comes, up to `to`: longer, but the same bytes.
 */
async function bytesOf(url: string, from: number, to: number, signal: AbortSignal) {
  const ranged = await fetch(url, { headers: { Range: `bytes=${from}-${to}` }, signal }).catch(
    () => null,
  );
  signal.throwIfAborted();
  const response = ranged ?? (await fetch(url, { signal }));
  if (!response.ok) throw new Error(`share: ${response.status} for the recording`);
  if (response.status === 206) return new Uint8Array(await response.arrayBuffer());
  const part = new Uint8Array(to + 1 - from);
  const reader = response.body?.getReader();
  let at = 0;
  let filled = 0;
  while (reader && at <= to) {
    const { done, value } = await reader.read();
    if (done) break;
    const wanted = value.subarray(Math.max(0, from - at), Math.max(0, to + 1 - at));
    part.set(wanted, filled);
    filled += wanted.length;
    at += value.length;
  }
  void reader?.cancel();
  return part.slice(0, filled);
}

/** Read before the part wanted, so the decoder has what its first frames borrow from earlier ones. */
const LEAD_S = 0.4;
const TAIL_S = 0.2;
const HEAD_BYTES = 16 * 1024;

/**
 * The frames that hold `start` to `end` (seconds) of a constant-bitrate MP3, and when the first of
 * them begins. Throws when the file isn't one.
 */
export async function mp3Part(
  url: string,
  start: number,
  end: number,
  signal: AbortSignal,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; from: number }> {
  let head = await bytesOf(url, 0, HEAD_BYTES - 1, signal);
  const tag = id3Length(head);
  if (tag > head.length - 2048) head = await bytesOf(url, tag, tag + HEAD_BYTES - 1, signal);
  else head = head.slice(tag);
  const file = readStart(head, tag);
  if (!file) throw new Error('share: not a constant-bitrate MP3');
  const { header, audio } = file;
  const perSecond = header.bitrate / 8;
  const first = audio + Math.floor(Math.max(0, start - LEAD_S) * perSecond);
  const last = audio + Math.ceil((end + TAIL_S) * perSecond);
  const part = await bytesOf(url, first, last, signal);
  const at = findFrame(part, 0, header);
  if (at < 0) throw new Error('share: no frames where the Ayah should be');
  // Which frame that is: frames follow each other at a steady average length.
  const frameSeconds = header.samples / header.sampleRate;
  const index = Math.round((first + at - audio) / (perSecond * frameSeconds));
  return { bytes: part.slice(at), from: index * frameSeconds };
}
