import {
  rangeSelection,
  selectionItems,
  selectionSegments,
  unplayableSegments,
} from '@/lib/audio/scope';
import type { AyahSpan } from '@/lib/ayah-selection';
import type { Recitation } from '@/lib/reciters';
import type { Catalog } from '@/lib/use-catalog';
import { withEngine } from '@/stores/player';
import { setRange } from '@/stores/range';

/**
 * Plays these Ayahs, and only these, from their beginning: with the listener's recording, or the
 * nearest one that can play them exactly. They become the player's range, so the player shows, and
 * repeats, what was asked for. Returns the recording that plays them; null when none can.
 */
export function playAyahs(
  catalog: Catalog,
  saved: string | null,
  { from, to }: AyahSpan,
): { using: Recitation; other: boolean } | null {
  const start = { kind: 'ayah', surah: from[0], ayah: from[1] } as const;
  const end = { kind: 'ayah', surah: to[0], ayah: to[1] } as const;
  const selection = rangeSelection(start, end);
  if (!selection) return null;
  const segments = selectionSegments(selection);
  const chosen = catalog.resolveRecitation(saved);
  const using =
    unplayableSegments(chosen, segments).length === 0
      ? chosen
      : catalog.recitationForSelection(chosen, segments);
  if (!using) return null;
  withEngine((engine) => engine.playItems(selectionItems(using, selection)));
  setRange(start, end);
  return { using, other: using !== chosen };
}
