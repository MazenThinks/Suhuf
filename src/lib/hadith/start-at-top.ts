'use client';

import { useLayoutEffect } from 'react';

/**
 * Next scrolls to the top for another page, but not where only the address's query changes: from
 * one Hadith to the next, or from a topic low on the page to its Hadiths. Links that lead there
 * take `startAtTop`; the page they stay on calls the hook with what it shows. "Back" isn't such a
 * link: there the browser returns to where the reader was.
 */
let asked = false;

export const startAtTop = {
  onNavigate: () => {
    asked = true;
  },
};

export function useStartAtTop(address: string) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the address changes.
  useLayoutEffect(() => {
    if (asked) window.scrollTo({ top: 0, behavior: 'instant' });
    asked = false;
  }, [address]);
}
