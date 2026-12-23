'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { AyahSwap } from '@/components/quran/ayah-swap';
import { AyahText } from '@/components/quran/ayah-text';
import { useMushafLines } from '@/components/quran/use-mushaf-lines';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { ayahCountOf } from '@/lib/divisions';
import { formatNumber, mushafNumber, surahName } from '@/lib/format';
import type { HighlightColor } from '@/lib/library/model';
import { wordGroups } from '@/lib/line-breaks';
import { ayahId, bismillahId, type MushafPage, type MushafSegment, pageId } from '@/lib/mushaf';
import { surahs } from '@/lib/surah-list';
import {
  type AyahAction,
  AyahActions,
  AyahBlock,
  type AyahTranslation,
  BismillahHeading,
  Marked,
  MarkedLabel,
} from './ayah-block';

/** The Ayah being recited: its Surah, and the Ayah (0: the Bismillah heading). */
export type ReaderCurrent = { surah: number; ayah: number } | null;

/** What the reader offers on the Ayahs of the pages it shows. */
export type AyahHandlers = {
  /** Actions on a Surah's Ayahs; pass only actions that work. Without it, none are shown. */
  actionsFor?: (surah: number) => AyahAction[];
  /** What the actions do. Without it they are shown but inert (the design review page). */
  onAction?: (action: AyahAction, surah: number, ayah: number, button: HTMLElement) => void;
  /** The colour an Ayah is highlighted in, if it is. */
  markOf?: (surah: number, ayah: number) => HighlightColor | undefined;
  /** Whether an Ayah is saved in My Library (its bookmark button shows pressed). */
  bookmarked?: (surah: number, ayah: number) => boolean;
  /** An Ayah's translation, when the reader shows one. */
  translationOf?: (surah: number, ayah: number) => AyahTranslation | undefined;
  /** Where a Surah begins: its title (the reader's, with Listen); nothing for the design page. */
  surahHead?: (surah: number) => ReactNode;
  /** Above a Surah's Ayahs on a page: a note such as the translation not loading. */
  segmentNote?: (surah: number, page?: number) => ReactNode;
};

/** End-of-Ayah sign with the number in Eastern Arabic digits, as in a Mushaf. */
export const ayahEnd = (number: number) => `۝${mushafNumber(number)}`;

const numbers = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Where a Mushaf page begins (spec §4.2): its number as a heading, so screen readers can move page
 * by page, and its Juz' and Hizb. "lines": centered between two hairlines; "flow": a quiet line
 * over a page of the Mushaf flow.
 */
function PageHead({ page, variant }: { page: MushafPage; variant: 'lines' | 'flow' }) {
  const t = useTranslations('Quran.page');
  const locale = useLocale() as Locale;
  const divisions = t('divisions', {
    juz: formatNumber(page.juz, locale),
    hizb: formatNumber(page.hizb, locale),
  });
  const title = t('title', { number: formatNumber(page.page, locale) });
  if (variant === 'lines') {
    return (
      <div className="px-4 pt-8 pb-2 text-center">
        <h2 className="flex items-center gap-3 text-sm font-semibold before:h-px before:flex-1 before:bg-rule after:h-px after:flex-1 after:bg-rule">
          {title}
        </h2>
        <p className="mt-0.5 text-xs text-ink-muted">{divisions}</p>
      </div>
    );
  }
  // A quiet line over the page: its number at the start, its Juz' and Hizb at the end, left out of
  // text selected across pages. On a phone,
  // where the controls step aside for it, the Surah it begins in too, as a printed page's own line.
  const meta = surahs[(page.segments[0]?.surah ?? 0) - 1];
  return (
    <div className="flex select-none flex-wrap items-baseline justify-between gap-x-3 px-4 pb-2 text-xs text-ink-muted max-sm:px-2.5 max-sm:pb-0.5 max-sm:leading-5">
      {meta && <p className="truncate sm:hidden">{surahName(meta, locale)}</p>}
      <h2 className="font-semibold">{title}</h2>
      <p>{divisions}</p>
    </div>
  );
}

