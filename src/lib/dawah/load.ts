'use client';

import { useDataFile } from '@/lib/use-data-file';
import { type DawahCatalog, type PackedCatalog, unpackCatalog } from './model';

/** Every video, playlist and show (/data/dawah/catalog.json), once something needs them all. */
export const useDawahCatalog = (needed = true) =>
  useDataFile<DawahCatalog, PackedCatalog>(
    needed ? '/data/dawah/catalog.json' : null,
    unpackCatalog,
  );

/** How many rows a list showed, by address: "back" finds it as long as it was. This visit only. */
const lengths = new Map<string, number>();
export const rememberLength = (address: string, shown: number) => lengths.set(address, shown);
export const lengthAt = (address: string) => lengths.get(address);
