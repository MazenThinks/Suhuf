'use client';

import {
  ArrowDownToLine,
  BookOpen,
  GalleryHorizontal,
  Languages,
  ScanText,
  Settings2,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  headerForJump,
  leaveThePage,
  movedForReader,
  PHONE_QUERY,
  setHeaderHidden,
} from '@/components/header-on-scroll';
import { useLibraryStatus, useToggleBookmark } from '@/components/library/use-library';
import type { AyahAction } from '@/components/quran/ayah-block';
import {
  type AyahDisplayMode,
  AyahDisplaySwitch,
  type ChosenBy,
} from '@/components/quran/ayah-view';
import { Button, IconButton } from '@/components/ui/button';
import { Hint } from '@/components/ui/hint';
import { Notice } from '@/components/ui/notice';
import { say } from '@/components/ui/toast';
import { PanelToggle } from '@/components/workspace/panel-toggle';
import type { Locale } from '@/i18n/routing';
import type { AyahSpan } from '@/lib/ayah-selection';
import { ayahCopyText, type ReaderTarget, targetFromHash } from '@/lib/ayah-share';
import { cx } from '@/lib/cx';
import { ayahCountOf, type Place, unitBounds } from '@/lib/divisions';
import { focusInPlace, ownsArrowKeys } from '@/lib/focus';
import { formatNumber, surahName } from '@/lib/format';
import { createGlide } from '@/lib/glide';
import { bookmarkKey, highlightKey } from '@/lib/library/model';
import {
  ayahId,
  ayahOnPage,
  bismillahId,
  MUSHAF_PAGES,
  type MushafPage,
  nextPlace,
  pageId,
  pageOf,
  placeOfId,
  previousPlace,
  surahId,
} from '@/lib/mushaf';
import { addPages, getPage, loadPage, useMushafPages } from '@/lib/mushaf-store';
import { DEFAULT_TRANSLATION, type Preferences } from '@/lib/preferences';
import { slideOf } from '@/lib/slides';
import { surahs } from '@/lib/surah-list';
import { useLibrary } from '@/stores/library';
import { currentItem, loadEngine, playerStore, usePlayer, withEngine } from '@/stores/player';
import { usePreferences } from '@/stores/preferences';
import {
  chooseRecitation,
  EDGE_QUERY,
  setPlace,
  useSpread,
  useWorkspace,
} from '@/stores/workspace';
import { AyahFocus, MushafPageView, type ReaderCurrent } from './mushaf-view';
import type { AyahMenuRequest } from './reader-extras';
import { RELOAD_KEY, ReaderPlaceScript } from './reader-place-script';
import { SurahTitle } from './surah-banner';
import type { SurahTexts, TranslationReport } from './translation-source';

// Loaded the first time a reader opens a Tafsir.
const TafsirDialog = dynamic(() => import('./tafsir-dialog'), { ssr: false });
// Loaded after the page: the band and the menu for the text selected (highlight, bookmark, play,
// share), and the way back to the last place read.
const ReaderExtras = dynamic(() => import('./reader-extras'), { ssr: false });
// Loaded for a reader who turns the Mushaf page by page.
const MushafSlides = dynamic(() => import('./mushaf-slides'), { ssr: false });
// Loaded the first time some Ayahs are shared.
const ShareDialog = dynamic(() => import('./share-dialog'), { ssr: false });
// Loaded only for a reader who shows a translation (it brings TanStack Query).
const TranslationSource = dynamic(() => import('./translation-source'), { ssr: false });
// The settings panel (with the translations catalog) loads when first opened, or when the pointer
// or the focus reaches its button.
const loadSettings = () => import('./reader-settings');
const ReaderSettings = dynamic(() => loadSettings().then((m) => m.ReaderSettings), { ssr: false });
const NO_TEXTS: ReadonlyMap<number, SurahTexts> = new Map();
/** The toolbar's icon buttons on the narrowest phones (a toolbar under 312px): 32px, so one row fits. */
const NARROWEST = '@max-[19.5rem]:size-8';
/** Where a wheel, key or touch belongs to something else than the text (see `upward`). */
const ELSEWHERE =
  '[data-panel], dialog, input, textarea, select, [contenteditable], [role="listbox"]';
const elsewhere = (target: EventTarget | null) =>
  target instanceof Element && target.closest(ELSEWHERE) !== null;

/** The locked frame (One Ayah, page by page) whole again: the page at its top, the footer no longer over it. */
function uncoverFrame() {
  if (document.documentElement.dataset.focusLocked !== undefined && window.scrollY > 0)
    window.scrollTo({ top: 0, behavior: 'instant' });
}

type Catalog = typeof import('@/lib/reciters-catalog');

/**
 * Offered on every Ayah, in the spec's order; "play from here" joins them when the recording can be
 * followed, and the highlight and bookmark are left out when this browser can't keep My Library.
 */
const ACTIONS: AyahAction[] = ['copy', 'share', 'highlight', 'bookmark', 'tafsir'];
const WITHOUT_LIBRARY = ACTIONS.filter((action) => action !== 'bookmark' && action !== 'highlight');

/** Keys that scroll the page when nothing focusable has them. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

/** The most pages kept on screen at once; pages further away are dropped and come back on return. */
const WINDOW = 16;
/** How far beyond the screen pages are added (before the reader gets there). */
const AHEAD = '1600px 0px';
/** A jump this close to the pages on screen adds the pages between instead of starting afresh. */
const NEAR = 4;

/** Where the reader opens: a Surah (its route), or a page (the Mushaf from its start). */
export type ReaderStart = { surah: number } | { page: number };

const elementOf = (target: ReaderTarget) =>
  target.kind === 'page'
    ? pageId(target.page)
    : target.kind === 'surah'
      ? surahId(target.surah)
      : ayahId(target.surah, target.ayah);

const pageOfTarget = (target: ReaderTarget) =>
  target.kind === 'page'
    ? target.page
    : pageOf(target.surah, target.kind === 'surah' ? 1 : target.ayah);

/** The Ayah a target is at (a page: its first Ayah). */
function placeOfTarget(target: ReaderTarget): Place {
  if (target.kind === 'ayah') return [target.surah, target.ayah];
  if (target.kind === 'surah') return [target.surah, 1];
  return unitBounds('page', target.page)?.start ?? [1, 1];
}

/**
 * The Ayah the reader is at: where a new display mode opens, where the workspace's panels mark and
 * play from. The first Ayah that begins below the toolbar; one cut off at the top counts only if it
 * fills half the screen (a long Ayah being read), not for the last lines left above an Ayah or a
 * page the reader went to.
 */
/** Where the reader was when this page was reloaded (saved as it was left), if it is a reload. */
function reloadedPlace(): Place | null {
  try {
    const [navigation] = performance.getEntriesByType(
      'navigation',
    ) as PerformanceNavigationTiming[];
    const saved = sessionStorage.getItem(RELOAD_KEY);
    sessionStorage.removeItem(RELOAD_KEY);
    if (navigation?.type !== 'reload' || !saved) return null;
    const { path, place } = JSON.parse(saved) as { path?: unknown; place?: unknown };
    if (path !== window.location.pathname || !Array.isArray(place)) return null;
    const [surah, ayah] = place;
    return typeof surah === 'number' && typeof ayah === 'number'
      ? placeOfId(ayahId(surah, ayah))
      : null;
  } catch {
    return null;
  }
}

function readingPlace(view: HTMLElement | null, below: number): Place | null {
  if (!view) return null;
  const half = (window.innerHeight - below) / 2;
  for (const element of view.querySelectorAll<HTMLElement>('[id^="ayah-"]')) {
    const { top, bottom } = element.getBoundingClientRect();
    if (bottom <= below) continue;
    if (top >= below - 4 || Math.min(bottom, window.innerHeight) - below >= half) {
      return placeOfId(element.id);
    }
  }
  return null;
}

/** The page that fills most of the reading area. */
function fullestPage(view: HTMLElement | null, below: number) {
  let page: number | null = null;
  let most = 0;
  for (const element of view?.querySelectorAll<HTMLElement>('[data-page]') ?? []) {
    const { top, bottom } = element.getBoundingClientRect();
    const seen = Math.min(bottom, window.innerHeight) - Math.max(top, below);
    if (seen <= most) continue;
    most = seen;
    page = Number(element.dataset.page);
  }
  return page;
}