/**
 * One page of the Mushaf in the per-line or the flow mode. Every page is headed with its number; a
 * Surah that begins on it gets its title (from the reader) and its Bismillah heading, split from
 * that Surah's own Ayah 1. Pass `page: null` for text outside the Mushaf's pages (the design review).
 *
 * Text is rendered exactly as given: pass pages from lib/quran.ts unchanged.
 */
export function MushafPageView({
  page,
  segments = page?.segments ?? [],
  mode,
  current,
  handlers = {},
}: {
  page: MushafPage | null;
  segments?: readonly MushafSegment[];
  mode: 'lines' | 'flow';
  current: ReaderCurrent;
  handlers?: AyahHandlers;
}) {
  const isCurrent = (surah: number, ayah: number) =>
    current?.surah === surah && current.ayah === ayah;
  const title = (segment: MushafSegment) =>
    segment.from === 1 && handlers.surahHead?.(segment.surah);
  const bismillah = (segment: MushafSegment) =>
    segment.from === 1 &&
    segment.bismillah && (
      <BismillahHeading
        id={bismillahId(segment.surah)}
        text={segment.bismillah}
        current={isCurrent(segment.surah, 0)}
        band={mode === 'flow' ? 'inline' : 'block'}
      />
    );
  const head = (segment: MushafSegment) => (
    <>
      {title(segment)}
      {bismillah(segment)}
    </>
  );

  if (mode === 'lines') {
    return (
      <div
        id={page ? pageId(page.page) : undefined}
        className="scroll-mt-40"
        data-page={page?.page}
      >
        {page && <PageHead page={page} variant="lines" />}
        {segments.map((segment) => {
          const actions = handlers.actionsFor?.(segment.surah);
          return (
            <Fragment key={segment.surah}>
              {head(segment)}
              {handlers.segmentNote?.(segment.surah, page?.page)}
              {/* ayah-list: a short hairline between Ayahs (globals.css). */}
              <ol start={segment.from} className="ayah-list">
                {numbers(segment.from, segment.to).map((number) => (
                  <AyahBlock
                    key={number}
                    id={ayahId(segment.surah, number)}
                    number={number}
                    text={segment.ayahs[number - segment.from] ?? ''}
                    translation={handlers.translationOf?.(segment.surah, number)}
                    current={isCurrent(segment.surah, number)}
                    mark={handlers.markOf?.(segment.surah, number)}
                    saved={handlers.bookmarked?.(segment.surah, number)}
                    actions={
                      actions && (
                        <AyahActions
                          actions={actions}
                          onAction={
                            handlers.onAction &&
                            ((action, button) =>
                              handlers.onAction?.(action, segment.surah, number, button))
                          }
                          bookmarked={handlers.bookmarked?.(segment.surah, number)}
                          marked={handlers.markOf?.(segment.surah, number) !== undefined}
                        />
                      )
                    }
                  />
                ))}
              </ol>
            </Fragment>
          );
        })}
      </div>
    );
  }

  const opening = page !== null && page.page <= 2;
  const text = segments.map((segment) =>
    opening ? (
      // Pages 1 and 2: the title above, the Bismillah and the Ayahs in the medallion.
      <Fragment key={segment.surah}>
        {title(segment)}
        <OpeningMedallion>
          {bismillah(segment)}
          <FlowText segment={segment} current={current} handlers={handlers} centred />
        </OpeningMedallion>
      </Fragment>
    ) : (
      <Fragment key={segment.surah}>
        {head(segment)}
        <FlowText segment={segment} current={current} handlers={handlers} centred={false} />
      </Fragment>
    ),
  );
  return (
    <div
      id={page ? pageId(page.page) : undefined}
      data-page={page?.page}
      // In the two-page spread, the side the page stands on in a printed Mushaf (globals.css).
      data-side={page ? (page.page % 2 === 1 ? 'right' : 'left') : undefined}
      className={cx('scroll-mt-40', page && 'mushaf-page py-6')}
    >
      {page && <PageHead page={page} variant="flow" />}
      {page ? <PageFrame opening={opening}>{text}</PageFrame> : text}
    </div>
  );
}

