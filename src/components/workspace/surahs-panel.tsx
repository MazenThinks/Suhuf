'use client';

import { Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { SurahCalligraphy } from '@/components/quran/surah-banner';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { SegmentedControl } from '@/components/ui/segmented';
import { Link } from '@/i18n/navigation';
import { cx } from '@/lib/cx';
import {
  ayahCountOf,
  type Place,
  type Unit,
  unitBounds,
  unitCount,
  unitOf,
  unitStart,
} from '@/lib/divisions';
import { focusInPlace } from '@/lib/focus';
import { formatNumber, surahName } from '@/lib/format';
import { type SurahType, surahs } from '@/lib/surah-list';
import { matchesSurah, parseSurahQuery, type SurahQuery } from '@/lib/surah-search';
import { closeDrawer, type SurahTab, useWorkspace } from '@/stores/workspace';

type Filter = 'all' | SurahType;
type DivisionTab = Exclude<SurahTab, 'surahs'>;

/** What each division tab lists. The Hizb tab lists half Hizb, so either half can be reached. */
const TAB_UNITS: Record<DivisionTab, Unit> = { juz: 'juz', hizb: 'half', page: 'page' };

/** A division as a row: where Tanzil begins and ends it, its page and its Juz'. */
type Division = { n: number; start: Place; end: Place; page: number; juz: number };

function divisionsOf(unit: Unit): Division[] {
  const rows: Division[] = [];
  for (let n = 1; n <= unitCount(unit); n++) {
    const bounds = unitBounds(unit, n);
    if (!bounds) break;
    const [surah, ayah] = bounds.start;
    rows.push({
      n,
      start: bounds.start,
      end: bounds.end,
      page: unitOf('page', surah, ayah),
      juz: unitOf('juz', surah, ayah),
    });
  }
  return rows;
}

/** Half Hizb n is in Hizb ⌈n/2⌉; the other lists number their divisions themselves. */
const shownNumber = (unit: Unit, n: number) => (unit === 'half' ? Math.ceil(n / 2) : n);

/**
 * Whether a division answers a search: its number ("5": Hizb 5, both halves), the division that
 * holds a reference ("2:255"), or every division with Ayahs of a Surah found by name.
 */
function matchesDivision(
  unit: Unit,
  division: Division,
  query: SurahQuery,
  named: ReadonlySet<number>,
): boolean {
  switch (query.kind) {
    case 'all':
      return true;
    case 'number':
      if (query.ayah === null) return shownNumber(unit, division.n) === query.surah;
      return (
        query.ayah >= 1 &&
        query.ayah <= ayahCountOf(query.surah) &&
        unitOf(unit, query.surah, query.ayah) === division.n
      );
    case 'text':
      for (let s = division.start[0]; s <= division.end[0]; s++) if (named.has(s)) return true;
      return false;
  }
}

/** Where a division's link lands: the head of its page if it begins one, else its first Ayah. */
function divisionHash(division: Division): string {
  const pageStart = unitStart('page', division.page);
  return pageStart?.[0] === division.start[0] && pageStart[1] === division.start[1]
    ? `page-${division.page}`
    : `ayah-${division.start[0]}-${division.start[1]}`;
}

/**
 * Every row of every list (Surahs, Juz', Hizb, pages): at least 40px, centred on the Surah's
 * calligraphy, its focus ring drawn inside (the row is a contained box, globals.css .surah-row,
 * which would clip one drawn outside). The marked row also reads in semibold, so it never depends
 * on color alone.
 */
const surahRowClasses =
  'flex min-h-10 items-center gap-3 rounded-control px-3 py-1.5 max-[22rem]:gap-2 max-[22rem]:px-2 max-[22rem]:text-sm transition-colors duration-150 hover:bg-paper-sunken focus-visible:-outline-offset-2 aria-[current]:bg-accent-soft aria-[current]:font-semibold aria-[current]:text-accent';

/**
 * A Surah's title in a row, as its header draws it, compact (the owner's tenth and eleventh
 * passes): the King Fahd Complex's calligraphy, after an en dash in English (the English name
 * comes first). One scheme in every list of the panel; decoration, hidden from screen readers.
 */
function RowTitle({ surah, english }: { surah: number; english: boolean }) {
  return (
    <span aria-hidden="true" className="surah-row-title">
      {english && <span className="text-ink-muted">–</span>}
      <SurahCalligraphy surah={surah} />
    </span>
  );
}

/**
 * The workspace's Surahs panel (spec §4.1), in its column or its drawer: one search over four
 * lists. The Surahs (by name, number or reference; Makki or Madani), and where each Juz', Hizb
 * (and its second half) and Mushaf page begins, from Tanzil's metadata. The Surah, Juz', half
 * Hizb and page the reader is at are marked and kept in view. A Surah opens its route; a division
 * or an Ayah is a place in the Mushaf already open, which the reader goes to. Loaded on demand.
 */
export default function SurahsPanel({
  current,
  inDrawer = false,
}: {
  /** The Surah being read. */
  current: number | null;
  inDrawer?: boolean;
}) {
  const t = useTranslations('QuranIndex');
  const tw = useTranslations('Workspace');
  const ts = useTranslations('Surah');
  const locale = useLocale();
  const id = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const tab = useWorkspace((s) => s.surahsTab);
  const place = useWorkspace((s) => s.place);
  const focusRequest = useWorkspace((s) => s.focusRequest);
  const number = (n: number) => formatNumber(n, locale);

  useEffect(() => {
    if (focusRequest !== 'surahs') return;
    focusInPlace(searchRef.current);
    useWorkspace.setState({ focusRequest: null });
  }, [focusRequest]);

  const unit = tab === 'surahs' ? null : TAB_UNITS[tab];
  const divisions = useMemo(() => (unit ? divisionsOf(unit) : []), [unit]);
  const hereIn = unit && place ? unitOf(unit, place.surah, place.ayah) : null;

  // Keep the open Surah (or the reader's division) in view inside the list, without scrolling the
  // page itself.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new list or place moves the row.
  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('[aria-current]');
    if (!list || !row) return;
    // Measured from the list (a Surah row is a contained box: offsetTop would be within its row).
    const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = top - list.clientHeight / 3;
    }
  }, [current, tab, hereIn]);

  const parsed = parseSurahQuery(query);
  const visible = surahs.filter(
    (surah) => matchesSurah(surah, parsed) && (filter === 'all' || surah.type === filter),
  );
  const named = new Set(
    parsed.kind === 'text'
      ? surahs.filter((s) => matchesSurah(s, parsed)).map((s) => s.number)
      : [],
  );
  const shown = unit ? divisions.filter((d) => matchesDivision(unit, d, parsed, named)) : [];
  const count = unit ? shown.length : visible.length;
  const reference =
    !unit && parsed.kind === 'number' && parsed.ayah !== null && visible.length === 1
      ? parsed
      : null;
  const referenced = reference && surahs[reference.surah - 1];
  const onNavigate = inDrawer ? closeDrawer : undefined;

  /**
   * A place in the Mushaf: move there by its hash, which the reader follows on whichever of its
   * routes is open (a Link to the same page would not tell it). The link itself names the Surah's
   * route, for opening in a new tab.
   */
  const jump = (event: MouseEvent, hash: string) => {
    onNavigate?.();
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (window.location.hash === `#${hash}`) {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } else window.location.hash = hash;
  };

  const surahList = (
    <ul>
      {visible.map((surah) => (
        // surah-row: drawn (and its calligraphy fetched) only near the list's visible part.
        <li key={surah.number} className="surah-row">
          <Link
            href={`/quran/${surah.number}`}
            aria-current={surah.number === current ? 'page' : undefined}
            onClick={onNavigate}
            className={surahRowClasses}
          >
            <span className="w-7 shrink-0 text-center text-sm text-ink-muted tabular-nums">
              {number(surah.number)}
            </span>
            {/* The calligraphy is decoration, so the link is named by the text beside it: in
                Arabic for screen readers only; in English the English name, shown first. */}
            {locale === 'ar' ? (
              <span className="sr-only">{surah.name}</span>
            ) : (
              <span className="min-w-0 truncate">{surah.transliteration}</span>
            )}
            <RowTitle surah={surah.number} english={locale !== 'ar'} />
          </Link>
        </li>
      ))}
    </ul>
  );

  const divisionRow = (d: Division, u: Unit) => {
    const [surah, ayah] = d.start;
    const meta = surahs[surah - 1];
    const hash = divisionHash(d);
    let label: ReactNode;
    if (u === 'juz') label = ts('juz', { number: number(d.n) });
    else if (u === 'page') {
      label = (
        <>
          <span aria-hidden="true">{number(d.n)}</span>
          <span className="sr-only">{ts('page', { number: number(d.n) })}</span>
        </>
      );
    } else if (d.n % 2 === 1) label = tw('hizbLabel', { number: number(shownNumber(u, d.n)) });
    else {
      label = (
        <>
          <span aria-hidden="true" className="ps-3">
            ½
          </span>
          <span className="sr-only">
            {tw('secondHalf', { number: number(shownNumber(u, d.n)) })}
          </span>
        </>
      );
    }
    return (
      <li key={d.n} className="surah-row">
        <Link
          href={`/quran/${surah}/#${hash}`}
          aria-current={hereIn === d.n ? 'location' : undefined}
          onClick={(event) => jump(event, hash)}
          className={surahRowClasses}
        >
          <span
            className={
              u === 'page'
                ? 'w-9 shrink-0 text-center text-sm text-ink-muted tabular-nums'
                : 'w-14 shrink-0 whitespace-nowrap text-sm font-semibold'
            }
          >
            {label}
            {/* In the drawer its page goes under it: the Surah's name needs the row's width. */}
            {u !== 'page' && (
              <span
                aria-hidden="true"
                className="block text-xs font-normal text-ink-muted tabular-nums md:hidden"
              >
                {tw('pageShort', { number: number(d.page) })}
              </span>
            )}
          </span>
          {/* Where it begins: the Surah's title as the Surah rows draw it, then its Ayah. */}
          <span aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-2">
            {locale !== 'ar' && <span className="min-w-0 truncate">{meta?.transliteration}</span>}
            <RowTitle surah={surah} english={locale !== 'ar'} />
            <span className="shrink-0 text-sm text-ink-muted">{number(ayah)}</span>
          </span>
          {u !== 'page' && (
            <span
              aria-hidden="true"
              className="shrink-0 text-sm text-ink-muted tabular-nums max-md:hidden"
            >
              {tw('pageShort', { number: number(d.page) })}
            </span>
          )}
          <span className="sr-only">
            {tw('beginsAt', {
              surah: meta ? surahName(meta, locale) : String(surah),
              ayah: number(ayah),
            })}
            {u !== 'page' && tw('onPage', { page: number(d.page) })}
          </span>
        </Link>
      </li>
    );
  };

  let list: ReactNode;
  if (count === 0) {
    list = (
      <div className="px-1">
        <Notice
          kind="empty"
          action={
            <Button
              size="sm"
              onClick={() => {
                setQuery('');
                setFilter('all');
                focusInPlace(searchRef.current);
              }}
            >
              {t('clear')}
            </Button>
          }
        >
          {unit
            ? tw('divisionEmpty', { query: query.trim() })
            : t('empty', { query: query.trim() })}
        </Notice>
      </div>
    );
  } else if (!unit) list = surahList;
  else if (unit === 'juz') list = <ul>{shown.map((d) => divisionRow(d, unit))}</ul>;
  else {
    // Half Hizb and pages, under the Juz' they begin in.
    const groups = new Map<number, Division[]>();
    for (const d of shown) groups.set(d.juz, [...(groups.get(d.juz) ?? []), d]);
    list = [...groups].map(([juz, rows]) => {
      const headingId = `${id}-${tab}-juz-${juz}`;
      return (
        <section key={headingId} aria-labelledby={headingId} className="mb-2">
          <h3
            id={headingId}
            className="sticky -top-2 z-10 bg-paper px-2 py-1 text-sm font-semibold text-accent"
          >
            {ts('juz', { number: number(juz) })}
          </h3>
          <ul>{rows.map((d) => divisionRow(d, unit))}</ul>
        </section>
      );
    });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 border-b border-rule px-3 pt-3 pb-3">
        <SegmentedControl<SurahTab>
          legend={tw('tabsLegend')}
          fill
          name={`${id}-tab`}
          value={tab}
          onChange={(value) => useWorkspace.setState({ surahsTab: value })}
          options={[
            { value: 'surahs', label: tw('tabs.surahs') },
            { value: 'juz', label: tw('tabs.juz') },
            { value: 'hizb', label: tw('tabs.hizb') },
            { value: 'page', label: tw('tabs.page') },
          ]}
        />
        <div className="relative">
          <label htmlFor={`${id}-q`} className="sr-only">
            {unit ? tw(`searchDivision.${tab as DivisionTab}`) : t('searchLabel')}
          </label>
          <Search
            aria-hidden="true"
            strokeWidth={1.5}
            className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
          />
          <input
            ref={searchRef}
            id={`${id}-q`}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={unit ? tw(`searchDivision.${tab as DivisionTab}`) : t('searchPlaceholder')}
            aria-describedby={`${id}-hint`}
            autoComplete="off"
            spellCheck={false}
            className="h-10 w-full rounded-control border border-rule bg-paper-raised ps-10 pe-3 text-ink placeholder:text-ink-muted"
          />
          <p id={`${id}-hint`} className="sr-only">
            {unit ? tw('searchDivisionHint') : t('searchHint')}
          </p>
        </div>
        {!unit && (
          <SegmentedControl<Filter>
            legend={t('filterLegend')}
            fill
            name={`${id}-revelation`}
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: t('filterAll') },
              { value: 'Meccan', label: ts('meccan') },
              { value: 'Medinan', label: ts('medinan') },
            ]}
          />
        )}
        {/* The count matters only while narrowing the list: otherwise it is for screen readers. */}
        <p
          role="status"
          className={cx('text-sm text-ink-muted', !query.trim() && filter === 'all' && 'sr-only')}
        >
          {unit
            ? tw('divisionCount', { count, formatted: number(count) })
            : t('count', { count, formatted: number(count) })}
        </p>
        {reference && referenced && (
          <Link
            href={`/quran/${reference.surah}/#ayah-${reference.ayah}`}
            onClick={(event) => jump(event, `ayah-${reference.surah}-${reference.ayah}`)}
            className="touch-area block text-sm font-semibold text-accent underline underline-offset-4"
          >
            {t('goToAyah', {
              ayah: number(reference.ayah ?? 1),
              surah: surahName(referenced, locale),
            })}
          </Link>
        )}
      </div>

      <div ref={listRef} className="relative min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {list}
      </div>
      {tab === 'surahs' && (
        <p className="border-t border-rule px-4 py-2 text-sm">
          <Link
            href="/quran/surahs"
            onClick={onNavigate}
            className="touch-area inline-block text-accent underline underline-offset-4"
          >
            {tw('surahIndex')}
          </Link>
        </p>
      )}
    </div>
  );
}
