/**
 * A quiet bed of sound under a video's recitation, if the listener wants one (the owner's
 * twenty-seventh pass): noises, and rain, waves and wind. No recording of any of them is on the
 * site: each is made here from random numbers and filters the first time it is asked for, as a
 * stretch that joins its own end, so it can go on as long as the recitation does.
 *
 * Pure functions, so what they make can be measured (tests/ambience.test.ts): nothing here touches
 * the page or the recitation's own samples.
 */

export const NOISES = ['white', 'brown', 'deep'] as const;
export const NATURE = ['rain', 'waves', 'wind'] as const;
export type Ambience = (typeof NOISES)[number] | (typeof NATURE)[number];
/** Each sound that is on, and how loud, 0 to 1. */
export type Bed = Partial<Record<Ambience, number>>;

export type Stereo = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];

/** How long each goes on before it begins again, in seconds: longer where the ear would notice. */
const SECONDS: Record<Ambience, number> = {
  white: 10,
  brown: 12,
  deep: 14,
  rain: 20,
  waves: 36,
  wind: 32,
};
/** The end of each fades into its beginning over this long. */
const JOIN_S = 1;
/** Every sound is made equally loud to the ear, about as loud as this level of white noise. */
const LEVEL = 0.1;

type Random = () => number;
/** Random numbers from -1 to 1, the same ones for the same seed (mulberry32). */
function noise(seed: number): Random {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
  };
}

/** A two-pole filter whose place can move as it runs (a state-variable filter). */
function filter(rate: number, kind: 'low' | 'high' | 'band', hertz: number, q = Math.SQRT1_2) {
  let [g, k, a1, a2, a3] = [0, 1 / q, 0, 0, 0];
  let [s1, s2] = [0, 0];
  const at = (frequency: number) => {
    g = Math.tan((Math.PI * Math.min(frequency, rate * 0.45)) / rate);
    a1 = 1 / (1 + g * (g + k));
    a2 = g * a1;
    a3 = g * a2;
  };
  at(hertz);
  const run = (x: number) => {
    const v3 = x - s2;
    const v1 = a1 * s1 + a2 * v3;
    const v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1;
    s2 = 2 * v2 - s2;
    return kind === 'low' ? v2 : kind === 'band' ? k * v1 : x - k * v1 - v2;
  };
  return { at, run };
}

/** Noise that falls 6 dB an octave, as a slow random walk that always leans back to the middle. */
function walk(random: Random, rate: number, corner = 32) {
  const keep = Math.exp((-2 * Math.PI * corner) / rate);
  const step = Math.sqrt(1 - keep * keep);
  let y = 0;
  return () => {
    y = y * keep + random() * step;
    return y;
  };
}

/**
 * A slow movement between -1 and 1 that comes back to where it began after `length` seconds: a few
 * waves of different lengths, each a whole number of times.
 */
function drift(random: Random, length: number, slowest: number, count = 4) {
  const waves = Array.from({ length: count }, (_, i) => ({
    turns: (2 * Math.PI * Math.max(1, Math.round((length / slowest) * (1 + i * 0.83)))) / length,
    phase: random() * Math.PI,
    size: 1 / (1 + i * 0.7),
  }));
  const all = waves.reduce((sum, { size }) => sum + size, 0);
  return (time: number) =>
    waves.reduce((sum, { turns, phase, size }) => sum + size * Math.sin(turns * time + phase), 0) /
    all;
}

/** One channel of a sound: a function giving its next sample. `control` runs 750 times a second. */
type Voice = { sample: () => number; control?: (time: number) => void };

