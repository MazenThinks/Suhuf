'use client';

import surahFile from '@content/surahs.json';
import { ListPlus, Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented';
import type { WhenEnded } from '@/lib/audio/engine';
import {
  type Selection,
  selectionItems,
  selectionSegments,
  unplayableSegments,
} from '@/lib/audio/scope';
import { cx } from '@/lib/cx';
import { ayahCountOf, UNITS, type Unit, unitCount, unitOf } from '@/lib/divisions';
import { formatNumber, surahName } from '@/lib/format';
import { coversSurah, type Recitation } from '@/lib/reciters';
import { westernDigits } from '@/lib/surah-search';
import type { QueueItem } from '@/stores/player';

type SurahMeta = { name: string; transliteration: string };
const surahs = (surahFile as { surahs: SurahMeta[] }).surahs;

type Kind = 'surah' | 'ayahs' | Unit;
const KINDS: readonly Kind[] = ['surah', 'ayahs', ...UNITS];

type Catalog = typeof import('@/lib/reciters-catalog');

const fieldClasses =
  'h-10 rounded-control border border-rule bg-paper-raised px-3 text-ink aria-invalid:border-danger';

/** A whole number typed in either set of digits, or NaN. */
function parseNumber(value: string): number {
  const text = westernDigits(value).trim();
  return /^\d{1,4}$/.test(text) ? Number(text) : Number.NaN;
}

/**
 * Choosing what to play (spec §4.4): this Surah, some of its Ayahs, or a division of the Quran (a
 * page, a Juz', a Hizb, half or quarter of a Hizb) from Tanzil's metadata, which may span Surahs.
 * It says which recording will recite it: the listener's, unless that one can't play every part
 * exactly (lib/audio/scope.ts), and never offers what nothing here can play.
 */
export function PlayChooser({
  surah,
  ayah,
  recitation,
  onPlay,
  onQueue,
}: {
  /** The Surah the listener is in (the reader's, or the one playing). */
  surah: number;
  /** Where they are in it: the defaults start here. */
  ayah: number;
  /** The listener's recording (null while the catalog loads). */
  recitation: Recitation | null;
  onPlay: (items: QueueItem[], then: WhenEnded) => void;
  onQueue: (items: QueueItem[]) => void;
}) {
  const t = useTranslations('PlayChooser');
  const tReader = useTranslations('Reader');
  const locale = useLocale();
  const id = useId();
  const count = ayahCountOf(surah);
  const [kind, setKind] = useState<Kind>('ayahs');
  const [from, setFrom] = useState(() => formatNumber(Math.min(Math.max(ayah, 1), count), locale));
  const [to, setTo] = useState(() => formatNumber(count, locale));
  const [numbers, setNumbers] = useState<Record<Unit, string>>(
    () =>
      Object.fromEntries(
        UNITS.map((unit) => [unit, formatNumber(unitOf(unit, surah, Math.max(ayah, 1)), locale)]),
      ) as Record<Unit, string>,
  );
  const [then, setThen] = useState<WhenEnded>('stop');

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  useEffect(() => {
    let live = true;
    void import('@/lib/reciters-catalog').then((loaded) => {
      if (live) setCatalog(loaded);
    });
    return () => {
      live = false;
    };
  }, []);

  let selection: Selection | null = null;
  let problem: string | null = null;
  if (kind === 'surah') selection = { kind: 'surah', surah };
  else if (kind === 'ayahs') {
    const first = parseNumber(from);
    const last = parseNumber(to);
    if (first >= 1 && last >= first && last <= count)
      selection = { kind: 'ayahs', surah, from: first, to: last };
    else problem = t('ayahsInvalid', { count: formatNumber(count, locale) });
  } else {
    const n = parseNumber(numbers[kind]);
    if (n >= 1 && n <= unitCount(kind)) selection = { kind: 'unit', unit: kind, n };
    else problem = t('unitInvalid', { count: formatNumber(unitCount(kind), locale) });
  }

  const segments = selection ? selectionSegments(selection) : [];
  const first = segments[0];
  const last = segments.at(-1);
  const blocked = recitation ? unplayableSegments(recitation, segments)[0] : undefined;
  const using =
    !recitation || !selection
      ? null
      : !blocked
        ? recitation
        : catalog
          ? catalog.recitationForSelection(recitation, segments)
          : null;
  const items = using && selection ? () => selectionItems(using, selection) : null;
  const name = (n: number) => {
    const meta = surahs[n - 1];
    return meta ? surahName(meta, locale) : String(n);
  };

  // A recording is named by its Sheikh; the style is added only to tell apart two recordings of
  // the same Sheikh ("{Sheikh} (Murattal)" … "{Sheikh} (Mujawwad)").
  const sameSheikh = Boolean(
    using && recitation && using !== recitation && using.reciter.code === recitation.reciter.code,
  );
  const label = (r: Recitation) =>
    sameSheikh
      ? tReader('recitationOption', {
          reciter: r.reciter[locale],
          style: tReader(`styles.${r.style}`),
        })
      : r.reciter[locale];
  let recording: string;
  if (!recitation || (blocked && !catalog)) recording = t('loading');
  else if (!using) recording = t('noRecording');
  else if (using === recitation) recording = t('recitedBy', { reciter: label(recitation) });
  else {
    const values = {
      reciter: label(recitation),
      surah: name(blocked?.surah ?? surah),
      other: label(using),
    };
    recording =
      blocked && !coversSurah(recitation, blocked.surah)
        ? t('notCovered', values)
        : t('notExact', values);
  }

  const numberField = (
    fieldId: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    hintId: string,
  ) => (
    <div>
      <label htmlFor={fieldId} className="block text-sm font-semibold">
        {label}
      </label>
      <input
        id={fieldId}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={problem ? true : undefined}
        aria-describedby={hintId}
        className={cx(fieldClasses, 'mt-1 w-24')}
      />
    </div>
  );

  return (
    <form
      noValidate
      aria-labelledby={`${id}-heading`}
      onSubmit={(event) => {
        event.preventDefault();
        if (items) onPlay(items(), then);
      }}
      className="space-y-4"
    >
      <h3 id={`${id}-heading`} className="text-sm font-semibold">
        {t('heading')}
      </h3>
      <div>
        <label htmlFor={`${id}-kind`} className="block text-sm font-semibold">
          {t('kindLabel')}
        </label>
        <select
          id={`${id}-kind`}
          value={kind}
          onChange={(event) => setKind(event.target.value as Kind)}
          className={cx(fieldClasses, 'mt-1 w-full max-w-xs')}
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`kinds.${k}`)}
            </option>
          ))}
        </select>
      </div>

      {kind === 'ayahs' && (
        <div>
          <div className="flex flex-wrap gap-3">
            {numberField(`${id}-from`, t('fromLabel'), from, setFrom, `${id}-hint`)}
            {numberField(`${id}-to`, t('toLabel'), to, setTo, `${id}-hint`)}
          </div>
          <p
            id={`${id}-hint`}
            className={cx('mt-1 text-sm', problem ? 'text-danger' : 'text-ink-muted')}
          >
            {problem ?? t('ayahsHint', { count: formatNumber(count, locale) })}
          </p>
        </div>
      )}
      {kind !== 'ayahs' && kind !== 'surah' && (
        <div>
          {numberField(
            `${id}-n`,
            t(`unitLabels.${kind}`),
            numbers[kind],
            (value) => setNumbers((all) => ({ ...all, [kind]: value })),
            `${id}-hint`,
          )}
          <p
            id={`${id}-hint`}
            className={cx('mt-1 text-sm', problem ? 'text-danger' : 'text-ink-muted')}
          >
            {problem ?? t('unitHint', { count: formatNumber(unitCount(kind), locale) })}
          </p>
        </div>
      )}

      {first && last && (
        <p className="text-sm">
          {t('span', {
            startSurah: name(first.surah),
            startAyah: formatNumber(first.from, locale),
            endSurah: name(last.surah),
            endAyah: formatNumber(last.to, locale),
          })}
          {segments.length > 1 && (
            <span className="text-ink-muted">
              {' · '}
              {t('surahCount', {
                count: segments.length,
                formatted: formatNumber(segments.length, locale),
              })}
            </span>
          )}
        </p>
      )}
      {selection && (
        <p role="status" className="text-sm text-ink-muted">
          {recording}
        </p>
      )}

      <SegmentedControl<WhenEnded>
        legend={t('thenLegend')}
        showLegend
        name={`${id}-then`}
        value={then}
        onChange={setThen}
        options={[
          { value: 'stop', label: t('thenStop') },
          { value: 'repeat', label: t('thenRepeat') },
          { value: 'continue', label: t('thenContinue') },
        ]}
      />

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={!items}>
          <Play aria-hidden="true" strokeWidth={1.5} className="size-5" />
          {t('play')}
        </Button>
        <Button disabled={!items} onClick={() => items && onQueue(items())}>
          <ListPlus aria-hidden="true" strokeWidth={1.5} className="size-5" />
          {t('addToQueue')}
        </Button>
      </div>
    </form>
  );
}
