/**
 * Writes an MP4 file: one H.264 picture track and one AAC or Opus sound track, already encoded
 * (video.ts). A plain, complete file (its index first, no fragments), which is what phones and
 * social apps expect and what a browser's own recorder doesn't write. ISO/IEC 14496-12, -14, -15
 * and the Opus-in-ISOBMFF note; only what these two tracks need.
 */

export type Sample = {
  data: Uint8Array;
  /** When it is shown or heard, and for how long, in microseconds. */
  timestamp: number;
  duration: number;
  key: boolean;
};

export type VideoTrack = {
  width: number;
  height: number;
  fps: number;
  /** The encoder's avcC record. */
  avcC: Uint8Array;
  /** The colours as it encoded them (ISO/IEC 23091-2 codes). */
  color: { primaries: number; transfer: number; matrix: number; full: boolean };
  samples: readonly Sample[];
};

export type AudioTrack = {
  codec: 'aac' | 'opus';
  sampleRate: number;
  channels: number;
  bitrate: number;
  /** AAC: its AudioSpecificConfig. Opus: its identification header, if the encoder gives one. */
  config: Uint8Array | null;
  samples: readonly Sample[];
};

type Part = Uint8Array | number[] | string;

const ascii = (text: string) => Array.from(text, (character) => character.charCodeAt(0));
const u16 = (value: number) => [(value >>> 8) & 255, value & 255];
const u32 = (value: number) => [
  (value >>> 24) & 255,
  (value >>> 16) & 255,
  (value >>> 8) & 255,
  value & 255,
];
const zeros = (count: number) => new Array<number>(count).fill(0);

function join(parts: readonly Part[]): Uint8Array<ArrayBuffer> {
  const bytes = parts.map((part) => (typeof part === 'string' ? ascii(part) : part));
  const all = new Uint8Array(bytes.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of bytes) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

function box(type: string, ...parts: Part[]): Uint8Array {
  const body = join(parts);
  return join([u32(body.length + 8), type, body]);
}
const full = (type: string, version: number, flags: number, ...parts: Part[]) =>
  box(type, [version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], ...parts);

/** A list of 32-bit numbers, without spreading a long one over the stack. */
function list32(values: readonly number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((value, i) => {
    view.setUint32(i * 4, value >>> 0);
  });
  return bytes;
}

/** Equal neighbours counted together: [count, value, count, value, …]. */
function runs(values: readonly number[]): number[] {
  const out: number[] = [];
  for (const value of values) {
    if (out.length && out.at(-1) === value) out[out.length - 2] = (out.at(-2) as number) + 1;
    else out.push(1, value);
  }
  return out;
}

const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);
const MOVIE_SCALE = 1000;

/** An MPEG-4 descriptor: its tag, its length and its body. */
const descriptor = (tag: number, body: number[]) => [tag, 0x80, 0x80, 0x80, body.length, ...body];

function soundEntry(track: AudioTrack): Uint8Array {
  const common = [
    ...zeros(6),
    ...u16(1),
    ...zeros(8),
    ...u16(track.channels),
    ...u16(16),
    ...zeros(4),
    ...u32(track.sampleRate * 65536),
  ];
  if (track.codec === 'aac') {
    const config = Array.from(track.config ?? []);
    const esds = descriptor(3, [
      ...u16(2),
      0,
      ...descriptor(4, [
        0x40,
        0x15,
        ...zeros(3),
        ...u32(track.bitrate),
        ...u32(track.bitrate),
        ...descriptor(5, config),
      ]),
      ...descriptor(6, [2]),
    ]);
    return box('mp4a', common, full('esds', 0, 0, esds));
  }
  // OpusHead stores its numbers little-endian; dOps wants them big-endian.
  const head = track.config && track.config.length >= 12 ? track.config : null;
  const skip = head ? (head[10] as number) | ((head[11] as number) << 8) : 312;
  return box(
    'Opus',
    common,
    box('dOps', [0, track.channels, ...u16(skip), ...u32(track.sampleRate), ...u16(0), 0]),
  );
}

function pictureEntry({ width, height, avcC, color }: VideoTrack): Uint8Array {
  return box(
    'avc1',
    zeros(6),
    u16(1),
    zeros(16),
    u16(width),
    u16(height),
    u32(0x480000),
    u32(0x480000),
    zeros(4),
    u16(1),
    zeros(32),
    u16(24),
    [0xff, 0xff],
    box('avcC', avcC),
    box('colr', 'nclx', u16(color.primaries), u16(color.transfer), u16(color.matrix), [
      color.full ? 0x80 : 0,
    ]),
  );
}

type Timed = {
  id: number;
  kind: 'vide' | 'soun';
  scale: number;
  entry: Uint8Array;
  samples: readonly Sample[];
  /** Each sample's length, and how much later than its turn it is shown, in `scale`. */
  deltas: number[];
  offsets: number[];
  size: [number, number];
};

/** The samples of both tracks in turns of about half a second, as a player reads them. */
function interleave(tracks: readonly Timed[]) {
  const chunks: { track: Timed; samples: Sample[] }[] = [];
  const next = tracks.map(() => 0);
  const TURN = 500_000;
  for (
    let until = TURN;
    tracks.some((t, i) => (next[i] as number) < t.samples.length);
    until += TURN
  )
    tracks.forEach((track, i) => {
      const from = next[i] as number;
      let to = from;
      while (to < track.samples.length && (track.samples[to] as Sample).timestamp < until) to++;
      // Pictures shown out of turn stay in the order they were encoded.
      if (to > from) chunks.push({ track, samples: track.samples.slice(from, to) });
      next[i] = to;
    });
  return chunks;
}

