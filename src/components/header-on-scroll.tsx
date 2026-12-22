'use client';

import { useEffect } from 'react';

/** Within this distance of the top of the page, the header always shows. */
export const TOP_ZONE = 64;
/** How far the reader scrolls one way before the header goes or comes back (no flicker). */
export const TRAVEL = 24;

/** Shows the header, or lets it step aside (globals.css reads the mark on <html>). */
export function setHeaderHidden(hidden: boolean) {
  const root = document.documentElement;
  if (!hidden) delete root.dataset.headerHidden;
  else root.dataset.headerHidden = '';
}

/**
 * Before the page jumps to an element at its top (block "start"): the header as it will be once
 * the jump has landed, gone on the way down and back on the way up. Jumps stop clear of the header
 * (scroll-padding-top follows --header-shown), so with the header set first, the jump measures from
 * where the reader's toolbar will be and lands with the same space above the target as ever;
 * otherwise the header would step aside after the landing and uncover a band of the text above.
 */
export function headerForJump(target: Element) {
  const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
  const header = document.querySelector('body > header')?.getBoundingClientRect().height ?? 0;
  // How far the page moves with no header, and with it.
  const bare = target.getBoundingClientRect().top - margin;
  if (bare > TRAVEL && window.scrollY + bare >= TOP_ZONE) setHeaderHidden(true);
  else if (bare - header < -TRAVEL) setHeaderHidden(false);
}

/**
 * The header steps aside while the reader scrolls down and comes back as they scroll up (the
 * owner's eleventh pass): on a reading page the toolbar then sits alone at the top, not under a
 * second bar. It only marks <html> (data-header-hidden); globals.css slides the header away and
 * lets what sticks below it (the reader's toolbar, the Surahs column) move up to the top. Near the
 * top of the page, with keyboard focus inside it, or in One Ayah's locked frame, the header shows.
 */
export function HeaderOnScroll() {
  useEffect(() => {
    const header = document.querySelector('body > header');
    const show = (shown: boolean) => setHeaderHidden(!shown);
    let last = window.scrollY;
    let travel = 0;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = Math.max(0, window.scrollY);
      const delta = y - last;
      last = y;
      if (y < TOP_ZONE || document.documentElement.dataset.focusLocked !== undefined) {
        travel = 0;
        return show(true);
      }
      if (delta === 0) return;
      // Distance travelled in one direction: a turn starts it again.
      travel = Math.sign(delta) === Math.sign(travel) ? travel + delta : delta;
      if (travel > TRAVEL && !header?.contains(document.activeElement)) show(false);
      else if (travel < -TRAVEL) show(true);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    const onFocus = (event: FocusEvent) => {
      if (header?.contains(event.target as Node)) show(true);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('focusin', onFocus);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('focusin', onFocus);
      cancelAnimationFrame(frame);
      show(true);
    };
  }, []);
  return null;
}
