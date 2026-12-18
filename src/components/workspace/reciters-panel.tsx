'use client';

import { ArrowUpRight, ChevronDown, Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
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
      <h3 id={`${id}-title`} className="sr-only">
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
  // The Quran goes on Surah after Surah: say so, not only the rest of this Surah.
  const summary =
    scope === 'quran'
      ? t('toQuranEnd', { surah: nameOf(surah, locale), ayah: number(ayah) })
      : unitLabel
        ? `${unitLabel}: ${span}`
        : span;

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
        fill
        columns={3}
        name={`${id}-scope`}
        value={scope}
        onChange={(value) => update({ playScope: value })}
        options={PLAY_SCOPES.map((value) => ({ value, label: t(`scopes.${value}`) }))}
      />
      <div id={`${id}-summary`} className="space-y-1 text-sm text-ink-muted">
        <p>{summary}</p>
        {(skipped > 0 || note) && (
          <p>
            {[skipped > 0 && t('skipped', { count: skipped, formatted: number(skipped) }), note]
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

/**
 * One end of a range, in the range's one kind of division: a number for pages, Juz' and Hizb (typed
 * in either set of digits), and a list for half Hizb and Surahs, whose names say which they are.
 */
function RangeEndField({
  id,
  label,
  kind,
  value,
  onChange,
  invalid,
  errorId,
}: {
  id: string;
  label: string;
  kind: RangeKind;
  value: string;
  onChange: (text: string) => void;
  invalid: boolean;
  errorId: string;
}) {
  const t = useTranslations('Workspace');
  const tPlayer = useTranslations('Player');
  const locale = useLocale() as Locale;
  const number = (n: number) => formatNumber(n, locale);
  const max = rangeCount(kind);
  const describedBy = cx(`${id}-limits`, invalid && errorId);
  const listed = kind === 'surah' || kind === 'half';
  const options = listed
    ? Array.from({ length: max }, (_, i) => {
        const n = i + 1;
        const meta = surahs[i];
        return {
          n,
          label:
            kind === 'surah' && meta
              ? `${number(n)}. ${surahName(meta, locale)}`
              : tPlayer('units.half', {
                  number: number(n),
                  hizb: number(Math.ceil(n / 2)),
                  half: n % 2 === 1 ? 'first' : 'second',
                }),
        };
      })
    : null;
  return (
    <>
      <label htmlFor={id} className="text-sm text-ink-muted">
        {label}
      </label>
      {options ? (
        <select
          id={id}
          aria-describedby={describedBy}
          value={String(parseNumber(value) || 1)}
          onChange={(event) => onChange(number(Number(event.target.value)))}
          className={cx(fieldClasses, 'w-full')}
        >
          {options.map((option) => (
            <option key={option.n} value={option.n}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={cx(fieldClasses, 'w-full')}
        />
      )}
      <span id={`${id}-limits`} className="sr-only">
        {t('rangeLimits', { kind: t(`rangeKinds.${kind}`), max: number(max) })}
      </span>
    </>
  );
}

/**
 * "From … to …" (spec §4.4): the listener picks one kind of division (page, Juz', Hizb, half Hizb
 * or Surah), then where the range starts and where it ends in it, across Surahs; it plays once,
 * with "When the queue ends: Stop". It opens on the reader's page.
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
  // The division the reader is in: a new kind starts and ends there.
  const here = (kind: RangeKind) => {
    const [s, a] = place ? [place.surah, place.ayah] : [surah, 1];
    return formatNumber(kind === 'surah' ? s : unitOf(kind, s, a), locale);
  };
  const [kind, setKind] = useState<RangeKind>('page');
  const [from, setFrom] = useState(() => here('page'));
  const [to, setTo] = useState(from);
  const changeKind = (next: RangeKind) => {
    setKind(next);
    setFrom(here(next));
    setTo(here(next));
  };

  const valid = (text: string) => {
    const n = parseNumber(text);
    return n >= 1 && n <= rangeCount(kind) ? n : null;
  };
  const start = valid(from);
  const stop = valid(to);
  const selection = start && stop ? rangeSelection({ kind, n: start }, { kind, n: stop }) : null;
  const segments = selection ? selectionSegments(selection) : [];
  const span = useSpan(segments);
  const { using, note } = useRecording(recitation, catalog, segments);
  const invalidNumber = t('rangeNumberInvalid', { max: formatNumber(rangeCount(kind), locale) });
  const problem = !start || !stop ? invalidNumber : !selection ? t('rangeOrder') : null;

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
      <Hint id="range" focusAfter={`${id}-kind`}>
        {useTranslations('Hints')('range')}
      </Hint>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
        <label htmlFor={`${id}-kind`} className="text-sm text-ink-muted">
          {t('rangeKind')}
        </label>
        <select
          id={`${id}-kind`}
          value={kind}
          onChange={(event) => changeKind(event.target.value as RangeKind)}
          className={cx(fieldClasses, 'w-full')}
        >
          {RANGE_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`rangeKinds.${k}`)}
            </option>
          ))}
        </select>
        <RangeEndField
          id={`${id}-from`}
          label={t('rangeStart')}
          kind={kind}
          value={from}
          onChange={setFrom}
          invalid={!start}
          errorId={`${id}-problem`}
        />
        <RangeEndField
          id={`${id}-to`}
          label={t('rangeEnd')}
          kind={kind}
          value={to}
          onChange={setTo}
          invalid={Boolean(start) && (!stop || !selection)}
          errorId={`${id}-problem`}
        />
      </div>
      <div id={`${id}-summary`} className="space-y-1 text-sm text-ink-muted">
        {problem ? (
          <p id={`${id}-problem`} className="text-danger">
            {problem}
          </p>
        ) : (
          <p>{span}</p>
        )}
        {note && <p>{note}</p>}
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
 * the chosen one is followed; then what to play; every Sheikh by name behind "Change reciter". On the Surah index (no Surah), every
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
  const toggleRef = useRef<HTMLButtonElement>(null);
  const focusRequest = useWorkspace((s) => s.focusRequest);
  // The list of every Sheikh waits behind "Change reciter" in a Surah, so the panel is the reciter
  // and what to play; on the Surah index, where there is nothing else, it is open.
  const [choosing, setChoosing] = useState(surah === null);
  const focusSearch = useRef(false);

  const sheikhs = useMemo(
    () => (catalog ? sheikhsOf(catalog.recitations, surah ?? undefined) : null),
    [catalog, surah],
  );
  const recitation = catalog ? catalog.recitationFor(saved, surah) : null;
  const sheikh = recitation
    ? (sheikhs?.find((s) => s.code === recitation.reciter.code) ?? null)
    : null;
  const names = useMemo(() => recordingNames(sheikh?.recordings ?? []), [sheikh]);

  // "Change" asks for the search field (on wide screens): the list opens, then the field has focus.
  useEffect(() => {
    if (!sheikhs || focusRequest !== 'reciters') return;
    focusSearch.current = true;
    setChoosing(true);
    useWorkspace.setState({ focusRequest: null });
  }, [sheikhs, focusRequest]);
  // After each render, once the list is open (no dependencies: it waits for the list).
  useEffect(() => {
    if (!choosing || !focusSearch.current || !searchRef.current) return;
    focusSearch.current = false;
    focusInPlace(searchRef.current);
  });

  if (!catalog || !sheikhs || !recitation) {
    return (
      <div className="p-4">
        <SkeletonLines label={tStates('loading')} widths={['70%', '100%', '85%', '60%']} />
      </div>
    );
  }

  const nameOf = (s: { ar: string; en: string }) => (locale === 'ar' ? s.ar : s.en);
  const following = surah !== null ? followingIn(recitation, surah) : null;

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
    // In a Surah the list closes again. In a drawer: done, unless there is a recording to choose;
    // then that choice takes focus, else the button that opened the list.
    if (surah !== null) setChoosing(false);
    if (picked.recordings.length > 1) {
      requestAnimationFrame(() =>
        focusInPlace(recordingRef.current?.querySelector<HTMLInputElement>('input:checked')),
      );
    } else if (inDrawer) closeDrawer();
    else if (surah !== null) requestAnimationFrame(() => focusInPlace(toggleRef.current));
  };

  // Taller than the column (a short screen, the Playback section open): the whole panel scrolls,
  // and the list keeps a usable height of its own.
  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain">
      <section
        aria-labelledby={`${id}-current`}
        className="space-y-3 border-b border-rule px-4 py-3"
      >
        <h3 id={`${id}-current`} className="sr-only">
          {t('currentReciter')}
        </h3>
        {sheikh && (
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 font-semibold">
              {locale === 'ar' ? sheikh.ar : <bdi lang="en">{sheikh.en}</bdi>}
            </p>
            <Link
              href={`/reciters/${sheikh.code}`}
              aria-label={t('reciterPage')}
              title={t('reciterPage')}
              className="-me-2 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-paper-sunken hover:text-ink"
            >
              <ArrowUpRight
                aria-hidden="true"
                strokeWidth={1.5}
                className="size-5 rtl:-scale-x-100"
              />
            </Link>
          </div>
        )}
        {sheikh && sheikh.recordings.length > 1 && (
          <div ref={recordingRef}>
            <SegmentedControl<string>
              legend={tReader('recordingLegend')}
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
        {/* Said only where it matters: a recording followed verse by verse is the usual case. */}
        {following && following !== 'exact' && (
          <p className="text-sm text-ink-muted">{tReader(FOLLOW_KEYS[following])}</p>
        )}
        <button
          ref={toggleRef}
          type="button"
          aria-expanded={choosing}
          aria-controls={`${id}-list`}
          onClick={() => setChoosing((open) => !open)}
          className="flex h-9 w-full items-center justify-between gap-2 rounded-control border border-rule ps-3 pe-2 text-sm text-ink transition-colors duration-150 hover:bg-paper-sunken"
        >
          {t('changeReciter')}
          <ChevronDown
            aria-hidden="true"
            strokeWidth={1.5}
            className={cx(
              'size-4 text-ink-muted transition-transform duration-150 motion-reduce:transition-none',
              choosing && 'rotate-180',
            )}
          />
        </button>
      </section>

      {/* Kept while the list is open (hidden), so a range being chosen is still there after. */}
      {surah !== null && (
        <div hidden={choosing}>
          <Playback surah={surah} recitation={recitation} catalog={catalog} inDrawer={inDrawer} />
        </div>
      )}

      {choosing && (
        <div id={`${id}-list`} className="flex flex-1 flex-col">
          <h3 className="sr-only">{t('allReciters')}</h3>
          <SheikhList
            sheikhs={sheikhs}
            current={sheikh?.code ?? null}
            onPick={pick}
            searchRef={searchRef}
          />
        </div>
      )}
    </div>
  );
}
