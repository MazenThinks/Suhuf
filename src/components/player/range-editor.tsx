'use client';

import { ListPlus, LocateFixed, Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented';
import type { Locale } from '@/i18n/routing';
import type { WhenEnded } from '@/lib/audio/engine';
import {
  RANGE_KINDS,
  type RangeEnd,
  type RangeKind,
  rangeCount,
  rangeInKind,
} from '@/lib/audio/scope';
import { cx } from '@/lib/cx';
import { ayahCountOf } from '@/lib/divisions';
import { formatNumber, surahName } from '@/lib/format';
import { coversSurah } from '@/lib/reciters';
import { surahs } from '@/lib/surah-list';
import { westernDigits } from '@/lib/surah-search';
import { clearRange, setRange } from '@/stores/range';
import { chooseEnding, type RangePlan } from './use-range-plan';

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
const typed = (kind: RangeKind) => kind === 'ayah' || kind === 'page';

/**
 * The player's range (spec §4.4; the owner's sixth pass, 2026-12-18, in place of "Play from this
 * Ayah"): where playing starts and where it stops. Laid out as the Reciters panel's range was (the
 * owner's seventh pass): one Division (Ayah, Surah, page, Juz', Hizb or half Hizb), then From and
 * To in it, so a range runs across Surahs and divisions alike ("from Al-Mulk, Ayah 13, to the end
 * of Al-Haaqqa"). Until the listener changes it, it runs from where they are reading to the end of
 * that Surah and follows them as they read. The exact Ayahs, what happens at the end and the
 * recording that recites them are said before anything plays.
 */
export function RangeEditor(props: { plan: RangePlan; onPlay: () => void; onQueue: () => void }) {
  const { from, to } = props.plan;
  return from && to ? <RangeFields {...props} from={from} to={to} /> : null;
}

function RangeFields({
  plan,
  from,
  to,
  onPlay,
  onQueue,
}: {
  plan: RangePlan;
  from: RangeEnd;
  to: RangeEnd;
  onPlay: () => void;
  onQueue: () => void;
}) {
  const t = useTranslations('Range');
  const ts = useTranslations('Surah');
  const tPlayer = useTranslations('Player');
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

  // A range the listener changes is said once it settles (not the reader's place as they scroll).
  const message = [problem ?? span, note].filter(Boolean).join(' ');
  const [spoken, setSpoken] = useState('');
  const said = useRef(message);
  useEffect(() => {
    if (said.current === message) return;
    said.current = message;
    if (!plan.set) return;
    const timer = window.setTimeout(() => setSpoken(message), 600);
    return () => window.clearTimeout(timer);
  }, [message, plan.set]);

  // One kind of division for both ends, as the Reciters panel's range had (the owner's seventh
  // pass): changing it keeps the range where it was, in the new kind's divisions.
  const kind = from.kind;
  const setKind = (next: RangeKind) => {
    setDrafts({ start: null, end: null });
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
            (end.kind === 'juz' || end.kind === 'hizb' || end.kind === 'half') && (
              <select
                aria-label={t(`numberLabels.${end.kind}`)}
                aria-invalid={wrong || undefined}
                aria-describedby={problemId}
                value={end.n}
                onChange={(event) => setNumber(Number(event.target.value))}
                className={cx(fieldClasses, end.kind === 'half' ? 'min-w-0 flex-1' : 'w-24')}
              >
                {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {end.kind === 'half'
                      ? tPlayer('units.half', {
                          number: number(n),
                          hizb: number(Math.ceil(n / 2)),
                          half: n % 2 === 1 ? 'first' : 'second',
                        })
                      : number(n)}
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
        {plan.set && here && (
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
        {row('start')}
        {row('end')}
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
      <SegmentedControl<WhenEnded>
        legend={t('endingLegend')}
        showLegend
        name={`${id}-ending`}
        value={plan.ending}
        onChange={(ending) => chooseEnding(plan, ending)}
        options={[
          { value: 'stop', label: t('endings.stop') },
          { value: 'repeat', label: t('endings.repeat') },
          { value: 'continue', label: t('endings.continue') },
        ]}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="primary"
          onClick={onPlay}
          disabled={Boolean(problem) || !using}
          aria-describedby={`${id}-summary`}
        >
          <Play aria-hidden="true" strokeWidth={1.5} className="size-4" />
          {t('play')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onQueue} disabled={Boolean(problem) || !using}>
          <ListPlus aria-hidden="true" strokeWidth={1.5} className="size-4" />
          {t('addToQueue')}
        </Button>
      </div>
      <p role="status" className="sr-only">
        {spoken}
      </p>
    </section>
  );
}
