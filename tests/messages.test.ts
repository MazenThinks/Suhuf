import { describe, expect, it } from 'vitest';
import { routing } from '@/i18n/routing';
import ar from '@/messages/ar.json';
import en from '@/messages/en.json';
import shareAr from '@/messages/share/ar.json';
import shareEn from '@/messages/share/en.json';

// The share dialog's words are files of their own, loaded with it.
const messages: Record<string, unknown> = {
  ar: { ...ar, Share: shareAr },
  en: { ...en, Share: shareEn },
};

function flatten(value: unknown, prefix = ''): Record<string, unknown> {
  if (value === null || typeof value !== 'object') return { [prefix]: value };
  return Object.assign(
    {},
    ...Object.entries(value).map(([key, child]) =>
      flatten(child, prefix ? `${prefix}.${key}` : key),
    ),
  );
}

describe('UI messages', () => {
  it('exist for every supported locale', () => {
    expect(Object.keys(messages).sort()).toEqual([...routing.locales].sort());
  });

  const reference = Object.keys(flatten(messages.en)).sort();

  it.each(routing.locales)('%s has exactly the same keys as en', (locale) => {
    expect(Object.keys(flatten(messages[locale])).sort()).toEqual(reference);
  });

  it.each(routing.locales)('%s has no empty strings', (locale) => {
    const empty = Object.entries(flatten(messages[locale])).filter(
      ([, text]) => typeof text !== 'string' || text.trim() === '',
    );
    expect(empty).toEqual([]);
  });
});
