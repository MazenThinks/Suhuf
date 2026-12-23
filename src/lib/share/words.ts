import { wordGroups } from '@/lib/line-breaks';
import type { Recited } from './layout';

/**
 * Which word of an Ayah is being recited, for a video's word-by-word highlight (the owner's
 * twenty-seventh pass). From the recording's published word times where it has them; otherwise
 * worked out here, and then the dialog says so: each word takes a share of the time the reciter's
 * voice is heard, by how long tajweed holds its letters, and a pause ends a word, never splits one.
 *
 * Measured against the published times of seven recitations by six reciters (2026-12-23): the right
 * word is marked 69% of the time, one word either side of it 95%; equal shares get 45%.
 *
 * Only a video uses these estimates, at the owner's wish: the reader follows Ayahs, and those only
 * from exact sources (architecture §6).
 */

/** One word of an Ayah while it is recited, in seconds of the video's sound. */
export type WordTime = { word: number; start: number; end: number };

const SHORT = /[\u064e-\u0650]/;
const TANWEEN = /[\u064b-\u064d\u0656\u0657\u065e]/;
const SHADDA = '\u0651';
const MADD = '\u0653';
/** Small letters that stand for a long vowel. */
const SMALL_VOWEL = /[\u0670\u06e5\u06e6]/;
const LETTER = /[\u0621-\u063a\u0641-\u064a\u066e-\u06d3]/;
/** Marks over a letter that is written and not read. */
const SILENT = /[\u06df\u06e0]/;
const PAUSE = /[\u06d6-\u06dc]/;

/**
 * How long a word is held, in counts (harakat): a short vowel one, a letter with none a little
 * less, a long vowel two, a madd four or more, a doubled letter one more. `last`: the word the
 * reciter stops on, whose vowel is drawn out.
 */
export function lengthOf(word: string, last = false): number {
  // A letter with the marks that follow it.
  const letters: { base: string; marks: string }[] = [];
  for (const c of word) {
    if (LETTER.test(c)) letters.push({ base: c, marks: '' });
    else if (letters.length) (letters.at(-1) as { marks: string }).marks += c;
  }
  // Letters named one by one at the head of a Surah carry no vowels: the ones held have a madd.
  const spelled = letters.length > 0 && !letters.some(({ marks }) => SHORT.test(marks));
  let counts = 0;
  for (const { base, marks } of letters) {
    if (SILENT.test(marks)) continue;
    if (spelled && !SMALL_VOWEL.test(marks) && !marks.includes(SHADDA)) {
      counts += marks.includes(MADD) ? 6 : 2;
      continue;
    }
    // The joining alif is passed over; an alif with nothing on it lengthens the vowel before it.
    if (base === '\u0671') continue;
    const vowelled = SHORT.test(marks) || TANWEEN.test(marks);
    counts += vowelled ? 1 : 0.9;
    if (TANWEEN.test(marks)) counts += 1;
    if (marks.includes(SHADDA)) counts += /[\u0646\u0645]/.test(base) ? 2 : 0.9;
    if (SMALL_VOWEL.test(marks)) counts += 1;
    if (marks.includes(MADD)) counts += 3.5;
  }
  if (last || PAUSE.test(word)) counts += last ? 2.5 : 1;
  return Math.max(1, counts);
}

/** Where the voice is heard in a stretch of sound, as [from, to] in seconds: breaths left out. */
export function voicedParts(
  samples: Float32Array,
  rate: number,
  from: number,
  to: number,
): [number, number][] {
  const size = Math.round(rate / 100);
  const first = Math.max(0, Math.round(from * rate));
  const count = Math.floor((Math.min(samples.length, Math.round(to * rate)) - first) / size);
  if (count < 1) return [[from, to]];
  const loud = Array.from({ length: count }, (_, n) => {
    let sum = 0;
    for (let i = first + n * size, end = i + size; i < end; i++) sum += (samples[i] ?? 0) ** 2;
    return Math.sqrt(sum / size);
  });
  const sorted = [...loud].sort((a, b) => a - b);
  // Against the loud parts of this Ayah, so a quiet recording is read as a loud one is.
  const floor = (sorted[Math.floor(count * 0.9)] ?? 0) * 0.1;
  const parts: [number, number][] = [];
  loud.forEach((level, n) => {
    if (level <= floor) return;
    const at = from + n / 100;
    const last = parts.at(-1);
    // Shorter than a breath: a letter held back, not a pause.
    if (last && at - last[1] < BREATH_S) last[1] = at + 0.01;
    else parts.push([at, at + 0.01]);
  });
  const kept = parts.filter(([a, b]) => b - a >= 0.12);
  return kept.length ? kept : [[from, to]];
}
const BREATH_S = 0.27;

