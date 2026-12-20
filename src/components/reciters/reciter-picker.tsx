'use client';

import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useRef, useState } from 'react';
import { SheikhList } from '@/components/reciters/sheikh-list';
import { SegmentedControl } from '@/components/ui/segmented';
import { SkeletonLines } from '@/components/ui/skeleton';
import { say } from '@/components/ui/toast';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { cx } from '@/lib/cx';
import { focusInPlace } from '@/lib/focus';
import { formatNumber, surahName } from '@/lib/format';
import { coversSurah, type Recitation } from '@/lib/reciters';
import {
  followingIn,
  preferredRecording,
  recordingNames,
  type Sheikh,
  sheikhsOf,
} from '@/lib/sheikhs';
import { surahs } from '@/lib/surah-list';
import { useCatalog } from '@/lib/use-catalog';
import { usePreferences } from '@/stores/preferences';
import { chooseRecitation } from '@/stores/workspace';

const FOLLOW_KEYS = {
  exact: 'followExact',
  start: 'followStart',
  none: 'followNone',
} as const;

/**
 * Choosing who recites (spec §4.3), in the floating bar's expanded controls (the owner's ninth
 * pass, 2026-12-20, in place of the Reciters column) and on the Surah index. The Sheikh the reader
 * listens to, with a link to their page; the choice between their recordings of this Surah
 * (Murattal, Mujawwad…) and how the chosen one is followed; and behind "Change reciter", every
 * Sheikh by name, with a search, the one chosen pinned first (the owner's tenth pass: all of them,
 * those without this Surah marked so). Without a Surah (the index), every Sheikh and all their
 * recordings, the list open.
 *
 * The choice is saved on this device and is what the range plays; if this Surah is playing, it
 * switches there too, keeping the place when it can (chooseRecitation).
 */
