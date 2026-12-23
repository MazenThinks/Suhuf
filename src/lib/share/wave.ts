/**
 * A video's waveform (the owner's twenty-eighth pass): fine bars whose heights follow one smooth
 * curve, the recitation's loudness as the ear hears it, and that fill as it plays behind a soft edge.
 * Until then each bar was measured alone, so neighbours jumped, and changed colour all at once.
 */

export const WAVE_BARS = 88;
/** How finely the sound is measured, in parts of a bar, before it is smoothed. */
const FINE = 4;
/** How far the smoothing reaches, in bars (a Gaussian's deviation): no bar stands up alone. */
const SOFT = 1.1;
/** From the loudest passage down to where nothing is drawn but a dot, in decibels. */
const RANGE_DB = 22;
/** Sets the crests a little apart from the rest. */
const CREST = 1.6;

/** A list smoothed by a Gaussian. Before it and after it there is silence. */
function smoothed(values: Float32Array, deviation: number): Float32Array {
  const reach = Math.ceil(deviation * 3);
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) =>
    Math.exp(-(((i - reach) / deviation) ** 2) / 2),
  );
  const whole = weights.reduce((sum, weight) => sum + weight, 0);
  return values.map((_, i) => {
    let sum = 0;
    for (let n = -reach; n <= reach; n++)
      sum += (values[i + n] ?? 0) * (weights[n + reach] as number);
    return sum / whole;
  });
}

/** How loud the sound is at `count` moments evenly across it, from 0 (silence) to 1 (its loudest). */
export function waveOf(samples: Float32Array, count = WAVE_BARS): number[] {
  const cells = count * FINE;
  const size = samples.length / cells;
  const level = smoothed(
    Float32Array.from({ length: cells }, (_, i) => {
      const from = Math.floor(i * size);
      const to = Math.min(samples.length, Math.max(from + 1, Math.floor((i + 1) * size)));
      let sum = 0;
      for (let n = from; n < to; n++) sum += (samples[n] as number) ** 2;
      return to > from ? Math.sqrt(sum / (to - from)) : 0;
    }),
    SOFT * FINE,
  );
  // The bar's middle lies between two of the parts measured.
  const bars = Array.from({ length: count }, (_, i) => {
    const middle = (i + 0.5) * FINE;
    return ((level[middle - 1] ?? 0) + (level[middle] ?? 0)) / 2;
  });
  const loudest = Math.max(...bars);
  if (loudest < 1e-5) return bars.map(() => 0);
  return bars.map((bar) => {
    const below = 20 * Math.log10(Math.max(bar, 1e-6) / loudest);
    return Math.max(0, 1 + below / RANGE_DB) ** CREST;
  });
}

/** Goes from 0 to 1 without a jolt at either end. */
export const eased = (share: number): number => {
  const at = Math.min(1, Math.max(0, share));
  return at * at * (3 - 2 * at);
};
