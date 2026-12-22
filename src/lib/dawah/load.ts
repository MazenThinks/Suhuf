'use client';

import { useDataFile } from '@/lib/use-data-file';
import { type DawahCatalog, type PackedCatalog, unpackCatalog, videoFile } from './model';

const useCatalogFile = (path: string | null) =>
  useDataFile<DawahCatalog, PackedCatalog>(path, unpackCatalog);

/** A video, with the lists it is in: the file it shares with some others. */
export const useVideoFile = (id: string) =>
  useCatalogFile(`/data/dawah/videos/${videoFile(id)}.json`);

/** One list with all its videos; `missing` where there is no such list. */
export function useListFile(id: string | null) {
  const known = id !== null && /^[\w-]+$/.test(id);
  const file = useCatalogFile(known ? `/data/dawah/lists/${id}.json` : null);
  return { ...file, missing: file.missing || (id !== null && !known) };
}

/** The newest videos (`newestPiece`): what the feed reads before it needs them all. */
export const useRecentVideos = (needed: boolean) =>
  useCatalogFile(needed ? '/data/dawah/recent.json' : null);

/** Everything of a scholar's (`scholarPiece`). */
export const useScholarFile = (id: string, needed: boolean) =>
  useCatalogFile(needed ? `/data/dawah/scholars/${id}.json` : null);

/** Every video, playlist and show (/data/dawah/catalog.json), once something needs them all. */
export const useDawahCatalog = (needed = true) =>
  useCatalogFile(needed ? '/data/dawah/catalog.json' : null);

/** How many rows a list showed, by address: "back" finds it as long as it was. This visit only. */
const lengths = new Map<string, number>();
export const rememberLength = (address: string, shown: number) => lengths.set(address, shown);
export const lengthAt = (address: string) => lengths.get(address);
