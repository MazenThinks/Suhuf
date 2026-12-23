import photoFile from '@content/dawah-photos.json';

/**
 * The scholars' and shows' photos, where the owner has put one (assets/dawah-photos/, brought in by
 * scripts/reciter-photos.py --dawah): a square of up to 192px by their id. Without one the monogram
 * stands in, so a photo may come at any time or never.
 */
type PhotoFile = { photos: Record<string, { size: number; v: string }> };
const photos = (photoFile as PhotoFile).photos;

export function dawahPhoto(id: string | undefined): string | null {
  const entry = id ? photos[id] : undefined;
  // The file's own hash in its address: a replaced photo is fetched anew.
  return entry ? `/dawah-photos/${id}.webp?v=${entry.v}` : null;
}
