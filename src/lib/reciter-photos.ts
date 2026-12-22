import photoFile from '@content/reciter-photos.json';

/**
 * Reciters' photos (the owner's seventeenth and eighteenth passes): the owner's own files, put by
 * hand in assets/reciter-photos/ under each reciter's code, which scripts/reciter-photos.py crops
 * and resizes into public/reciter-photos/ at two sizes: 160px (avatars) and 320 to 640px (a
 * reciter's page, the player's background; never enlarged). A reciter without a photo, as every
 * one is until the first import, has none: the monogram stands in.
 */
type PhotoFile = { photos: Record<string, { focus: string; size: number; v: string }> };
const photos = (photoFile as PhotoFile).photos;

export type ReciterPhoto = {
  /** The 160px square, for avatars. */
  small: string;
  /** The larger square, 320 to 640px. */
  large: string;
  /** Where the face is, as a CSS position (for a crop other than the square's). */
  focus: string;
};

export function reciterPhoto(code: string | null | undefined): ReciterPhoto | null {
  const entry = code ? photos[code] : undefined;
  if (!code || !entry) return null;
  // The file's own hash in its address: a replaced photo is fetched anew.
  return {
    small: `/reciter-photos/${code}-160.webp?v=${entry.v}`,
    large: `/reciter-photos/${code}.webp?v=${entry.v}`,
    focus: entry.focus,
  };
}
