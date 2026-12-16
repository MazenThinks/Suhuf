'use client';

import { Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ReciterMonogram } from '@/components/reciters/reciter-row';
import { SheikhList } from '@/components/reciters/sheikh-list';
import { Button } from '@/components/ui/button';
import { Hint } from '@/components/ui/hint';
import { SegmentedControl } from '@/components/ui/segmented';
import { SkeletonLines } from '@/components/ui/skeleton';
import { say } from '@/components/ui/toast';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import {
  RANGE_KINDS,
  type RangeKind,
  rangeCount,
  rangeSelection,
  scopeSelection,
  selectionItems,
  selectionSegments,
  skippedSurahs,
  unplayableSegments,
} from '@/lib/audio/scope';
import { cx } from '@/lib/cx';
import { type Segment, unitOf } from '@/lib/divisions';
import { focusInPlace } from '@/lib/focus';
import { formatNumber, surahName } from '@/lib/format';
import { PLAY_SCOPES, type PlayScope } from '@/lib/preferences';
import { coversSurah, type Recitation } from '@/lib/reciters';
import {
  followingIn,
  preferredRecording,
  recordingNames,
  type Sheikh,
  sheikhsOf,
} from '@/lib/sheikhs';
import { surahs } from '@/lib/surah-list';
import { westernDigits } from '@/lib/surah-search';
import { useCatalog } from '@/lib/use-catalog';
import { currentItem, usePlayer, withEngine } from '@/stores/player';
import { usePreferences } from '@/stores/preferences';
import { chooseRecitation, closeDrawer, useWorkspace } from '@/stores/workspace';

type Catalog = NonNullable<ReturnType<typeof useCatalog>>;

/** The division each scope ends with, for its label ("Page 42"). */
const SCOPE_UNITS = { page: 'page', juz: 'juz', hizb: 'hizb', half: 'half' } as const;

const fieldClasses =
  'h-10 min-w-0 rounded-control border border-rule bg-paper-raised px-2 text-ink aria-invalid:border-danger';

/** A whole number typed in either set of digits, or NaN. */
function parseNumber(value: string): number {
  const text = westernDigits(value).trim();
  return /^\d{1,3}$/.test(text) ? Number(text) : Number.NaN;
}

type Mode = 'scope' | 'range';

/**
 * Playback (spec §4.4): "Play to the end of…" from the reader's place, or a range the listener
 * chooses ("From … to …"). Either way it says exactly what will play, from Tanzil's divisions, and
 * which recording recites it when the listener's can't play it exactly (as "Choose what to play"
 * does), before anything plays. Changes the listener makes are announced to screen readers; the
 * reader scrolling (which moves "from here") is not, so the panel never talks over the reading.
 */
function Playback({
  surah,
  recitation,
  catalog,
  inDrawer,
}: {
  surah: number;
  recitation: Recitation;
  catalog: Catalog;
  inDrawer: boolean;
}) {
  const t = useTranslations('Workspace');
  const id = useId();
  const [mode, setMode] = useState<Mode>('scope');
  const [spoken, setSpoken] = useState('');
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3 border-b border-rule px-4 py-3">
      <h3 id={`${id}-title`} className="text-sm font-semibold text-ink-muted">
        {t('playback')}
      </h3>
      <SegmentedControl<Mode>
        legend={t('playbackMode')}
        fill
        name={`${id}-mode`}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'scope', label: t('playbackModes.scope') },
          { value: 'range', label: t('playbackModes.range') },
        ]}
      />
      {mode === 'scope' ? (
        <PlaybackScope
          surah={surah}
          recitation={recitation}
          catalog={catalog}
          inDrawer={inDrawer}
          onSay={setSpoken}
        />
      ) : (
        <RangePicker
          surah={surah}
          recitation={recitation}
          catalog={catalog}
          inDrawer={inDrawer}
          onSay={setSpoken}
        />
      )}
      <p role="status" className="sr-only">
        {spoken}
      </p>
    </section>
  );
}

