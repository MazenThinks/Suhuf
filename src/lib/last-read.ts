import { ayahCountOf, type Place } from '@/lib/divisions';
import { LAST_READ_KEY } from '@/lib/last-read-key';

/**
 * The reader's last place in the Quran (the owner's twenty-sixth pass): one slot, the first Ayah in
 * view when they stopped, kept in this browser only and offered when they come back. Bookmarks are
 * My Library's (lib/library), any number of them; this one keeps itself.
 */

/** What was saved, if it is still a place in the Quran. */
export function parseLastRead(saved: string | null): Place | null {
  try {
    const place = JSON.parse(saved ?? 'null') as unknown;
    if (!Array.isArray(place) || place.length !== 2) return null;
    const [surah, ayah] = place as unknown[];
    return Number.isInteger(surah) &&
      Number.isInteger(ayah) &&
      (ayah as number) >= 1 &&
      (ayah as number) <= ayahCountOf(surah as number)
      ? [surah as number, ayah as number]
      : null;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
let raw: string | null = null;
let parsed: Place | null = null;

/** The last place read; the same object while it is the same place. */
export function lastRead(): Place | null {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(LAST_READ_KEY);
  } catch {
    // Storage refused: there is no last place.
  }
  if (saved !== raw) {
    raw = saved;
    parsed = parseLastRead(saved);
  }
  return parsed;
}

/** Keeps a place as the last one read, or forgets it (null). */
export function keepLastRead(place: Place | null) {
  try {
    if (place) window.localStorage.setItem(LAST_READ_KEY, JSON.stringify(place));
    else window.localStorage.removeItem(LAST_READ_KEY);
  } catch {
    // Storage refused (private mode, full): the place isn't kept.
  }
  for (const listener of listeners) listener();
}

/** Called when the last place changes, in this tab or another. */
export function onLastRead(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === LAST_READ_KEY || event.key === null) listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}
