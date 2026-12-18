import { afterEach, describe, expect, it } from 'vitest';
import {
  applyPreferencesToDocument,
  DEFAULT_PREFERENCES,
  migratePreferences,
  PREFERENCES_VERSION,
  type Preferences,
  preferencesInitScript,
  sanitizePreferences,
} from '@/lib/preferences';

describe('defaults', () => {
  it('set the Quran in DigitalKhatt New Madina, with Scheherazade New and Amiri Quran as alternatives', () => {
    expect(DEFAULT_PREFERENCES.quranFont).toBe('madina');
    expect(sanitizePreferences({ quranFont: 'scheherazade' }).quranFont).toBe('scheherazade');
    expect(sanitizePreferences({ quranFont: 'amiri' }).quranFont).toBe('amiri');
  });
});

describe('migratePreferences', () => {
  it('drops the Amiri Quran that version 1 saved as its default, and keeps the rest', () => {
    const v1 = { ayahDisplay: 'flow', quranFont: 'amiri', quranSize: 32, translation: null };
    expect(migratePreferences(v1, 1)).toEqual({
      ...DEFAULT_PREFERENCES,
      ayahDisplay: 'flow',
      quranSize: 32,
      translation: null,
    });
    expect(migratePreferences({ quranFont: 'scheherazade' }, 5).quranFont).toBe('scheherazade');
  });

  it('keeps Amiri Quran when it was chosen under version 2', () => {
    expect(migratePreferences({ quranFont: 'amiri' }, 2).quranFont).toBe('amiri');
  });

  it('drops the Scheherazade New that version 4 saved as its default, and keeps a later choice', () => {
    expect(migratePreferences({ quranFont: 'scheherazade' }, 4).quranFont).toBe('madina');
    expect(migratePreferences({ quranFont: 'scheherazade' }, 5).quranFont).toBe('scheherazade');
    expect(migratePreferences({ quranFont: 'amiri' }, 4).quranFont).toBe('amiri');
  });

  it('never throws', () => {
    expect(migratePreferences(null, 0)).toEqual(DEFAULT_PREFERENCES);
    expect(migratePreferences('x', 1)).toEqual(DEFAULT_PREFERENCES);
  });
});

describe('sanitizePreferences', () => {
  it('gives the defaults for anything that is not an object', () => {
    for (const stored of [null, undefined, 'lines', 42, []]) {
      expect(sanitizePreferences(stored)).toEqual(DEFAULT_PREFERENCES);
    }
  });

  it('keeps valid values', () => {
    const valid: Preferences = {
      ayahDisplay: 'focus',
      translation: 'ur.jalandhry',
      quranFont: 'amiri',
      quranSize: 36,
      indexView: 'grid',
      indexGroup: 'juz',
      recitation: 'mahmoud-husary/r1',
      surahsPanel: false,
      recitersPanel: true,
      showTranslation: false,
      hints: ['mushaf'],
    };
    expect(sanitizePreferences(valid)).toEqual(valid);
    // "Play to the end of…" (playScope) gave way to the player's range: a saved one is dropped.
    expect(sanitizePreferences({ playScope: 'juz' })).toEqual(DEFAULT_PREFERENCES);
    expect(sanitizePreferences({ surahsPanel: 'no', recitersPanel: 0 })).toEqual(
      DEFAULT_PREFERENCES,
    );
    expect(sanitizePreferences({ translation: null }).translation).toBeNull();
  });

  it('keeps only the guides it knows, once each, and a yes-or-no translation switch', () => {
    expect(sanitizePreferences({ hints: ['range', 'x', 'mushaf', 'mushaf'] }).hints).toEqual([
      'mushaf',
    ]);
    expect(sanitizePreferences({ hints: 'mushaf' }).hints).toEqual([]);
    expect(sanitizePreferences({ showTranslation: 'no' }).showTranslation).toBe(true);
    expect(DEFAULT_PREFERENCES.ayahDisplay).toBe('flow');
  });

  it('replaces each invalid value with its default, keeping the rest', () => {
    const result = sanitizePreferences({
      ayahDisplay: 'pages',
      translation: '<script>',
      quranFont: 'comic',
      quranSize: 100,
      indexView: 'grid',
      extra: true,
    });
    expect(result).toEqual({ ...DEFAULT_PREFERENCES, indexView: 'grid' });
    expect(sanitizePreferences({ quranSize: 30.5 }).quranSize).toBeNull();
    expect(sanitizePreferences({ quranSize: 18 }).quranSize).toBeNull();
  });
});

/** A stand-in for <html>: just the parts the two functions touch. */
function fakeDocument() {
  const properties = new Map<string, string>();
  const element = {
    dataset: {} as Record<string, string>,
    style: {
      setProperty: (name: string, value: string) => properties.set(name, value),
      removeProperty: (name: string) => properties.delete(name),
    },
  };
  return {
    document: { documentElement: element },
    state: () => ({ dataset: { ...element.dataset }, properties: Object.fromEntries(properties) }),
  };
}