const VOICES: Record<Ambience, (random: Random, rate: number, side: number) => Voice> = {
  white: (random) => ({ sample: random }),

  brown: (random, rate) => ({ sample: walk(random, rate) }),

  // Brown noise with its upper half taken away as well: a low, even hum of air.
  deep: (random, rate) => {
    const source = walk(random, rate);
    const low = filter(rate, 'low', 140);
    const floor = filter(rate, 'high', 28);
    return { sample: () => floor.run(low.run(source())) };
  },

  // A steady fall far off, and single drops near by: each a tiny ring that dies away at once.
  rain: (random, rate) => {
    const high = filter(rate, 'high', 900);
    const low = filter(rate, 'low', 6500);
    const ground = walk(random, rate);
    const hush = filter(rate, 'low', 260);
    const swell = drift(random, SECONDS.rain, 9);
    let loud = 1;
    const drops = Array.from({ length: 14 }, () => ({ y1: 0, y2: 0, b1: 0, b2: 0 }));
    let next = 0;
    const chance = 150 / rate;
    return {
      control: (time) => {
        loud = 1 + 0.18 * swell(time);
      },
      sample: () => {
        if ((random() + 1) / 2 < chance) {
          const drop = drops[next++ % drops.length] as (typeof drops)[number];
          const large = random() > 0.93;
          const hertz = large ? 700 + 500 * (random() + 1) : 1800 * 2 ** (random() + 1);
          const seconds = large ? 0.011 + 0.005 * random() : 0.0035 + 0.0025 * random();
          const turn = (2 * Math.PI * hertz) / rate;
          const keep = Math.exp(-1 / (seconds * rate));
          drop.b1 = 2 * keep * Math.cos(turn);
          drop.b2 = -keep * keep;
          drop.y1 += (large ? 1.5 : 1) * (0.25 + 0.75 * random() ** 4) * Math.sin(turn) * 1.6;
        }
        let near = 0;
        for (const drop of drops) {
          const y = drop.b1 * drop.y1 + drop.b2 * drop.y2;
          drop.y2 = drop.y1;
          drop.y1 = y;
          near += y;
        }
        return loud * low.run(high.run(random())) + near * 0.5 + hush.run(ground()) * 0.09;
      },
    };
  },

  // Waves that come in, break and draw back, none quite like the last, over a far sea.
  waves: (random, rate, side) => {
    const length = SECONDS.waves;
    const plan = noise(77);
    const waves: { at: number; rise: number; fall: number; size: number }[] = [];
    for (let at = 0; at < length - 5; at += 7.4 + 1.6 * plan())
      waves.push({
        at: at + side * 0.22,
        rise: 2.7 + 0.6 * plan(),
        fall: 2 + 0.5 * plan(),
        size: 0.8 + 0.2 * plan(),
      });
    const body = filter(rate, 'low', 400, 0.6);
    const foam = filter(rate, 'high', 2600);
    const soft = filter(rate, 'low', 9000);
    const sea = walk(random, rate);
    const far = filter(rate, 'low', 320);
    let [near, hiss] = [0, 0];
    return {
      control: (time) => {
        near = 0;
        hiss = 0;
        for (const { at, rise, fall, size } of waves) {
          // The sound comes round to its beginning, and so do its waves.
          const since = (time - at + length) % length;
          const swell = since < rise ? (since / rise) ** 2.4 : Math.exp(-(since - rise) / fall);
          const later = since - 0.5;
          const wash =
            later < 0
              ? 0
              : later < rise
                ? (later / rise) ** 4
                : Math.exp(-(later - rise) / (fall * 1.5));
          near += size * swell;
          hiss += size * wash;
        }
        body.at(260 + 3400 * Math.min(1.2, near) ** 1.5);
      },
      // Body and foam from numbers of their own: from the same ones they would cancel in places.
      sample: () =>
        body.run(random()) * (0.07 + near) * 0.9 +
        soft.run(foam.run(random())) * hiss * 0.22 +
        far.run(sea()) * 0.045,
    };
  },

  // Air moving: a broad low rush, and two softer voices whose pitch wanders as the gusts do.
  wind: (random, rate) => {
    const length = SECONDS.wind;
    const plan = noise(191);
    const gust = drift(plan, length, 11, 5);
    const bend = drift(plan, length, 7, 4);
    const rush = filter(rate, 'low', 420, 0.6);
    const first = filter(rate, 'band', 420, 3.2);
    const second = filter(rate, 'band', 780, 4.5);
    let [loud, high] = [1, 0];
    return {
      control: (time) => {
        const g = (gust(time) + 1) / 2;
        loud = 0.35 + 0.9 * g ** 1.5;
        high = g ** 2.5;
        rush.at(260 + 420 * g);
        first.at(300 + 230 * g + 70 * bend(time));
        second.at(620 + 380 * g + 120 * bend(time + 1.3));
      },
      sample: () => {
        const x = random();
        return loud * (rush.run(x) + first.run(x) * 0.8 + second.run(x) * 0.45 * high);
      },
    };
  },
};

/** How loud a sound is to the ear, roughly: less of its lowest and highest parts is heard. */
function heard(samples: Float32Array, rate: number): number {
  const low = filter(rate, 'high', 220, 0.5);
  const high = filter(rate, 'low', 7000, 0.5);
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) sum += high.run(low.run(samples[i] as number)) ** 2;
  return Math.sqrt(sum / samples.length);
}

