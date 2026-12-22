'use client';

import { LocateFixed } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { IconButton } from '@/components/ui/button';
import type { Locale } from '@/i18n/routing';
import {
  type EndKind,
  RANGE_KINDS,
  type RangeEnd,
  type RangeKind,
  rangeCount,
  rangeInKind,
} from '@/lib/audio/scope';
import { cx } from '@/lib/cx';
import { ayahCountOf } from '@/lib/divisions';
import { formatNumber, surahName } from '@/lib/format';
import { canFindAyah, coversSurah } from '@/lib/reciters';
import { surahs } from '@/lib/surah-list';
import { westernDigits } from '@/lib/surah-search';
import { currentItem, REPEAT_COUNTS, usePlayer, withEngine } from '@/stores/player';
import { clearRange, setRange, setRangeToEnd } from '@/stores/range';
import type { RangePlan } from './use-range-plan';

type Side = 'start' | 'end';

const fieldClasses =
  'h-9 min-w-0 rounded-control border border-rule bg-paper px-2 text-sm text-ink aria-invalid:border-danger';
/** A label and its field: the labels share one column (a fieldset can't be a subgrid). */
const rowClasses = 'grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-3';

/** A whole number typed in either set of digits, or NaN. */
function parseNumber(value: string): number {
  const text = westernDigits(value).trim();
  return /^\d{1,3}$/.test(text) ? Number(text) : Number.NaN;
}

/** The number an end is chosen by, and how many there are: its Ayah in its Surah, or its own. */
const numberOf = (end: RangeEnd) => (end.kind === 'ayah' ? end.ayah : end.n);
const maxOf = (end: RangeEnd) =>
  end.kind === 'ayah' ? ayahCountOf(end.surah) : rangeCount(end.kind);
/** Kinds chosen by typing a number (too many to list): an Ayah of its Surah, a page. */
const typed = (kind: EndKind) => kind === 'ayah' || kind === 'page';

/**
 * The player's range (spec §4.4; the owner's sixth pass, 2026-12-18, in place of "Play from this
 * Ayah"): where playing starts and where it stops. Laid out as the Reciters panel's range was (the
 * owner's seventh pass): one Division (Ayah, Surah, page, Juz' or Hizb), then From and To in it, so
 * a range runs across Surahs and divisions alike ("from Al-Mulk, Ayah 13, to the end of
 * Al-Haaqqa"); or "End of Quran" (the owner's seventeenth pass, in place of the half Hizb), with
 * neither: from where they are straight through to the end of An-Naas, following them as they
 * read. Until the listener changes it, it runs from where they are reading to the end of that Surah
 * and follows them as they read. The exact Ayahs and the recording that recites them
 * are said before anything plays. Under them, how many times the range plays and each Ayah in it
 * (the owner's tenth pass, in place of "After the range", "Play range" and "Add to queue"): the
 * bar's own Play plays the range, and a change the listener makes here applies to what is playing.
 */
export function RangeEditor({ plan }: { plan: RangePlan }) {
  const { from, to } = plan;
  return from && to ? <RangeFields plan={plan} from={from} to={to} /> : null;
}

