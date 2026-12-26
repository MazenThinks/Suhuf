import { MOODS, type Mood } from './palettes';
import {
  PLACES,
  type Place,
  PORTRAITS,
  type Portrait,
  VIDEO_SHAPES,
  type VideoShape,
} from './plan';

/**
 * How a video looks: every choice of the video panel but the frame, which it shares with the
 * picture's (the owner's thirty-third pass). Kept on this device, so that one's next video begins
 * as the last one was made, and read back one choice at a time: what isn't known is left out.
 */
export type VideoLook = {
  shape: VideoShape;
  mood: Mood;
  /** The words followed by their colour (words.ts). */
  byWord: boolean;
  wave: boolean;
  /** The ground's slow drift, and the Ayahs' few pixels as they come and go. */
  motion: boolean;
  mark: boolean;
  opening: boolean;
  ending: boolean;
  /** Over the Ayahs: the Surah and the Ayahs' numbers; their Juz' and page. */
  names: boolean;
  division: boolean;
  bar: boolean;
  left: boolean;
  portrait: Portrait;
  place: Place;
  /** The translation under each Ayah: an edition's id (lib/translations.ts), or none. */
  translation: string | null;
};

/** At first, ready to post: a reel with its opening, its names, the reciter and an ending. */
export const firstLook = (dark: boolean): VideoLook => ({
  shape: 'reel',
  mood: dark ? 'night' : 'parchment',
  byWord: true,
  wave: true,
  motion: true,
  mark: true,
  opening: true,
  ending: true,
  names: true,
  division: false,
  bar: false,
  left: false,
  portrait: 'pill',
  place: 'bottomLeft',
  translation: null,
});

export const LOOK_KEY = 'suhuf.video';

const CHOICES: Partial<Record<keyof VideoLook, readonly unknown[]>> = {
  shape: VIDEO_SHAPES,
  mood: MOODS,
  portrait: PORTRAITS,
  place: PLACES,
};

/** A look read from what was kept, whatever is in it: the first look where it isn't one. */
export function lookFrom(kept: unknown, first: VideoLook): VideoLook {
  if (typeof kept !== 'object' || kept === null) return first;
  const given = kept as Record<string, unknown>;
  const read = Object.entries(first).map(([name, value]) => {
    const choice = given[name];
    const known = CHOICES[name as keyof VideoLook];
    const good = known
      ? known.includes(choice)
      : name === 'translation'
        ? choice === null || typeof choice === 'string'
        : typeof choice === 'boolean';
    return [name, good ? choice : value];
  });
  return Object.fromEntries(read) as VideoLook;
}

export function keptLook(first: VideoLook): VideoLook {
  try {
    return lookFrom(JSON.parse(localStorage.getItem(LOOK_KEY) ?? 'null'), first);
  } catch {
    return first;
  }
}

/** Kept if the browser lets us; otherwise it lasts as long as the panel. */
export function keepLook(look: VideoLook) {
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(look));
  } catch {}
}
