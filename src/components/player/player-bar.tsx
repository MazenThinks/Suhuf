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

const icon = 'size-5';
/**
 * What fades out of the quiet pill and folds to no width, so the pill narrows (still there for the
 * keyboard and screen readers: focus inside brings it all back).
 */
const fades =
  'quiet:w-0 quiet:overflow-hidden quiet:opacity-0 motion-safe:transition-opacity motion-safe:duration-300';
/** A pointer passing over the bar doesn't open it; one leaving it for a moment doesn't close it. */
const HOVER_OPEN_MS = 120;
const HOVER_CLOSE_MS = 400;

/**
 * The floating controls bar (design system §5): title, the volume (from 900px), play/pause, next
 * Surah, and a thin progress line along its lower edge. Docked below 900px, it floats as a pill
 * above the bottom edge (or the phone's section bar), centered in the window like the Mushaf, and
 * no wider than a Mushaf page. Media controls keep their left-to-right order in both languages (§8).
 *
 * Along the end edge (the owner's thirteenth pass): docked from 900px, where the reader's margins
 * have room, it floats instead as a slim rail along the window's end edge (the right one in
 * English, the left in Arabic), at mid-height, clear of the reading column: the button that opens
 * it (its icon in place of the title, which stays its name), play/pause inside a ring that shows
 * the progress, and next Surah. It expands the same way, its controls opening beside the rail, over
 * the page, with the title, who recites and the volume at their top; the rail stays where it is.
 *
 * Expanding in place (owner, 2026-12-18, in place of the full player's side panel): with `more`,
 * the bar grows upward to reveal those controls above its own row, which stays where it is, while a
 * mouse rests on it, while keyboard focus is inside it, or once the title is pressed (a tap on a
 * touch screen); pressed again, Escape or a press elsewhere folds it back. Folded, the extra
 * controls are inert and hidden, so they are neither tabbed to nor read. A native select inside
 * (the speed) keeps it open while its list is open.
 *
 * Quiet (owner, 2026-12-18): while a recitation plays, the folded bar recedes into a plain strip
 * (the progress line, the Surah in muted text with who recites it under it, a quiet pause button,
 * the pill narrowed to a capsule and without its shadow) until a pointer rests on it, a tap lands
 * on it or focus enters it (the `quiet` variant, globals.css). Its row's height never changes, and
 * it floats, so the page never moves. Faded controls stay in the accessibility tree.
 *
 * Idle (the owner's sixth pass, 2026-12-18): on a reading page before anything has played, the bar
 * is already there, quiet, so the range (RangeEditor) is one hover away; its play button plays the
 * range, and it has no next button and no progress line.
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
  progress,
  docked = false,
  canNext = true,
  quiet = false,
  idle = false,
  playLabel,
  volume,
  more,
  photo = null,
  open = false,
  onToggle,
  onNext,
  ref,
}: {
  title: string;
  /** Under the title, folded or not: who recites first (the owner's eleventh pass). */
  subtitle: string;
  playing: boolean;
  /** Loading or buffering. */
  busy?: boolean;
  /** 0 to 1 */
  progress: number;
  docked?: boolean;
  canNext?: boolean;
  /** Playing, and settled: the calm strip (above). */
  quiet?: boolean;
  /** Nothing loaded yet: play plays the range (above). */
  idle?: boolean;
  /** The play button's name, when it says what it plays. */
  playLabel?: string;
  /** The volume control, shown from 900px. */
  volume?: ReactNode;
  /** The further controls (PlayerControls), revealed when the bar expands. */
  more?: ReactNode;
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
    window.clearTimeout(timer.current);
    if (on) dismissed.current = false;
    timer.current = window.setTimeout(
      () => setHovered(on && !dismissed.current),
      on ? HOVER_OPEN_MS : HOVER_CLOSE_MS,
    );
  };
  const onFocus = (event: FocusEvent) => {
    const target = event.target as Element;
    if (target.matches('select')) setChoosing(true);
    // Keyboard focus (or a field to type in) holds it open; focus moved inside by a mouse press,
    // or by a choice made with one, leaves that to the pointer again, so it folds once the pointer
    // leaves (the owner's eleventh pass: it no longer stays open after a reciter is picked).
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
  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 1000) / 10;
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
  const nextButton = !idle && (
    <IconButton
      label={t('nextSurah')}
      onClick={onNext}
      disabled={!canNext}
      className={edge ? 'quiet:text-ink-faint' : fades}
      icon={<SkipForward aria-hidden="true" strokeWidth={1.5} className={icon} />}
    />
  );

  return (
    <section
      ref={ref}
      aria-label={t('region')}
      data-player-docked={docked ? '' : undefined}
      data-player-edge={edge ? '' : undefined}
      data-player-quiet={quiet && !expanded ? '' : undefined}
      data-player-expanded={expanded ? '' : undefined}
      onPointerEnter={(event) => hover(event, true)}
      onPointerLeave={(event) => hover(event, false)}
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
            'fixed end-3 top-1/2 z-40 -translate-y-1/2 flex-col rounded-full p-1.5'
          : cx(
              // A pill floating over the page, as wide as the reading column at most. The row
              // below is 60px tall, so a 30px radius makes it a pill folded and a rounded card
              // expanded. Quiet: a small capsule.
              'mx-auto max-w-[40rem] flex-col-reverse rounded-[1.875rem] quiet:max-w-80',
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
      {!edge && <PlayerPhoto photo={photo} />}
      {/* The bar's own row: first for the keyboard and screen readers, drawn at the bottom (in the
          rail, the rail itself). */}
      <div
        data-player-main
        className={cx(
          'relative flex shrink-0 items-center',
          edge ? 'flex-col gap-1.5' : 'h-15 gap-2 ps-5 pe-2',
        )}
      >
        {/* Along the pill's lower edge, inside its curve; expanded, the seek slider shows it. (The
            rail's is the ring around its play button.) */}
        {!edge && !idle && !expanded && (
          <div
            dir="ltr"
            aria-hidden="true"
            className="absolute inset-x-7 bottom-1 h-0.5 overflow-hidden rounded-full bg-rule quiet:bg-rule/60"
          >
            <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
          </div>
        )}
        <button
          ref={titleRef}
          type="button"
          aria-expanded={more ? expanded : undefined}
          aria-controls={more ? moreId : undefined}
          onClick={() => {
            if (!more) return;
            // Pressed while open by a press: fold. While open by hover or focus: keep it open.
            if (pinned) fold();
            else {
              dismissed.current = false;
              setPinned(true);
            }
          }}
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
            className={cx('block truncate text-sm text-ink-muted quiet:text-xs', edge && 'sr-only')}
          >
            {subtitle}
          </span>
          {edge && <AudioLines aria-hidden="true" strokeWidth={1.5} className={icon} />}
        </button>
        {!edge && volume && <div className={cx('hidden md:flex', fades)}>{volume}</div>}
        <div dir="ltr" className={cx('flex items-center', edge ? 'flex-col gap-1.5' : 'gap-1')}>
          {edge && !idle ? (
            // The progress, a ring around the play button: clockwise from the top.
            <span className="relative grid place-items-center p-1">
              {playButton}
              <svg
                aria-hidden="true"
                viewBox="0 0 48 48"
                className="pointer-events-none absolute inset-0 size-full -rotate-90"
              >
                <circle
                  cx="24"
                  cy="24"
                  r="23"
                  fill="none"
                  strokeWidth="1.5"
                  className="stroke-rule"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="23"
                  fill="none"
                  strokeWidth="1.5"
                  pathLength={100}
                  strokeDasharray={`${percent} 100`}
                  className="stroke-accent"
                />
              </svg>
            </span>
          ) : (
            playButton
          )}
          {nextButton}
        </div>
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
              {/* What plays, at the top of its controls (the rail's button names it already). */}
              <div className="flex shrink-0 items-center gap-2 border-b border-rule ps-5 pe-3 py-2.5">
                <div aria-hidden="true" className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{title}</p>
                  <p className="truncate text-sm text-ink-muted">{subtitle}</p>
                </div>
                {volume && <div className="flex shrink-0">{volume}</div>}
              </div>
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
 * The reciter's photo behind the bar (the owner's seventeenth pass; most of the bar's width and
 * stronger since the twentieth): a faint, cinematic picture in its lower end corner, fading up and toward the start into the bar's own surface (globals.css,
 * `.player-photo`), under every control and word, so they keep their contrast. Gone while the bar
 * is quiet, and where the reciter has no photo.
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