/** The recording a selection plays with, and the note when it is not the listener's. */
function useRecording(recitation: Recitation, catalog: Catalog, segments: readonly Segment[]) {
  const tChooser = useTranslations('PlayChooser');
  const tReader = useTranslations('Reader');
  const locale = useLocale() as Locale;
  const blocked = unplayableSegments(recitation, segments)[0];
  const using =
    segments.length === 0
      ? null
      : blocked
        ? catalog.recitationForSelection(recitation, segments)
        : recitation;
  // A recording is named by its Sheikh; the style only tells apart two of the same Sheikh's.
  const label = (r: Recitation) =>
    using && using !== recitation && using.reciter.code === recitation.reciter.code
      ? tReader('recitationOption', {
          reciter: r.reciter[locale],
          style: tReader(`styles.${r.style}`),
        })
      : r.reciter[locale];
  let note: string | null = null;
  if (segments.length > 0 && !using) note = tChooser('noRecording');
  else if (using && using !== recitation && blocked) {
    const values = {
      reciter: label(recitation),
      surah: nameOf(blocked.surah, locale),
      other: label(using),
    };
    note = coversSurah(recitation, blocked.surah)
      ? tChooser('notExact', values)
      : tChooser('notCovered', values);
  }
  return { using, note };
}

const nameOf = (n: number, locale: Locale) => {
  const meta = surahs[n - 1];
  return meta ? surahName(meta, locale) : String(n);
};

/** "From Al-Baqarah, Ayah 142, to Al-Baqarah, Ayah 252 · 111 Ayahs". */
function useSpan(segments: readonly Segment[]) {
  const tChooser = useTranslations('PlayChooser');
  const ts = useTranslations('Surah');
  const locale = useLocale() as Locale;
  const first = segments[0];
  const last = segments.at(-1);
  if (!first || !last) return '';
  const count = segments.reduce((sum, s) => sum + s.to - s.from + 1, 0);
  return `${tChooser('span', {
    startSurah: nameOf(first.surah, locale),
    startAyah: formatNumber(first.from, locale),
    endSurah: nameOf(last.surah, locale),
    endAyah: formatNumber(last.to, locale),
  })} · ${ts('ayahCount', { count, formatted: formatNumber(count, locale) })}`;
}

/**
 * "Play to the end of…": from the reader's place (the Ayah being recited here, else the first Ayah
 * in view) to the end of its page, Juz', Hizb, half Hizb, Surah, or the Quran. The choice is saved
 * and also used by each Ayah's "Play from here".
 */