function RangeFields({ plan, from, to }: { plan: RangePlan; from: RangeEnd; to: RangeEnd }) {
  const t = useTranslations('Range');
  const ts = useTranslations('Surah');
  const tReader = useTranslations('Reader');
  const locale = useLocale() as Locale;
  const id = useId();
  const number = (n: number) => formatNumber(n, locale);
  // A number being typed, kept as typed until it is left (or, when not valid, until it is fixed).
  const [drafts, setDrafts] = useState<Record<Side, string | null>>({ start: null, end: null });
  const draft = (side: Side, text: string | null) =>
    setDrafts((all) => (all[side] === text ? all : { ...all, [side]: text }));

  const surahOptions = useMemo(
    () =>
      surahs.map((meta, i) => (
        <option key={meta.number} value={i + 1}>
          {`${formatNumber(i + 1, locale)}. ${surahName(meta, locale)}`}
        </option>
      )),
    [locale],
  );

  const { segments, chosen, using, blocked, here } = plan;
  const ends: Record<Side, RangeEnd> = { start: from, end: to };
  const change = (side: Side, end: RangeEnd) =>
    side === 'start' ? setRange(end, to) : setRange(from, end);

  const invalid = (side: Side) => {
    const text = drafts[side];
    if (text === null) return false;
    const n = parseNumber(text);
    return !(n >= 1 && n <= maxOf(ends[side]));
  };
  const badSide: Side | null = invalid('start') ? 'start' : invalid('end') ? 'end' : null;
  const misordered = !badSide && segments.length === 0;
  const problem = badSide
    ? t('numberInvalid', { max: number(maxOf(ends[badSide])) })
    : misordered
      ? t('order')
      : null;

  const nameOf = (n: number) => {
    const meta = surahs[n - 1];
    return meta ? surahName(meta, locale) : String(n);
  };
  const first = segments[0];
  const last = segments.at(-1);
  const count = segments.reduce((sum, s) => sum + s.to - s.from + 1, 0);
  const span =
    first && last
      ? `${t('span', {
          startSurah: nameOf(first.surah),
          startAyah: number(first.from),
          endSurah: nameOf(last.surah),
          endAyah: number(last.to),
        })} · ${ts('ayahCount', { count, formatted: number(count) })}`
      : '';

  // The recording that recites it, when it isn't the listener's (or none can).
  const label = (r: NonNullable<typeof using>) =>
    using && chosen && using !== chosen && using.reciter.code === chosen.reciter.code
      ? tReader('recitationOption', {
          reciter: r.reciter[locale],
          style: tReader(`styles.${r.style}`),
        })
      : r.reciter[locale];
  let note: string | null = null;
  if (segments.length > 0) {
    if (!chosen) note = t('loading');
    else if (!using) note = t('noRecording');
    else if (using !== chosen && blocked) {
      const values = { reciter: label(chosen), surah: nameOf(blocked.surah), other: label(using) };
      note = coversSurah(chosen, blocked.surah) ? t('notExact', values) : t('notCovered', values);
    }
  }

  // A range the listener changes is said once it settles (not the reader's place as they scroll:
  // a range that follows them is said when its Division is chosen, not as it moves).
  const { kind, follows } = plan;
  const message = [problem ?? span, note].filter(Boolean).join(' ');
  const [spoken, setSpoken] = useState('');
  const said = useRef({ message, kind });
  useEffect(() => {
    const before = said.current;
    if (before.message === message && before.kind === kind) return;
    said.current = { message, kind };
    if (!plan.set || (follows && before.kind === kind)) return;
    const timer = window.setTimeout(() => setSpoken(message), 600);
    return () => window.clearTimeout(timer);
  }, [message, kind, follows, plan.set]);

  // One kind of division for both ends, as the Reciters panel's range had (the owner's seventh
  // pass): changing it keeps the range where it was, in the new kind's divisions. "End of Quran"
  // keeps where it starts: the listener's place.
  const setKind = (next: RangeKind) => {
    setDrafts({ start: null, end: null });
    if (next === 'toEnd') return setRangeToEnd();
    const converted = rangeInKind(next, from, to);
    if (converted) setRange(converted.from, converted.to);
  };

  const row = (side: Side) => {
    const end = ends[side];
    const rowId = `${id}-${side}`;
    const max = maxOf(end);
    const text = drafts[side] ?? number(numberOf(end));
    const bad = invalid(side);
    // The control that says which one this end is: marked with what is wrong (an end before the
    // start is the end's).
    const wrong = bad || (side === 'end' && misordered);
    const problemId = wrong ? `${id}-problem` : undefined;
    const setNumber = (n: number) =>
      change(side, end.kind === 'ayah' ? { ...end, ayah: n } : { kind: end.kind, n });
    return (
      <fieldset aria-labelledby={`${rowId}-label`} className={rowClasses}>
        <span id={`${rowId}-label`} className="text-sm text-ink-muted">
          {side === 'start' ? t('from') : t('to')}
        </span>
        <div className="flex min-w-0 items-center gap-2">
          {(end.kind === 'ayah' || end.kind === 'surah') && (
            <select
              aria-label={t('surahLabel')}
              aria-invalid={(end.kind === 'surah' && wrong) || undefined}
              aria-describedby={end.kind === 'surah' ? problemId : undefined}
              value={end.kind === 'ayah' ? end.surah : end.n}
              onChange={(event) => {
                const surah = Number(event.target.value);
                draft(side, null);
                change(
                  side,
                  end.kind === 'ayah'
                    ? { kind: 'ayah', surah, ayah: side === 'start' ? 1 : ayahCountOf(surah) }
                    : { kind: 'surah', n: surah },
                );
              }}
              className={cx(fieldClasses, 'min-w-0 flex-1')}
            >
              {surahOptions}
            </select>
          )}
          {typed(end.kind) ? (
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              aria-label={end.kind === 'ayah' ? t('ayahLabel') : t('numberLabels.page')}
              aria-describedby={cx(`${rowId}-limits`, problemId)}
              aria-invalid={wrong || undefined}
              value={text}
              onChange={(event) => {
                const value = event.target.value;
                draft(side, value);
                const n = parseNumber(value);
                if (n >= 1 && n <= max) setNumber(n);
              }}
              onBlur={() => {
                if (!bad) draft(side, null);
              }}
              className={cx(fieldClasses, end.kind === 'ayah' ? 'w-16 shrink-0' : 'w-24')}
            />
          ) : (
            (end.kind === 'juz' || end.kind === 'hizb') && (
              <select
                aria-label={t(`numberLabels.${end.kind}`)}
                aria-invalid={wrong || undefined}
                aria-describedby={problemId}
                value={end.n}
                onChange={(event) => setNumber(Number(event.target.value))}
                className={cx(fieldClasses, 'w-24')}
              >
                {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {number(n)}
                  </option>
                ))}
              </select>
            )
          )}
          {typed(end.kind) && (
            <span id={`${rowId}-limits`} className="sr-only">
              {t('limits', { max: number(max) })}
            </span>
          )}
        </div>
      </fieldset>
    );
  };

  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-2">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h3 id={`${id}-heading`} className="text-sm font-semibold">
          {t('heading')}
        </h3>
        {/* "End of Quran" already starts where the reader is. */}
        {plan.set && here && kind !== 'toEnd' && (
          <IconButton
            size="sm"
            label={t('here')}
            onClick={() => {
              setDrafts({ start: null, end: null });
              clearRange();
            }}
            icon={<LocateFixed aria-hidden="true" strokeWidth={1.5} className="size-4" />}
          />
        )}
      </div>
      {/* Division, From, To: one column of labels, each field the same height in every kind. */}
      <div className="max-w-md space-y-2">
        <div className={rowClasses}>
          <label htmlFor={`${id}-kind`} className="text-sm text-ink-muted">
            {t('kindLabel')}
          </label>
          <select
            id={`${id}-kind`}
            value={kind}
            onChange={(event) => setKind(event.target.value as RangeKind)}
            className={cx(fieldClasses, 'w-full')}
          >
            {RANGE_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`kinds.${k}`)}
              </option>
            ))}
          </select>
        </div>
        {/* "End of Quran": nothing to choose, the summary says from where. */}
        {kind !== 'toEnd' && (
          <>
            {row('start')}
            {row('end')}
          </>
        )}
      </div>
      <div id={`${id}-summary`} className="space-y-1 text-sm text-ink-muted">
        {problem ? (
          <p id={`${id}-problem`} className="text-danger">
            {problem}
          </p>
        ) : (
          <p>{span}</p>
        )}
        {note && !problem && <p>{note}</p>}
      </div>
      <RepeatCounts plan={plan} />
      <p role="status" className="sr-only">
        {spoken}
      </p>
    </section>
  );
}

