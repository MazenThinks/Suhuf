'use client';

import { useEffect, useState } from 'react';

export type Catalog = typeof import('@/lib/reciters-catalog');

/**
 * The recitation catalog (lib/reciters-catalog.ts, about 11 KB), loaded after the page: null until
 * it arrives. The module is shared, so every caller gets the same copy. With `needed` false it is
 * not loaded (yet).
 */
export function useCatalog(needed = true): Catalog | null {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  useEffect(() => {
    if (!needed) return;
    let live = true;
    void import('@/lib/reciters-catalog').then((loaded) => {
      if (live) setCatalog(loaded);
    });
    return () => {
      live = false;
    };
  }, [needed]);
  return catalog;
}