/** Where the opening frame's corners and side finials stand (globals.css draws them). */
const OPENING_ART = ['tl', 'tr', 'bl', 'br', 'top', 'bottom', 'left', 'right'] as const;

/**
 * A page's frame in Mushaf flow (the owner's fifteenth pass; design system §5): a quiet double gilt
 * hairline around the page's text, drawn by the stylesheet, nothing behind the text. The page's
 * number stays above it; the text keeps its measure.
 *
 * The two opening pages, Al-Fatiha and the beginning of Al-Baqara, have a frame of their own (the
 * owner's fourteenth pass): a quiet homage to the printed Mushaf's illuminated opening, in the
 * theme's gilt (a double rule with a band between, arabesque corners, finials at the middle of each
 * side, a closing flourish). Decoration only: hidden from screen readers.
 */
function PageFrame({ opening, children }: { opening: boolean; children: ReactNode }) {
  return (
    <div className={cx('page-frame', opening && 'opening-frame')}>
      {opening && (
        <span aria-hidden="true" className="opening-frame-art">
          {OPENING_ART.map((at) => (
            <span key={at} data-at={at} />
          ))}
        </span>
      )}
      {children}
    </div>
  );
}

/**
 * Pages 1 and 2: the Bismillah and the Ayahs inside a medallion, as the printed Mushaf sets its two
 * opening pages, their lines shaped to a circle (the owner's fifteenth pass). The stylesheet draws
 * the circle around the text, not behind it, and only where the printed lines are shown (the same
 * room, in the Mushaf's own face): where the text reflows, the circle would cut through it, so
 * there is none. The text is laid out as without it.
 */
function OpeningMedallion({ children }: { children: ReactNode }) {
  return (
    <div className="opening-medallion">
      <div className="opening-medallion-disc">{children}</div>
    </div>
  );
}

/**
 * The flow mode's text: the Ayahs one after another, as in a Mushaf. The Ayah being recited gets
 * the same soft band, drawn behind its words only (it can span lines). The band is a background
 * and a shadow, neither of which takes space, so no word moves when it changes. Arabic only:
 * translations are read in the other two modes.
 *
 * Printed lines (the owner's twelfth pass): each line of the printed Madinah Mushaf begins after a
 * <br data-l> (segment.breaks, from content/mushaf-lines.json). They are inert until the text has
 * room for a printed line in the Mushaf's own face (globals.css, "Mushaf flow's printed lines");
 * on narrower screens and in the other faces the text reflows, and the breaks stay hidden. A line
 * may begin with an Ayah's end-of-Ayah sign: the no-break space that otherwise keeps the sign on
 * its word's line is then a span of its own (data-nb), dropped from a printed line's end.
 *
 * Layering: each line of the band (the face's glyph box plus a 0.12em shadow: 2.28em in Scheherazade
 * New, 2.69em in Amiri Quran) is taller than the 2.2 line height, so it reaches into the lines
 * around it. Painted in the normal order, it would cover kasras, tails, tall marks and the bottom of
 * the Ayah-end sign there, including the Ayah's own earlier line. So the paragraph is isolated, the
 * current Ayah sits below the rest of the text (z-index -1), and its own words sit in an inner
 * positioned span, painted after every line of its band. Nothing here changes layout. Spans in this
 * mode are not interactive; if they become so, hit-testing must be rechecked, since a negative
 * z-index puts the current Ayah under the paragraph's own box. A highlighted Ayah (data-mark; the
 * owner's twenty-first pass) is painted the same way, and a press on it opens its menu (AyahMenu).
 */
