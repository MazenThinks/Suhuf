import { useSyncExternalStore } from 'react';
import { chunkOf, chunkPath, isPage, type MushafChunk, type MushafPage } from '@/lib/mushaf';

/**
 * The Mushaf pages this tab has: those a reader page opened with, and the chunks of ten pages
 * loaded as the reader moves on (lib/mushaf.ts). Kept while the tab is open, so moving between
 * Surahs never loads a page twice; across visits the browser's cache serves the chunk files.
 */

const pages = new Map<number, MushafPage>();
const requests = new Map<number, Promise<void>>();
const listeners = new Set<() => void>();
let version = 0;

function changed() {
  version++;
  for (const listener of listeners) listener();
}

export function addPages(list: readonly MushafPage[]) {
  let added = false;
  for (const page of list) {
    if (pages.has(page.page)) continue;
    pages.set(page.page, page);
    added = true;
  }
  if (added) changed();
}

export const getPage = (page: number): MushafPage | undefined => pages.get(page);

/** A chunk as the build writes it (the build checked its text against Tanzil's). */
function isChunk(value: unknown, chunk: number): value is MushafChunk {
  const body = value as Partial<MushafChunk> | null;
  return (
    body?.chunk === chunk &&
    Array.isArray(body.pages) &&
    body.pages.every(
      (page) =>
        isPage(page?.page) &&
        chunkOf(page.page) === chunk &&
        Array.isArray(page.segments) &&
        page.segments.every(
          (s: Partial<MushafPage['segments'][number]>) =>
            Array.isArray(s.ayahs) &&
            typeof s.from === 'number' &&
            typeof s.to === 'number' &&
            s.ayahs.length === s.to - s.from + 1,
        ),
    )
  );
}

/** Loads the chunk a page is in, once (a failed load is tried again on the next call). */
export function loadPage(page: number): Promise<void> {
  if (pages.has(page)) return Promise.resolve();
  const chunk = chunkOf(page);
  let request = requests.get(chunk);
  if (!request) {
    request = fetch(chunkPath(chunk))
      .then((response) => {
        if (!response.ok) throw new Error(`Mushaf chunk ${chunk}: HTTP ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((body) => {
        if (!isChunk(body, chunk)) throw new Error(`Mushaf chunk ${chunk}: unexpected content`);
        addPages(body.pages);
      })
      .catch((error: unknown) => {
        requests.delete(chunk);
        throw error;
      });
    requests.set(chunk, request);
  }
  return request;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-renders when pages arrive. */
export function useMushafPages(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
}
