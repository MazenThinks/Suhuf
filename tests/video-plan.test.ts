import { describe, expect, it } from 'vitest';
import {
  ENDING,
  FPS,
  OPENING,
  PLACES,
  type PlanOptions,
  PORTRAITS,
  placeOf,
  placesOf,
  planOf,
  SAFE,
  timelineOf,
  VIDEO_SHAPES,
} from '../src/lib/share/plan';

type Box = { x: number; y: number; width: number; height: number };

/** Every way a video's options can be set. */
const all: PlanOptions[] = [];
const yes = [true, false];
for (const shape of VIDEO_SHAPES)
  for (const portrait of PORTRAITS)
    for (const place of PLACES)
      for (const frame of yes)
        for (const over of yes)
          for (const wave of yes)
            for (const bar of yes)
              for (const left of yes)
                for (const mark of yes)
                  all.push({ shape, portrait, place, frame, over, wave, bar, left, mark });

const meet = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const named = (options: PlanOptions) => JSON.stringify(options);

describe("a video's layout, for every choice of its options", () => {
  it('sets nothing over anything else, and everything inside the picture', () => {
    for (const options of all) {
      const plan = planOf(options);
      const { banner, over, text, wave, name, pill, badge, bar, left, mark } = plan;
      const boxes = Object.entries({
        banner,
        over,
        text,
        wave,
        name,
        pill,
        badge,
        bar,
        left,
        mark,
      }).filter((entry): entry is [string, Box] => entry[1] !== null);
      for (const [i, [one, a]] of boxes.entries()) {
        const where = `${one} ${named(options)}`;
        expect(a.width, where).toBeGreaterThan(0);
        expect(a.height, where).toBeGreaterThan(0);
        expect(a.x, where).toBeGreaterThanOrEqual(0);
        expect(a.y, where).toBeGreaterThanOrEqual(0);
        expect(a.x + a.width, where).toBeLessThanOrEqual(plan.width);
        expect(a.y + a.height, where).toBeLessThanOrEqual(plan.height);
        for (const [other, b] of boxes.slice(i + 1))
          expect(meet(a, b), `${one} over ${other} ${named(options)}`).toBe(false);
      }
      // The reciter is named once, by the name or by the pill.
      expect([name, pill].filter(Boolean), named(options)).toHaveLength(1);
      // Room for an Ayah to be read.
      expect(text.width, named(options)).toBeGreaterThanOrEqual(740);
      expect(text.height, named(options)).toBeGreaterThanOrEqual(380);
    }
  });

  it("never puts the reciter's faint picture behind the Ayahs", () => {
    for (const options of all) {
      const { watermark, text } = planOf(options);
      if (options.portrait !== 'watermark') expect(watermark).toBeNull();
      else expect(watermark && meet(watermark, text), named(options)).toBe(false);
    }
  });

  it('keeps the TikTok and Reels format clear of what the apps lay over it', () => {
    for (const options of all) {
      if (options.shape !== 'reel') continue;
      const { banner, over, text, wave, name, pill, badge, bar, left, mark, card } =
        planOf(options);
      const where = named(options);
      // The Ayahs, their names and the opening: inside the strictest area published.
      for (const box of [banner, over, text, card]) {
        if (!box) continue;
        expect(box.y, where).toBeGreaterThanOrEqual(SAFE.top);
        expect(box.y + box.height, where).toBeLessThanOrEqual(SAFE.strictBottom);
      }
      // The rest: over an ordinary post's caption.
      for (const box of [wave, name, pill, badge, bar, left, mark]) {
        if (!box) continue;
        expect(box.y, where).toBeGreaterThanOrEqual(SAFE.top);
        expect(box.y + box.height, where).toBeLessThanOrEqual(SAFE.plainBottom);
      }
      // The apps' own buttons stand at the right; only a circle at the left goes past the margin.
      for (const box of [banner, over, text, card, wave, name, pill, badge, bar, left, mark]) {
        if (!box) continue;
        expect(box.x, where).toBeGreaterThanOrEqual(box === badge ? SAFE.edge : SAFE.side);
        expect(box.x + box.width, where).toBeLessThanOrEqual(1080 - SAFE.side);
      }
    }
  });

  it('keeps the Ayahs and the name in the middle, wherever the picture stands', () => {
    for (const options of all) {
      const { text, name, wave, width } = planOf(options);
      for (const box of [text, name, wave])
        if (box) expect(box.x + box.width / 2, named(options)).toBe(width / 2);
    }
  });

  it('gives each kind of picture only the places it can have', () => {
    expect(placesOf('badge')).toEqual(PLACES);
    expect(placesOf('none')).toEqual([]);
    for (const portrait of ['pill', 'watermark'] as const) {
      expect(placesOf(portrait)).not.toContain('side');
      expect(placeOf(portrait, 'side')).toBe('bottomLeft');
      expect(placeOf(portrait, 'topRight')).toBe('topRight');
    }
  });
});

describe("a video's course in time", () => {
  it('is the recitation and a moment, with neither opening nor ending', () => {
    const { voiceAt, voiceEnd, total, at } = timelineOf(10, false, false);
    expect([voiceAt, voiceEnd]).toEqual([0, 10]);
    expect(total).toBeCloseTo(10.7);
    for (const time of [0, 5, 10.6]) expect(at(time)).toMatchObject({ stage: 1, card: null });
  });

  it('opens inside three seconds, the Ayahs there when the first word is', () => {
    const { voiceAt, at } = timelineOf(10, true, false);
    expect(voiceAt).toBeLessThan(3);
    expect(at(0)).toMatchObject({ stage: 0, travel: 0, card: 'opening' });
    expect(at(OPENING.hold)).toMatchObject({ stage: 0, travel: 0 });
    expect(at(voiceAt).stage).toBeGreaterThan(0.85);
    expect(at(OPENING.hold + OPENING.settle).stage).toBe(1);
  });

  it('ends after the last word, and lasts to its last picture', () => {
    const { voiceEnd, total, frames, at } = timelineOf(10, true, true);
    expect(at(voiceEnd)).toMatchObject({ stage: 1, card: null });
    expect(at(voiceEnd + ENDING.rest)).toMatchObject({ stage: 1 });
    expect(at(voiceEnd + ENDING.rest + ENDING.settle)).toMatchObject({ stage: 0, card: 'ending' });
    expect(at((frames - 1) / FPS)).toMatchObject({ stage: 0, travel: 0, until: 0 });
    expect(total - voiceEnd).toBeLessThan(3.5);
  });

  it("brings the Surah's name past the Ayahs' place before they show, and never jumps", () => {
    const { frames, at } = timelineOf(6, true, true);
    let before = at(0);
    for (let n = 1; n < frames; n++) {
      const now = at(n / FPS);
      if (now.stage > 0.05) expect(now.travel).toBeGreaterThan(0.75);
      expect(Math.abs(now.stage - before.stage)).toBeLessThan(0.2);
      expect(Math.abs(now.travel - before.travel)).toBeLessThan(0.2);
      before = now;
    }
  });
});