/**
 * Makes a sound: two channels, `SECONDS` long, whose end runs into their beginning. A generator, so
 * that a page can draw and answer between its pieces (each about a twentieth of a second of sound).
 */
export function* making(sound: Ambience, rate: number): Generator<void, Stereo> {
  const length = Math.round(SECONDS[sound] * rate);
  const join = Math.round(JOIN_S * rate);
  const every = Math.round(rate / 750);
  const channels: Stereo = [new Float32Array(length), new Float32Array(length)];
  for (const [side, channel] of channels.entries()) {
    const voice = VOICES[sound](noise(1009 * (side + 1) + sound.length), rate, side);
    const tail = new Float32Array(join);
    // The filters settle before the first sample that is kept.
    for (let i = -join; i < length + join; i++) {
      if (i % every === 0) voice.control?.((i / rate + SECONDS[sound]) % SECONDS[sound]);
      if (i % 2400 === 0) yield;
      const x = voice.sample();
      if (i >= length) tail[i - length] = x;
      else if (i >= 0) channel[i] = x;
    }
    // What would have come after the end fades out as the beginning fades in.
    for (let i = 0; i < join; i++) {
      const turn = (Math.PI / 2) * (i / join);
      channel[i] = (channel[i] as number) * Math.sin(turn) + (tail[i] as number) * Math.cos(turn);
    }
  }
  const [left, right] = channels;
  const ear = (heard(left, rate) + heard(right, rate)) / 2;
  let [sum, most] = [0, 0];
  for (const channel of channels)
    for (const x of channel) {
      sum += x * x;
      most = Math.max(most, Math.abs(x));
    }
  // As loud as the others to the ear, but never so much of the low, or so sharp, that it strains.
  const white = LEVEL * 0.55;
  const gain = Math.min(white / ear, (LEVEL * 1.8) / Math.sqrt(sum / (2 * length)), 0.9 / most);
  for (const channel of channels)
    for (let i = 0; i < length; i++) channel[i] = (channel[i] ?? 0) * gain;
  return channels;
}

/** How loud the recitation is while it is heard: its pauses are left out. */
export function voiceLevel(samples: Float32Array, rate: number): number {
  const size = Math.round(rate / 20);
  const parts: number[] = [];
  for (let at = 0; at + size <= samples.length; at += size) {
    let sum = 0;
    for (let i = at; i < at + size; i++) sum += (samples[i] as number) ** 2;
    parts.push(sum / size);
  }
  const most = Math.max(0, ...parts);
  const loud = parts.filter((part) => part > most / 100);
  return loud.length ? Math.sqrt(loud.reduce((sum, part) => sum + part, 0) / loud.length) : 0;
}

/**
 * What a level on a slider means: at its most, 8 dB under the recitation, so that is always the
 * louder; each step down is as large to the ear as the last; at 0, nothing.
 */
export const gainOf = (level: number, voice: number): number =>
  level <= 0 ? 0 : ((voice || LEVEL) / LEVEL) * 10 ** ((-8 - 34 * (1 - Math.min(1, level))) / 20);

/** The bed comes in gently, and is gone as the video ends. */
const IN_S = 0.8;
const OUT_S = 1.2;

/**
 * The recitation with its bed, `length` samples long. The recitation is untouched but for one gain
 * for the whole, and that only where the two together would pass what a file can hold.
 */
export function mixed(
  voice: Stereo,
  beds: readonly { sound: Stereo; gain: number }[],
  length: number,
  rate: number,
): Stereo {
  const out = [new Float32Array(length), new Float32Array(length)] as Stereo;
  const [fadeIn, fadeOut] = [IN_S * rate, Math.min(OUT_S * rate, length / 2)];
  let most = 0;
  out.forEach((channel, side) => {
    channel.set((voice[side] as Float32Array).subarray(0, length));
    for (const { sound, gain } of beds) {
      const loop = sound[side] as Float32Array;
      for (let i = 0; i < length; i++) {
        const shown = Math.min(1, i / fadeIn, (length - 1 - i) / fadeOut);
        channel[i] = (channel[i] as number) + (loop[i % loop.length] as number) * gain * shown;
      }
    }
    for (const x of channel) most = Math.max(most, Math.abs(x));
  });
  if (most > 0.985)
    for (const channel of out)
      for (let i = 0; i < length; i++) channel[i] = ((channel[i] as number) * 0.985) / most;
  return out;
}
