'use client';

import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { SheikhList } from '@/components/reciters/sheikh-list';
import { SegmentedControl } from '@/components/ui/segmented';
import { SkeletonLines } from '@/components/ui/skeleton';
import { say } from '@/components/ui/toast';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { focusInPlace } from '@/lib/focus';
import { formatNumber } from '@/lib/format';
import type { Recitation } from '@/lib/reciters';
import {
  followingIn,
  preferredRecording,
  recordingNames,
  type Sheikh,
  sheikhsOf,
} from '@/lib/sheikhs';
import { useCatalog } from '@/lib/use-catalog';
import { usePreferences } from '@/stores/preferences';
import { chooseRecitation, closeDrawer, useWorkspace } from '@/stores/workspace';

const FOLLOW_KEYS = {
  exact: 'followExact',
  start: 'followStart',
  none: 'followNone',
} as const;

/**
 * The workspace's Reciters panel (spec §4.3), in its column or its drawer: the Sheikh the reader
 * listens to, with the choice between their recordings of this Surah (Murattal, Mujawwad…) and how
 * the chosen one is followed; every Sheikh by name behind "Change reciter". What plays is the
 * player's range (RangeEditor), in the floating bar. On the Surah index (no Surah), every Sheikh and
 * all their recordings. Loaded on demand, with the catalog.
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

  // Taller than the column (a short screen): the whole panel scrolls, and the list keeps a usable
  // height of its own.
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