/** Lengths shared out over the parts in order, the pauses between them passed over. */
function spread(
  lengths: readonly number[],
  first: number,
  parts: readonly (readonly [number, number])[],
) {
  const total = lengths.reduce((a, b) => a + b, 0);
  const heard = parts.reduce((sum, [a, b]) => sum + b - a, 0);
  const at = (share: number, ends: boolean) => {
    let left = share * heard;
    for (const [a, b] of parts) {
      // A word ends where the voice stops, and the next begins where it is heard again.
      if (left < b - a - 1e-9 || (ends && left <= b - a + 1e-9)) return a + left;
      left -= b - a;
    }
    return parts.at(-1)?.[1] ?? 0;
  };
  let done = 0;
  return lengths.map((length, i): WordTime => {
    const start = at(done / total, false);
    done += length;
    return { word: first + i, start, end: at(Math.min(1, done / total), true) };
  });
}

/**
 * The words of an Ayah over the parts where the voice is heard. Each pause falls between two words:
 * of all the ways to share the words out among the parts, the one that keeps the most even pace is
 * taken, a pause after a pause mark being the likelier. With more parts than words, or a pace no
 * reciter has, the pauses are only passed over.
 */
export function estimateWords(text: string, parts: readonly [number, number][]): WordTime[] {
  const words = wordGroups(text).map((group) => group.text);
  const lengths = words.map((word, i) => lengthOf(word, i === words.length - 1));
  const plain = () => spread(lengths, 0, parts);
  if (parts.length === 1 || parts.length > words.length) return plain();
  const sums = [0];
  for (const length of lengths) sums.push((sums.at(-1) as number) + length);
  const total = sums.at(-1) as number;
  const heard = parts.reduce((sum, [a, b]) => sum + b - a, 0);
  const pace = total / heard;
  // best[p][w]: how uneven the first `p` parts are at best when they hold the first `w` words.
  let best: number[] = [0, ...words.map(() => Number.POSITIVE_INFINITY)];
  const from: number[][] = [];
  parts.forEach(([a, b], p) => {
    const next = best.map(() => Number.POSITIVE_INFINITY);
    const taken = best.map(() => 0);
    const remaining = parts.length - p - 1;
    for (let end = p + 1; end <= words.length - remaining; end++) {
      if (remaining === 0 && end < words.length) continue;
      const marked = end === words.length || PAUSE.test(words[end - 1] as string);
      for (let start = p; start < end; start++) {
        const counts = (sums[end] as number) - (sums[start] as number);
        const expected = (b - a) * pace;
        const uneven = Math.log(counts / expected) ** 2 * Math.sqrt(expected);
        const cost = (best[start] as number) + uneven + (marked ? 0 : 0.6);
        if (cost < (next[end] as number)) {
          next[end] = cost;
          taken[end] = start;
        }
      }
    }
    from.push(taken);
    best = next;
  });
  const cuts = [words.length];
  for (let p = parts.length - 1; p >= 0; p--)
    cuts.unshift((from[p] as number[])[cuts[0] as number] as number);
  const shares = parts.map((part, p) => {
    const [start, end] = [cuts[p] as number, cuts[p + 1] as number];
    return { start, held: lengths.slice(start, end), part };
  });
  const uneven = shares.some(({ held, part: [a, b] }) => {
    const ratio = held.reduce((x, y) => x + y, 0) / ((b - a) * pace);
    return ratio > 3 || ratio < 1 / 3;
  });
  if (uneven) return plain();
  return shares.flatMap(({ start, held, part }) => spread(held, start, [part]));
}

/**
 * Where the recitation is at `time`: nothing before the first word; the word recited until the next
 * begins; and after the last, the whole Ayah (`count` words and its sign). A reciter who goes back
 * a few words keeps what they had reached.
 */
export function recitedAt(words: readonly WordTime[], count: number, time: number): Recited {
  const i = words.findLastIndex(({ start }) => start <= time + 1e-6);
  const word = words[i];
  if (!word) return { now: -1, reached: -1 };
  if (i === words.length - 1 && time >= word.end) return { now: -1, reached: count };
  let reached = -1;
  for (let n = 0; n <= i; n++) reached = Math.max(reached, (words[n] as WordTime).word);
  return { now: word.word, reached };
}
