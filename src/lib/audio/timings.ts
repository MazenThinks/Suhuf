import { type AyahTiming, validateTimings } from '@/lib/audio/sync';
import { ayahCountOf } from '@/lib/divisions';
import { ayahTimingsUrl } from '@/lib/reciters';

const cache = new Map<string, Promise<AyahTiming[]>>();

/**
 * A recording's published Ayah timings for a Surah, checked (lib/audio/sync.ts) and kept for the
 * visit, for the player and for a video's sound. The request is shared: `signal` ends it for
 * everyone waiting, so only the player, whose it is, passes one that is ever aborted.
 */
export function fetchTimings(
  code: string,
  surah: number,
  signal?: AbortSignal,
): Promise<AyahTiming[]> {
  const key = `${code}|${surah}`;
  let promise = cache.get(key);
  if (!promise) {
    promise = fetch(ayahTimingsUrl(code, surah), { signal })
      .then((response) => {
        if (!response.ok) throw new Error(`timings ${code} ${surah}: HTTP ${response.status}`);
        return response.json();
      })
      .then((body) => validateTimings(body, surah, ayahCountOf(surah)));
    promise.catch(() => cache.delete(key));
    cache.set(key, promise);
  }
  return promise;
}
