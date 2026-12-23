'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useId, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented';
import { cx } from '@/lib/cx';
import { formatNumber } from '@/lib/format';
import { QURAN_SIZE, type QuranFont } from '@/lib/preferences';
import { westernDigits } from '@/lib/surah-search';
import { resolveTranslation, translationLanguages, translations } from '@/lib/translations';
import { usePreferences } from '@/stores/preferences';

/** The Quran text size when the reader has not chosen one (globals.css, `quran-text`). */
function defaultQuranSize(): number {
  return window.matchMedia('(width >= 56.25rem)').matches ? 30 : 26;
}

const fieldClasses =
  'h-10 pointer-coarse:h-11 rounded-control border border-rule bg-paper-raised px-3 text-ink';

/**
 * The reader's settings panel: the display mode (since the owner's sixteenth pass, when it left the
 * toolbar), translation, Quran typeface and size (saved on this device), and a jump to an Ayah. The
 * reciter is chosen in the player. Rendered only while open, in the browser.
 */
export function ReaderSettings({
  display,
  surahName,
  ayahCount,
  onGoTo,
}: {
  /** The display switch, given by the reader, which changes the mode (and keeps the place). */
  display: ReactNode;
  /** The Surah the reader is in ("Go to Ayah" moves within it), in the interface language. */
  surahName: string;
  ayahCount: number;
  onGoTo: (ayah: number) => void;
}) {
  const t = useTranslations('Reader');
  const locale = useLocale();
  const id = useId();
  const { saved, quranFont, quranSize, update } = usePreferences(
    useShallow((s) => ({
      saved: s.translation,
      quranFont: s.quranFont,
      quranSize: s.quranSize,
      update: s.update,
    })),
  );
  // The translation shown now: the saved one if still offered, else the default (null: none).
  const edition = resolveTranslation(saved);
  // A Mushaf page set to fit the screen (globals.css), on a phone or page by page: smaller than the
  // slider goes.
  const fitted =
    quranSize === null &&
    quranFont === 'madina' &&
    document.querySelector(
      window.matchMedia('(width < 37.5rem)').matches
        ? '[data-reader-view="flow"]'
        : '[data-slides]',
    ) !== null;
  const [target, setTarget] = useState('');
  const [invalid, setInvalid] = useState(false);

  const goTo = () => {
    const value = westernDigits(target).trim();
    const ayah = /^\d{1,3}$/.test(value) ? Number(value) : 0;
    if (ayah < 1 || ayah > ayahCount) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onGoTo(ayah);
  };

  return (
    // One column: the popup under the reader's notch is narrow (the owner's seventeenth pass).
    <div className="grid gap-y-5 py-4">
      <div>{display}</div>

      <div>
        <label htmlFor={`${id}-translation`} className="block text-sm font-semibold">
          {t('translationLabel')}
        </label>
        <select
          id={`${id}-translation`}
          value={edition?.id ?? ''}
          onChange={(event) => update({ translation: event.target.value || null })}
          className={cx(fieldClasses, 'mt-1 w-full px-2')}
        >
          <option value="">{t('noTranslation')}</option>
          {translationLanguages.map((language) => (
            <optgroup key={language.code} label={language.name[locale]}>
              {translations
                .filter((item) => item.language === language.code)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.translator}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>

      <SegmentedControl<QuranFont>
        legend={t('fontLegend')}
        showLegend
        fill
        name="quran-font"
        value={quranFont}
        onChange={(value) => update({ quranFont: value })}
        options={[
          { value: 'madina', label: 'DigitalKhatt Madina' },
          { value: 'scheherazade', label: 'Scheherazade New' },
          { value: 'amiri', label: 'Amiri Quran' },
        ]}
      />

      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={`${id}-size`} className="text-sm font-semibold">
            {t('sizeLabel')}
          </label>
          <output htmlFor={`${id}-size`} className="text-sm text-ink-muted">
            {quranSize === null
              ? t(fitted ? 'sizeFitted' : 'sizeDefault')
              : t('sizeValue', { size: formatNumber(quranSize, locale) })}
          </output>
        </div>
        <input
          id={`${id}-size`}
          type="range"
          min={QURAN_SIZE.min}
          max={QURAN_SIZE.max}
          step={QURAN_SIZE.step}
          value={quranSize ?? (fitted ? QURAN_SIZE.min : defaultQuranSize())}
          onChange={(event) => update({ quranSize: Number(event.target.value) })}
          className="mt-2 block w-full accent-accent pointer-coarse:mt-0 pointer-coarse:h-9"
        />
        <Button
          size="sm"
          variant="ghost"
          disabled={quranSize === null}
          onClick={() => update({ quranSize: null })}
          className="mt-1 -ms-3"
        >
          {t('sizeReset')}
        </Button>
      </div>

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          goTo();
        }}
      >
        <label htmlFor={`${id}-goto`} className="block text-sm font-semibold">
          {t('goToLabel', { surah: surahName })}
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id={`${id}-goto`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={target}
            onChange={(event) => {
              setTarget(event.target.value);
              setInvalid(false);
            }}
            aria-invalid={invalid || undefined}
            aria-describedby={`${id}-goto-hint`}
            className={cx(fieldClasses, 'w-28 aria-invalid:border-danger')}
          />
          <Button type="submit">{t('goTo')}</Button>
        </div>
        <p
          id={`${id}-goto-hint`}
          className={cx('mt-1 text-sm', invalid ? 'text-danger' : 'text-ink-muted')}
        >
          {t('goToRange', { count: formatNumber(ayahCount, locale) })}
        </p>
      </form>
    </div>
  );
}
