'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import type { Locale } from '@/i18n/routing';
import { ownsArrowKeys } from '@/lib/focus';
import { formatNumber } from '@/lib/format';
import { MUSHAF_PAGES, type MushafPage } from '@/lib/mushaf';
import { loadPage } from '@/lib/mushaf-store';
import { firstPageOfSlide, roomFor, slideAt, slideOf, slidesIn } from '@/lib/slides';

/** Slides drawn each side of the one shown; the others are empty places in the row. */
const NEAR = 2;
/** How far a trackpad's swipe goes before it turns the page (px). */
const SWIPE_LEAST = 40;

/**
 * Mushaf flow page by page (the owner's twenty-fifth pass, 2026-12-23): one page fills the reading
 * area, or two facing ones, and is turned as a printed Mushaf's: the next page is on the left, in
 * every language. A finger swipes the row (the browser's own scrolling, which stops at each page); a
 * trackpad's swipe, the buttons at its sides and the Left and Right keys step it. The row has a place
 * for every page, so none moves as those near it are drawn. A page taller than the area (a large
 * text size, a phone held sideways) scrolls up and down in its own place.
 *
 * The reader decides which page is shown (`page`) and hears of a turn made here (`onTurn`).
 */
export default function MushafSlides({
  page,
  spread,
  pageData,
  renderPage,
  show,
  following,
  onTurn,
}: {
  page: number;
  /** Two facing pages at a time. */
  spread: boolean;
  pageData: (page: number) => MushafPage | undefined;
  renderPage: (page: MushafPage) => ReactNode;
  /** The element to bring into view in a page taller than the area. */
  show: string;
  /** Whether that is the Ayah being recited, kept near the middle. */
  following: boolean;
  onTurn: (page: number) => void;
}) {
  const t = useTranslations('Reader');
  const tStates = useTranslations('States');
  const locale = useLocale() as Locale;
  const row = useRef<HTMLDivElement>(null);
  const count = slidesIn(spread);
  const slide = slideOf(page, spread);
  const [failed, setFailed] = useState(false);
  const [tall, setTall] = useState(false);

  // Where the row is, and where it is being taken: until it arrives, the pages it passes are not
  // turns. A finger takes it over.
  const heading = useRef<number | null>(null);
  const width = useRef(0);
  const here = () => {
    const element = row.current;
    return element ? slideAt(element.scrollLeft, element.clientWidth) : slide;
  };
  const go = useCallback((to: number, smooth: boolean) => {
    const element = row.current;
    if (!element) return;
    heading.current = to;
    width.current = element.clientWidth;
    element.scrollTo({
      left: -(to - 1) * element.clientWidth,
      behavior: smooth ? 'smooth' : 'instant',
    });
  }, []);

  // The page asked for: slid to from beside it, else shown at once. Beside it is where the row is,
  // not where it was going: turned faster than it slides, it would fall behind the pages drawn.
  const placed = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `here` reads the row as it is.
  useLayoutEffect(() => {
    const from = heading.current ?? here();
    if (placed.current && from === slide) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    go(slide, placed.current && !reduce && Math.abs(here() - slide) <= NEAR);
    placed.current = true;
  }, [slide, go]);
  // One page or two, or another width: the same page, where it now is.
  const kept = useRef(slide);
  kept.current = slide;
  // biome-ignore lint/correctness/useExhaustiveDependencies: placed again when the row changes.
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    go(kept.current, false);
    const observer = new ResizeObserver(() => {
      if (element.clientWidth !== width.current) go(kept.current, false);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [spread, go]);

  const onScroll = () => {
    // Another width, and the row not placed for it yet (above).
    if (row.current?.clientWidth !== width.current) return;
    const at = here();
    if (heading.current !== null) {
      if (at === heading.current) heading.current = null;
    } else if (at !== slide && at >= 1 && at <= count) onTurn(firstPageOfSlide(at, spread));
  };
  const step = (by: -1 | 1) => {
    const to = slide + by;
    if (to >= 1 && to <= count) onTurn(firstPageOfSlide(to, spread));
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    if (ownsArrowKeys(event.target) || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? 1 : -1);
  });
  useEffect(() => {
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // A trackpad (or a wheel with Shift held): one swipe, one page, however short or long, where the
  // browser's own scrolling would come back from a short one and carry on after a long one. What
  // follows a turn is the same swipe dying away, until it stops or a stronger one begins.
  const swipe = useRef({ sum: 0, low: 0, at: 0, turned: 0 });
  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    const by = event.deltaX * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
    const now = event.timeStamp;
    const last = swipe.current;
    const again =
      last.turned > 0 && now - last.turned > 300 && Math.abs(by) > 3 * last.low + SWIPE_LEAST / 2;
    if (now - last.at > 150 || again) swipe.current = { sum: 0, low: 0, at: now, turned: 0 };
    const state = swipe.current;
    state.at = now;
    if (state.turned > 0) {
      state.low = Math.min(state.low, Math.abs(by));
      return;
    }
    state.sum += by;
    if (Math.abs(state.sum) < SWIPE_LEAST) return;
    state.turned = now;
    state.low = Math.abs(by);
    step(state.sum < 0 ? 1 : -1);
  });
  useEffect(() => {
    const element = row.current;
    element?.addEventListener('wheel', onWheel, { passive: false });
    return () => element?.removeEventListener('wheel', onWheel);
  }, []);

  // The pages near the one shown, before they are turned to.
  const first = Math.max(1, slide - NEAR);
  const last = Math.min(count, slide + NEAR);
  useEffect(() => {
    if (failed) return;
    for (let n = firstPageOfSlide(first, spread); n <= MUSHAF_PAGES; n++) {
      if (slideOf(n, spread) > last) break;
      if (!pageData(n)) loadPage(n).catch(() => setFailed(true));
    }
  }, [first, last, spread, pageData, failed]);

  // A page taller than its place scrolls there, and takes focus from the keyboard for it.
  const loaded = pageData(page) !== undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page, or its text, is measured again.
  useLayoutEffect(() => {
    const element = row.current?.children[slide - 1];
    if (!element) return;
    const measure = () => setTall(element.scrollHeight > element.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    measure();
    return () => observer.disconnect();
  }, [slide, spread, loaded]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the page is drawn, and tall.
  useEffect(() => {
    const element = row.current?.children[slide - 1];
    const target = document.getElementById(show);
    if (!tall || !element || !target || !element.contains(target)) return;
    const area = element.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    if (!following) {
      // What the page begins with, with the page's own line; anything else at the top.
      const begins = element.querySelector('[id^="ayah-"], [id^="surah-"]') === target;
      element.scrollTo({ top: begins ? 0 : element.scrollTop + box.top - area.top - 16 });
      return;
    }
    // As in the pages one after another: left where it is near the middle, and shown from its
    // beginning where it is taller than most of the area.
    const middle = box.top + box.height / 2 - (area.top + area.height / 2);
    const long = box.height > area.height * 0.8;
    const inside = box.top >= area.top && box.bottom <= area.bottom;
    if (inside && Math.abs(middle) < Math.max(48, area.height * 0.12)) return;
    element.scrollBy({ top: long ? box.top - area.top - 16 : middle, behavior: 'smooth' });
  }, [show, following, tall, loaded, slide]);

  const pagesOf = (at: number) => {
    const from = firstPageOfSlide(at, spread);
    return spread ? [from, from + 1] : [from];
  };
  const name = pagesOf(slide)
    .map((n) => formatNumber(n, locale))
    .join('–');
  const button = (by: -1 | 1) => (
    <IconButton
      label={t(by === 1 ? 'nextPage' : 'previousPage')}
      aria-keyshortcuts={by === 1 ? 'ArrowLeft' : 'ArrowRight'}
      disabled={by === 1 ? slide === count : slide === 1}
      onClick={() => step(by)}
      data-slide-step={by === 1 ? 'next' : 'previous'}
      className="rounded-full border border-rule bg-paper-raised shadow-drop"
      icon={
        by === 1 ? (
          <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="size-5" />
        ) : (
          <ChevronRight aria-hidden="true" strokeWidth={1.5} className="size-5" />
        )
      }
    />
  );

  return (
    <>
      <p aria-live={following ? 'off' : 'polite'} className="sr-only">
        {t('pageOf', { page: name, count: formatNumber(MUSHAF_PAGES, locale) })}
      </p>
      {button(-1)}
      <div
        ref={row}
        className="mushaf-slides"
        onScroll={(event) => event.target === event.currentTarget && onScroll()}
        onTouchStart={() => {
          heading.current = null;
        }}
      >
        {Array.from({ length: count }, (_, index) => {
          const at = index + 1;
          const shown = at === slide;
          return (
            <div
              key={at}
              inert={!shown}
              data-slide={shown && tall ? 'tall' : ''}
              tabIndex={shown && tall ? 0 : undefined}
              {...(shown && tall && { role: 'group', 'aria-label': name })}
            >
              {at >= first && at <= last && (
                <div
                  className="mushaf-pages"
                  style={roomFor(pagesOf(at).map(pageData)) as CSSProperties}
                >
                  {pagesOf(at).map((n) => {
                    const data = pageData(n);
                    if (data) return renderPage(data);
                    return failed ? (
                      <Notice
                        key={n}
                        kind="error"
                        action={
                          <Button size="sm" onClick={() => setFailed(false)}>
                            {tStates('retry')}
                          </Button>
                        }
                      >
                        {t('pagesError')}
                      </Notice>
                    ) : (
                      <p key={n} className="py-8 text-center text-ink-muted">
                        {tStates('loading')}
                      </p>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {button(1)}
    </>
  );
}