function FlowText({
  segment,
  current,
  handlers,
  centred,
}: {
  segment: MushafSegment;
  current: ReaderCurrent;
  handlers: AyahHandlers;
  /** Pages 1 and 2, whose short lines the Mushaf centres as they are. */
  centred: boolean;
}) {
  const t = useTranslations('Quran');
  const locale = useLocale();
  const ref = useRef<HTMLParagraphElement>(null);
  // Each line set from the right and filled toward the left as a Mushaf's are: lengthened letters
  // first, a little added to the gaps after (lib/mushaf-lines; the owner's eleventh and twelfth
  // passes), never the browser's justification, which only opens the gaps between words.
  useMushafLines(ref, segment);
  const breaks = new Map<number, number[]>();
  for (const [ayah, word] of segment.breaks ?? []) {
    breaks.set(ayah, [...(breaks.get(ayah) ?? []), word]);
  }
  return (
    // The printed lines' measure is set in the Quran text's size (globals.css).
    <div className="mushaf-measure">
      <p
        ref={ref}
        lang="ar"
        dir="rtl"
        data-lines={segment.breaks ? '' : undefined}
        data-surah-end={segment.to === ayahCountOf(segment.surah) ? '' : undefined}
        data-centred={centred ? '' : undefined}
        className="mushaf-lines quran-text isolate px-4 py-2"
      >
        {numbers(segment.from, segment.to).map((number) => {
          const isCurrent = current?.surah === segment.surah && current.ayah === number;
          const mark = handlers.markOf?.(segment.surah, number);
          const saved = handlers.bookmarked?.(segment.surah, number);
          const text = segment.ayahs[number - segment.from] ?? '';
          const starts = breaks.get(number) ?? [];
          const signStarts = starts.length > 0 && starts.includes(wordGroups(text).length);
          return (
            <Fragment key={number}>
              {starts.includes(0) && <br data-l="" />}
              <span
                id={ayahId(segment.surah, number)}
                aria-current={isCurrent ? 'true' : undefined}
                data-band="inline"
                data-mark={mark}
                data-saved={saved || undefined}
                className="scroll-mt-40 scroll-mb-24"
              >
                <span>
                  <span lang={locale} className="sr-only">
                    {t(saved ? 'ayahSaved' : 'ayahNumber', { number })}{' '}
                  </span>
                  {mark && <MarkedLabel color={mark} />}
                  <AyahText text={text} words breaks={starts} />
                  {signStarts ? (
                    <>
                      <span data-nb="">{'\u00a0'}</span>
                      <br data-l="" />
                    </>
                  ) : (
                    '\u00a0'
                  )}
                  <span
                    data-w=""
                    aria-hidden="true"
                    className={cx(
                      'ayah-end whitespace-nowrap transition-colors duration-200',
                      isCurrent && 'text-accent',
                    )}
                  >
                    {ayahEnd(number)}
                  </span>
                </span>
              </span>{' '}
            </Fragment>
          );
        })}
      </p>
    </div>
  );
}

/** The smallest `--focus-fit` tried: below it the sizes' floors (20px, 14px) hold anyway. */
const FIT_FLOOR = 0.4;

/**
 * Marks which ends of One Ayah's area have more text beyond them (`data-more-above`,
 * `data-more-below`), where the area fades out instead of showing a scrollbar (globals.css).
 */
function edges(area: HTMLElement) {
  const above = area.scrollTop > 1;
  const below = area.scrollTop + area.clientHeight < area.scrollHeight - 1;
  area.toggleAttribute('data-more-above', above);
  area.toggleAttribute('data-more-below', below);
}

/**
 * Mode 3: one Ayah at a time, larger, in the middle of the reading area (between the toolbar and
 * the player) with nothing around it: no band, since it is the only Ayah on screen. Its place
 * above, its translation under it, its actions and the buttons to step through the Mushaf below.
 * While a recitation plays it shows the Ayah being recited; when nothing plays, the reader's place.
 *
 * Locked to the reading area's height (the owner's thirteenth pass): the view reaches from where it
 * begins (under the reader's toolbar) to the window's bottom (above the player or the phone's
 * section bar where they dock there), whatever the Ayah. Its place, its actions, the step buttons
 * and the note under them keep their places; only the Ayah between them changes, centred in its
 * area, and an Ayah too long for it scrolls there, from its beginning, each time.
 */
