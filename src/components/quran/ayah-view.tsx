'use client';

import { Focus, Rows3, TextAlignJustify } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { cx } from '@/lib/cx';
import { ayahCountOf } from '@/lib/divisions';
import { ayahId, bismillahId } from '@/lib/mushaf';
import { AYAH_DISPLAY_MODES, type AyahDisplayMode } from '@/lib/preferences';
import type { SurahText } from '@/lib/quran';
import type { AyahAction } from './ayah-block';
import { AyahFocus, MushafPageView } from './mushaf-view';

export { AYAH_DISPLAY_MODES, type AyahDisplayMode };

/** A translation of a whole Surah, index 0 = Ayah 1. */
export type SurahTranslation = { texts: readonly string[]; lang: string; dir: 'ltr' | 'rtl' };

/**
 * One Surah in the three display modes, outside the Mushaf's pages: the design review page's
 * preview. The reader shows the Mushaf page by page (mushaf-reader.tsx) with the same pieces.
 * Text is rendered exactly as given: pass `getSurahText()` unchanged.
 */
export function AyahView({
  mode,
  surah,
  translation,
  current,
  position,
  onNavigate,
  actions,
}: {
  mode: AyahDisplayMode;
  surah: SurahText;
  translation?: SurahTranslation;
  /** The Ayah being recited (0: the Bismillah heading), or null when none is. */
  current: number | null;
  /** Where the reader is when nothing plays. */
  position: number;
  /** Called by the one-Ayah mode's previous and next buttons. */
  onNavigate: (ayah: number) => void;
  /** Actions shown on each Ayah, inert here. */
  actions?: AyahAction[];
}) {
  const total = surah.ayahs.length;
  const shown = Math.min(total, Math.max(1, current ?? position));
  const translationOf = (_: number, ayah: number) => {
    const text = translation?.texts[ayah - 1];
    return translation && text !== undefined
      ? { text, lang: translation.lang, dir: translation.dir }
      : undefined;
  };

  // The page follows the Ayah being recited, as the reader does (spec §4.5).
  const followed = current === null ? null : mode === 'focus' ? shown : current;
  const last = useRef(followed);
  useEffect(() => {
    if (last.current === followed) return;
    last.current = followed;
    if (followed === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document
      .getElementById(followed === 0 ? bismillahId(surah.number) : ayahId(surah.number, followed))
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [followed, surah.number]);
  // Back from One Ayah with nothing playing, the list opens at the Ayah stepped to (the reader
  // keeps its place across modes the same way).
  const lastMode = useRef(mode);
  useEffect(() => {
    if (lastMode.current === mode) return;
    lastMode.current = mode;
    if (current !== null || mode === 'focus') return;
    document.getElementById(ayahId(surah.number, shown))?.scrollIntoView({ block: 'nearest' });
  }, [mode, current, shown, surah.number]);

  if (mode === 'focus') {
    return (
      <AyahFocus
        surah={surah.number}
        ayah={shown}
        ayahCount={ayahCountOf(surah.number) || total}
        page={null}
        text={surah.ayahs[shown - 1] ?? ''}
        bismillah={surah.bismillah}
        translation={translationOf(surah.number, shown)}
        reciting={current !== null}
        current={current === null ? null : current === 0 ? 'bismillah' : 'ayah'}
        canStep={{ previous: shown > 1, next: shown < total }}
        onStep={(step) => onNavigate(shown + step)}
        actions={actions}
      />
    );
  }
  return (
    <MushafPageView
      page={null}
      segments={[
        { surah: surah.number, from: 1, to: total, bismillah: surah.bismillah, ayahs: surah.ayahs },
      ]}
      mode={mode}
      current={current === null ? null : { surah: surah.number, ayah: current }}
      handlers={{ actionsFor: actions && (() => actions), translationOf }}
    />
  );
}

const modeIcons = { lines: Rows3, flow: TextAlignJustify, focus: Focus };

/**
 * Chooses the display mode: a group of three radio buttons (arrow keys move between them),
 * each with an icon and a visible label.
 */
export function AyahDisplaySwitch({
  value,
  onChange,
  name = 'ayah-display',
}: {
  value: AyahDisplayMode;
  onChange: (mode: AyahDisplayMode) => void;
  name?: string;
}) {
  const t = useTranslations('Quran.display');
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{t('legend')}</legend>
      {/* The switch keeps its own width in every mode, so nothing beside it moves when the mode
          changes, and a label never wraps. In a narrow toolbar the modes are icons only (labels
          kept for screen readers and as tooltips), 36px each, 32px in a toolbar under 19.5rem;
          in a toolbar 39rem wide or more (the nearest @container) each label sits under its
          icon. */}
      <div className="flex gap-0.5 rounded-sheet border border-rule bg-paper-sunken p-0.5">
        {AYAH_DISPLAY_MODES.map((mode) => {
          const Icon = modeIcons[mode];
          return (
            // A mode picked with a pointer lets go of its radio once the label has focused it: the
            // radios own the arrow keys, and a reader who clicked "One Ayah" expects the arrows
            // to step Ayahs (in the other modes, to scroll). Chosen from the keyboard (a click
            // without a pointer, detail 0), focus stays where the reader put it.
            // biome-ignore lint/a11y/useKeyWithClickEvents: the radio inside answers the keyboard; this only undoes a pointer's focus.
            <label
              key={mode}
              title={t(mode)}
              onClick={(event) => {
                if (event.detail === 0) return;
                const input = event.currentTarget.querySelector('input');
                window.setTimeout(() => {
                  if (input && document.activeElement === input) input.blur();
                });
              }}
              className={cx(
                'flex min-h-9 min-w-9 cursor-pointer flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-control px-1.5 py-1 text-center text-xs text-ink-muted @max-[19.5rem]:min-w-8 @min-[39rem]:min-w-19 @min-[39rem]:px-2',
                'transition-colors duration-150 hover:text-ink',
                'has-checked:bg-paper-raised has-checked:text-accent',
                'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
              )}
            >
              <input
                type="radio"
                name={name}
                value={mode}
                checked={value === mode}
                onChange={() => onChange(mode)}
                className="sr-only"
              />
              <Icon
                aria-hidden="true"
                strokeWidth={1.5}
                className="size-5 shrink-0 @min-[39rem]:size-4"
              />
              <span className="sr-only @min-[39rem]:not-sr-only">{t(mode)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
