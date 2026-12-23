'use client';

import { Bookmark, BookmarkCheck, Check, Eraser, Play, Share2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { PHONE_QUERY, setHeaderHidden } from '@/components/header-on-scroll';
import { useLibraryProblem, useLibraryStatus } from '@/components/library/use-library';
import { IconButton } from '@/components/ui/button';
import { say } from '@/components/ui/toast';
import type { Locale } from '@/i18n/routing';
import { playAyahs } from '@/lib/audio/play-ayahs';
import { type AyahSpan, sameSpan, selectedAyahs } from '@/lib/ayah-selection';
import { cx } from '@/lib/cx';
import type { Place } from '@/lib/divisions';
import { focusInPlace } from '@/lib/focus';
import { formatNumber, surahName } from '@/lib/format';
import {
  type BookmarkTarget,
  bookmarkKey,
  HIGHLIGHT_COLORS,
  type HighlightColor,
  highlightKey,
} from '@/lib/library/model';
import { comparePlaces, nextPlace, placeOfId } from '@/lib/mushaf';
import { selectedLines } from '@/lib/selection-band';
import { surahs } from '@/lib/surah-list';
import { useCatalog } from '@/lib/use-catalog';
import { useLibrary, withLibrary } from '@/stores/library';
import { usePreferences } from '@/stores/preferences';

/** The menu asked for from an Ayah's own button (the keyboard's way to it). */
export type AyahMenuRequest = { span: AyahSpan; anchor: HTMLElement } | null;

type Open = AyahSpan & {
  /**
   * What it stands at: the text selected, a highlighted Ayah or an Ayah's number pressed, or the
   * button pressed.
   */
  by: 'selection' | 'mark' | 'button';
  anchor: HTMLElement | null;
};

/** How long a selection rests (a phone's handles report every step) before the menu shows. */
const SETTLE_MS = 220;
/** Between the menu and what it stands at: clear of the selected lines' band. */
const GAP = 14;
/** Under a phone's selection: clear of the handle that hangs from its end. */
const HANDLE_GAP = 30;
const EDGE = 8;
/** What floats along the window's edges, where the menu may stand beside the text. */
const FLOATING = '.workspace-dock > *, [data-player-edge], [data-reader-notch]';

const icon = 'size-5';

type Line = { left: number; right: number; top: number; bottom: number };

/** The first and last lines of what the menu stands at, in the window. */
function linesAt(open: Open, view: Element | null): { first: Line; last: Line } | null {
  let rects: Line[] = [];
  if (open.by === 'selection') {
    // Quran text line by line, as its band is drawn; and a translation's own boxes.
    const selection = document.getSelection();
    if (view) rects = selectedLines(view);
    if (selection?.rangeCount) rects.push(...selection.getRangeAt(0).getClientRects());
  } else if (open.anchor?.isConnected) rects = [...open.anchor.getClientRects()];
  let first: Line | undefined;
  let last: Line | undefined;
  for (const rect of rects) {
    if (rect.right <= rect.left || rect.bottom <= rect.top) continue;
    if (!first || rect.top < first.top) first = rect;
    if (!last || rect.bottom > last.bottom) last = rect;
  }
  return first && last ? { first, last } : null;
}

/** A finger's reach around the middle of an Ayah's number, in px. */
const REACH = 22;

/** The end-of-Ayah sign, with its number, pressed: under a cursor, itself; under a finger, near it. */
function numberAt(
  view: HTMLElement,
  { target, clientX: x, clientY: y }: MouseEvent,
): HTMLElement | null {
  if (!window.matchMedia('(pointer: coarse)').matches)
    return (target as Element).closest<HTMLElement>('.ayah-end');
  let nearest: HTMLElement | null = null;
  let least = REACH;
  for (const sign of view.querySelectorAll<HTMLElement>('.ayah-end')) {
    const { left, right, top, bottom } = sign.getBoundingClientRect();
    const away = Math.hypot(x - (left + right) / 2, y - (top + bottom) / 2);
    if (away < least) {
      least = away;
      nearest = sign;
    }
  }
  return nearest;
}

/**
 * The highlighted Ayah at a point of the text. By its strokes' own places, each with its line's
 * height: the words of the lines around (whose boxes are taller than a line) lie over the stroke,
 * so what is pressed there is often a neighbour's word.
 */
function markAt(view: HTMLElement, x: number, y: number): HTMLElement | null {
  for (const mark of view.querySelectorAll<HTMLElement>('[data-mark]')) {
    // The words inside are set at the line's size, the stroke at a share of it.
    const line = Number.parseFloat(getComputedStyle(mark.firstElementChild ?? mark).lineHeight);
    for (const rect of mark.getClientRects()) {
      const middle = (rect.top + rect.bottom) / 2;
      const half = Math.max(rect.height, line) / 2;
      if (x >= rect.left && x <= rect.right && Math.abs(y - middle) <= half) return mark;
    }
  }
  return null;
}

/** The colour every one of these Ayahs has (undefined: none, or not the same), and whether any has one. */
function colorsOf(span: AyahSpan, highlights: Record<string, { color: HighlightColor }>) {
  const colors = new Set<HighlightColor | undefined>();
  for (let at: Place | null = span.from; at && comparePlaces(at, span.to) <= 0; at = nextPlace(at))
    colors.add(highlights[highlightKey(at[0], at[1])]?.color);
  const [only] = colors;
  return {
    color: colors.size === 1 ? only : undefined,
    any: [...colors].some((color) => color !== undefined),
  };
}

/**
 * The menu for Ayahs picked in the text (the owner's twenty-first pass): select some of the text
 * with the pointer, press an Ayah's number or a highlighted Ayah, or press an Ayah's "Highlight"
 * button, and a small pill floats by it: four highlight colours, "Remove the highlight", a bookmark
 * (the owner's twenty-sixth pass: of the last Ayah picked, where the reader stopped), "Play this
 * Ayah" with the reciter chosen, and share. It is always of whole Ayahs, across Surahs too.
 *
 * It stands above what is picked, inside the reading area, and goes with it as the page scrolls:
 * below it where there is no room above, and where there is none below either (a selection taller
 * than the window), beside the text, upright, so it doesn't lie over the lines selected. On a touch
 * screen it stands below, clear of the handles: the system's own menu is above, and would cover it.
 * It never takes focus from a selection; opened from a button it does, and Escape gives it back.
 * Highlights and bookmarks are My Library's (this device only): where the browser can't keep one,
 * they are left out.
 */
export default function AyahMenu({
  view,
  top,
  bottom,
  request,
  onClosed,
  onShare,
  scope,
}: {
  /** The reader's text. */
  view: RefObject<HTMLElement | null>;
  /** The reading area's edges in the window. */
  top: () => number;
  bottom: () => number;
  request: AyahMenuRequest;
  /** The menu asked for with `request` is gone. */
  onClosed: () => void;
  onShare: (span: AyahSpan) => void;
  /** What the reader shows: another display mode (or, in One Ayah, another Ayah) closes the menu. */
  scope: string;
}) {
  const t = useTranslations('AyahMenu');
  const tRange = useTranslations('Range');
  const locale = useLocale() as Locale;
  const [open, setOpen] = useState<Open | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const menuRef = useRef<HTMLFieldSetElement>(null);
  const catalog = useCatalog();
  const recitation = usePreferences((s) => s.recitation);
  const canSave = useLibraryStatus() !== 'unavailable';
  const highlights = useLibrary((s) => s.highlights);
  const bookmarks = useLibrary((s) => s.bookmarks);
  const problem = useLibraryProblem();

  const close = useCallback(
    (restore = false) => {
      const was = openRef.current;
      setOpen(null);
      if (was?.by !== 'button') return;
      if (restore) focusInPlace(was.anchor);
      onClosed();
    },
    [onClosed],
  );

  useEffect(() => {
    if (request) setOpen({ ...request.span, by: 'button', anchor: request.anchor });
  }, [request]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: closes when what is shown changes.
  useEffect(() => {
    if (openRef.current) close();
  }, [scope]);

  // The text selected: once the pointer is up, or the selection has rested (the keyboard, a
  // phone's handles).
  useEffect(() => {
    let held = false;
    let closing = false;
    let timer = 0;
    const read = () => {
      const span = selectedAyahs(document.getSelection(), view.current);
      const was = openRef.current;
      if (span) {
        if (was?.by !== 'selection' || !sameSpan(was, span))
          setOpen({ ...span, by: 'selection', anchor: null });
      } else if (was?.by === 'selection') setOpen(null);
    };
    const soon = (delay: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, delay);
    };
    const onSelection = () => {
      if (!held) soon(SETTLE_MS);
    };
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      held = event.pointerType === 'mouse';
      closing = openRef.current !== null || document.getSelection()?.isCollapsed === false;
      if (openRef.current && openRef.current.by !== 'selection') close();
    };
    const onUp = () => {
      if (held) soon(0);
      held = false;
    };
    // An Ayah's number or a highlighted Ayah pressed: its menu.
    const text = view.current;
    const onClick = (event: MouseEvent) => {
      if (!text || !(event.target instanceof Element)) return;
      if (event.target.closest('button, a, input, select, label')) return;
      if (document.getSelection()?.isCollapsed === false) return;
      const { clientX: x, clientY: y } = event;
      const mark = numberAt(text, event) ?? markAt(text, x, y);
      const place = placeOfId(mark?.closest('[id^="ayah-"]')?.id ?? '');
      if (mark && place) setOpen({ from: place, to: place, by: 'mark', anchor: mark });
      // On a phone, a tap anywhere else brings the controls back over the page, or sends them away.
      else if (
        !closing &&
        text.dataset.readerView !== 'focus' &&
        window.matchMedia(PHONE_QUERY).matches
      )
        setHeaderHidden(document.documentElement.dataset.headerHidden === undefined);
    };
    // Something selected before the menu had loaded.
    soon(SETTLE_MS);
    document.addEventListener('selectionchange', onSelection);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointerup', onUp, true);
    document.addEventListener('pointercancel', onUp, true);
    // On the text itself: iOS sends no click for plain text up to the document.
    text?.addEventListener('click', onClick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('selectionchange', onSelection);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointerup', onUp, true);
      document.removeEventListener('pointercancel', onUp, true);
      text?.removeEventListener('click', onClick);
    };
  }, [view, close]);

  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    if (open?.by === 'selection') document.getSelection()?.removeAllRanges();
    close(true);
  });
  const isOpen = open !== null;
  // Before the menu takes focus (below), so that no Escape is missed.
  useLayoutEffect(() => {
    if (!isOpen) return;
    document.addEventListener('keydown', onEscape, true);
    return () => document.removeEventListener('keydown', onEscape, true);
  }, [isOpen]);

  // Upright beside the text, by the end of what is selected, where one of its sides has the room;
  // else false, and it keeps to its own row.
  const beside = (menu: HTMLElement, last: Line, from: number, until: number) => {
    const texts = [...(view.current?.querySelectorAll('.quran-text') ?? [])].map((text) =>
      (text.closest('.page-frame') ?? text).getBoundingClientRect(),
    );
    const left = Math.min(...texts.map((box) => box.left));
    const right = Math.max(...texts.map((box) => box.right));
    menu.dataset.beside = '';
    const { offsetWidth: width, offsetHeight: height } = menu;
    const y = Math.max(from, Math.min(until, last.bottom) - height);
    const taken = [...document.querySelectorAll(FLOATING)].map((box) =>
      box.getBoundingClientRect(),
    );
    const x = [right + GAP, left - GAP - width].find(
      (x) =>
        x >= EDGE &&
        x + width <= document.documentElement.clientWidth - EDGE &&
        !taken.some(
          (box) =>
            box.width > 0 &&
            box.left < x + width + EDGE &&
            x - EDGE < box.right &&
            box.top < y + height + EDGE &&
            y - EDGE < box.bottom,
        ),
    );
    if (x === undefined || y + height > until + 1) {
      delete menu.dataset.beside;
      return false;
    }
    menu.style.top = `${y}px`;
    menu.style.left = `${x}px`;
    return true;
  };

  // Its place, set on the element itself: it goes with the text as the page scrolls.
  const place = useEffectEvent(() => {
    const menu = menuRef.current;
    if (!menu || !open) return;
    const at = linesAt(open, view.current);
    if (!at) {
      menu.style.visibility = 'hidden';
      return;
    }
    delete menu.dataset.beside;
    const { offsetWidth: width, offsetHeight: height } = menu;
    const from = top() + EDGE;
    const until = bottom() - height - EDGE;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    // A phone's own selection has its menu above it and its handles below.
    const native = touch && open.by === 'selection';
    const above = at.first.top - height - GAP;
    const below = at.last.bottom + (native ? HANDLE_GAP : GAP);
    const under = native || (touch ? below <= until : above < from);
    const line = under ? at.last : at.first;
    // What it is for is off the screen: so is the menu, until the reader scrolls back. (Beside the
    // player's bar, on a phone held sideways, an Ayah's buttons are still on it.)
    const away = at.last.bottom < top() || at.first.top > window.innerHeight;
    menu.style.visibility = away ? 'hidden' : '';
    if (!native && above < from && below > until && beside(menu, at.last, from, bottom() - EDGE))
      return;
    const x = (line.left + line.right) / 2 - width / 2;
    menu.style.top = `${Math.max(from, Math.min(until, under ? below : above))}px`;
    // Within the text's column where it has the room, so it never lies over a side panel.
    const windowWidth = document.documentElement.clientWidth;
    const column = view.current?.getBoundingClientRect();
    const roomy = column && column.width >= width;
    const start = Math.max(EDGE, roomy ? column.left : 0);
    const end = Math.min(windowWidth - EDGE, roomy ? column.right : windowWidth) - width;
    menu.style.left = `${Math.max(start, Math.min(end, x))}px`;
  });
  useLayoutEffect(() => {
    if (!open) return;
    place();
    // Asked for with a button: the keyboard goes on inside it.
    if (open.by === 'button')
      menuRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    let frame = 0;
    const move = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        place();
      });
    };
    window.addEventListener('scroll', move, { passive: true, capture: true });
    window.addEventListener('resize', move);
    // The player's bar arriving (or changing) under it: its room is said on <html>.
    const room = new MutationObserver(move);
    room.observe(document.documentElement, { attributeFilter: ['style'] });
    return () => {
      room.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', move, { capture: true });
      window.removeEventListener('resize', move);
    };
  }, [open]);

  if (!open) return null;

  const nameOf = (surah: number) => {
    const meta = surahs[surah - 1];
    return meta ? surahName(meta, locale) : String(surah);
  };
  const { from, to } = open;
  const single = comparePlaces(from, to) === 0;
  const values = {
    surah: nameOf(from[0]),
    from: formatNumber(from[1], locale),
    toSurah: nameOf(to[0]),
    to: formatNumber(to[1], locale),
  };
  const subject = t(from[0] !== to[0] ? 'across' : single ? 'one' : 'range', values);
  const marked = colorsOf(open, highlights);
  const done = () => {
    if (open.by === 'selection') document.getSelection()?.removeAllRanges();
    close(true);
  };
  const paint = (color: HighlightColor | null) => {
    withLibrary((library) => library.setHighlight(from, to, color)).then(
      () => say(color ? t('highlighted', { color: t(`colors.${color}`) }) : t('removed')),
      (error: unknown) => say(problem(error)),
    );
    done();
  };
  // Where the reader stopped: the last Ayah picked.
  const stopped: BookmarkTarget = { kind: 'ayah', surah: to[0], ayah: to[1] };
  const stoppedAt = t('one', { surah: values.toSurah, from: values.to });
  const saved = bookmarkKey(stopped) in bookmarks;
  const bookmark = () => {
    withLibrary((library) => library.toggleBookmark(stopped)).then(
      (kept) => say(t(kept ? 'bookmarked' : 'unbookmarked', { place: stoppedAt })),
      (error: unknown) => say(problem(error)),
    );
    done();
  };
  const play = () => {
    if (!catalog) return;
    const played = playAyahs(catalog, recitation, open);
    if (!played) say(tRange('noRecording'));
    else if (played.other) say(tRange('other', { reciter: played.using.reciter[locale] }));
    done();
  };

  const Mark = saved ? BookmarkCheck : Bookmark;
  return (
    <fieldset
      ref={menuRef}
      data-ayah-menu
      aria-label={t('label', { subject })}
      // A press in the menu keeps the text selected.
      onPointerDown={(event) => event.preventDefault()}
      className="group/menu fixed z-30 flex min-w-0 select-none items-center gap-0.5 rounded-full border border-rule bg-paper-raised p-1 shadow-drop data-beside:flex-col motion-safe:animate-menu-in"
    >
      {canSave && (
        <>
          {HIGHLIGHT_COLORS.map((color) => {
            const on = marked.color === color;
            return (
              <IconButton
                key={color}
                size="sm"
                label={t('highlightIn', { color: t(`colors.${color}`) })}
                aria-pressed={on}
                onClick={() => paint(on ? null : color)}
                className="max-[24rem]:size-8"
                icon={
                  <span
                    aria-hidden="true"
                    data-swatch={color}
                    className="grid size-5 place-items-center rounded-full border border-ink-faint text-ink"
                  >
                    {on && <Check strokeWidth={2.25} className="size-3.5" />}
                  </span>
                }
              />
            );
          })}
          {marked.any && (
            <IconButton
              size="sm"
              label={t('remove')}
              onClick={() => paint(null)}
              className="max-[24rem]:size-8"
              icon={<Eraser aria-hidden="true" strokeWidth={1.5} className={icon} />}
            />
          )}
          <span
            aria-hidden="true"
            className="mx-1 h-5 w-px bg-rule group-data-beside/menu:mx-0 group-data-beside/menu:my-1 group-data-beside/menu:h-px group-data-beside/menu:w-5"
          />
          <IconButton
            size="sm"
            label={t('bookmark', { place: stoppedAt })}
            aria-pressed={saved}
            onClick={bookmark}
            className="max-[24rem]:size-8"
            icon={<Mark aria-hidden="true" strokeWidth={1.5} className={icon} />}
          />
        </>
      )}
      <button
        type="button"
        onClick={play}
        disabled={!catalog}
        title={t(single ? 'play' : 'playRange')}
        className={cx(
          'touch-area inline-flex h-9 items-center gap-1.5 rounded-full ps-2 pe-3 text-sm font-semibold text-accent',
          'transition-colors duration-150 hover:bg-paper-sunken disabled:text-ink-faint max-sm:pe-2',
          'group-data-beside/menu:px-2',
        )}
      >
        <Play aria-hidden="true" strokeWidth={1.5} className={icon} />
        <span className="max-sm:sr-only group-data-beside/menu:sr-only">
          {t(single ? 'play' : 'playRange')}
        </span>
      </button>
      <IconButton
        size="sm"
        label={t('share')}
        onClick={() => {
          onShare({ from, to });
          close();
        }}
        icon={<Share2 aria-hidden="true" strokeWidth={1.5} className={icon} />}
      />
    </fieldset>
  );
}
