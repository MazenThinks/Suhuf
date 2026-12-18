'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useShallow } from 'zustand/react/shallow';
import { say } from '@/components/ui/toast';
import type { Locale } from '@/i18n/routing';
import type { WhenEnded } from '@/lib/audio/engine';
import {
  itemRange,
  type RangeEnd,
  rangeFrom,
  rangeSelection,
  type Selection,
  selectionItems,
  selectionSegments,
  unplayableSegments,
} from '@/lib/audio/scope';
import type { Place, Segment } from '@/lib/divisions';
import type { Recitation } from '@/lib/reciters';
import type { Catalog } from '@/lib/use-catalog';
import { currentItem, usePlayer, withEngine } from '@/stores/player';
import { usePreferences } from '@/stores/preferences';
import { setRangeEnding, setRangePlayed, useRange } from '@/stores/range';
import { useWorkspace } from '@/stores/workspace';

/** What the player's range would play now, and with which recording (spec §4.4). */
export type RangePlan = {
  /** Where the reader is; else the Ayah being recited; null: nowhere (no reader, nothing played). */
  here: Place | null;
  /** The listener set this range; else it runs from `here` to the end of its Surah. */
  set: boolean;
  from: RangeEnd | null;
  to: RangeEnd | null;
  /** null: an end does not exist, or the end comes before the start. */
  selection: Selection | null;
  /** The range's Ayahs, one segment per Surah. */
  segments: Segment[];
  /** The listener's recording; null while the catalog loads. */
  chosen: Recitation | null;
  /** The recording that plays it: the listener's if it can play every part exactly, else another. */
  using: Recitation | null;
  /** The first part the listener's recording can't play exactly. */
  blocked: Segment | undefined;
  /** The player's queue is this range, as it last played (nothing added, nothing moved). */
  current: boolean;
  /**
   * What happens after it: while it plays, as the player is set (repeat, "When the queue ends");
   * else as the listener chose; else a range they set plays once, and the reader's place plays on
   * as the player is set.
   */
  ending: WhenEnded;
};

/**
 * The player's range as it stands: the one the listener set (stores/range.ts), else the reader's
 * place to the end of its Surah. `fallback` is where the reader is before it has said so.
 */
export function useRangePlan(catalog: Catalog | null, fallback?: Place): RangePlan {
  const set = useRange((s) => s.set);
  const chosenEnding = useRange((s) => s.ending);
  const place = useWorkspace((s) => s.place);
  // The Ayah being recited, only where no reader says where it is (it changes every Ayah).
  const playing = usePlayer(
    useShallow((s) => {
      const item = place ? null : currentItem(s);
      return item
        ? { surah: item.surah, ayah: Math.max(1, s.current ?? itemRange(item).from) }
        : null;
    }),
  );
  const live = usePlayer(
    (s): WhenEnded => (s.repeat === 'surah' ? 'repeat' : s.autoAdvance ? 'continue' : 'stop'),
  );
  const played = useRange((s) => s.played);
  const current = usePlayer((s) => played !== null && s.queue === played);
  const saved = usePreferences((s) => s.recitation);
  const here: Place | null = place
    ? [place.surah, place.ayah]
    : playing
      ? [playing.surah, playing.ayah]
      : (fallback ?? null);
  const ends = set ?? (here ? rangeFrom(here) : null);
  const selection = ends ? rangeSelection(ends.from, ends.to) : null;
  const segments = selection ? selectionSegments(selection) : [];
  const chosen = catalog ? catalog.resolveRecitation(saved) : null;
  const blocked = chosen ? unplayableSegments(chosen, segments)[0] : undefined;
  const using =
    !catalog || !chosen || segments.length === 0
      ? null
      : blocked
        ? catalog.recitationForSelection(chosen, segments)
        : chosen;
  return {
    here,
    set: set !== null,
    from: ends?.from ?? null,
    to: ends?.to ?? null,
    selection,
    segments,
    chosen,
    using,
    blocked,
    current,
    ending: current ? live : (chosenEnding ?? (set ? 'stop' : live)),
  };
}

/** What happens after the range; while it plays, the player follows the choice at once. */
export function chooseEnding(plan: RangePlan, ending: WhenEnded) {
  setRangeEnding(ending);
  if (!plan.current) return;
  withEngine((engine) => {
    engine.setRepeat(ending === 'repeat' ? 'surah' : 'off');
    if (ending !== 'repeat') engine.setAutoAdvance(ending === 'continue');
  });
}

/**
 * Playing the range, or adding it to the queue. Each says so when another recording recites it,
 * or when none can; false while the catalog loads (nothing happens yet).
 */
export function useRangeActions(plan: RangePlan) {
  const t = useTranslations('Range');
  const locale = useLocale() as Locale;
  const run = (queue: boolean): boolean => {
    const { chosen, using, selection, ending } = plan;
    if (!chosen) return false;
    if (!using || !selection) {
      say(t('noRecording'));
      return true;
    }
    const items = selectionItems(using, selection);
    withEngine((engine) => {
      if (queue) return engine.enqueueItems(items);
      engine.playItems(items, ending);
      setRangePlayed(items);
    });
    if (using !== chosen) say(t('other', { reciter: using.reciter[locale] }));
    else if (queue) say(t('added'));
    return true;
  };
  return { play: () => run(false), queue: () => run(true) };
}
