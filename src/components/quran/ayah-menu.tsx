'use client';

import { Check, Eraser, Play, Share2 } from 'lucide-react';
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
import { setHeaderHidden } from '@/components/header-on-scroll';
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
import { HIGHLIGHT_COLORS, type HighlightColor, highlightKey } from '@/lib/library/model';
import { comparePlaces, nextPlace, placeOfId } from '@/lib/mushaf';
import { surahs } from '@/lib/surah-list';
import { useCatalog } from '@/lib/use-catalog';
import { useLibrary, withLibrary } from '@/stores/library';
import { usePreferences } from '@/stores/preferences';

/** The menu asked for from an Ayah's own button (the keyboard's way to it). */
export type AyahMenuRequest = { span: AyahSpan; anchor: HTMLElement } | null;

type Open = AyahSpan & {
  /** What it stands at: the text selected, a highlighted Ayah clicked, or the button pressed. */
  by: 'selection' | 'mark' | 'button';
  anchor: HTMLElement | null;
};

/** How long a selection rests (a phone's handles report every step) before the menu shows. */
const SETTLE_MS = 220;
const GAP = 10;
/** Under a phone's selection: clear of the handle that hangs from its end. */
const HANDLE_GAP = 30;
const EDGE = 8;
/** Where the reader's controls step aside with the header (globals.css, [data-steps-aside]). */
const PHONE_QUERY = '(width < 40rem), (height < 30rem)';

const icon = 'size-5';

/** The first and last lines of what the menu stands at, in the window. */
function lines(open: Open): { first: DOMRect; last: DOMRect } | null {
  let rects: DOMRect[] = [];
  if (open.by === 'selection') {
    const selection = document.getSelection();
    if (selection?.rangeCount) rects = [...selection.getRangeAt(0).getClientRects()];
  } else if (open.anchor?.isConnected) rects = [...open.anchor.getClientRects()];
  const shown = rects.filter((rect) => rect.width > 0 && rect.height > 0);
  const first = shown[0];
  const last = shown.at(-1);
  return first && last ? { first, last } : null;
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
 * with the pointer, press a highlighted Ayah, or press an Ayah's "Highlight" button, and a small
 * pill floats by it: four highlight colours, "Remove the highlight", "Play this Ayah" with the
 * reciter chosen, and share. It is always of whole Ayahs, across Surahs too.
 *
 * It stands above what is picked, inside the reading area, and goes with it as the page scrolls. On
 * a touch screen it stands below, clear of the handles: the system's own menu is above, and would
 * cover it. It never takes focus from a selection; opened from a button it does, and Escape gives
 * it back. Highlights are My Library's (this device only): where the browser can't keep one, the
 * colours are left out.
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
  const saved = usePreferences((s) => s.recitation);
  const canSave = useLibraryStatus() !== 'unavailable';
  const highlights = useLibrary((s) => s.highlights);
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
    // A highlighted Ayah pressed: its menu, to change or remove the colour.
    const text = view.current;
    const onClick = (event: MouseEvent) => {
      if (!text || !(event.target instanceof Element)) return;
      if (event.target.closest('button, a, input, select, label')) return;
      if (document.getSelection()?.isCollapsed === false) return;
      const mark = markAt(text, event.clientX, event.clientY);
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

  // Its place, set on the element itself: it goes with the text as the page scrolls.
  const place = useEffectEvent(() => {
    const menu = menuRef.current;
    if (!menu || !open) return;
    const at = lines(open);
    if (!at) return;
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
    const x = line.left + line.width / 2 - width / 2;
    menu.style.top = `${Math.max(from, Math.min(until, under ? below : above))}px`;
    // Within the text's column where it has the room, so it never lies over a side panel.
    const windowWidth = document.documentElement.clientWidth;
    const column = view.current?.getBoundingClientRect();
    const roomy = column && column.width >= width;
    const start = Math.max(EDGE, roomy ? column.left : 0);
    const end = Math.min(windowWidth - EDGE, roomy ? column.right : windowWidth) - width;
    menu.style.left = `${Math.max(start, Math.min(end, x))}px`;
    // What it is for is off the screen: so is the menu, until the reader scrolls back. (Beside the
    // player's bar, on a phone held sideways, an Ayah's buttons are still on it.)
    const away = at.last.bottom < top() || at.first.top > window.innerHeight;
    menu.style.visibility = away ? 'hidden' : '';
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
  const play = () => {
    if (!catalog) return;
    const played = playAyahs(catalog, saved, open);
    if (!played) say(tRange('noRecording'));
    else if (played.other) say(tRange('other', { reciter: played.using.reciter[locale] }));
    done();
  };

  return (
    <fieldset
      ref={menuRef}
      data-ayah-menu
      aria-label={t('label', { subject })}
      // A press in the menu keeps the text selected.
      onPointerDown={(event) => event.preventDefault()}
      className="fixed z-30 flex min-w-0 select-none items-center gap-0.5 rounded-full border border-rule bg-paper-raised p-1 shadow-drop motion-safe:animate-menu-in"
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
          <span aria-hidden="true" className="mx-1 h-5 w-px bg-rule" />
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
        )}
      >
        <Play aria-hidden="true" strokeWidth={1.5} className={icon} />
        <span className="max-sm:sr-only">{t(single ? 'play' : 'playRange')}</span>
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
