'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Locale } from '@/i18n/routing';
import {
  type ArabicHadith,
  type EnglishHadith,
  type HadithChunk,
  type HadithList,
  type HadithTexts,
  type PackedHadithList,
  unpackList,
} from './model';

/** Files already here, so that going back to a page draws it at once. */
const loaded = new Map<string, unknown>();
const requests = new Map<string, Promise<unknown>>();

function load(path: string): Promise<unknown> {
  let request = requests.get(path);
  if (!request) {
    request = fetch(path)
      .then(async (response) => {
        if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
        const body = (await response.json()) as unknown;
        const file = path.includes('/list-') ? unpackList(body as PackedHadithList) : body;
        loaded.set(path, file);
        return file;
      })
      .catch((error: unknown) => {
        requests.delete(path);
        throw error;
      });
    requests.set(path, request);
  }
  return request;
}

export type Loaded<T> = { data: T | null; failed: boolean; retry: () => void };

/** One of the section's data files (lib/hadith/model.ts), loaded once; nothing while `path` is null. */
function useFile<T>(path: string | null): Loaded<T> {
  const [arrived, setArrived] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` asks for the same file again
  useEffect(() => {
    if (path === null || loaded.has(path)) return;
    let live = true;
    load(path).then(
      () => live && setArrived(path),
      () => live && setFailed(path),
    );
    return () => {
      live = false;
    };
  }, [path, attempt]);
  // `arrived` only asks for the render that finds the file here.
  void arrived;
  const data = path === null ? null : ((loaded.get(path) as T | undefined) ?? null);
  return useMemo(
    () => ({
      data,
      failed: path !== null && data === null && failed === path,
      retry: () => {
        setFailed(null);
        setAttempt((n) => n + 1);
      },
    }),
    [data, failed, path],
  );
}

export const useHadithList = (locale: Locale, needed: boolean) =>
  useFile<HadithList>(needed ? `/data/hadith/list-${locale}.json` : null);

export const useHadithTexts = (language: Locale, needed: boolean) =>
  useFile<HadithTexts>(needed ? `/data/hadith/text-${language}.json` : null);

export const useArabicChunk = (chunk: number | null) =>
  useFile<HadithChunk<ArabicHadith>>(chunk === null ? null : `/data/hadith/ar-${chunk}.json`);

export const useEnglishChunk = (chunk: number | null) =>
  useFile<HadithChunk<EnglishHadith>>(chunk === null ? null : `/data/hadith/en-${chunk}.json`);

/**
 * The results a Hadith was opened from, for the reader's previous and next and the way back. Kept
 * for this visit only, in memory: a Hadith opened from a link has none.
 */
export type HadithResults = { href: string; ids: readonly string[]; shown: number };
let results: HadithResults | null = null;
export const rememberResults = (next: HadithResults) => {
  results = next;
};
export const lastResults = () => results;
