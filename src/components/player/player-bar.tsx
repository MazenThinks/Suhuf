'use client';

import { AudioLines, LoaderCircle, Pause, Play, SkipForward } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { IconButton } from '@/components/ui/button';
import { cx } from '@/lib/cx';
import type { ReciterPhoto } from '@/lib/reciter-photos';
import { useEdge } from '@/stores/workspace';
import { type Mini, MiniPlayer } from './mini-player';

const icon = 'size-5';
/** A pointer passing over the bar doesn't open it; one leaving it for a moment doesn't close it. */
const HOVER_OPEN_MS = 120;
const HOVER_CLOSE_MS = 400;

/**
 * The floating controls bar (design system §5). Docked below 900px, it floats as a pill above the
 * bottom edge, centered in the window like the Mushaf (on phones it is a strip on the section bar
 * or the bottom edge, never over a line of text: globals.css); from 900px,
 * where the reader's margins have room, along the window's end edge (the right one in English, the
 * left in Arabic; the owner's thirteenth pass), at mid-height, clear of the text. Media controls
 * keep their left-to-right order in both languages (§8).
 *
 * Its own row is the mini-player (MiniPlayer; the owner's twenty-first pass) once a recitation is
 * loaded: the reciter's small photo, the names, the range, the position, the volume, play/pause and
 * next Surah. Before anything has played, on a reading page, it is only the title and who would
 * recite (from 900px, an icon named by them) and the button that plays the range, so the range
 * (RangeEditor) is one hover away.
 *
 * Expanding in place (owner, 2026-12-18, in place of the full player's side panel): with `more`,
 * the bar reveals those controls, upward above its own row, or from 900px in a card beside it, while
 * a mouse rests on it (not on the mini-player's sliders, which are used in place), while keyboard
 * focus is inside it, or once the title is pressed (a tap on a touch screen); pressed again, Escape
 * or a press elsewhere folds it back. The row stays where it is. Folded, the extra controls are
 * inert and hidden, so they are neither tabbed to nor read. A native select inside (the speed)
 * keeps it open while its list is open. The larger photo behind the controls shows with them.
 *
 * Quiet (owner, 2026-12-18): before anything plays, and once a recitation has settled, the folded
 * bar recedes, without its shadow and strength, until a pointer rests on it, a tap lands on it or
 * focus enters it (the `quiet` variant, globals.css). Its size never changes, so nothing moves.
 *
 * Without handlers it is a static specimen (the design review page); PlayerDock connects it to the
 * audio engine and docks it at the bottom of every page once something has been played, and of
 * every reading page.
 */
