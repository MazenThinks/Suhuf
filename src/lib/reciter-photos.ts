import photoFile from '@content/reciter-photos.json';

/**
 * Reciters' photos (the owner's seventeenth pass): freely licensed photographs from Wikimedia
 * Commons, each cropped to the reciter's face and resized by scripts/reciter-photos.py into
 * public/reciter-photos/ at two sizes: 160px (avatars) and 320 to 640px (a reciter's page, the
 * player's background; never enlarged). Their photographers and licences are in content/reciter-photo-sources.json and on
 * the About page. A reciter without a good free photo has none: the monogram stands in.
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
