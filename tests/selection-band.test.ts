import { describe, expect, it } from 'vitest';
import { bandPath, linesOfBoxes, REACH_MOST } from '@/lib/selection-band';

const box = (left: number, right: number, top: number, height = 70) => ({
  left,
  right,
  top,
  bottom: top + height,
});

describe('the band behind Quran text selected', () => {
  it('takes each line whole, whatever stands between its words, and the next where it ends', () => {
    // Two lines of words, 70px glyph boxes on a 66px pitch, set apart by gaps of any width.
    const lines = linesOfBoxes(
      [box(500, 560, 100), box(400, 480, 100), box(300, 399, 104), box(420, 560, 166)],
      30,
      66,
    );
    expect(lines).toEqual([
      { left: 300, right: 560, top: 102, bottom: 168 },
      { left: 420, right: 560, top: 168, bottom: 234 },
    ]);
  });

  it('meets with nothing between lines whose pitch is not the line height', () => {
    const lines = linesOfBoxes([box(0, 100, 0), box(0, 100, 71), box(0, 100, 142)], 30, 66);
    expect(lines.map(({ top, bottom }) => [top, bottom])).toEqual([
      [2, 70.5],
      [70.5, 141.5],
      [141.5, 210],
    ]);
  });

  const column = { left: 100, right: 700, top: 0, bottom: 1000 };
  const line = (left: number, right: number, i: number) => ({
    left,
    right,
    top: i * 60,
    bottom: (i + 1) * 60,
  });

  it('is one line rounded at its four corners, a little past its words', () => {
    // 0.12em past each end; 0.3em corners.
    expect(bandPath([line(200, 300, 0)], 20, column)).toBe(
      'M204 0H296a6 6 0 0 1 6 6V54a6 6 0 0 1 -6 6H204a6 6 0 0 1 -6 -6V6a6 6 0 0 1 6 -6Z',
    );
  });

  it('runs to the edges of the text where it goes on, square where lines meet', () => {
    const path = bandPath([line(110, 300, 0), line(104, 696, 1), line(500, 697, 2)], 20, column);
    const [first, second, third] = path.split('Z').filter(Boolean);
    // Line 1 ends at the column's edge, not where its last word does; so does line 2, both ways.
    expect(first).toMatch(/^M104 0H296a/);
    expect(first).toMatch(/V60H98V6a/);
    // Under line 1 the left corner is square; the right one sticks out past it: rounded.
    expect(second).toMatch(/^M98 60H696a6 6 0 0 1 6 6V120H104a6 /);
    // Line 3 stops where the selection does.
    expect(third).toMatch(/^M498 120H702V174a6 /);
  });

  it('leaves centred lines as wide as they are', () => {
    const lines = [line(300, 500, 0), line(250, 550, 1)];
    const path = bandPath(lines, 20, column, true);
    expect(path).toContain('M304 0H496a');
    expect(path).toContain('M254 60H546a');
    // Set from the edge, the same lines run to it (and the last one stops at its last word).
    expect(bandPath(lines, 20, column)).toBe(
      'M104 0H496a6 6 0 0 1 6 6V60H104a6 6 0 0 1 -6 -6V6a6 6 0 0 1 6 -6ZM248 60H696a6 6 0 0 1 6 6V114a6 6 0 0 1 -6 6H254a6 6 0 0 1 -6 -6V60Z',
    );
  });

  it('never reaches past its layer, however large the text', () => {
    const [, left] = /^M(-?\d+) /.exec(bandPath([line(100, 700, 0)], 200, column)) ?? [];
    // The corner's radius in from the edge.
    expect(Number(left) - 30).toBe(100 - REACH_MOST);
  });
});