function trackBox(track: Timed, chunks: ReturnType<typeof interleave>, positions: number[]) {
  const duration = track.deltas.reduce((sum, delta) => sum + delta, 0);
  const shown = Math.round((duration / track.scale) * MOVIE_SCALE);
  const own = chunks.flatMap((chunk, i) =>
    chunk.track === track ? [{ count: chunk.samples.length, at: positions[i] as number }] : [],
  );
  const perChunk: number[] = [];
  own.forEach(({ count }, i) => {
    if (perChunk.at(-2) !== count) perChunk.push(i + 1, count, 1);
  });
  const keys = track.samples.flatMap((sample, i) => (sample.key ? [i + 1] : []));
  const [width, height] = track.size;
  const timing = runs(track.deltas);
  const reordered = track.offsets.some((offset) => offset !== 0);
  const table = [
    full('stsd', 0, 0, u32(1), track.entry),
    full('stts', 0, 0, u32(timing.length / 2), list32(timing)),
    ...(reordered
      ? [full('ctts', 0, 0, u32(runs(track.offsets).length / 2), list32(runs(track.offsets)))]
      : []),
    ...(track.kind === 'vide' ? [full('stss', 0, 0, u32(keys.length), list32(keys))] : []),
    full('stsc', 0, 0, u32(perChunk.length / 3), list32(perChunk)),
    full(
      'stsz',
      0,
      0,
      u32(0),
      u32(track.samples.length),
      list32(track.samples.map((sample) => sample.data.length)),
    ),
    full('stco', 0, 0, u32(own.length), list32(own.map(({ at }) => at))),
  ];
  return box(
    'trak',
    full(
      'tkhd',
      0,
      3,
      zeros(8),
      u32(track.id),
      zeros(4),
      u32(shown),
      zeros(8),
      zeros(4),
      track.kind === 'soun' ? [1, 0] : [0, 0],
      zeros(2),
      MATRIX,
      u32(width * 65536),
      u32(height * 65536),
    ),
    box(
      'mdia',
      full('mdhd', 0, 0, zeros(8), u32(track.scale), u32(duration), [0x55, 0xc4, 0, 0]),
      full('hdlr', 0, 0, zeros(4), track.kind, zeros(12), 'Suhuf', [0]),
      box(
        'minf',
        track.kind === 'vide' ? full('vmhd', 0, 1, zeros(8)) : full('smhd', 0, 0, zeros(4)),
        box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
        box('stbl', ...table),
      ),
    ),
  );
}

export function writeMp4(video: VideoTrack, audio: AudioTrack): Uint8Array<ArrayBuffer> {
  // 512 units a frame, so a frame's length is a whole number at any whole rate.
  const videoScale = video.fps * 512;
  // How late the latest picture is, against its turn: with pictures shown out of turn, all are
  // moved by that much, so none is asked for before it is decoded.
  const turns = video.samples.map(
    (sample, i) => Math.round((sample.timestamp / 1e6) * videoScale) - i * 512,
  );
  const late = Math.max(
    0,
    ...runs(turns)
      .filter((_, i) => i % 2 === 1)
      .map((turn) => -turn),
  );
  const tracks: Timed[] = [
    {
      id: 1,
      kind: 'vide',
      scale: videoScale,
      entry: pictureEntry(video),
      samples: video.samples,
      deltas: video.samples.map(() => 512),
      offsets: turns.map((turn) => turn + late),
      size: [video.width, video.height],
    },
    {
      id: 2,
      kind: 'soun',
      scale: audio.sampleRate,
      entry: soundEntry(audio),
      samples: audio.samples,
      deltas: audio.samples.map((s) => Math.round((s.duration / 1e6) * audio.sampleRate)),
      offsets: audio.samples.map(() => 0),
      size: [0, 0],
    },
  ];
  const chunks = interleave(tracks);
  const lengths = chunks.map((chunk) => chunk.samples.reduce((sum, s) => sum + s.data.length, 0));
  const longest = Math.max(
    ...tracks.map((t) => t.deltas.reduce((sum, delta) => sum + delta, 0) / t.scale),
  );
  const ftyp = box('ftyp', 'isom', u32(0x200), 'isomiso2avc1mp41');
  const movie = (start: number) => {
    let at = start;
    const positions = lengths.map((length) => {
      const position = at;
      at += length;
      return position;
    });
    return box(
      'moov',
      full(
        'mvhd',
        0,
        0,
        zeros(8),
        u32(MOVIE_SCALE),
        u32(Math.round(longest * MOVIE_SCALE)),
        u32(0x10000),
        u16(0x100),
        zeros(10),
        MATRIX,
        zeros(24),
        u32(3),
      ),
      ...tracks.map((track) => trackBox(track, chunks, positions)),
    );
  };
  // The index is as long whatever the positions in it: measured first, then written with them.
  const start = ftyp.length + movie(0).length + 8;
  const size = lengths.reduce((sum, length) => sum + length, 0);
  return join([
    ftyp,
    movie(start),
    u32(size + 8),
    'mdat',
    ...chunks.flatMap((chunk) => chunk.samples.map((sample) => sample.data)),
  ]);
}
