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
      {/* On phones the modes are icons, the chosen one with its label beside it (from 376px), so
          the toolbar keeps one row; from 640px each shows its label under its icon. */}
      <div className="flex gap-1 rounded-sheet border border-rule bg-paper-sunken p-1 sm:grid sm:grid-cols-3">
        {AYAH_DISPLAY_MODES.map((mode) => {
          const Icon = modeIcons[mode];
          const chosen = value === mode;
          return (
            <label
              key={mode}
              title={t(mode)}
              className={cx(
                'flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-control px-2.5 py-1.5 text-center text-sm text-ink-muted sm:flex-col sm:gap-0.5 sm:px-1',
                chosen && 'min-w-0 flex-1',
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
              <Icon aria-hidden="true" strokeWidth={1.5} className="size-5 shrink-0" />
              <span
                className={cx(
                  'max-sm:truncate max-sm:text-xs max-[23.5rem]:sr-only',
                  !chosen && 'max-sm:sr-only',
                )}
              >
                {t(mode)}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