function PlaybackScope({
  surah,
  recitation,
  catalog,
  inDrawer,
  onSay,
}: {
  surah: number;
  recitation: Recitation;
  catalog: Catalog;
  inDrawer: boolean;
  onSay: (text: string) => void;
}) {
  const t = useTranslations('Workspace');
  const tPlayer = useTranslations('Player');
  const locale = useLocale() as Locale;
  const id = useId();
  const { scope, update } = usePreferences(
    useShallow((s) => ({ scope: s.playScope, update: s.update })),
  );
  const place = useWorkspace((s) => s.place);
  const player = usePlayer(
    useShallow((s) => ({ item: currentItem(s), current: s.current, status: s.status })),
  );
  const number = (n: number) => formatNumber(n, locale);

  // Where playing starts: the Ayah being recited in this Surah, else where the reader is.
  const reciting =
    player.item?.surah === surah &&
    (player.status === 'playing' || player.status === 'loading') &&
    player.current !== null;
  const ayah = Math.max(
    1,
    reciting ? (player.current ?? 1) : place?.surah === surah ? place.ayah : 1,
  );
  const start = [surah, ayah] as const;
  const segments = selectionSegments(scopeSelection(scope, start));
  const span = useSpan(segments);
  const { using, note } = useRecording(recitation, catalog, segments);

  const unit = scope in SCOPE_UNITS ? SCOPE_UNITS[scope as keyof typeof SCOPE_UNITS] : null;
  const n = unit ? unitOf(unit, surah, ayah) : 0;
  const unitLabel = unit
    ? tPlayer(`units.${unit}`, {
        number: number(n),
        hizb: number(Math.ceil(n / 2)),
        half: n % 2 === 1 ? 'first' : 'second',
      })
    : null;
  const skipped = scope === 'quran' && using ? skippedSurahs(using, surah) : 0;
  const summary = unitLabel ? `${unitLabel}: ${span}` : span;

  // A new choice is announced (not a new place: see Playback).
  const said = useRef(scope);
  useEffect(() => {
    if (said.current === scope) return;
    said.current = scope;
    onSay([summary, note].filter(Boolean).join(' '));
  }, [scope, summary, note, onSay]);

  const play = () => {
    withEngine((engine) =>
      engine.playScope(recitation, scope, [surah, ayah], catalog.recitationForSelection),
    );
    if (inDrawer) closeDrawer();
  };

  return (
    <>
      <SegmentedControl<PlayScope>
        legend={t('scopeLegend')}
        showLegend
        fill
        columns={3}
        name={`${id}-scope`}
        value={scope}
        onChange={(value) => update({ playScope: value })}
        options={PLAY_SCOPES.map((value) => ({ value, label: t(`scopes.${value}`) }))}
      />
      <div id={`${id}-summary`} className="space-y-1">
        <p className="text-sm">
          {unitLabel && <span className="font-semibold">{unitLabel}: </span>}
          {span}
        </p>
        {(scope === 'quran' || note) && (
          <p className="text-sm text-ink-muted">
            {[
              scope === 'quran' && t('scopeOnward'),
              skipped > 0 && t('skipped', { count: skipped, formatted: number(skipped) }),
              note,
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        )}
      </div>
      <Button
        variant="primary"
        size="sm"
        onClick={play}
        disabled={!using}
        aria-describedby={`${id}-summary`}
      >
        <Play aria-hidden="true" strokeWidth={1.5} className="size-4" />
        {t('playFrom', { ayah: number(ayah) })}
      </Button>
    </>
  );
}

/** One end of a range: the kind of division, and which one. */
function RangeEndField({
  legend,
  value,
  onChange,
  invalid,
  errorId,
}: {
  legend: string;
  value: { kind: RangeKind; text: string };
  onChange: (value: { kind: RangeKind; text: string }) => void;
  invalid: boolean;
  errorId: string;
}) {
  const t = useTranslations('Workspace');
  const locale = useLocale() as Locale;
  const id = useId();
  const max = rangeCount(value.kind);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-semibold">{legend}</legend>
      <div className="flex gap-2">
        <select
          aria-label={t('rangeKind')}
          value={value.kind}
          onChange={(event) => {
            const kind = event.target.value as RangeKind;
            const n = Math.min(parseNumber(value.text) || 1, rangeCount(kind));
            onChange({ kind, text: formatNumber(n, locale) });
          }}
          className={cx(fieldClasses, 'w-28 shrink-0')}
        >
          {RANGE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {t(`rangeKinds.${kind}`)}
            </option>
          ))}
        </select>
        {value.kind === 'surah' ? (
          <select
            id={`${id}-n`}
            aria-label={t('rangeSurah')}
            value={String(parseNumber(value.text) || 1)}
            onChange={(event) =>
              onChange({ kind: 'surah', text: formatNumber(Number(event.target.value), locale) })
            }
            className={cx(fieldClasses, 'flex-1')}
          >
            {surahs.map((meta) => (
              <option key={meta.number} value={meta.number}>
                {`${formatNumber(meta.number, locale)}. ${surahName(meta, locale)}`}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={`${id}-n`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-label={t('rangeNumber', {
              kind: t(`rangeKinds.${value.kind}`),
              max: formatNumber(max, locale),
            })}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
            value={value.text}
            onChange={(event) => onChange({ kind: value.kind, text: event.target.value })}
            className={cx(fieldClasses, 'w-20 flex-1')}
          />
        )}
      </div>
    </fieldset>
  );
}

/**
 * "From … to …" (spec §4.4): from where a page, Juz', Hizb or Surah begins to where another one
 * ends, across Surahs, played once with "When the queue ends: Stop". Opens on the reader's page.
 */
function RangePicker({
  surah,
  recitation,
  catalog,
  inDrawer,
  onSay,
}: {
  surah: number;
  recitation: Recitation;
  catalog: Catalog;
  inDrawer: boolean;
  onSay: (text: string) => void;
}) {
  const t = useTranslations('Workspace');
  const locale = useLocale() as Locale;
  const id = useId();
  const place = useWorkspace((s) => s.place);
  const [from, setFrom] = useState(() => {
    const page = place ? unitOf('page', place.surah, place.ayah) : unitOf('page', surah, 1);
    return { kind: 'page' as RangeKind, text: formatNumber(page, locale) };
  });
  const [to, setTo] = useState(from);

  const end = (value: { kind: RangeKind; text: string }) => {
    const n = parseNumber(value.text);
    return n >= 1 && n <= rangeCount(value.kind) ? { kind: value.kind, n } : null;
  };
  const start = end(from);
  const stop = end(to);
  const selection = start && stop ? rangeSelection(start, stop) : null;
  const segments = selection ? selectionSegments(selection) : [];
  const span = useSpan(segments);
  const { using, note } = useRecording(recitation, catalog, segments);
  const problem = !start
    ? t('rangeNumberInvalid', { max: formatNumber(rangeCount(from.kind), locale) })
    : !stop
      ? t('rangeNumberInvalid', { max: formatNumber(rangeCount(to.kind), locale) })
      : !selection
        ? t('rangeOrder')
        : null;

  // A new range is announced (once typing settles into a valid one, or as a problem).
  const message = [problem ?? span, note].filter(Boolean).join(' ');
  const said = useRef(message);
  useEffect(() => {
    if (said.current === message) return;
    said.current = message;
    const timer = window.setTimeout(() => onSay(message), 600);
    return () => window.clearTimeout(timer);
  }, [message, onSay]);

  const play = () => {
    if (!using || !selection) return;
    const items = selectionItems(using, selection);
    withEngine((engine) => engine.playItems(items, 'stop'));
    if (inDrawer) closeDrawer();
  };

  return (
    <>
      <Hint id="range" focusAfter={`${id}-from`}>
        {useTranslations('Hints')('range')}
      </Hint>
      <div id={`${id}-from`}>
        <RangeEndField
          legend={t('rangeStart')}
          value={from}
          onChange={setFrom}
          invalid={!start}
          errorId={`${id}-problem`}
        />
      </div>
      <RangeEndField
        legend={t('rangeEnd')}
        value={to}
        onChange={setTo}
        invalid={Boolean(start) && (!stop || !selection)}
        errorId={`${id}-problem`}
      />
      <div id={`${id}-summary`} className="space-y-1">
        {problem ? (
          <p id={`${id}-problem`} className="text-sm text-danger">
            {problem}
          </p>
        ) : (
          <p className="text-sm">{span}</p>
        )}
        {note && <p className="text-sm text-ink-muted">{note}</p>}
      </div>
      <Button
        variant="primary"
        size="sm"
        onClick={play}
        disabled={!using || !selection}
        aria-describedby={`${id}-summary`}
      >
        <Play aria-hidden="true" strokeWidth={1.5} className="size-4" />
        {t('playRange')}
      </Button>
    </>
  );
}

const FOLLOW_KEYS = {
  exact: 'followExact',
  start: 'followStart',
  none: 'followNone',
} as const;

/**
 * The workspace's Reciters panel (spec §4.3), in its column or its drawer: the Sheikh the reader
 * listens to, with the choice between their recordings of this Surah (Murattal, Mujawwad…) and how
 * the chosen one is followed; then every Sheikh by name. On the Surah index (no Surah), every
 * Sheikh and all their recordings. Loaded on demand, with the catalog.
 */
export default function RecitersPanel({
  surah,
  inDrawer = false,
}: {
  surah: number | null;
  inDrawer?: boolean;
}) {
  const t = useTranslations('Workspace');
  const tReader = useTranslations('Reader');
  const tReciters = useTranslations('Reciters');
  const tStates = useTranslations('States');
  const locale = useLocale() as Locale;
  const id = useId();
  const catalog = useCatalog();
  const saved = usePreferences((s) => s.recitation);
  const searchRef = useRef<HTMLInputElement>(null);
  const recordingRef = useRef<HTMLDivElement>(null);
  const focusRequest = useWorkspace((s) => s.focusRequest);

  const sheikhs = useMemo(
    () => (catalog ? sheikhsOf(catalog.recitations, surah ?? undefined) : null),
    [catalog, surah],
  );
  const recitation = catalog ? catalog.recitationFor(saved, surah) : null;
  const sheikh = recitation
    ? (sheikhs?.find((s) => s.code === recitation.reciter.code) ?? null)
    : null;
  const names = useMemo(() => recordingNames(sheikh?.recordings ?? []), [sheikh]);

  // "Change" asks for the search field (on wide screens), once the list is here.
  useEffect(() => {
    if (!sheikhs || focusRequest !== 'reciters') return;
    focusInPlace(searchRef.current);
    useWorkspace.setState({ focusRequest: null });
  }, [sheikhs, focusRequest]);

  if (!catalog || !sheikhs || !recitation) {
    return (
      <div className="p-4">
        <SkeletonLines label={tStates('loading')} widths={['70%', '100%', '85%', '60%']} />
      </div>
    );
  }

  const nameOf = (s: { ar: string; en: string }) => (locale === 'ar' ? s.ar : s.en);

  const choose = (next: Recitation) => {
    chooseRecitation(next, surah);
  };

  const pick = (picked: Sheikh) => {
    const next =
      surah === null
        ? (picked.recordings.find((r) => r.style === recitation.style) ?? picked.recordings[0])
        : preferredRecording(picked, surah, recitation.style);
    if (!next) return;
    choose(next);
    say(t('reciterChosen', { reciter: nameOf(picked) }));
    // In a drawer: done, unless there is a recording to choose; then that choice takes focus.
    if (picked.recordings.length > 1) {
      requestAnimationFrame(() =>
        focusInPlace(recordingRef.current?.querySelector<HTMLInputElement>('input:checked')),
      );
    } else if (inDrawer) closeDrawer();
  };

  // Taller than the column (a short screen, the Playback section open): the whole panel scrolls,
  // and the list keeps a usable height of its own.
  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain">
      <section aria-labelledby={`${id}-current`} className="border-b border-rule px-4 pt-3 pb-4">
        <h3 id={`${id}-current`} className="text-sm font-semibold text-ink-muted">
          {t('currentReciter')}
        </h3>
        {sheikh && (
          <div className="mt-2 flex items-center gap-3">
            <ReciterMonogram name={nameOf(sheikh)} size="sm" />
            <p className="min-w-0 flex-1">
              <span className="block font-semibold">
                {locale === 'ar' ? sheikh.ar : <bdi lang="en">{sheikh.en}</bdi>}
              </span>
            </p>
          </div>
        )}
        {sheikh && sheikh.recordings.length > 1 && (
          <div ref={recordingRef} className="mt-3">
            <SegmentedControl<string>
              legend={tReader('recordingLegend')}
              showLegend
              name={`${id}-recording`}
              value={recitation.code}
              onChange={(code) => {
                const next = sheikh.recordings.find((r) => r.code === code);
                if (next) choose(next);
              }}
              options={sheikh.recordings.map((r) => {
                const name = names.get(r.code);
                const style = tReader(`styles.${r.style}`);
                return {
                  value: r.code,
                  label: name?.number
                    ? tReciters('recordingNumbered', {
                        style,
                        number: formatNumber(name.number, locale),
                      })
                    : style,
                };
              })}
            />
          </div>
        )}
        <p className="mt-2 text-sm text-ink-muted">
          {surah !== null
            ? tReader(FOLLOW_KEYS[followingIn(recitation, surah)])
            : t('appliesToAll')}
        </p>
        {sheikh && (
          <Link
            href={`/reciters/${sheikh.code}`}
            className="mt-2 inline-block text-sm text-accent underline underline-offset-4"
          >
            {t('reciterPage')}
          </Link>
        )}
      </section>

      {surah !== null && (
        <Playback surah={surah} recitation={recitation} catalog={catalog} inDrawer={inDrawer} />
      )}

      <h3 className="sr-only">{t('allReciters')}</h3>
      <p className="px-4 pt-3 text-sm text-ink-muted">
        {surah !== null
          ? tReader('pickerCount', { formatted: formatNumber(sheikhs.length, locale) })
          : tReciters('count', {
              count: sheikhs.length,
              formatted: formatNumber(sheikhs.length, locale),
            })}
      </p>
      <SheikhList
        sheikhs={sheikhs}
        current={sheikh?.code ?? null}
        onPick={pick}
        searchRef={searchRef}
      />
      <p className="border-t border-rule px-4 py-2 text-sm text-ink-muted">
        {tReader('reciterHint')}
      </p>
    </div>
  );
}
