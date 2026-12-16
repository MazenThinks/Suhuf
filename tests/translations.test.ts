import file from '@content/translations.json';
import { describe, expect, it } from 'vitest';
import { routing } from '@/i18n/routing';
import { DEFAULT_TRANSLATION } from '@/lib/preferences';
import {
  resolveTranslation,
  tafsirEdition,
  translationLanguages,
  translations,
} from '@/lib/translations';

describe('content/translations.json', () => {
  it('records where it came from', () => {
    expect(file.source.url).toMatch(/^https:\/\/api\.alquran\.cloud\//);
    expect(file.source.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}/);
  });

  it('offers the default translation (Saheeh International), with English first', () => {
    expect(file.defaultTranslation).toBe(DEFAULT_TRANSLATION);
    expect(translations.find((t) => t.id === 'en.sahih')?.translator).toBe('Saheeh International');
    expect(translationLanguages[0]?.code).toBe('en');
    expect(translations[0]?.language).toBe('en');
  });

  it('has valid, unique editions with a known language and direction', () => {
    const ids = translations.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    const languages = new Set(translationLanguages.map((l) => l.code));
    for (const edition of translations) {
      expect(edition.id).toMatch(/^[a-z]{2,3}\.[a-z0-9-]+$/);
      expect(edition.id.startsWith(`${edition.language}.`)).toBe(true);
      expect(languages.has(edition.language)).toBe(true);
      expect(['ltr', 'rtl']).toContain(edition.direction);
      expect(edition.translator.trim()).toBeTruthy();
      // Translations of the meanings only: the Arabic text comes from Tanzil.
      expect(edition.language).not.toBe('ar');
    }
  });

  it('names every language in every interface language, and lists none without editions', () => {
    for (const language of translationLanguages) {
      for (const locale of routing.locales) expect(language.name[locale]?.trim()).toBeTruthy();
      expect(translations.some((t) => t.language === language.code)).toBe(true);
    }
  });

  it('has Tafsir al-Muyassar, in Arabic', () => {
    expect(tafsirEdition).toMatchObject({ id: 'ar.muyassar', language: 'ar', direction: 'rtl' });
  });
});

describe('resolveTranslation', () => {
  it('keeps "no translation", and falls back to the default for an edition no longer offered', () => {
    expect(resolveTranslation(null)).toBeNull();
    expect(resolveTranslation('en.sahih')?.id).toBe('en.sahih');
    expect(resolveTranslation('xx.removed')?.id).toBe(DEFAULT_TRANSLATION);
    const other = translations.find((t) => t.id !== DEFAULT_TRANSLATION);
    expect(resolveTranslation(other?.id ?? null)?.id).toBe(other?.id);
  });
});
