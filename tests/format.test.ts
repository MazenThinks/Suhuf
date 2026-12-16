import { describe, expect, it } from 'vitest';
import { formatDuration, formatNumber, mushafNumber } from '@/lib/format';

describe('number formatting', () => {
  it('uses Eastern Arabic digits in Arabic and Western digits in English', () => {
    expect(formatNumber(286, 'ar')).toBe('٢٨٦');
    expect(formatNumber(286, 'en')).toBe('286');
    expect(formatNumber(6236, 'en')).toBe('6,236');
  });

  it('writes Ayah numbers with Eastern Arabic digits and no grouping', () => {
    expect(mushafNumber(7)).toBe('٧');
    expect(mushafNumber(255)).toBe('٢٥٥');
  });

  it('formats durations', () => {
    expect(formatDuration(65, 'en')).toBe('1:05');
    expect(formatDuration(3729, 'en')).toBe('1:02:09');
    expect(formatDuration(0, 'en')).toBe('0:00');
    expect(formatDuration(65, 'ar')).toBe('١:٠٥');
  });
});
