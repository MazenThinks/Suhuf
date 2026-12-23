'use client';

import { useSyncExternalStore } from 'react';

const subscribeNever = () => () => {};

/** sessionStorage key of the place saved when the reader leaves the page (MushafReader). */
export const RELOAD_KEY = 'suhuf.readerPlace';

/**
 * Puts the reader at its place while the page loads, before React hydrates: the Ayah in the URL's
 * hash, the Ayah being read before a reload, or the route's Surah title when that Surah begins
 * inside a page. The reader goes to the same place once hydrated; done here first, nothing moves
 * then, so a first tap lands where it was aimed and the page does not jump on slow phones.
 *
 * Only for the Mushaf flow, the markup the server renders: another saved mode, or the flow page by
 * page, replaces it after hydration. Only the copy in the server HTML runs (see PreferencesScript).
 */
export function ReaderPlaceScript({
  routeSurah,
  atTitle,
}: {
  /** The route's Surah ("#ayah-7" is an Ayah of it); null on the Mushaf's own route. */
  routeSurah: number | null;
  /** Whether the reader opens at the route Surah's title (it begins inside a page). */
  atTitle: boolean;
}) {
  const isBrowserRender = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  if (isBrowserRender) return null;
  const script = `(function(){try{var d=document;if(d.documentElement.matches('[data-ayah-display],[data-mushaf-slides]'))return;var x=location.hash,r=${routeSurah ?? 0},id=null,m;if(/^#(page|surah)-\\d{1,3}$|^#ayah-\\d{1,3}-\\d{1,3}$/.test(x))id=x.slice(1);else if(r&&(m=/^#ayah-(\\d{1,3})$/.exec(x)))id="ayah-"+r+"-"+m[1];if(!id){try{var n=performance.getEntriesByType("navigation")[0],s=sessionStorage.getItem(${JSON.stringify(RELOAD_KEY)}),v=s&&JSON.parse(s);if(n&&n.type==="reload"&&v&&v.path===location.pathname&&v.place)id="ayah-"+v.place[0]+"-"+v.place[1]}catch(e){}}if(!id&&${atTitle})id="surah-"+r;var e=id&&d.getElementById(id);if(e)e.scrollIntoView({block:"start"})}catch(e){}})()`;
  // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script built from our own numbers, no user input.
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