function runInitScript(stored: string | null) {
  const fake = fakeDocument();
  const localStorage = { getItem: () => stored };
  new Function('localStorage', 'document', preferencesInitScript)(localStorage, fake.document);
  return fake.state();
}

function runApply(preferences: Preferences) {
  const fake = fakeDocument();
  const global = globalThis as { document?: unknown };
  global.document = fake.document;
  applyPreferencesToDocument(preferences);
  return fake.state();
}

describe('the first-paint script', () => {
  afterEach(() => {
    delete (globalThis as { document?: unknown }).document;
  });

  it.each<Partial<Preferences>>([
    {},
    { ayahDisplay: 'flow' },
    { ayahDisplay: 'lines' },
    { ayahDisplay: 'focus', quranFont: 'amiri', quranSize: 40 },
    { quranFont: 'madina' },
    { quranFont: 'scheherazade' },
    { indexView: 'grid', indexGroup: 'juz', quranSize: 20 },
    { surahsPanel: false },
    { recitersPanel: false, ayahDisplay: 'focus' },
    { surahsPanel: false, recitersPanel: false },
    { recitersPanel: true },
    { surahsPanel: false, recitersPanel: true },
  ])('marks <html> exactly as the app does after hydration: %o', (change) => {
    const preferences = { ...DEFAULT_PREFERENCES, ...change };
    const stored = JSON.stringify({ state: preferences, version: PREFERENCES_VERSION });
    expect(runInitScript(stored)).toEqual(runApply(preferences));
  });

  it('agrees with the app on data saved by version 1 (its Amiri Quran is not applied)', () => {
    const state = {
      ...DEFAULT_PREFERENCES,
      quranFont: 'amiri' as const,
      ayahDisplay: 'flow' as const,
    };
    const stored = JSON.stringify({ state, version: 1 });
    expect(runInitScript(stored)).toEqual(runApply(migratePreferences(state, 1)));
    // The Mushaf flow is the default now: nothing to mark.
    expect(runInitScript(stored).dataset).toEqual({});
  });

  it('agrees with the app on "Ayah per line" saved by version 2 (the old default, not carried over)', () => {
    const state = { ...DEFAULT_PREFERENCES, ayahDisplay: 'lines' as const };
    const stored = JSON.stringify({ state, version: 2 });
    expect(runInitScript(stored)).toEqual(runApply(migratePreferences(state, 2)));
    expect(migratePreferences(state, 2).ayahDisplay).toBe('flow');
    // Chosen under version 3, it stays.
    expect(migratePreferences(state, 3).ayahDisplay).toBe('lines');
    expect(runInitScript(JSON.stringify({ state, version: 3 })).dataset).toEqual({
      ayahDisplay: 'lines',
    });
  });

  it('sets the Quran in DigitalKhatt New Madina, except for a reader who chose another face', () => {
    // Version 4 saved the old default (Scheherazade New) for everyone who changed any setting.
    const state = { ...DEFAULT_PREFERENCES, quranFont: 'scheherazade' as const };
    expect(runInitScript(JSON.stringify({ state, version: 4 }))).toEqual(
      runApply(migratePreferences(state, 4)),
    );
    expect(runInitScript(JSON.stringify({ state, version: 4 })).dataset).toEqual({});
    expect(runInitScript(JSON.stringify({ state, version: 5 })).dataset).toEqual({
      quranFont: 'scheherazade',
    });
    // Amiri Quran chosen under versions 2 to 4 stays chosen from the first paint.
    const amiri = { ...DEFAULT_PREFERENCES, quranFont: 'amiri' as const };
    expect(runInitScript(JSON.stringify({ state: amiri, version: 3 }))).toEqual(
      runApply(migratePreferences(amiri, 3)),
    );
  });

  it('starts the Reciters column collapsed, except for a reader who opened it since version 4', () => {
    expect(DEFAULT_PREFERENCES.recitersPanel).toBe(false);
    // Version 3 saved the old default (shown) for everyone who changed any setting.
    const state = { ...DEFAULT_PREFERENCES, recitersPanel: true };
    expect(migratePreferences(state, 3).recitersPanel).toBe(false);
    expect(runInitScript(JSON.stringify({ state, version: 3 }))).toEqual(
      runApply(migratePreferences(state, 3)),
    );
    expect(runInitScript(JSON.stringify({ state, version: 3 })).dataset).toEqual({});
    // Opened under version 4, it stays open; a collapse saved by any version stays collapsed.
    expect(migratePreferences(state, 4).recitersPanel).toBe(true);
    expect(runInitScript(JSON.stringify({ state, version: 4 })).dataset).toEqual({
      recitersPanel: 'open',
    });
    expect(migratePreferences({ recitersPanel: false }, 3).recitersPanel).toBe(false);
  });

  it('does nothing, and never throws, without valid saved data', () => {
    const empty = { dataset: {}, properties: {} };
    expect(runInitScript(null)).toEqual(empty);
    expect(runInitScript('not json')).toEqual(empty);
    expect(runInitScript(JSON.stringify({ state: { quranSize: 1000, quranFont: 'x' } }))).toEqual(
      empty,
    );
  });
});
