'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useShallow } from 'zustand/react/shallow';
import { say } from '@/components/ui/toast';
import type { Locale } from '@/i18n/routing';
import {
  itemRange,
  type RangeEnd,
  type RangeKind,
  rangeFrom,
  rangeSelection,
  rangeToEnd,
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
import { useRange } from '@/stores/range';
import { useWorkspace } from '@/stores/workspace';

/** What the player's range would play now, and with which recording (spec §4.4). */
export type RangePlan = {
  /** Where the reader is; else the Ayah being recited; null: nowhere (no reader, nothing played). */
  here: Place | null;
  /** The listener set this range; else it runs from `here` to the end of its Surah. */
  set: boolean;
  /** The range's Division: its ends' kind, or "End of Quran". */
  kind: RangeKind;
  /** It starts at `here` and moves with it: the listener's own range ("End of Quran") too. */
  follows: boolean;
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
};

/**
 * The player's range as it stands: the one the listener set (stores/range.ts), else the reader's
 * place to the end of its Surah. `fallback` is where the reader is before it has said so.
 */
export function useRangePlan(catalog: Catalog | null, fallback?: Place): RangePlan {
  const set = useRange((s) => s.set);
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
  const saved = usePreferences((s) => s.recitation);
  const here: Place | null = place
    ? [place.surah, place.ayah]
    : playing
      ? [playing.surah, playing.ayah]
      : (fallback ?? null);
  const ends =
    set === 'toEnd' ? (here ? rangeToEnd(here) : null) : (set ?? (here ? rangeFrom(here) : null));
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
    kind: set === 'toEnd' ? 'toEnd' : (ends?.from.kind ?? 'ayah'),
    follows: set === null || set === 'toEnd',
    from: ends?.from ?? null,
    to: ends?.to ?? null,
    selection,
    segments,
    chosen,
    using,
    blocked,
  };
}

/** The queue items the range plays now; null when it can't (refused, or no recording can). */
export const rangeItems = (plan: RangePlan) =>
  plan.using && plan.selection ? selectionItems(plan.using, plan.selection) : null;

/**
 * Playing the range: from its start, or (`at`) carrying on with the Ayah being recited when the
 * range still holds it; `autoplay` false loads it paused. It says so when another recording recites
 * it, or when none can; false while the catalog loads (nothing happens yet).
 */
export function useRangeActions(plan: RangePlan) {
  const t = useTranslations('Range');
  const locale = useLocale() as Locale;
  const play = (options: { at?: Place; autoplay?: boolean } = {}): boolean => {
    const { chosen, using } = plan;
    if (!chosen) return false;
    // Its end before its start (a number out of range is never set): the range says so too.
    if (!plan.selection) {
      say(t('order'));
      return true;
    }
    const items = rangeItems(plan);
    if (!using || !items) {
      say(t('noRecording'));
      return true;
    }
    withEngine((engine) => engine.playItems(items, options));
    if (using !== chosen) say(t('other', { reciter: using.reciter[locale] }));
    return true;
  };
  return { play };
}