export function ReciterPicker({ surah }: { surah: number | null }) {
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
  const touched = useRef(false);
  // In a Surah the list waits behind "Change reciter"; on the index, where there is nothing else,
  // it is open.
  const [choosing, setChoosing] = useState(surah === null);

  // Every Sheikh, for the list; and those with this Surah, with only their recordings of it.
  const sheikhs = useMemo(() => (catalog ? sheikhsOf(catalog.recitations) : null), [catalog]);
  const here = useMemo(
    () => (catalog && surah !== null ? sheikhsOf(catalog.recitations, surah) : sheikhs),
    [catalog, surah, sheikhs],
  );
  const missing = useMemo(() => {
    if (!sheikhs || !here || here === sheikhs) return undefined;
    const has = new Set(here.map((s) => s.code));
    return new Set(sheikhs.filter((s) => !has.has(s.code)).map((s) => s.code));
  }, [sheikhs, here]);
  // The recording chosen, and the one heard here: the same, unless it lacks this Surah.
  const chosen = catalog ? catalog.resolveRecitation(saved) : null;
  const recitation = catalog ? catalog.recitationFor(saved, surah) : null;
  const sheikh = chosen ? (sheikhs?.find((s) => s.code === chosen.reciter.code) ?? null) : null;
  const sheikhHere =
    sheikh && recitation?.reciter.code === sheikh.code
      ? (here?.find((s) => s.code === sheikh.code) ?? null)
      : null;
  const names = useMemo(() => recordingNames(sheikhHere?.recordings ?? []), [sheikhHere]);

  if (!catalog || !sheikhs || !recitation || !chosen) {
    return <SkeletonLines label={tStates('loading')} widths={['60%', '100%']} />;
  }

  const nameOf = (s: { ar: string; en: string }) => (locale === 'ar' ? s.ar : s.en);
  const meta = surah !== null ? surahs[surah - 1] : undefined;
  /** "{Sheikh} has no recording of Surah X, so {other} recites it here." */
  const notHere = (who: { ar: string; en: string }) =>
    meta
      ? t('reciterNotHere', {
          reciter: nameOf(who),
          surah: surahName(meta, locale),
          other: recitation.reciter[locale],
        })
      : '';
  const following = surah !== null && sheikhHere ? followingIn(recitation, surah) : null;
  const choose = (next: Recitation) => chooseRecitation(next, surah);

  const pick = (picked: Sheikh) => {
    const next =
      surah === null
        ? (picked.recordings.find((r) => r.style === recitation.style) ?? picked.recordings[0])
        : (preferredRecording(picked, surah, recitation.style) ??
          picked.recordings.find((r) => r.style === recitation.style) ??
          picked.recordings[0]);
    if (!next) return;
    choose(next);
    // Chosen for every Surah they recite; where they don't, said so (another recites it here).
    const absent = surah !== null && !coversSurah(next, surah);
    say(
      absent && meta
        ? t('reciterNotHere', {
            reciter: nameOf(picked),
            surah: surahName(meta, locale),
            other: catalog.recitationFor(next.code, surah).reciter[locale],
          })
        : t('reciterChosen', { reciter: nameOf(picked) }),
    );
    // In a Surah the list closes again; focus goes to the recording to choose, if there is one,
    // else back to the button that opened the list.
    if (surah !== null) setChoosing(false);
    const choices =
      surah === null
        ? picked.recordings
        : (here?.find((s) => s.code === picked.code)?.recordings ?? []);
    if (choices.length > 1) {
      requestAnimationFrame(() =>
        focusInPlace(recordingRef.current?.querySelector<HTMLInputElement>('input:checked')),
      );
    } else if (surah !== null) requestAnimationFrame(() => focusInPlace(toggleRef.current));
  };

  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-2">
      <h3 id={`${id}-heading`} className="text-sm font-semibold">
        {t('currentReciter')}
      </h3>
      {sheikh && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 flex-1">
            {locale === 'ar' ? sheikh.ar : <bdi lang="en">{sheikh.en}</bdi>}
          </p>
          <div className="flex items-center gap-1">
            <Link
              href={`/reciters/${sheikh.code}`}
              aria-label={t('reciterPage')}
              title={t('reciterPage')}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-paper-sunken hover:text-ink"
            >
              <ArrowUpRight
                aria-hidden="true"
                strokeWidth={1.5}
                className="size-5 rtl:-scale-x-100"
              />
            </Link>
            {surah !== null && (
              <button
                ref={toggleRef}
                type="button"
                aria-expanded={choosing}
                aria-controls={`${id}-list`}
                onPointerDown={(event) => {
                  touched.current = event.pointerType === 'touch';
                }}
                onClick={() => {
                  // Opened, the search takes focus, except after a tap: on a phone the keyboard
                  // would cover the list.
                  if (!choosing && !touched.current) {
                    requestAnimationFrame(() => focusInPlace(searchRef.current));
                  }
                  touched.current = false;
                  setChoosing((open) => !open);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-control border border-rule ps-3 pe-2 text-sm text-ink transition-colors duration-150 hover:bg-paper-sunken aria-expanded:bg-paper-sunken"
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
            )}
          </div>
        </div>
      )}
      {/* Chosen, without this Surah: who recites it here instead. */}
      {sheikh && !sheikhHere && surah !== null && (
        <p className="text-sm text-ink-muted">{notHere(sheikh)}</p>
      )}
      {sheikhHere && sheikhHere.recordings.length > 1 && (
        <div ref={recordingRef}>
          <SegmentedControl<string>
            legend={tReader('recordingLegend')}
            name={`${id}-recording`}
            value={recitation.code}
            onChange={(code) => {
              const next = sheikhHere.recordings.find((r) => r.code === code);
              if (next) choose(next);
            }}
            options={sheikhHere.recordings.map((r) => {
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
      {choosing && (
        // A fixed height: the list scrolls inside it, under its search.
        <div
          id={`${id}-list`}
          className="flex h-[22rem] flex-col overflow-hidden rounded-control border border-rule bg-paper"
        >
          <h4 className="sr-only">{t('allReciters')}</h4>
          <SheikhList
            sheikhs={sheikhs}
            current={sheikh?.code ?? null}
            missing={missing}
            onPick={pick}
            searchRef={searchRef}
          />
        </div>
      )}
    </section>
  );
}