/** Where an element is on the page, however the page is scrolled. */
const docTop = (element: Element) => element.getBoundingClientRect().top + window.scrollY;

const nameOf = (surah: number, locale: Locale) => {
  const meta = surahs[surah - 1];
  return meta ? surahName(meta, locale) : String(surah);
};

/**
 * The reading area's lower edge: the top of the floating player where it docks at the bottom (its
 * own row: expanded for a moment, it floats over the text and changes nothing here), else the
 * window's. From 900px the player floats along the end edge (the owner's thirteenth pass), and the
 * area reaches the bottom.
 */
function readingBottom() {
  if (window.matchMedia(EDGE_QUERY).matches) return window.innerHeight;
  const player =
    document.querySelector('[data-player-docked] [data-player-main]') ??
    document.querySelector('[data-player-docked]');
  // Below the window while it steps aside (phones).
  return Math.min(window.innerHeight, player?.getBoundingClientRect().top ?? Number.MAX_VALUE);
}

/** Over a whole page on a phone's screen, in px (its scroll margin, globals.css). */
const PAGE_TOP = 4;

/**
 * The page an Ayah is on, where a phone's screen holds it whole (globals.css) once the controls
 * have stepped aside, with the player's strip under it or, for a jump, without.
 */
function wholePage(ayah: Element, strip = true) {
  const page = ayah.closest<HTMLElement>('.mushaf-page');
  if (!page || getComputedStyle(page).containerType === 'normal') return null;
  let room = window.innerHeight;
  const player = strip ? document.querySelector('[data-player-docked]') : null;
  const row = player?.querySelector('[data-player-main]');
  // From the hairline over its row to its foot, whatever is open above.
  if (player && row)
    room -= player.getBoundingClientRect().bottom - row.getBoundingClientRect().top + 1;
  return page.offsetHeight <= room ? { page, room } : null;
}

/**
 * How far to scroll to bring an element to the middle of the reading area: below `top` (the
 * toolbar's bottom edge) and above the floating player. One taller than most of the area goes to
 * its beginning instead. `settled`: it is already within the dead zone around the middle (12%
 * of the area, at least 48px) and wholly on screen, so following leaves it be. Where a phone's
 * screen holds the whole page, the page goes to its top and stays while its Ayahs are recited, as a
 * page of a Mushaf does, and is turned after its last.
 */
function toCenter(element: HTMLElement, top: number) {
  const whole = wholePage(element);
  if (whole) {
    const at = whole.page.getBoundingClientRect();
    const settled = at.top > -PAGE_TOP && at.bottom < whole.room + PAGE_TOP;
    return { delta: at.top - Math.min(PAGE_TOP, whole.room - at.height), settled };
  }
  const bottom = readingBottom();
  const area = Math.max(1, bottom - top);
  const box = element.getBoundingClientRect();
  const target = box.height > area * 0.8 ? top + 16 : top + (area - box.height) / 2;
  const delta = box.top - target;
  const settled =
    box.top >= top && box.bottom <= bottom && Math.abs(delta) < Math.max(48, area * 0.12);
  return { delta, settled };
}

/**
 * The Quran reader (spec §4.2): the whole Mushaf, page after page, in three display modes. It opens
 * with the pages the route rendered (a Surah's pages, or the first pages of the Mushaf) and adds
 * pages from the chunk files as the reader scrolls either way, keeping at most WINDOW pages on
 * screen so the page stays light across all 604. A jump (the Surahs panel, a link, "Go to Ayah",
 * the recitation moving on) loads the page it needs and starts there.
 */
