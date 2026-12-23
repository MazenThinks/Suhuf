import { describe, expect, it } from 'vitest';
import { parseLastRead } from '@/lib/last-read';

describe('the last place read', () => {
  it('is an Ayah of the Quran', () => {
    expect(parseLastRead('[2,97]')).toEqual([2, 97]);
    expect(parseLastRead('[1,1]')).toEqual([1, 1]);
    expect(parseLastRead('[114,6]')).toEqual([114, 6]);
  });

  it('is nothing when what was saved is not one', () => {
    for (const saved of [
      null,
      '',
      'null',
      '{}',
      '[2]',
      '[2,97,1]',
      '[0,1]',
      '[115,1]',
      '[2,287]',
      '[2,0]',
      '[2,1.5]',
      '["2","97"]',
      '[2,97',
    ]) {
      expect(parseLastRead(saved), String(saved)).toBeNull();
    }
  });
});
