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
 * How a display mode was chosen: with a pointer (a click or a tap on its label), or from the
 * keyboard (the arrow keys, Space) or assistive technology, through the radios.
 */
export type ChosenBy = 'pointer' | 'keyboard';

/**
 * Chooses the display mode: a group of three radio buttons (arrow keys move between them), each
 * with an icon and a visible label. Since the owner's sixteenth pass it lives in the reading
 * settings, not on the toolbar: there it fills the panel's width, its legend shown. `onChange`
 * says how the mode was chosen, so a click can close the settings while the arrow keys, moving
 * from mode to mode, leave them open.
 */
export function AyahDisplaySwitch({
  value,
  onChange,
  name = 'ayah-display',
  showLegend = false,
}: {
  value: AyahDisplayMode;
  onChange: (mode: AyahDisplayMode, by: ChosenBy) => void;
  name?: string;
  /** The legend as a small label above the switch, as the settings' other controls have. */
  showLegend?: boolean;
}) {
  const t = useTranslations('Quran.display');
  return (
    <fieldset className="min-w-0">
      <legend className={showLegend ? 'mb-1 text-sm font-semibold' : 'sr-only'}>
        {t('legend')}
      </legend>
      {/* Three equal parts across the panel: the icon over its label on phones, beside it from
          640px. A label may wrap rather than be cut. */}
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-sheet border border-rule bg-paper-sunken p-1">
        {AYAH_DISPLAY_MODES.map((mode) => {
          const Icon = modeIcons[mode];
          return (
            // A mode picked with a pointer is chosen by its label, without the radio: a radio
            // focused inside the sticky toolbar would scroll the page to the toolbar's unstuck place
            // (Chrome), losing the reader's place just as the new mode looks for it; and the arrow
            // keys then belong to the page (One Ayah's stepping, else scrolling), not the radios.
            // The mode already shown is picked again too, so the settings close as for another.
            // From the keyboard or assistive technology (a click with no pointer, detail 0), the
            // radio answers as usual, and focus stays where the reader put it.
            // biome-ignore lint/a11y/useKeyWithClickEvents: the radio inside answers the keyboard; this handles a pointer only.
            <label
              key={mode}
              onClick={(event) => {
                // The radio itself (hidden, reached only by a script) answers by its change.
                if (event.detail === 0 || event.target instanceof HTMLInputElement) return;
                event.preventDefault();
                onChange(mode, 'pointer');
              }}
              className={cx(
                'relative flex min-h-10 cursor-pointer flex-col items-center justify-center gap-1 rounded-control px-1.5 py-1.5 text-center text-xs text-ink-muted sm:flex-row sm:gap-2 sm:text-sm',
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
                onChange={() => onChange(mode, 'keyboard')}
                className="sr-only"
              />
              <Icon aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0 sm:size-4" />
              <span>{t(mode)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