export function MushafReader({
  initial,
  start,
}: {
  /** The pages the route rendered, in order. */
  initial: readonly MushafPage[];
  start: ReaderStart;
}) {
  const t = useTranslations('Reader');
  const tPlayer = useTranslations('Player');
  const tStates = useTranslations('States');
  const tHints = useTranslations('Hints');
  const locale = useLocale() as Locale;
  const id = useId();
  const routeSurah = 'surah' in start ? start.surah : null;

  const { hydrated, mode, saved, showTranslation, focusBlur, spreadChosen, slidesChosen, update } =
    usePreferences(
      useShallow((s) => ({
        hydrated: s.hydrated,
        mode: s.ayahDisplay,
        saved: s.translation,
        showTranslation: s.showTranslation,
        focusBlur: s.focusBlur,
        spreadChosen: s.mushafSpread,
        slidesChosen: s.mushafSlides,
        update: s.update,
      })),
    );
  // Mushaf flow page by page (the owner's twenty-fifth pass; mushaf-slides.tsx): as One Ayah does,
  // it shows the reader's `position` in a frame that fills the window, and scrolls no page.
  const sliding = hydrated && mode === 'flow' && slidesChosen;
  const framed = mode === 'focus' || sliding;

  // Pages: those the route rendered, then the chunks loaded as the reader goes.
  const given = useMemo(() => new Map(initial.map((page) => [page.page, page])), [initial]);
  useEffect(() => addPages(initial), [initial]);
  const pagesVersion = useMushafPages();
  const pageData = useCallback((n: number) => given.get(n) ?? getPage(n), [given]);
  const textOf = (surah: number, ayah: number) => {
    const page = pageData(pageOf(surah, ayah));
    return page ? ayahOnPage(page, surah, ayah) : null;
  };

  // The recitation catalog and the audio engine load after the page, so Play finds them ready.
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  useEffect(() => {
    let live = true;
    void import('@/lib/reciters-catalog').then((loaded) => {
      if (live) setCatalog(loaded);
    });
    void loadEngine();
    return () => {
      live = false;
    };
  }, []);

  const player = usePlayer(
    useShallow((s) => ({
      item: currentItem(s),
      current: s.current,
      status: s.status,
      error: s.error,
      sync: s.sync,
    })),
  );
  const playing = player.item;
  const reciting = Boolean(playing) && player.status !== 'idle';
  const current: ReaderCurrent =
    playing && player.current !== null ? { surah: playing.surah, ayah: player.current } : null;

  // The window of pages on screen, first to last.
  const first = initial[0]?.page ?? 1;
  // The route's Surah begins inside its first page: the reader opens at its title.
  const atTitle = routeSurah !== null && (unitBounds('page', first)?.start[0] ?? 0) < routeSurah;
  const [range, setRange] = useState<[number, number]>([first, initial.at(-1)?.page ?? first]);
  const [lo, hi] = range;
  const rangeRef = useRef(range);
  rangeRef.current = range;

  // The reader's place in the one-Ayah mode, and where a new mode opens.
  const [position, setPosition] = useState<Place>(() =>
    'surah' in start ? [start.surah, 1] : (unitBounds('page', start.page)?.start ?? [1, 1]),
  );
  const toolbarRef = useRef<HTMLElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  /** The notes between the toolbar and the text. */
  const aboveRef = useRef<HTMLDivElement>(null);
  const below = useCallback(
    () => Math.max(0, toolbarRef.current?.getBoundingClientRect().bottom ?? 0),
    [],
  );
  // An element to bring into view once the saved mode is on screen.
  const [jump, setJump] = useState<{
    id: string;
    smooth: boolean;
    block: ScrollLogicalPosition;
  } | null>(null);
  const [edgeError, setEdgeError] = useState<-1 | 1 | null>(null);

  // Content that changes above the screen (pages added or dropped, translations arriving, a web
  // font) would move what is being read. The reader remembers the first Ayah or Surah title on
  // screen and where it was, and puts it back after any change, before the browser paints. The
  // browser's own scroll anchoring is off: it would move the page a second time, and Safari has none.
  // Its place on the page, not in the window: the reader's finger moves the page in between.
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const roomRef = useRef<HTMLDivElement>(null);
  // While a jump holds its target in place (below), the target wins.
  const holding = useRef<(() => void) | null>(null);
  // The page's own slide to the Ayah being recited (lib/glide; the owner's sixteenth pass).
  const turning = useRef(false);
  const [glide] = useState(() => createGlide(() => turning.current && movedForReader()));
  useEffect(() => glide.stop, [glide]);
  /** The scroll position last seen, to tell the reader going up from the reader's own moves. */
  const lastY = useRef(0);
  const keepPlace = useCallback(() => {
    const top = below();
    anchor.current = null;
    if (!roomRef.current) return;
    for (const page of viewRef.current?.querySelectorAll<HTMLElement>('[data-page]') ?? []) {
      const rect = page.getBoundingClientRect();
      if (rect.bottom <= top) continue;
      // Finer than the page, which can be taller than the screen.
      for (const element of page.querySelectorAll<HTMLElement>('[id^="ayah-"],[id^="surah-"]')) {
        const box = element.getBoundingClientRect();
        if (box.bottom > top) {
          anchor.current = { id: element.id, top: docTop(element) };
          return;
        }
      }
      anchor.current = { id: page.id, top: docTop(page) };
      return;
    }
  }, [below]);
  // Room above the first page shown, for pages before it that aren't: what joins, leaves or
  // changes size above the reader is taken from it or given to it, so that nothing moves and the
  // page isn't scrolled under a finger (the owner's twenty-fifth pass; before, every page past the
  // sixteenth did). Pages dropped above leave theirs; one that joins with none left makes room for
  // the next ones too, the one time the page is moved.
  const putBack = useCallback(
    (paged = false) => {
      const kept = anchor.current;
      const element = kept && document.getElementById(kept.id);
      const room = roomRef.current;
      let delta = kept && element ? docTop(element) - kept.top : 0;
      if (room) {
        const [low, high] = rangeRef.current;
        const had = Number.parseFloat(room.style.height) || 0;
        let left = paged || had > 0 ? had - delta : 0;
        // Pages begun anew elsewhere stand where the reader is in it (`grow`), or a jump comes.
        if (!element) left = had && window.scrollY - docTop(room);
        else if (left < 0 && paged)
          left =
            (Math.min(low - 1, WINDOW) * ((viewRef.current?.offsetHeight ?? 0) - had)) /
            (high - low + 1);
        // Nothing is before the first page.
        if (low === 1 || left < 0) left = 0;
        if (left !== had) room.style.height = `${left}px`;
        delta += left - had;
      }
      if (holding.current) return holding.current();
      if (!element || Math.abs(delta) < 1) return;
      window.scrollBy({ top: delta, behavior: 'instant' });
      movedForReader();
      // Our own correction, not the reader going up, and a slide under way carries on from here.
      lastY.current = window.scrollY;
      glide.rebase();
    },
    [glide],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs after each change of the window.
  useLayoutEffect(() => {
    putBack(true);
    keepPlace();
  }, [range]);
  useEffect(() => {
    const view = viewRef.current;
    const above = aboveRef.current;
    // The sizes the place was last kept at.
    const sizes = () => `${view?.offsetHeight}/${above?.offsetHeight}`;
    let keptAt = sizes();
    // As browsers do with their own scroll anchoring: at the very top of the page, nothing is
    // held in place; what changes above the text simply moves it.
    const observer = new ResizeObserver(() => {
      if (window.scrollY > 0) putBack();
      keepPlace();
      keptAt = sizes();
    });
    if (view) observer.observe(view);
    // A note appearing or going above the text (a recording that can't be followed, the guide
    // dismissed) moves nothing either.
    if (above) observer.observe(above);
    let frame = 0;
    const onScroll = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        // Something changed size since the place was kept (two facing pages switched on or off,
        // lines filled again for a new text size): the observer puts the place back later in this
        // frame. Taken here, the place would already be the moved one, and stay moved.
        if (sizes() === keptAt) keepPlace();
      });
    };
    keepPlace();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, [keepPlace, putBack]);
  // Zoomed in with two fingers, one may move the page sideways again (globals.css).
  useEffect(() => {
    const viewport = window.visualViewport;
    const zoom = () =>
      document.documentElement.toggleAttribute('data-zoomed', (viewport?.scale ?? 1) > 1.01);
    viewport?.addEventListener('resize', zoom);
    return () => viewport?.removeEventListener('resize', zoom);
  }, []);

  /** Moves to a target: in the window, or with its page loaded (and the window around it). */
  const goTo = useCallback(
    (target: ReaderTarget, options: { smooth?: boolean; block?: ScrollLogicalPosition } = {}) => {
      const page = pageOfTarget(target);
      setPosition(placeOfTarget(target));
      const go = {
        id: elementOf(target),
        smooth: options.smooth ?? false,
        block: options.block ?? 'start',
      };
      const [low, high] = rangeRef.current;
      if (page >= low && page <= high) return setJump(go);
      const near = page > high ? page - high <= NEAR : low - page <= NEAR;
      const from = near ? Math.min(page, low) : page;
      const to = near ? Math.max(page, high) : page;
      const needed: Promise<void>[] = [];
      for (let n = from; n <= to; n++) if (!pageData(n)) needed.push(loadPage(n));
      void Promise.all(needed).then(
        () => {
          if (near && page < low) keepPlace();
          setRange(near ? [from, to] : [page, page]);
          setJump(go);
        },
        () => say(t('pagesError')),
      );
    },
    [pageData, t, keepPlace],
  );

  // The place in the URL: "#page-42", "#ayah-2-255", "#surah-18", or "#ayah-255" in a Surah's route.
  useEffect(() => {
    const fromHash = (event?: Event) => {
      const target = targetFromHash(window.location.hash, routeSurah);
      if (!target) return;
      // A link to a place (a division in the Surahs panel, a shared Ayah) is a move of the
      // reader's own, like "Go to Ayah": the page stops following the recitation.
      if (event && currentItem(playerStore.getState())) setFollowing(false);
      goTo(target, { smooth: Boolean(event) });
    };
    const target = targetFromHash(window.location.hash, routeSurah);
    const reloaded = reloadedPlace();
    if (target) goTo(target);
    // A reload: back to the Ayah that was being read (a scroll offset means nothing here, since the
    // pages around it are not the ones that were on screen).
    else if (reloaded) goTo({ kind: 'ayah', surah: reloaded[0], ayah: reloaded[1] });
    // A Surah that begins inside a page: start at its title, not at the page's top.
    else if (atTitle && routeSurah !== null) goTo({ kind: 'surah', surah: routeSurah });
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, [routeSurah, atTitle, goTo]);
  useEffect(() => {
    const restoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const keep = () => {
      const place = useWorkspace.getState().place;
      if (!place) return;
      try {
        sessionStorage.setItem(
          RELOAD_KEY,
          JSON.stringify({ path: window.location.pathname, place: [place.surah, place.ayah] }),
        );
      } catch {
        // Storage refused (private mode, full): a reload starts at the route's beginning.
      }
    };
    window.addEventListener('pagehide', keep);
    return () => {
      window.removeEventListener('pagehide', keep);
      window.history.scrollRestoration = restoration;
    };
  }, []);

  // One Ayah's view reaches from where it begins on the page (under the header, the toolbar and
  // any note above it) down to the window's bottom (--focus-top, its place on the page; the owner's
  // thirteenth pass): with the page at its top, as this mode keeps it, the view fills the window
  // exactly. A note appearing above it makes it shorter, and its buttons stay where they are.
  //
  // And it is locked there (the eighteenth pass; the full-width bar that used to hide the page
  // sliding under it is gone): the header, the notch, the note and the view stay where they are
  // however the page is scrolled, and the footer rises over them (globals.css,
  // data-focus-locked). Not in a window too short to hold the view whole: there the page scrolls
  // to it.
  //
  // Page by page has the same frame (the twenty-fifth pass). On a phone the page takes the whole
  // screen, under the header and the notch, which step aside for it; a note above keeps its place.
  useLayoutEffect(() => {
    const view = viewRef.current;
    const above = aboveRef.current;
    if (!framed || !view || !above) return;
    const html = document.documentElement;
    const phone = window.matchMedia(PHONE_QUERY);
    const measure = () => {
      // Each one's own place on the page: measured unpinned.
      delete html.dataset.focusLocked;
      view.style.marginTop = '';
      if (sliding && phone.matches && !above.childElementCount) {
        const { top } = view.getBoundingClientRect();
        const margin = Number.parseFloat(getComputedStyle(view).marginTop);
        view.style.marginTop = `${margin - top - window.scrollY}px`;
      }
      const [note, top] = [above, view].map(
        (element) => element.getBoundingClientRect().top + window.scrollY,
      ) as [number, number];
      above.style.top = `${note}px`;
      view.style.top = `${top}px`;
      html.style.setProperty('--focus-top', `${Math.round(top)}px`);
      // At its least height (mushaf-view.tsx) it may reach past the window's bottom.
      const root = getComputedStyle(html);
      const least =
        Number.parseFloat(root.getPropertyValue('--focus-least')) *
        Number.parseFloat(root.fontSize);
      if (view.offsetHeight > least) html.dataset.focusLocked = sliding ? 'slides' : '';
    };
    // Something in the frame used while the footer covers part of it: the page goes back to its
    // top, and the frame is whole again.
    const uncover = (event: FocusEvent) => {
      const target = event.target as Node;
      if ([toolbarRef.current, above, view].some((part) => part?.contains(target))) uncoverFrame();
    };
    const observer = new ResizeObserver(measure);
    for (const part of [toolbarRef.current, above, view]) if (part) observer.observe(part);
    window.addEventListener('resize', measure);
    document.addEventListener('focusin', uncover);
    measure();
    if (sliding) leaveThePage();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      document.removeEventListener('focusin', uncover);
      html.style.removeProperty('--focus-top');
      delete html.dataset.focusLocked;
      above.style.top = '';
      view.style.top = '';
      view.style.marginTop = '';
      if (sliding) setHeaderHidden(false);
    };
  }, [framed, sliding]);

  // Opened in One Ayah, or page by page, the page goes to its top, where the view fills the window.
  const placedFocus = useRef(false);
  useEffect(() => {
    if (!hydrated || !framed || placedFocus.current) return;
    placedFocus.current = true;
    if (!jump) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [hydrated, framed, jump]);

  useEffect(() => {
    if (!hydrated || !jump) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // A jump is the reader's own move: a slide toward the recited Ayah gives way.
    glide.stop();
    const bring = (smooth: boolean, held = false) => {
      // One Ayah and page by page show the target in their view, with the page at its top (above).
      if (framed) return window.scrollTo({ top: 0, behavior: 'instant' });
      const place = document.getElementById(jump.id);
      if (!place) return;
      // On a phone, a page's first Ayah with its page's own line, the page whole.
      const page = jump.block === 'start' && wholePage(place, false)?.page;
      const target = page && page.querySelector('[id^="ayah-"]') === place ? page : place;
      // The header as it will be after the jump, so the jump measures from where the toolbar lands.
      if (jump.block === 'start' && !held) headerForJump(target);
      target.scrollIntoView({ block: jump.block, behavior: smooth ? 'smooth' : 'instant' });
      if (!smooth) movedForReader();
    };
    bring(jump.smooth && !reduce);
    // The text above can still grow (a web font loading, pages added above), which would push the
    // target down. Keep it in place until the reader scrolls or types, or for 10 seconds. (Not what
    // they press in a panel: the list of bookmarks they came from stays under the pointer.)
    const view = viewRef.current;
    if (!view) return;
    // A page joining below as one is dropped above can leave the text as tall as it was (a phone's
    // pages are all alike): the window's changes put the target back too (putBack).
    const again = () => bring(false, true);
    holding.current = again;
    // Compared with the size the jump was made at: the observer's first report comes a frame
    // later and can already hold a change (a web font swapped in on a far jump moved 2:255 by
    // thousands of pixels), so it must not be skipped as a mere first report.
    let size = view.offsetHeight;
    const observer = new ResizeObserver(() => {
      const now = view.offsetHeight;
      if (now === size) return;
      size = now;
      again();
    });
    observer.observe(view);
    const interactions = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    const stop = () => {
      holding.current = null;
      keepPlace();
      observer.disconnect();
      window.clearTimeout(timer);
      for (const type of interactions) window.removeEventListener(type, touched);
    };
    const done = () => {
      stop();
      setJump(null);
    };
    const touched = (event: Event) => {
      if (!elsewhere(event.target)) done();
    };
    const timer = window.setTimeout(done, 10_000);
    for (const type of interactions) window.addEventListener(type, touched, { passive: true });
    return stop;
  }, [hydrated, jump, framed, keepPlace, glide]);

  // Pages above the first one are added only once the reader goes up (scrolls up, or tries to):
  // added at once, they would scroll the site's header away, move the toolbar under a first click
  // and fetch a translation nobody asked for. Scrolls the reader made (opening at a Surah's title,
  // a jump, keeping the place) do not count.
  const [upward, setUpward] = useState(false);
  useEffect(() => {
    if (upward) return;
    const allow = () => setUpward(true);
    lastY.current = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < lastY.current - 1 && !holding.current) allow();
      lastY.current = y;
    };
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY < 0 && !elsewhere(event.target)) allow();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || elsewhere(event.target)) return;
      if (event.key === 'ArrowUp' || event.key === 'PageUp' || event.key === 'Home') allow();
    };
    let fingerY = 0;
    const onTouchStart = (event: TouchEvent) => {
      fingerY = event.touches[0]?.clientY ?? 0;
    };
    // A finger moving down drags the page down, toward what is above.
    const onTouchMove = (event: TouchEvent) => {
      if ((event.touches[0]?.clientY ?? 0) > fingerY + 8 && !elsewhere(event.target)) allow();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKey);
    };
  }, [upward]);

  // The two-page spread (the owner's fifteenth pass): where the first page shown is an even one
  // (a Surah that begins on a left-hand page), the page facing it is shown beside it, so the first
  // spread is whole. It stands in the same row, so nothing below it moves.
  const spread = useSpread();
  const partner = spread && lo % 2 === 0 ? lo - 1 : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: pages arriving (pagesVersion) look again.
  useEffect(() => {
    if (partner !== null && !pageData(partner)) loadPage(partner).catch(() => {});
  }, [partner, pageData, pagesVersion]);

  // Pages added as the reader nears either end of the window, and dropped far behind them.
  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new window or new pages look again.
  useEffect(() => {
    if (!hydrated || mode === 'focus' || edgeError !== null) return;
    const grow = (step: -1 | 1) => {
      const [low, high] = rangeRef.current;
      let next = step === 1 ? high + 1 : low - 1;
      const top = topRef.current;
      const room = roomRef.current;
      if (step === -1 && top && room && viewRef.current) {
        // Far up in the room of the pages before (Home, the scrollbar): the page that would be
        // there, not each one between.
        const height = (viewRef.current.offsetHeight - room.offsetHeight) / (high - low + 1);
        const there = low - Math.ceil(top.getBoundingClientRect().top / height);
        if (low - there > NEAR) next = Math.max(1, there);
      }
      // Two facing pages join together (and are always in one chunk): none stands alone.
      if (spread && next % 2 === (step === 1 ? 1 : 0)) next += step;
      if (next < 1 || next > MUSHAF_PAGES) return;
      if (!pageData(next)) {
        loadPage(next).catch(() => {
          // Said where the pages end, so with no empty room above it (the place is kept).
          if (step === -1 && room) room.style.height = '';
          setEdgeError(step);
        });
        return;
      }
      if (step === 1) {
        const newLow = next - low + 1 > WINDOW ? next - WINDOW + 1 : low;
        if (newLow > low) keepPlace();
        setRange([newLow, next]);
      } else if (next < low - 2) setRange([next, spread ? next + 1 : next]);
      else {
        keepPlace();
        setRange([next, high - next + 1 > WINDOW ? next + WINDOW - 1 : high]);
      }
      // The next chunk, before the reader needs it.
      const ahead = next + step * 6;
      if (ahead >= 1 && ahead <= MUSHAF_PAGES) loadPage(ahead).catch(() => {});
    };
    const watch = (end: Element | null, step: -1 | 1, rootMargin: string) => {
      const observer = new IntersectionObserver(
        // The last word, where several come at once: read as the first, "not in reach" hid the
        // "in reach" after it, and with nothing left to change no page was ever added again. (In the
        // spread, where a page can join without the text growing, within five rows.)
        (entries) => {
          if (entries.at(-1)?.isIntersecting && (upward || step === 1)) grow(step);
        },
        { rootMargin },
      );
      if (end) observer.observe(end);
      return observer;
    };
    // The top end also from anywhere in the room above it.
    const ends = [
      watch(topRef.current, -1, `${AHEAD} 9999999px`),
      watch(bottomRef.current, 1, AHEAD),
    ];
    return () => {
      for (const end of ends) end.disconnect();
    };
  }, [hydrated, mode, range, pagesVersion, edgeError, upward, spread]);

  // The reader's place as the reading settings opened (they hold the display mode since the
  // owner's sixteenth pass). The panel is part of the sticky toolbar: open, it covers the text the
  // reader was at, and what is under it can change (a page joining above as the page settles), so a
  // mode picked there goes to the place the reader left, unless they scroll the text meanwhile.
  const settingsPlace = useRef<Place | null>(null);
  const changeMode = (next: Partial<Pick<Preferences, 'ayahDisplay' | 'mushafSlides'>>) => {
    let place = framed
      ? focusPlace
      : // On its way to a place asked for a moment ago: there.
        (settingsPlace.current ??
        (holding.current ? position : readingPlace(viewRef.current, below())));
    if (settingsPlace.current) settingsPlace.current = place;
    // Page by page, the page that fills the window, though the one before still ends above it.
    const page = next.mushafSlides && !holding.current && fullestPage(viewRef.current, below());
    if (page && place && pageOf(...place) !== page)
      place = unitBounds('page', page)?.start ?? place;
    if (place) {
      setPosition(place);
      update(next);
      // At a Surah's first Ayah, its title with it: the floating notch would cover a title cut
      // off at the top (the owner's seventeenth pass).
      goTo(
        place[1] === 1
          ? { kind: 'surah', surah: place[0] }
          : { kind: 'ayah', surah: place[0], ayah: place[1] },
      );
    } else update(next);
  };
  const turnTo = (page: number) => {
    const to = unitBounds('page', page)?.start;
    if (!to) return;
    // A turn of the reader's own: the pages stop following the recitation.
    if (reciting) setFollowing(false);
    setPosition(to);
    uncoverFrame();
    leaveThePage();
    window.history.replaceState(null, '', `#${pageId(page)}`);
  };

  // Spec §4.5: the page follows the recitation until the reader scrolls away by hand; then a
  // button brings them back. With reduced motion it never scrolls by itself.
  const [following, setFollowing] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(
    () => setReduceMotion(window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    [],
  );
  // A route that opens at a place of its own (another Surah than the one recited, or a link to a
  // division or an Ayah) is where the reader asked to go: there the page doesn't follow the
  // recitation back, as after "Go to Ayah", and "Return to the current Ayah" offers the way back.
  // Decided when the route opens; a new item in the player starts followed again.
  const openedAway = useRef<boolean | null>(null);
  useEffect(() => {
    const item = currentItem(playerStore.getState());
    openedAway.current =
      item !== null &&
      (targetFromHash(window.location.hash, routeSurah) !== null ||
        (routeSurah !== null && routeSurah !== item.surah));
  }, [routeSurah]);
  const lastItem = useRef(player.item);
  useEffect(() => {
    if (lastItem.current === player.item) return;
    lastItem.current = player.item;
    openedAway.current = false;
    setFollowing(true);
  }, [player.item]);
  useEffect(() => {
    if (!reciting) return;
    const ownInput = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(target.closest('input, select, textarea, button, a, dialog, [contenteditable]'));
    const away = (event: Event) => {
      // Page by page, a turn is (turnTo), and scrolling a page taller than the window.
      if (sliding && !(event.target as Element).closest?.('[data-slide="tall"]')) return;
      if (!ownInput(event.target)) setFollowing(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (SCROLL_KEYS.has(event.key)) away(event);
    };
    window.addEventListener('wheel', away, { passive: true });
    window.addEventListener('touchmove', away, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('wheel', away);
      window.removeEventListener('touchmove', away);
      window.removeEventListener('keydown', onKey);
    };
  }, [reciting, sliding]);

  const currentId =
    current === null
      ? null
      : current.ayah === 0
        ? bismillahId(current.surah)
        : ayahId(current.surah, current.ayah);
  // Following (2026-12-18, the owner's request): the recited Ayah slides toward the middle of the
  // reading area, between the toolbar and the floating player, as each Ayah begins. A dead zone
  // around the middle keeps Mushaf flow calm: Ayahs that begin on the same line or the next one
  // move nothing, and the page slides once the recitation has gone further. An Ayah taller than
  // most of the area shows from its beginning instead. An Ayah beyond the window brings its page.
  // Since the owner's sixteenth pass the page glides there (lib/glide: setting off and arriving
  // gently, in about a second), measuring the Ayah again every frame, so text that moves on the
  // way is followed; a new Ayah mid-way turns the slide without a jolt.
  const slideTo = useCallback(
    (element: HTMLElement) => {
      // A phone's page turned: whole, so without what floats over it.
      turning.current = wholePage(element) !== null;
      if (turning.current) setHeaderHidden(true);
      glide.to(() => (element.isConnected ? toCenter(element, below()).delta : null));
    },
    [glide, below],
  );
  const centerOn = useCallback(
    (element: HTMLElement) => {
      if (!toCenter(element, below()).settled) slideTo(element);
    },
    [below, slideTo],
  );
  const followed = useRef<string | null>(null);
  useEffect(() => {
    if (mode === 'focus') glide.stop();
    if (!hydrated || mode === 'focus' || !current || !currentId) return;
    if (followed.current === currentId) return;
    followed.current = currentId;
    if (openedAway.current) {
      openedAway.current = false;
      return setFollowing(false);
    }
    if (!following || reduceMotion) return;
    // Page by page, its page is turned to.
    if (sliding) return setPosition([current.surah, Math.max(1, current.ayah)]);
    const element = document.getElementById(currentId);
    if (element) centerOn(element);
    else
      goTo(
        { kind: 'ayah', surah: current.surah, ayah: Math.max(1, current.ayah) },
        { smooth: true, block: 'center' },
      );
  }, [hydrated, mode, sliding, current, currentId, following, reduceMotion, goTo, centerOn, glide]);

  const [currentInView, setCurrentInView] = useState(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new mode or window renders new elements.
  useEffect(() => {
    setCurrentInView(true);
    const element = currentId ? document.getElementById(currentId) : null;
    if (!currentId || mode === 'focus') return;
    if (!element) return setCurrentInView(false);
    const observer = new IntersectionObserver(
      (entries) => setCurrentInView(Boolean(entries.at(-1)?.isIntersecting)),
      { rootMargin: `-${Math.round(below())}px 0px -64px 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [currentId, mode, hydrated, range]);
  // Ayah per line's focus (the owner's thirteenth pass): one Ayah is active, the rest are softly
  // blurred (globals.css). The one recited while the page follows it; otherwise (nothing playing,
  // or the reader scrolled away from it) the Ayah at the middle of the reading area, kept as the
  // reader scrolls. Marked on the elements directly, so scrolling re-renders nothing.
  const blurring = hydrated && mode === 'lines' && focusBlur;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new window of pages is looked at again.
  useEffect(() => {
    const view = viewRef.current;
    if (!blurring || !view) return;
    let active: Element | null = null;
    const mark = (element: Element | null) => {
      if (!element || element === active) return;
      active?.removeAttribute('data-active');
      element.setAttribute('data-active', '');
      active = element;
      view.dataset.focusBlur = '';
    };
    const recited = currentId && following && reciting ? document.getElementById(currentId) : null;
    let frame = 0;
    const atMiddle = () => {
      frame = 0;
      const top = below();
      const bottom = readingBottom();
      const middle = (top + bottom) / 2;
      const items = view.querySelectorAll('li[id^="ayah-"], [id^="bismillah-"]');
      let nearest: Element | null = null;
      let distance = Number.POSITIVE_INFINITY;
      for (const item of items) {
        const box = item.getBoundingClientRect();
        if (box.bottom < top || box.top > bottom) continue;
        const away =
          box.top > middle ? box.top - middle : box.bottom < middle ? middle - box.bottom : 0;
        if (away < distance) {
          distance = away;
          nearest = item;
        }
        if (away === 0) break;
      }
      mark(nearest);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(atMiddle);
    };
    if (recited) mark(recited);
    else {
      atMiddle();
      window.addEventListener('scroll', onScroll, { passive: true });
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      active?.removeAttribute('data-active');
      delete view.dataset.focusBlur;
    };
  }, [blurring, currentId, following, reciting, below, range, pagesVersion]);

  // One Ayah shows the Ayah being recited, playing or paused, unless the reader stepped away from a
  // recitation that can't go where they stepped (step, below); another item, playing again or
  // another mode shows the recitation again.
  const [detached, setDetached] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new item or mode shows the recitation.
  useEffect(() => setDetached(false), [player.item, mode]);
  const playingNow = player.status === 'playing';
  useEffect(() => {
    if (playingNow) setDetached(false);
  }, [playingNow]);

  // The way back: in One Ayah once stepped away; elsewhere as soon as the reader has scrolled by
  // hand (the page then stops sliding), or, with reduced motion (it never slides), once the Ayah is
  // off screen.
  const shownSlide = slideOf(pageOf(...position), spread);
  const showReturn =
    reciting &&
    currentId !== null &&
    (mode === 'focus'
      ? detached
      : !reduceMotion
        ? !following
        : sliding && current
          ? slideOf(pageOf(current.surah, Math.max(1, current.ayah)), spread) !== shownSlide
          : !currentInView);
  const returnToCurrent = () => {
    if (mode === 'focus') return setDetached(false);
    if (sliding && current) {
      setPosition([current.surah, Math.max(1, current.ayah)]);
      return setFollowing(true);
    }
    const element = currentId ? document.getElementById(currentId) : null;
    if (element) {
      // Centered exactly (no dead zone): the reader asked for it.
      if (reduceMotion)
        window.scrollBy({ top: toCenter(element, below()).delta, behavior: 'instant' });
      else slideTo(element);
    } else if (current) {
      goTo(
        { kind: 'ayah', surah: current.surah, ayah: Math.max(1, current.ayah) },
        { block: 'center' },
      );
    }
    setFollowing(true);
  };

  // The one-Ayah mode shows the Ayah being recited, else the reader's place.
  const focusPlace: Place =
    mode === 'focus' && current && !detached
      ? [current.surah, Math.max(1, current.ayah)]
      : position;
  const focusText = mode === 'focus' ? textOf(focusPlace[0], focusPlace[1]) : null;
  useEffect(() => {
    if (mode === 'focus' && !focusText)
      loadPage(pageOf(...focusPlace)).catch(() => say(t('pagesError')));
  }, [mode, focusText, focusPlace, t]);

  // The reader's place, for the workspace's panels: the first Ayah in view, or the Ayah shown.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new window of pages is measured again.
  useEffect(() => {
    if (!hydrated) return;
    if (framed) return setPlace(focusPlace[0], focusPlace[1]);
    let frame = 0;
    const update = () => {
      frame = 0;
      const place = readingPlace(viewRef.current, below());
      if (place) setPlace(place[0], place[1]);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, [hydrated, mode, framed, focusPlace[0], focusPlace[1], range]);
  useEffect(() => () => setPlace(null), []);

  // Moves the one-Ayah mode by hand, and the URL with it, so a reload or a shared link opens there.
  // One Ayah's previous and next (its buttons and the arrow keys).
  const step = (direction: -1 | 1) => {
    // While the view shows a recitation, from where it is right now, read from the player, so two
    // quick presses never step from an Ayah the page hasn't caught up with.
    const live = playerStore.getState();
    const item = currentItem(live);
    // A recitation leads the view when it knows, or is about to know, its Ayah. Untimed, or lost
    // after a seek in a VBR file, it pulls nothing, and the view steps by itself with no pause.
    const leads = live.sync === 'timings' || live.sync === 'per-ayah' || live.sync === 'loading';
    const shown = mode === 'focus' && !detached && item !== null && leads;
    const from: Place =
      shown && item && live.current !== null ? [item.surah, Math.max(1, live.current)] : focusPlace;
    const next = direction === 1 ? nextPlace(from) : previousPlace(from);
    if (!next) return;
    uncoverFrame();
    const mark = () => window.history.replaceState(null, '', `#${ayahId(next[0], next[1])}`);
    const alone = () => {
      setPosition(next);
      mark();
    };
    if (!shown || !item) return alone();
    withEngine((engine) => {
      // The recitation moves to that Ayah, playing or paused as it was, and the view, which shows
      // the Ayah recited, goes with it: one place, so the two can't disagree.
      if (next[0] === item.surah && engine.goToAyah(next[1])) return mark();
      // It can't go there exactly (a VBR or untimed recording, or past what is playing): it pauses
      // where it is, and the view steps on by itself until playing starts again.
      const { status } = playerStore.getState();
      if (status === 'playing' || status === 'loading') {
        engine.pause();
        say(t('stepPaused'));
      }
      setDetached(true);
      alone();
    });
  };

  // One Ayah: Left and Right step like its previous and next buttons, whose arrows follow the
  // interface direction (Right is the next Ayah in English, Left in Arabic). Never while a field,
  // list, slider or radio group has focus (they use the arrows), with a modifier, or under a dialog.
  const onArrow = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    if (ownsArrowKeys(event.target) || document.querySelector('dialog[open]')) return;
    const rtl = document.documentElement.dir === 'rtl';
    event.preventDefault();
    step((event.key === 'ArrowRight') !== rtl ? 1 : -1);
  });
  useEffect(() => {
    if (mode !== 'focus') return;
    document.addEventListener('keydown', onArrow);
    return () => document.removeEventListener('keydown', onArrow);
  }, [mode]);

  // Translations: for the Surahs on screen, in the modes that show them.
  const translating = hydrated && showTranslation && saved !== null && mode !== 'flow';
  // biome-ignore lint/correctness/useExhaustiveDependencies: pages arriving (pagesVersion) add Surahs.
  const shownSurahs = useMemo(() => {
    if (!translating) return [];
    if (mode === 'focus') return [focusPlace[0]];
    const list = new Set<number>();
    for (let n = lo; n <= hi; n++) for (const s of pageData(n)?.segments ?? []) list.add(s.surah);
    return [...list];
  }, [translating, mode, focusPlace[0], lo, hi, pageData, pagesVersion]);
  // The edition and its texts, as the source (loaded on demand, with the catalog) reports them.
  const [report, setReport] = useState<TranslationReport | null>(null);
  const edition = report?.edition ?? null;
  const translations = report?.texts ?? NO_TEXTS;
  const translationOf = (surah: number, ayah: number) => {
    const text = translating ? translations.get(surah)?.texts?.[ayah - 1] : undefined;
    return edition && text !== undefined
      ? { text, lang: edition.language, dir: edition.direction }
      : undefined;
  };
  // The note above a Surah's Ayahs while its translation loads or if it fails: once per Surah, on
  // the first page of it on screen (decided from the pages, not from the order of rendering, which
  // React may repeat).
  const segmentNote = (surah: number, page?: number) => {
    if (!translating) return null;
    if (page !== undefined && firstPageOf.get(surah) !== page) return null;
    const state = translations.get(surah);
    if (state?.status === 'error') {
      return (
        <div className="px-4 py-2">
          <Notice
            kind="error"
            action={
              <Button size="sm" onClick={state.retry}>
                {tStates('retry')}
              </Button>
            }
          >
            {t('translationError')}
          </Notice>
        </div>
      );
    }
    if (!state || state.status === 'loading') {
      return <p className="px-4 py-1 text-sm text-ink-muted">{t('translationLoading')}</p>;
    }
    return null;
  };
  const toggleTranslation = () => {
    if (showTranslation && saved !== null) update({ showTranslation: false });
    else update({ showTranslation: true, translation: saved ?? DEFAULT_TRANSLATION });
  };

  const libraryStatus = useLibraryStatus();
  const offered = libraryStatus === 'unavailable' ? WITHOUT_LIBRARY : ACTIONS;
  const actionsFor = (): AyahAction[] => offered;
  const bookmarks = useLibrary((s) => s.bookmarks);
  const toggleBookmark = useToggleBookmark();
  const bookmarked = (surah: number, ayah: number) =>
    bookmarkKey({ kind: 'ayah', surah, ayah }) in bookmarks;
  const highlights = useLibrary((s) => s.highlights);
  const markOf = (surah: number, ayah: number) => highlights[highlightKey(surah, ayah)]?.color;
  const [menuRequest, setMenuRequest] = useState<AyahMenuRequest>(null);
  const forgetMenuRequest = useCallback(() => setMenuRequest(null), []);

  const reference = (surah: number, ayah: number) =>
    t('copyReference', {
      surah: nameOf(surah, locale),
      number: formatNumber(surah, locale),
      ayah: formatNumber(ayah, locale),
    });
  const copyAyah = async (surah: number, ayah: number) => {
    const translated = translationOf(surah, ayah);
    const text = ayahCopyText({
      text: textOf(surah, ayah)?.text ?? '',
      translation:
        edition && translated ? { text: translated.text, translator: edition.translator } : null,
      reference: reference(surah, ayah),
    });
    try {
      await navigator.clipboard.writeText(text);
      say(t('copied', { ayah: formatNumber(ayah, locale) }));
    } catch {
      say(t('copyFailed'));
    }
  };
  const [sharing, setSharing] = useState<AyahSpan | null>(null);

  const [tafsir, setTafsir] = useState<Place | null>(null);
  const onAction = (action: AyahAction, surah: number, ayah: number, button: HTMLElement) => {
    const span: AyahSpan = { from: [surah, ayah], to: [surah, ayah] };
    if (action === 'copy') void copyAyah(surah, ayah);
    else if (action === 'share') setSharing(span);
    else if (action === 'highlight') setMenuRequest({ span, anchor: button });
    else if (action === 'tafsir') setTafsir([surah, ayah]);
    else if (action === 'bookmark') toggleBookmark({ kind: 'ayah', surah, ayah });
  };
  // The Tafsir's text for another Ayah may be on a page not loaded yet.
  useEffect(() => {
    if (tafsir && !textOf(tafsir[0], tafsir[1])) loadPage(pageOf(...tafsir)).catch(() => {});
  });

  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsButtonId = `${id}-settings-button`;
  // The display mode, from the reading settings (the owner's sixteenth pass). Clicked, the settings
  // close in the same change, so the new mode opens at the reader's place under the toolbar, not
  // under the open panel; chosen with the arrow keys, which move from mode to mode, they stay open.
  // The mode already shown, clicked, only closes them.
  const pickMode = (next: AyahDisplayMode, by: ChosenBy) => {
    if (by === 'pointer') setSettingsOpen(false);
    if (next !== mode) changeMode({ ayahDisplay: next });
  };
  const toggleSettings = () => {
    if (!settingsOpen && !framed) {
      settingsPlace.current = readingPlace(viewRef.current, below());
    }
    setSettingsOpen((open) => !open);
  };
  useEffect(() => {
    if (!settingsOpen) {
      settingsPlace.current = null;
      return;
    }
    // The reader scrolling the text with the settings open (not the panel itself): their place is
    // wherever they stop.
    const forget = (event: Event) => {
      if (event.target instanceof Node && toolbarRef.current?.contains(event.target)) return;
      settingsPlace.current = null;
    };
    window.addEventListener('wheel', forget, { passive: true });
    window.addEventListener('touchmove', forget, { passive: true });
    return () => {
      window.removeEventListener('wheel', forget);
      window.removeEventListener('touchmove', forget);
    };
  }, [settingsOpen]);
  useEffect(() => {
    if (!settingsOpen) return;
    // A press outside the notch and its popup closes them (one in a dialog opened from them
    // doesn't). It is a press like any other: the text, a link, the player bar act on it too.
    const onPress = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (toolbarRef.current?.contains(target) || target.closest('dialog')) return;
      setSettingsOpen(false);
    };
    document.addEventListener('pointerdown', onPress, true);
    return () => document.removeEventListener('pointerdown', onPress, true);
  }, [settingsOpen]);
  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      setSettingsOpen(false);
      focusInPlace(document.getElementById(settingsButtonId));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [settingsOpen, settingsButtonId]);

  // The Surah the reader is in: for the reciter line and "Go to Ayah".
  const place = useWorkspace((s) => s.place);
  const placeSurah = mode === 'focus' ? focusPlace[0] : (place?.surah ?? position[0]);
  // In the settings, the Surah they were opened in: the text can still settle under them.
  const settingsSurah = settingsPlace.current?.[0] ?? placeSurah;
  const alternative =
    playing && player.sync === 'none' && catalog
      ? catalog.followableAlternative(playing.recitation, playing.surah)
      : null;
  const rangeError = Boolean(playing) && player.status === 'error' && player.error === 'range';
  const switchButton = alternative && (
    <Button size="sm" onClick={() => chooseRecitation(alternative, playing?.surah ?? null)}>
      {tPlayer('switchRecording')}
    </Button>
  );

  const surahHead = (surah: number) => <SurahTitle surah={surah} />;

  const pagesShown: MushafPage[] = [];
  for (let n = partner !== null && pageData(partner) ? partner : lo; n <= hi; n++) {
    const page = pageData(n);
    if (page) pagesShown.push(page);
  }
  const firstPageOf = new Map<number, number>();
  for (const page of pagesShown) {
    for (const segment of page.segments) {
      if (!firstPageOf.has(segment.surah)) firstPageOf.set(segment.surah, page.page);
    }
  }
  const pageView = (page: MushafPage) => (
    <MushafPageView
      key={page.page}
      page={page}
      mode={mode === 'lines' ? 'lines' : 'flow'}
      current={current}
      handlers={{
        actionsFor,
        onAction,
        bookmarked,
        markOf,
        translationOf,
        surahHead,
        segmentNote,
      }}
    />
  );
  // The place a page taller than the window is shown from: the Ayah recited, or the reader's.
  const followingNow = following && reciting && !reduceMotion && currentId !== null;
  const shownId = position[1] === 1 ? surahId(position[0]) : ayahId(...position);

  return (
    <>
      {/* No "Recited by" line above the text: in one scrolling Mushaf it could only be reached from
          page 1. The reciter is in the player bar, with the range (the owner's ninth pass). */}
      <section
        ref={toolbarRef}
        aria-label={t('toolbar')}
        data-reader-toolbar
        data-steps-aside
        onBlur={(event) => {
          // Focus gone elsewhere on the page (Tab past the settings): they close, as a click
          // outside them does, so nothing floats over the text unasked.
          const next = event.relatedTarget;
          if (
            settingsOpen &&
            next instanceof Node &&
            !event.currentTarget.contains(next) &&
            !(next instanceof Element && next.closest('dialog'))
          )
            setSettingsOpen(false);
        }}
        className="follows-header sticky top-[calc(var(--header-shown)+0.5rem)] z-20 mx-auto mt-2 w-fit"
      >
        {/* A notch (the owner's seventeenth pass, after the sixteenth's quiet bar): no bar across
            the page, only a small pill floating at the top of the text, centred, icons only: the
            Surahs below 900px (from 900px they float along the window's start edge instead, the
            owner's thirteenth pass), the reading settings, and the switches that belong to the
            mode shown. Everything else, the display mode first, is in the settings, which open
            as a popup floating over the text under the notch: the text doesn't move. */}
        <div
          data-reader-notch
          className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-rule bg-paper-raised p-1 shadow-drop"
        >
          <PanelToggle panel="surahs" compact className="md:hidden" />
          <IconButton
            size="sm"
            id={settingsButtonId}
            label={t('settings')}
            aria-expanded={settingsOpen}
            aria-controls={`${id}-settings`}
            onClick={toggleSettings}
            onPointerEnter={() => void loadSettings()}
            onFocus={() => void loadSettings()}
            className={cx(
              'rounded-full aria-expanded:bg-paper-sunken aria-expanded:text-accent',
              NARROWEST,
            )}
            icon={<Settings2 aria-hidden="true" strokeWidth={1.5} className="size-5" />}
          />
          {/* Mushaf flow: page by page, turned one at a time (the twenty-fifth pass), and two
              facing pages, from 1280px (narrower, there is no room for them, so no switch; the
              owner's fifteenth pass). Ayah per line: the translation and the focus
              on the current Ayah (the thirteenth pass). One Ayah: the translation. Before the
              saved mode is known the page shows Mushaf flow's, unless the first paint already
              marked another mode. */}
          {mode === 'flow' ? (
            <>
              <IconButton
                size="sm"
                label={t('slides')}
                aria-pressed={sliding}
                onClick={() => {
                  changeMode({ mushafSlides: !slidesChosen });
                  // There the switch itself steps aside with the rest.
                  if (!slidesChosen && window.matchMedia(PHONE_QUERY).matches) say(t('slidesHint'));
                }}
                className={cx(
                  'rounded-full aria-pressed:bg-paper-sunken aria-pressed:text-accent',
                  NARROWEST,
                  '[html[data-ayah-display]_&]:hidden',
                )}
                icon={<GalleryHorizontal aria-hidden="true" strokeWidth={1.5} className="size-5" />}
              />
              <IconButton
                size="sm"
                label={t('spread')}
                aria-pressed={hydrated && spreadChosen}
                onClick={() => update({ mushafSpread: !spreadChosen })}
                className={cx(
                  'rounded-full aria-pressed:bg-paper-sunken aria-pressed:text-accent',
                  NARROWEST,
                  'max-[80rem]:hidden [html[data-ayah-display]_&]:hidden',
                )}
                icon={<BookOpen aria-hidden="true" strokeWidth={1.5} className="size-5" />}
              />
            </>
          ) : (
            <IconButton
              size="sm"
              label={t('showTranslation')}
              aria-pressed={translating}
              onClick={toggleTranslation}
              className={cx(
                'rounded-full aria-pressed:bg-paper-sunken aria-pressed:text-accent',
                NARROWEST,
              )}
              icon={<Languages aria-hidden="true" strokeWidth={1.5} className="size-5" />}
            />
          )}
          {mode === 'lines' && (
            <IconButton
              size="sm"
              label={t('focusBlur')}
              aria-pressed={hydrated && focusBlur}
              onClick={() => update({ focusBlur: !focusBlur })}
              className={cx(
                'rounded-full aria-pressed:bg-paper-sunken aria-pressed:text-accent',
                NARROWEST,
              )}
              icon={<ScanText aria-hidden="true" strokeWidth={1.5} className="size-5" />}
            />
          )}
        </div>
        {/* The settings: a popup under the notch, over the text (nothing under it moves), closed
            by the button again, a click or focus outside it, Escape, or a mode picked by pointer.
            As tall as the window allows above the player, scrolling inside past that. */}
        <div
          id={`${id}-settings`}
          hidden={!settingsOpen}
          className="reader-settings-popup pointer-events-auto absolute top-[calc(100%+0.5rem)] left-1/2 max-h-[calc(100dvh-var(--header-shown)-var(--player-height,0px)-var(--tabbar-height,0px)-5rem)] w-[min(28rem,calc(100vw-1.5rem))] -translate-x-1/2 overflow-y-auto overscroll-contain rounded-2xl border border-rule bg-paper-raised px-5 shadow-drop motion-safe:animate-pop-in"
        >
          {settingsOpen && (
            <ReaderSettings
              display={<AyahDisplaySwitch value={mode} onChange={pickMode} showLegend />}
              surahName={nameOf(settingsSurah, locale)}
              ayahCount={ayahCountOf(settingsSurah)}
              onGoTo={(ayah) => {
                setSettingsOpen(false);
                if (reciting) setFollowing(false);
                goTo({ kind: 'ayah', surah: settingsSurah, ayah }, { smooth: true });
              }}
            />
          )}
        </div>
      </section>

      <div ref={aboveRef} data-focus-frame>
        {playing && rangeError && (
          <div className="mt-4">
            <Notice kind="info" action={switchButton}>
              {tPlayer('errorRange')}
            </Notice>
          </div>
        )}
        {playing && player.sync === 'none' && !rangeError && (
          <div className="mt-4">
            <Notice kind="info" action={switchButton}>
              {tPlayer('syncUnavailable')}
            </Notice>
          </div>
        )}
        {playing && player.sync === 'lost' && (
          <div className="mt-4">
            <Notice
              kind="info"
              action={
                <Button size="sm" onClick={() => withEngine((engine) => engine.playFromStart())}>
                  {tPlayer('playFromStart')}
                </Button>
              }
            >
              {tPlayer(
                (playing.from ?? 1) > 1 ||
                  (playing.to ?? ayahCountOf(playing.surah)) < ayahCountOf(playing.surah)
                  ? 'syncLostRange'
                  : 'syncLost',
              )}
            </Notice>
          </div>
        )}

        {/* One Ayah fills the window: in a short one (most phones) the guide would push the Ayah
            under the player. It waits for the other modes. */}
        <Hint
          id="mushaf"
          className={cx('mt-4', mode === 'focus' && '[@media(height<44rem)]:hidden')}
        >
          {tHints('mushaf')}
        </Hint>
      </div>

      {translating && shownSurahs.length > 0 && saved !== null && (
        <TranslationSource saved={saved} surahs={shownSurahs} onChange={setReport} />
      )}

      {/* One Ayah begins where it did under the full-width bar, taller than the notch by 7px on
          narrow screens and 3px from 900px: its frame is that one, to the pixel. */}
      <div
        ref={viewRef}
        data-reader-view={mode}
        data-slides={sliding ? '' : undefined}
        data-focus-frame
        className={mode === 'focus' ? 'mt-[23px] md:mt-[19px]' : 'mt-4'}
      >
        {mode === 'focus' ? (
          <AyahFocus
            surah={focusPlace[0]}
            ayah={focusPlace[1]}
            surahName={nameOf(focusPlace[0], locale)}
            ayahCount={ayahCountOf(focusPlace[0])}
            page={pageOf(...focusPlace)}
            text={focusText?.text ?? null}
            bismillah={focusText?.bismillah ?? null}
            translation={translationOf(...focusPlace)}
            translationNote={segmentNote(focusPlace[0])}
            reciting={reciting}
            current={
              current && !detached && current.surah === focusPlace[0]
                ? current.ayah === 0
                  ? 'bismillah'
                  : current.ayah === focusPlace[1]
                    ? 'ayah'
                    : null
                : null
            }
            canStep={{
              previous: previousPlace(focusPlace) !== null,
              next: nextPlace(focusPlace) !== null,
            }}
            onStep={step}
            actions={offered}
            onAction={(action, button) => onAction(action, ...focusPlace, button)}
            bookmarked={bookmarked(...focusPlace)}
            mark={markOf(...focusPlace)}
          />
        ) : sliding ? (
          <MushafSlides
            page={pageOf(...position)}
            spread={spread}
            pageData={pageData}
            renderPage={pageView}
            show={followingNow ? currentId : shownId}
            following={followingNow}
            onTurn={turnTo}
          />
        ) : (
          <div>
            <div ref={roomRef} />
            <div ref={topRef} aria-hidden="true" />
            {edgeError === -1 && <EdgeError onRetry={() => setEdgeError(null)} />}
            {/* In Mushaf flow, from 1280px, two facing pages side by side where the reader chose
                the spread (globals.css). */}
            <div className="mushaf-pages">{pagesShown.map(pageView)}</div>
            {edgeError === 1 && <EdgeError onRetry={() => setEdgeError(null)} />}
            <div ref={bottomRef} aria-hidden="true" />
          </div>
        )}
      </div>

      {/* Where the text ends: in the locked frame, the edge of what rises over it (globals.css). */}
      <div data-reader-end />
      <ReaderPlaceScript routeSurah={routeSurah} atTitle={atTitle} />

      {showReturn && (
        <div
          className="fixed inset-x-0 z-30 flex justify-center px-4"
          style={{ bottom: 'calc(var(--player-height, 0px) + var(--tabbar-height) + 1rem)' }}
        >
          <Button onClick={returnToCurrent} className="shadow-float">
            <ArrowDownToLine aria-hidden="true" strokeWidth={1.5} className="size-5" />
            {t('returnToCurrent')}
          </Button>
        </div>
      )}

      {hydrated && (
        <ReaderExtras
          view={viewRef}
          top={below}
          bottom={readingBottom}
          request={menuRequest}
          onClosed={forgetMenuRequest}
          onShare={setSharing}
          scope={mode === 'focus' ? `focus ${focusPlace}` : sliding ? `slide ${shownSlide}` : mode}
        />
      )}
      {sharing && <ShareDialog span={sharing} onClose={() => setSharing(null)} />}
      {tafsir && (
        <TafsirDialog
          surah={tafsir[0]}
          text={textOf(tafsir[0], tafsir[1])?.text ?? null}
          surahName={nameOf(tafsir[0], locale)}
          ayah={tafsir[1]}
          onNavigate={(ayah) => setTafsir([tafsir[0], ayah])}
          onClose={() => setTafsir(null)}
        />
      )}
    </>
  );
}

/** Where pages could not be loaded (offline, a server error): say so, and try again. */
function EdgeError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('Reader');
  const tStates = useTranslations('States');
  return (
    <div className="py-4">
      <Notice
        kind="error"
        action={
          <Button size="sm" onClick={onRetry}>
            {tStates('retry')}
          </Button>
        }
      >
        {t('pagesError')}
      </Notice>
    </div>
  );
}
