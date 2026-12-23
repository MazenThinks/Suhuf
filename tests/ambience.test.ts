import { describe, expect, it } from 'vitest';
import {
  type Ambience,
  gainOf,
  making,
  mixed,
  NATURE,
  NOISES,
  type Stereo,
  voiceLevel,
} from '../src/lib/share/ambience';

/*
 * The sounds a video may have under its recitation are made, not recorded: here they are measured,
 * since nothing in a test can listen to them.
 */

const RATE = 24000;
const made = new Map<Ambience, Stereo>();
for (const kind of [...NOISES, ...NATURE]) {
  const work = making(kind, RATE);
  let step = work.next();
  while (!step.done) step = work.next();
  made.set(kind, step.value);
}
const sound = (kind: Ambience) => made.get(kind) as Stereo;
const rms = (samples: Float32Array) =>
  Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);

/** How much of a sound's strength lies above a pitch: a plain one-pole filter is enough here. */
function above(samples: Float32Array, hertz: number): number {
  const keep = Math.exp((-2 * Math.PI * hertz) / RATE);
  let low = 0;
  let sum = 0;
  for (const x of samples) {
    low = x + keep * (low - x);
    sum += (x - low) ** 2;
  }
  return Math.sqrt(sum / samples.length) / rms(samples);
}

describe.each([...NOISES, ...NATURE])('%s', (kind) => {
  it('is heard on both sides, never too loud, and joins its own end', () => {
    const [left, right] = sound(kind);
    expect(left).toHaveLength(right.length);
    expect(left).not.toEqual(right);
    for (const channel of [left, right]) {
      expect(channel.every((x) => Math.abs(x) <= 0.901)).toBe(true);
      expect(rms(channel)).toBeGreaterThan(0.02);
      // The step from its last sample to its first is one like any other in it.
      let largest = 0;
      for (let i = 1; i < channel.length; i++)
        largest = Math.max(largest, Math.abs((channel[i] ?? 0) - (channel[i - 1] ?? 0)));
      expect(Math.abs((channel[0] ?? 0) - (channel.at(-1) ?? 0))).toBeLessThanOrEqual(largest);
    }
  });
});

describe('the sounds beside each other', () => {
  it('brown noise is darker than white, and deep brown than brown', () => {
    const [white, brown, deep] = NOISES.map((kind) => above(sound(kind)[0], 1000));
    // What this filter leaves of noise that is as strong at every pitch, worked out on paper.
    expect(white).toBeCloseTo(0.818, 2);
    expect(brown).toBeLessThan(0.4);
    expect(deep).toBeLessThan((brown as number) / 2);
  });

  it('waves come in and draw back; rain is steady', () => {
    const levels = (samples: Float32Array) => {
      const parts: number[] = [];
      for (let at = 0; at + RATE / 2 <= samples.length; at += RATE / 2)
        parts.push(20 * Math.log10(rms(samples.subarray(at, at + RATE / 2))));
      return Math.max(...parts) - Math.min(...parts);
    };
    expect(levels(sound('waves')[0])).toBeGreaterThan(10);
    expect(levels(sound('wind')[0])).toBeGreaterThan(6);
    expect(levels(sound('rain')[0])).toBeLessThan(4);
  });
});

describe('the bed under a recitation', () => {
  /** Two seconds of a voice, a second's breath, two more. */
  const voice = Float32Array.from({ length: RATE * 5 }, (_, i) =>
    i >= RATE * 2 && i < RATE * 3 ? 0 : 0.4 * Math.sin((2 * Math.PI * 180 * i) / RATE),
  );
  const recitation: Stereo = [voice, voice.slice()];

  it('is always quieter than the recitation, whatever the level', () => {
    const level = voiceLevel(voice, RATE);
    // Its pauses don't make a voice quieter.
    expect(level).toBeCloseTo(0.4 / Math.SQRT2, 2);
    expect(gainOf(0, level)).toBe(0);
    let last = 0;
    for (const at of [0.05, 0.3, 0.6, 1]) {
      const gain = gainOf(at, level);
      expect(gain).toBeGreaterThan(last);
      last = gain;
    }
    for (const kind of [...NOISES, ...NATURE])
      expect(rms(sound(kind)[0]) * gainOf(1, level)).toBeLessThan(level * 0.8);
  });

  it('comes in and goes out gently, and leaves the recitation itself as it is', () => {
    const length = RATE * 6;
    const out = mixed(recitation, [{ sound: sound('rain'), gain: 0.5 }], length, RATE);
    expect(out[0]).toHaveLength(length);
    const under = out[0].map((x, i) => x - (voice[i] ?? 0));
    expect(Math.abs(under[0] ?? 1)).toBeLessThan(1e-6);
    expect(Math.abs(under.at(-1) ?? 1)).toBeLessThan(1e-6);
    expect(rms(under.subarray(RATE * 2, RATE * 3))).toBeCloseTo(rms(sound('rain')[0]) * 0.5, 1);
    expect(rms(under.subarray(0, RATE / 10))).toBeLessThan(0.02);
    // Nothing under it: the same samples.
    expect(mixed(recitation, [], voice.length, RATE)[0]).toEqual(voice);
  });

  it('never passes what a file can hold: then the whole is turned down as one', () => {
    const loud: Stereo = [voice.map((x) => x * 2.45), voice.map((x) => x * 2.45)];
    const out = mixed(loud, [{ sound: sound('white'), gain: 1.5 }], voice.length, RATE);
    const most = Math.max(
      ...Array.from({ length: 50 }, (_, n) =>
        out[0]
          .subarray((n * voice.length) / 50, ((n + 1) * voice.length) / 50)
          .reduce((a, x) => Math.max(a, Math.abs(x)), 0),
      ),
    );
    expect(most).toBeLessThanOrEqual(0.9851);
    expect(most).toBeGreaterThan(0.9);
  });
});