export function AyahFocus({
  surah,
  ayah,
  surahName,
  ayahCount,
  page,
  text,
  bismillah,
  translation,
  translationNote,
  reciting,
  current = null,
  canStep,
  onStep,
  actions,
  onAction,
  bookmarked,
  mark,
}: {
  surah: number;
  ayah: number;
  /** The Surah's name in the interface language (none in the design review). */
  surahName?: string;
  ayahCount: number;
  /** The page the Ayah is on (null outside the Mushaf's pages: the design review). */
  page: number | null;
  /** The Ayah's text, or null while its page loads. */
  text: string | null;
  /** The Surah's Bismillah heading, shown above its Ayah 1. */
  bismillah: string | null;
  translation?: AyahTranslation;
  /** In place of the translation: that it is loading, or could not be loaded. */
  translationNote?: ReactNode;
  /** A recitation is under way (this view follows it). */
  reciting: boolean;
  /**
   * What on screen is being recited, for `aria-current` (no band: the Ayah is alone on screen):
   * the Ayah, its Bismillah heading, or neither (stepped away by hand, or nothing playing).
   */
  current?: 'ayah' | 'bismillah' | null;
  canStep: { previous: boolean; next: boolean };
  onStep: (step: -1 | 1) => void;
  actions?: AyahAction[];
  onAction?: (action: AyahAction, button: HTMLElement) => void;
  bookmarked?: boolean;
  /** The colour the reader highlighted the Ayah in. */
  mark?: HighlightColor;
}) {
  const t = useTranslations('Quran');
  const tStates = useTranslations('States');
  const locale = useLocale();
  // The Ayah fits its area whole (the owner's sixteenth pass): it has the wider room of
  // `.focus-area` (globals.css), and an Ayah still too long for it is set smaller, just enough
  // (`--focus-fit`, the largest scale at which it fits, found by halving; the Quran text no
  // smaller than 20px, the translation than 14px). Only one that doesn't fit even then (the
  // longest Ayahs on a phone) scrolls in its area, which then takes focus from the keyboard, so
  // the up and down arrows and the Page keys scroll it. Fitted again when the area or the Ayah
  // changes size (the window, a note above or below it) and when a font arrives.
  const area = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const translated = translation?.text;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new Ayah or its translation (its area is new) is fitted again.
  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    const fits = () => element.scrollHeight <= element.clientHeight + 1;
    const scale = (value: number) => element.style.setProperty('--focus-fit', String(value));
    const settle = () => {
      scale(1);
      if (!fits()) {
        let low = FIT_FLOOR;
        let high = 1;
        for (let step = 0; step < 7; step++) {
          const middle = (low + high) / 2;
          scale(middle);
          if (fits()) low = middle;
          else high = middle;
        }
        scale(low);
      }
      setOverflowing(!fits());
      edges(element);
    };
    // The area's size, and the Ayah's own (a note under it, a translation arriving); a change the
    // fitting itself makes is reported once more, and fitting again gives the same size.
    const observer = new ResizeObserver(settle);
    observer.observe(element);
    const block = element.querySelector(`#${ayahId(surah, ayah)}`);
    if (block) observer.observe(block);
    settle();
    document.fonts?.addEventListener('loadingdone', settle);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', settle);
    };
  }, [surah, ayah, text, translated]);
  return (
    <div
      data-focus-view
      className={cx(
        'flex flex-col px-4 pt-3 pb-3 text-center',
        // From where it begins on the page (--focus-top, measured by the reader) to the window's
        // bottom, above the player or the phone's section bar where they dock there; at least
        // enough for the Ayah's place, a line or two of it and the buttons on a short window
        // (--focus-least, globals.css).
        'h-[max(var(--focus-least),calc(100dvh-var(--focus-top,8.5rem)-var(--player-height,0px)-var(--tabbar-height,0px)))]',
      )}
    >
      {/* Announced when stepping by hand; silent while a recitation plays, so it never talks over it.
          One line always: on a narrow screen its end is cut short rather than wrapped. */}
      <p
        aria-live={reciting ? 'off' : 'polite'}
        className="shrink-0 truncate text-sm text-ink-muted"
      >
        {surahName && `${surahName} · `}
        {t('focus.position', {
          number: formatNumber(ayah, locale),
          total: formatNumber(ayahCount, locale),
        })}
        {page !== null && ` · ${t('page.title', { number: formatNumber(page, locale) })}`}
      </p>
      {/* The turn to another Ayah (the owner's seventeenth pass): a crossfade in this area alone. */}
      <AyahSwap at={surah * 1000 + ayah} className="relative mt-2 flex min-h-0 flex-1 flex-col">
        {/* biome-ignore lint/a11y/useSemanticElements: the Ayah's text, not form fields; a fieldset would need a legend and form styling */}
        <div
          key={`${surah}:${ayah}`}
          ref={area}
          role="group"
          aria-label={t('focus.textRegion')}
          tabIndex={overflowing ? 0 : undefined}
          data-overflowing={overflowing ? '' : undefined}
          data-swap-area
          onScroll={(event) => edges(event.currentTarget)}
          className="focus-area min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-control"
        >
          {/* Centred while it fits; from its beginning, scrolling, once it doesn't. */}
          <div className="flex min-h-full flex-col justify-center py-4">
            {ayah === 1 && bismillah && (
              <BismillahHeading
                id={bismillahId(surah)}
                text={bismillah}
                current={current === 'bismillah'}
                band={false}
              />
            )}
            <div
              id={ayahId(surah, ayah)}
              aria-current={current === 'ayah' ? 'true' : undefined}
              data-saved={bookmarked || undefined}
              className="px-2 py-2"
            >
              {text === null ? (
                <p className="text-ink-muted">{tStates('loading')}</p>
              ) : (
                <p
                  lang="ar"
                  dir="rtl"
                  className="quran-text isolate [--quran-size:max(1.25rem,var(--quran-user-size,1.6rem)*1.25*var(--focus-fit,1))] md:[--quran-size:max(1.25rem,var(--quran-user-size,2rem)*1.25*var(--focus-fit,1))]"
                >
                  <Marked color={mark}>
                    <AyahText text={text} />{' '}
                    <span aria-hidden="true" className="ayah-end whitespace-nowrap">
                      {ayahEnd(ayah)}
                    </span>
                  </Marked>
                </p>
              )}
              {translation ? (
                <p
                  lang={translation.lang}
                  dir={translation.dir}
                  className="focus-translation mx-auto mt-4 max-w-[40rem] text-translation text-ink-muted"
                >
                  {translation.text}
                </p>
              ) : (
                translationNote && <div className="mx-auto mt-4 max-w-prose">{translationNote}</div>
              )}
            </div>
          </div>
        </div>
      </AyahSwap>
      {actions && (
        <div className="mt-2 flex shrink-0 justify-center gap-1">
          <AyahActions
            actions={actions}
            onAction={onAction}
            bookmarked={bookmarked}
            marked={mark !== undefined}
          />
        </div>
      )}
      <div className="mt-3 flex w-full shrink-0 items-center justify-between gap-3">
        {/* The arrow keys do the same (MushafReader), each pointing the way its button does. */}
        <Button
          onClick={() => onStep(-1)}
          disabled={!canStep.previous}
          aria-keyshortcuts={locale === 'ar' ? 'ArrowRight' : 'ArrowLeft'}
        >
          <ChevronLeft aria-hidden="true" strokeWidth={1.5} className="size-5 rtl:rotate-180" />
          {t('focus.previous')}
        </Button>
        <Button
          onClick={() => onStep(1)}
          disabled={!canStep.next}
          aria-keyshortcuts={locale === 'ar' ? 'ArrowLeft' : 'ArrowRight'}
        >
          {t('focus.next')}
          <ChevronRight aria-hidden="true" strokeWidth={1.5} className="size-5 rtl:rotate-180" />
        </Button>
      </div>
      {/* Its room is kept while a recitation plays (and the note is hidden), so the buttons above
          stay where they are when playing starts or stops. In a short window (most phones) the
          Ayah has that room instead. */}
      <p
        className={cx(
          'mx-auto mt-3 max-w-md shrink-0 text-sm text-ink-muted [@media(height<44rem)]:hidden',
          reciting && 'invisible',
        )}
      >
        {t('focus.idle')}
      </p>
    </div>
  );
}