export function PlayerBar({
  title,
  subtitle,
  playing,
  busy = false,
  docked = false,
  canNext = true,
  quiet = false,
  playLabel,
  volume,
  more,
  mini = null,
  photo = null,
  open = false,
  onToggle,
  onNext,
  ref,
}: {
  title: string;
  /** Before anything has played: who would recite, and what. */
  subtitle: string;
  playing: boolean;
  /** Loading or buffering. */
  busy?: boolean;
  docked?: boolean;
  canNext?: boolean;
  /** Settled: it recedes (above). */
  quiet?: boolean;
  /** The play button's name, when it says what it plays. */
  playLabel?: string;
  /** The mini-player's volume control. */
  volume?: ReactNode;
  /** The further controls (PlayerControls), revealed when the bar expands. */
  more?: ReactNode;
  /** The mini-player, once a recitation is loaded (none: the title and who would recite). */
  mini?: Mini | null;
  /** The reciter's photo, faded into the bar's lower end (none: the bar alone). */
  photo?: ReciterPhoto | null;
  /** Held open whatever the pointer, focus or Escape do (the design review's specimen). */
  open?: boolean;
  onToggle?: () => void;
  onNext?: () => void;
  ref?: Ref<HTMLElement>;
}) {
  const t = useTranslations('Player');
  const moreId = useId();
  const titleRef = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLFieldSetElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  // A native select's list is open: the pointer may be over the list, outside the bar.
  const [choosing, setChoosing] = useState(false);
  // Escape: folded until the pointer comes back or focus leaves and returns (WCAG 1.4.13).
  const dismissed = useRef(false);
  const timer = useRef(0);
  // The pointer is on the bar; and on one of the mini-player's sliders, used in place: not opening.
  const inside = useRef(false);
  const onSlider = useRef(false);
  const expanded = Boolean(more) && (open || pinned || hovered || focused || choosing);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Opened by a press, a press anywhere else folds it.
  useEffect(() => {
    if (!pinned) return;
    const onPress = (event: globalThis.PointerEvent) => {
      const section = titleRef.current?.closest('section');
      if (section && !section.contains(event.target as Node)) setPinned(false);
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, [pinned]);

  const hover = (event: PointerEvent, on: boolean) => {
    if (event.pointerType === 'touch') return;
    if (on) dismissed.current = false;
    inside.current = on;
    onSlider.current = false;
    rest(on);
  };
  const rest = (on: boolean) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => setHovered(on && !dismissed.current),
      on ? HOVER_OPEN_MS : HOVER_CLOSE_MS,
    );
  };
  // A bar whose row changes under the pointer (the mini-player in place of the idle row, another of
  // its forms) gets no "leave" as the pointer goes: seeing it anywhere else is as good.
  const restRef = useRef(rest);
  restRef.current = rest;
  useEffect(() => {
    const onOver = (event: globalThis.PointerEvent) => {
      if (!inside.current) return;
      if (titleRef.current?.closest('section')?.contains(event.target as Node)) return;
      inside.current = false;
      restRef.current(false);
    };
    document.addEventListener('pointerover', onOver);
    return () => document.removeEventListener('pointerover', onOver);
  }, []);
  const onPointerMove = (event: PointerEvent) => {
    if (!mini || expanded || event.pointerType === 'touch') return;
    const slider = (event.target as Element).closest('[data-mini-slider]') !== null;
    if (slider === onSlider.current) return;
    onSlider.current = slider;
    if (slider) window.clearTimeout(timer.current);
    else rest(true);
  };
  const onFocus = (event: FocusEvent) => {
    const target = event.target as Element;
    if (target.matches('select')) setChoosing(true);
    // Keyboard focus (or a field to type in) holds it open; focus moved inside by a mouse press,
    // or by a choice made with one, leaves that to the pointer again, so it folds once the pointer
    // leaves (the owner's eleventh pass: it no longer stays open after a reciter is picked).
    // The mini-player's sliders are used where they are: focus on one opens nothing (nor folds).
    if (target.closest('[data-mini-slider]')) return;
    if (!dismissed.current) setFocused(target.matches(':focus-visible, select, input'));
  };
  const onBlur = (event: FocusEvent) => {
    if ((event.target as Element).matches('select')) setChoosing(false);
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setFocused(false);
    dismissed.current = false;
  };
  const fold = () => {
    dismissed.current = true;
    window.clearTimeout(timer.current);
    setPinned(false);
    setHovered(false);
    setFocused(false);
    setChoosing(false);
    // Focus inside what folds away would be lost: it goes back to the title.
    if (moreRef.current?.contains(document.activeElement)) titleRef.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !expanded || open) return;
    event.stopPropagation();
    fold();
  };
  // Opened by a resting pointer or a press, with focus elsewhere, Escape still folds it (WCAG
  // 1.4.13: dismissable without moving the pointer). Escape inside the bar stops at onKeyDown.
  const foldRef = useRef(fold);
  foldRef.current = fold;
  useEffect(() => {
    if (!expanded || open) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) foldRef.current();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [expanded, open]);

  // Docked from 900px: the rail along the end edge (above).
  const edge = useEdge() && docked;
  const playButton = (
    <IconButton
      variant="primary"
      label={playing ? t('pause') : (playLabel ?? t('play'))}
      onClick={onToggle}
      className="quiet:bg-transparent quiet:text-accent"
      icon={
        busy ? (
          <LoaderCircle
            aria-hidden="true"
            strokeWidth={1.5}
            className={cx(icon, 'motion-safe:animate-spin')}
          />
        ) : playing ? (
          <Pause aria-hidden="true" strokeWidth={1.5} className={icon} />
        ) : (
          <Play aria-hidden="true" strokeWidth={1.5} className={icon} />
        )
      }
    />
  );
  const titleButton = {
    ref: titleRef,
    'aria-expanded': more ? expanded : undefined,
    'aria-controls': more ? moreId : undefined,
    onClick: () => {
      if (!more) return;
      // Pressed while open by a press: fold. While open by hover or focus: keep it open.
      if (pinned) fold();
      else {
        dismissed.current = false;
        setPinned(true);
      }
    },
  };
  const nextButton = (
    <IconButton
      label={t('nextSurah')}
      onClick={onNext}
      disabled={!canNext}
      icon={<SkipForward aria-hidden="true" strokeWidth={1.5} className={icon} />}
    />
  );

  return (
    <section
      ref={ref}
      aria-label={t('region')}
      data-player-docked={docked ? '' : undefined}
      // Nothing loaded in it: on phones it steps aside while a page is read (globals.css).
      data-steps-aside={docked && !mini ? '' : undefined}
      data-player-edge={edge ? '' : undefined}
      data-player-quiet={quiet && !expanded ? '' : undefined}
      data-player-expanded={expanded ? '' : undefined}
      onPointerEnter={(event) => hover(event, true)}
      onPointerLeave={(event) => hover(event, false)}
      onPointerMove={onPointerMove}
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      onChange={(event) => {
        // A speed chosen: its list has closed.
        if ((event.target as Element).matches('select')) setChoosing(false);
      }}
      className={cx(
        'isolate flex border border-rule bg-paper-raised/95 shadow-float backdrop-blur-sm',
        // Quiet: without its shadow, and fainter.
        'quiet:border-rule/60 quiet:bg-paper/90 quiet:shadow-none',
        'motion-safe:transition-[background-color,border-color,box-shadow,max-width] motion-safe:duration-300',
        edge
          ? // A rail along the end edge, at mid-height; its controls open beside it (absolute).
            cx(
              'fixed end-3 top-1/2 z-40 -translate-y-1/2 flex-col',
              mini?.form === 'card'
                ? 'w-56 rounded-[1.25rem] p-3'
                : mini
                  ? 'w-18 rounded-[1.75rem] px-1.5 py-2.5'
                  : 'rounded-full p-1.5',
            )
          : cx(
              // A pill floating over the page, as wide as the reading column at most (expanded). The
              // row below is 60px tall, so a 30px radius makes it a pill folded and a rounded card
              // expanded.
              'mx-auto flex-col-reverse rounded-[1.875rem]',
              mini && !expanded ? 'max-w-[32rem]' : 'max-w-[40rem]',
              !mini && 'quiet:max-w-80',
              // One position utility only: with both, Tailwind's order (not ours) decides which
              // wins. Centered in the window, as the Mushaf is (the workspace's columns sit
              // outside it).
              docked
                ? 'fixed inset-x-2 bottom-[calc(var(--tabbar-height)+var(--player-gap))] z-40 sm:inset-x-4'
                : 'relative',
            ),
      )}
    >
      {/* The reciter, faintly, at the bar's lower end (the owner's seventeenth pass): in the rail,
          in its card instead. */}
      {!edge && (!mini || expanded) && <PlayerPhoto photo={photo} />}
      {/* The bar's own row: first for the keyboard and screen readers, drawn at the bottom (in the
          rail, the rail itself). */}
      <div
        data-player-main
        className={cx(
          'relative flex shrink-0 items-center',
          edge
            ? mini
              ? 'flex-col gap-2'
              : 'flex-col gap-1.5'
            : mini
              ? 'h-15 gap-2 px-3 max-[22rem]:gap-1.5 max-[22rem]:px-2'
              : 'h-15 gap-2 ps-5 pe-2',
        )}
      >
        {mini ? (
          <MiniPlayer
            mini={mini}
            title={title}
            label={t('controls')}
            open={expanded}
            titleButton={titleButton}
            volume={volume}
            play={playButton}
            next={nextButton}
          />
        ) : (
          <>
            <button
              {...titleButton}
              type="button"
              className={
                edge
                  ? 'grid size-10 place-items-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-paper-sunken hover:text-ink aria-expanded:text-accent quiet:text-ink-faint'
                  : 'min-w-0 flex-1 rounded-control px-1 py-1 text-start'
              }
            >
              <span className="sr-only">{t('controls')}: </span>
              {/* In the rail the title and who recites stay its name, for screen readers; its icon
              shows, and they head its controls once open. */}
              <span
                className={cx(
                  'block truncate font-semibold quiet:font-normal quiet:text-ink-muted',
                  edge && 'sr-only',
                )}
              >
                {title}
              </span>
              {/* Who recites, under the Surah's name, folded or not (the owner's eleventh pass); in the
              quiet strip a size smaller. */}
              <span
                className={cx(
                  'block truncate text-sm text-ink-muted quiet:text-xs',
                  edge && 'sr-only',
                )}
              >
                {subtitle}
              </span>
              {edge && <AudioLines aria-hidden="true" strokeWidth={1.5} className={icon} />}
            </button>
            <div dir="ltr" className={cx('flex items-center', edge ? 'flex-col gap-1.5' : 'gap-1')}>
              {playButton}
            </div>
          </>
        )}
      </div>
      {more && (
        // Below 900px, folded to no height (and hidden once folded), unfolding upward over 300ms
        // (none with reduced motion); in the rail, a card beside it that fades in. Taller than
        // the screen allows, it scrolls.
        <fieldset
          ref={moreRef}
          id={moreId}
          aria-label={t('moreControls')}
          inert={!expanded}
          className={
            edge
              ? cx(
                  // The padding at its end bridges the gap to the rail, so the pointer can cross.
                  'absolute end-full top-1/2 w-[min(23rem,calc(100vw-6rem))] min-w-0 -translate-y-1/2 pe-2',
                  'motion-safe:transition-[opacity,visibility] motion-safe:duration-200 motion-safe:ease-enter',
                  expanded ? 'visible opacity-100' : 'invisible opacity-0',
                )
              : cx(
                  'grid min-w-0 motion-safe:transition-[grid-template-rows,visibility] motion-safe:duration-300 motion-safe:ease-enter',
                  expanded ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]',
                )
          }
        >
          {edge ? (
            <div className="relative isolate flex max-h-[calc(100dvh-2*var(--header-shown)-1rem)] flex-col overflow-hidden rounded-sheet border border-rule bg-paper-raised shadow-float">
              <PlayerPhoto photo={photo} />
              {/* What would play, at the top of its controls (its button is only an icon, named so
                  already). The mini-player beside them says what does. */}
              {!mini && (
                <div aria-hidden="true" className="shrink-0 border-b border-rule px-5 py-2.5">
                  <p className="truncate font-semibold">{title}</p>
                  <p className="truncate text-sm text-ink-muted">{subtitle}</p>
                </div>
              )}
              <div
                data-scroll-area
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-1 sm:px-5"
              >
                {more}
              </div>
            </div>
          ) : (
            <div className="min-h-0 overflow-hidden">
              <div
                data-scroll-area
                className="max-h-[min(70dvh,36rem)] overflow-y-auto overscroll-contain px-4 pt-4 pb-1 sm:px-5"
              >
                {more}
              </div>
            </div>
          )}
        </fieldset>
      )}
    </section>
  );
}

/**
 * The reciter's photo behind the bar's controls (the owner's seventeenth pass; most of their width
 * and stronger since the twentieth): a faint, cinematic picture in their lower end corner, fading up
 * and toward the start into the bar's own surface (globals.css, `.player-photo`), under every
 * control and word, so they keep their contrast. Not over the mini-player alone, which has the small
 * one, nor while the bar is quiet, nor where the reciter has no photo.
 */
function PlayerPhoto({ photo }: { photo: ReciterPhoto | null }) {
  if (!photo) return null;
  return (
    <div
      aria-hidden="true"
      data-player-photo
      className="player-photo"
      style={
        {
          '--photo': `url("${photo.large}")`,
          '--photo-focus': photo.focus,
        } as CSSProperties
      }
    />
  );
}
