import { describe, expect, it } from 'vitest';
import { initialOf } from '../src/lib/initial';
import { withBed } from '../src/lib/share/bed';
import { CAPTION_LINE, captionLines, captionOf } from '../src/lib/share/captions';
import { firstLook, lookFrom } from '../src/lib/share/look';
import { FAINT, GROUNDS, MOOD_PALETTES, MOODS, type Mood } from '../src/lib/share/palettes';
import { contrastRatio as contrast } from './lib/contrast';

const part = (color: string, n: number) => Number.parseInt(color.slice(n, n + 2), 16);
/** One colour laid over another. */
const over = (color: string, alpha: number, under: string) =>
  `#${[1, 3, 5]
    .map((n) => Math.round(part(color, n) * alpha + part(under, n) * (1 - alpha)))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`;

/** Every ground a mood's text may stand on: its two ends, and each under its light at its strongest. */
const groundsOf = (mood: Mood) => {
  const { ground } = MOOD_PALETTES[mood];
  if (mood === 'light' || mood === 'dark') return [ground];
  const { from, to, light } = GROUNDS[mood];
  const plain = [ground, from, to];
  return light ? [...plain, ...plain.map((under) => over(light.color, light.alpha, under))] : plain;
};

describe("a video's moods", () => {
  it.each(MOODS)('%s reads everywhere on its ground, in its darkest and its lightest', (mood) => {
    const colors = MOOD_PALETTES[mood];
    for (const ground of groundsOf(mood)) {
      expect(contrast(colors.ink, ground), 'title').toBeGreaterThanOrEqual(7);
      expect(contrast(colors.played, ground), 'recited').toBeGreaterThanOrEqual(7);
      expect(contrast(colors.now, ground), 'being recited').toBeGreaterThanOrEqual(4.5);
      expect(contrast(colors.ahead, ground), 'to come').toBeGreaterThanOrEqual(3);
      expect(contrast(colors.quiet, ground), 'names').toBeGreaterThanOrEqual(4.5);
      // The names, the time and the waveform may stand on the reciter's faint picture.
      const faint = over(colors.line, FAINT[mood], ground);
      expect(contrast(colors.quiet, faint), 'names on the picture').toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(colors.quiet, colors.cartouche), 'the pill').toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.ink, colors.cartouche), 'the banner').toBeGreaterThanOrEqual(7);
    expect(contrast(colors.played, colors.ahead)).toBeGreaterThanOrEqual(3);
  });
});

describe('the choices kept for the next video', () => {
  const first = firstLook(true);

  it('are what they were', () => {
    const chosen = {
      ...first,
      shape: 'square',
      mood: 'parchment',
      portrait: 'badge',
      place: 'side',
      opening: false,
      bar: true,
      translation: 'en.sahih',
    } as const;
    expect(lookFrom(JSON.parse(JSON.stringify(chosen)), first)).toEqual(chosen);
  });

  it('are the first ones where nothing readable was kept', () => {
    for (const kept of [null, undefined, 3, 'reel', []])
      expect(lookFrom(kept, first)).toEqual(first);
    expect(
      lookFrom({ shape: 'imax', mood: 7, opening: 'yes', translation: 4, more: true }, first),
    ).toEqual(first);
    // One bad choice takes no good one with it.
    expect(lookFrom({ shape: 'imax', bar: true }, first)).toEqual({ ...first, bar: true });
  });

  it('begin ready to post', () => {
    expect(first).toMatchObject({ shape: 'reel', opening: true, ending: true, names: true });
    expect(first.translation).toBeNull();
    expect(firstLook(false).mood).toBe('parchment');
  });
});

describe('a translation under its Ayah', () => {
  /** Half an em a letter. */
  const measure = (text: string) => Array.from(text).length * 0.5;
  const english =
    'In their hearts is disease, so Allah has increased their disease; and for them is a painful punishment because they [habitually] used to lie.';

  it('keeps every letter, on lines as even as they can be', () => {
    const caption = captionOf(english, 'en', measure);
    for (const max of [12, 20, 28, 60]) {
      const lines = captionLines(caption, max);
      expect(lines.join(' ')).toBe(english);
      for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(max + 1e-6);
    }
    const lines = captionLines(caption, 28).map(measure);
    expect(Math.min(...lines)).toBeGreaterThan(Math.max(...lines) * 0.7);
    expect(CAPTION_LINE).toBeGreaterThan(1.3);
  });

  it.each([
    ['zh', '他们的心里有病，故真主增加他们的心病；他们将为说谎而遭受重大的刑罚。'],
    ['ja', 'かれらの心には病が宿っている。アッラーは，その病を重くする。'],
    ['th', 'ในหัวใจของพวกเขานั้นมีโรค ดังนั้นอัลลอฮฺได้ทรงเพิ่มโรคแก่พวกเขาอีก'],
  ])(
    'parts a script written without spaces (%s) at its words, and loses nothing',
    (language, text) => {
      const lines = captionLines(captionOf(text, language, measure), 12);
      expect(lines.length).toBeGreaterThan(1);
      expect(lines.join('').replaceAll(' ', '')).toBe(text.replaceAll(' ', ''));
      // No line begins with a sign that ends the one before.
      for (const line of lines) expect(line).not.toMatch(/^[，。；、]/);
    },
  );

  it('is nothing where there is nothing', () => {
    expect(captionLines(captionOf('Alif', 'en', measure), 20)).toEqual(['Alif']);
  });
});

describe('the sound of a video with an opening', () => {
  const channel = Float32Array.from({ length: 100 }, (_, i) => (i + 1) / 200);
  const sound = { channels: [channel, channel], starts: [], duration: 100 / 48_000, words: null };

  it('is the recitation, sample for sample, after its silence', async () => {
    const [left, right] = await withBed(sound as never, {}, 260, 40);
    expect(left).toHaveLength(260);
    expect(left.subarray(40, 140)).toEqual(channel);
    expect(right).toEqual(left);
    expect([...left.subarray(0, 40), ...left.subarray(140)].every((x) => x === 0)).toBe(true);
  });

  it('is the recitation itself where there is neither opening nor background sound', async () => {
    expect((await withBed(sound as never, {}, 260))[0]).toBe(channel);
  });
});

describe('the letter in place of a photo', () => {
  it("is the name's first, its title left out", () => {
    expect(initialOf('Mishary Alafasi')).toBe('M');
    expect(initialOf(' Dr. Ibrahem Emam')).toBe('I');
    expect(initialOf('د. إبراهيم')).toBe('إ');
    expect(initialOf('')).toBe('');
  });
});
