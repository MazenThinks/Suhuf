import { describe, expect, it } from 'vitest';
import {
  MAX_EXTRA_GAP_EM,
  MAX_LENGTHENED,
  PRINTED,
  pageScale,
  planLine,
  planPrintedLine,
} from '@/lib/mushaf-lines';

/**
 * Filling a Mushaf flow line (lib/mushaf-lines): lengthened letters first, a little in the gaps
 * after, never more than the room the line has, and never gaping.
 */
const EM = 30;
const filled = (gains: number[], plan: ReturnType<typeof planLine>) =>
  plan.lengthen.reduce((sum, i) => sum + (gains[i] ?? 0), 0) + plan.gap * (gains.length - 1);

describe('planLine', () => {
  it('fills a line with lengthened words before widening its gaps', () => {
    const gains = [0, 10, 0, 0, 30, 0];
    const plan = planLine(42, gains, EM);
    expect(plan.lengthen).toEqual([1, 4]);
    expect(filled(gains, plan)).toBeCloseTo(42);
    expect(plan.gap).toBeCloseTo(0.4);
  });

  it('never fills past the room the line has, so no word moves to another line', () => {
    for (const slack of [0, 1, 3, 9.5, 17, 40, 63, 120]) {
      for (const gains of [
        [0, 0, 0],
        [12, 12, 12, 12, 12],
        [3, 5.2, 10.4, 29.4, 0, 0, 7],
        [40, 0, 0],
      ]) {
        const plan = planLine(slack, gains, EM);
        expect(filled(gains, plan)).toBeLessThanOrEqual(slack + 1e-9);
        expect(plan.lengthen.length).toBeLessThanOrEqual(MAX_LENGTHENED);
        for (const i of plan.lengthen) expect(gains[i]).toBeGreaterThan(0);
      }
    }
  });

  it('never opens a gap by more than a quarter of the text size: a line that would need more is left short', () => {
    const gains = [0, 0, 0, 0];
    const plan = planLine(200, gains, EM);
    expect(plan.lengthen).toEqual([]);
    expect(plan.gap).toBe(MAX_EXTRA_GAP_EM * EM);
    expect(filled(gains, plan)).toBeLessThan(200);
  });

  it('prefers one lengthened word to several when either fills the line', () => {
    const plan = planLine(30, [10, 10, 10, 30, 0], EM);
    expect(plan.lengthen).toEqual([3]);
  });

  it('leaves a line with no room alone', () => {
    expect(planLine(0.2, [10, 10], EM)).toEqual({ lengthen: [], gap: 0 });
    expect(planLine(-4, [10, 10], EM)).toEqual({ lengthen: [], gap: 0 });
  });
});

/** Printed lines (the owner's twelfth pass): each page scaled a little, then each line filled. */
describe('pageScale', () => {
  const line = (width: number, gaps = 8) => ({ width, gaps, measure: 579, em: 30 });

  it('scales a page up to fill its lines, never past the most', () => {
    const lines = [line(570), line(500), line(520)];
    expect(pageScale(lines, lines)).toBeCloseTo(579 / (570 - 8 * PRINTED.squeezeEm * 30), 5);
    const short = [line(300), line(320)];
    expect(pageScale(short, short)).toBe(PRINTED.maxScale);
  });

  it('scales a page down only as far as its widest line needs, gaps squeezed first', () => {
    const lines = [line(560), line(640)];
    const scale = pageScale(lines, lines);
    expect(scale).toBeLessThan(1);
    expect(scale * (640 - 8 * PRINTED.squeezeEm * 30)).toBeCloseTo(579, 5);
    const wide = [line(700)];
    expect(pageScale(wide, wide)).toBeGreaterThanOrEqual(PRINTED.lastScale);
    expect(pageScale(wide, wide)).toBeLessThanOrEqual(PRINTED.minScale);
  });

  it('keeps a page with no line to fill (pages 1 and 2) at its size', () => {
    expect(pageScale([line(300), line(250)], [])).toBe(1);
  });
});

describe('planPrintedLine', () => {
  const EM_P = 32;
  it('takes from the gaps to fit a long line, down to their floor', () => {
    expect(planPrintedLine(-16, [0, 0, 0, 0, 0], EM_P, false).gap).toBeCloseTo(-4);
    expect(planPrintedLine(-400, [0, 0, 0], EM_P, false).gap).toBeCloseTo(-PRINTED.floorEm * EM_P);
  });

  it('lengthens up to five words before opening the gaps, by 0.4em at most', () => {
    const gains = [8, 8, 8, 8, 8, 8, 8, 0];
    const plan = planPrintedLine(200, gains, EM_P, false);
    expect(plan.lengthen.length).toBeLessThanOrEqual(PRINTED.maxLengthened);
    expect(plan.gap).toBeLessThanOrEqual(PRINTED.maxGapEm * EM_P + 1e-9);
  });

  it('leaves a Surah’s last line as it is unless it can be filled entirely', () => {
    expect(planPrintedLine(300, [0, 0, 0], EM_P, true)).toEqual({ lengthen: [], gap: 0 });
    const plan = planPrintedLine(12, [0, 0, 0, 0], EM_P, true);
    expect(plan.gap * 3).toBeCloseTo(12);
  });
});