/** The count a switch turned on comes back with: the last one chosen in this tab (2 at first). */
const lastCounts = { range: 2, verse: 2 };

/**
 * Repeat range and Repeat verse (the owner's tenth pass): 1 to 9 times, or ∞, until stopped. Each is
 * a switch first, off by default (the owner's twelfth pass), so the bar stays compact: turned on,
 * its count shows beside it, at the last count chosen; turned off, it plays once. They are the
 * player's settings, kept on this device, and apply at once to what is playing. While it plays,
 * which time through it is shows beside each. Where the recording can't go back to an Ayah exactly
 * (no timings, a VBR file), each Ayah plays once, and a line says so.
 */
function RepeatCounts({ plan }: { plan: RangePlan }) {
  const t = useTranslations('Range');
  const locale = useLocale() as Locale;
  const id = useId();
  const player = usePlayer(
    useShallow((s) => {
      const item = currentItem(s);
      return {
        range: s.repeatRange,
        verse: s.repeatVerse,
        round: s.round,
        surah: item?.surah ?? null,
        recitation: item?.recitation ?? null,
        active: item !== null && (s.status === 'playing' || s.status === 'loading'),
        reciting: item !== null && s.current !== null && s.current >= 1,
      };
    }),
  );
  // On while its count is above 1, and while the listener has it on (a count of 1 chosen in it
  // keeps it open until turned off).
  const [open, setOpen] = useState({ range: player.range !== 1, verse: player.verse !== 1 });
  // Each Ayah again needs the player to go straight back to it.
  const exact =
    player.recitation && player.surah !== null
      ? canFindAyah(player.recitation, player.surah)
      : plan.using
        ? plan.segments.every((segment) => plan.using && canFindAyah(plan.using, segment.surah))
        : true;
  const field = (
    kind: 'range' | 'verse',
    value: number,
    round: number,
    shown: boolean,
    onChange: (count: number) => void,
  ) => {
    const on = open[kind] || value !== 1;
    const toggle = () => {
      if (on) {
        if (value !== 1) lastCounts[kind] = value;
        setOpen((o) => ({ ...o, [kind]: false }));
        onChange(1);
      } else {
        setOpen((o) => ({ ...o, [kind]: true }));
        onChange(lastCounts[kind]);
      }
    };
    return (
      <div className="flex min-h-9 items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          onClick={toggle}
          className="group inline-flex items-center gap-2 rounded-control text-sm text-ink-muted hover:text-ink aria-checked:text-ink"
        >
          <span
            aria-hidden="true"
            className="relative h-5 w-9 shrink-0 rounded-full bg-ink-faint transition-colors duration-200 group-aria-checked:bg-accent motion-reduce:transition-none"
          >
            <span className="absolute top-0.5 start-0.5 size-4 rounded-full bg-paper shadow-sm transition-[inset-inline-start] duration-200 group-aria-checked:start-4.5 motion-reduce:transition-none" />
          </span>
          {kind === 'range' ? t('repeatRange') : t('repeatVerse')}
        </button>
        {on && (
          <select
            id={`${id}-${kind}`}
            aria-label={kind === 'range' ? t('repeatRangeTimes') : t('repeatVerseTimes')}
            value={Number.isFinite(value) ? String(value) : 'all'}
            onChange={(event) => {
              const count =
                event.target.value === 'all'
                  ? Number.POSITIVE_INFINITY
                  : Number(event.target.value);
              if (count !== 1) lastCounts[kind] = count;
              onChange(count);
            }}
            className={cx(fieldClasses, 'w-16')}
          >
            {REPEAT_COUNTS.map((n) => (
              <option key={n} value={Number.isFinite(n) ? String(n) : 'all'}>
                {Number.isFinite(n) ? formatNumber(n, locale) : '∞'}
              </option>
            ))}
          </select>
        )}
        {on && shown && (value > 1 || round > 1) && (
          <span className="text-sm text-ink-muted tabular-nums">
            {Number.isFinite(value)
              ? t('round', {
                  round: formatNumber(round, locale),
                  total: formatNumber(value, locale),
                })
              : t('roundEndless', { round: formatNumber(round, locale) })}
          </span>
        )}
      </div>
    );
  };
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {field('range', player.range, player.round.range, player.active, (count) =>
          withEngine((engine) => engine.setRepeatRange(count)),
        )}
        {field(
          'verse',
          player.verse,
          player.round.verse,
          player.active && player.reciting && exact,
          (count) => withEngine((engine) => engine.setRepeatVerse(count)),
        )}
      </div>
      {!exact && player.verse > 1 && (
        <p className="text-sm text-ink-muted">{t('repeatVerseUnavailable')}</p>
      )}
    </div>
  );
}
