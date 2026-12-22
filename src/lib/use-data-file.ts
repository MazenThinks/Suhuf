'use client';

import { useEffect, useMemo, useState } from 'react';

/** Files already here, so that going back to a page draws it at once. */
const loaded = new Map<string, unknown>();
const requests = new Map<string, Promise<unknown>>();
/** Files the site doesn't have (HTTP 404), which asking again won't bring. */
const absent = new Set<string>();

function load(path: string, shape?: (body: never) => unknown): Promise<unknown> {
  let request = requests.get(path);
  if (!request) {
    request = fetch(path)
      .then(async (response) => {
        if (response.status === 404) absent.add(path);
        if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
        const body = (await response.json()) as never;
        const file = shape ? shape(body) : body;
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

export type Loaded<T> = {
  data: T | null;
  failed: boolean;
  /** There is no such file; `failed` too. */
  missing: boolean;
  retry: () => void;
};

/**
 * One of the site's own data files (/data/…), loaded once; nothing while `path` is null. `shape`
 * turns what is stored into what the pages use, once: the same function for the same path.
 */
export function useDataFile<T, Stored = T>(
  path: string | null,
  shape?: (body: Stored) => T,
): Loaded<T> {
  const [arrived, setArrived] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` asks for the same file again
  useEffect(() => {
    if (path === null || loaded.has(path)) return;
    let live = true;
    load(path, shape as ((body: never) => unknown) | undefined).then(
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
      missing: path !== null && data === null && failed === path && absent.has(path),
      retry: () => {
        setFailed(null);
        setAttempt((n) => n + 1);
      },
    }),
    [data, failed, path],
  );
}
