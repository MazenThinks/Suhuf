import type { Place } from '@/lib/divisions';
import { comparePlaces, placeOfId } from '@/lib/mushaf';

/** Whole Ayahs, from one place to another, that an action is for. */
export type AyahSpan = { from: Place; to: Place };

/** Said or drawn around an Ayah's words, not part of them: selecting only these selects nothing. */
const NOT_TEXT = '.sr-only, [aria-hidden="true"], button';

/** Whether a selection holds some of an Ayah's words (or its translation's), not only its edge. */
function holdsWords(range: Range, ayah: Element): boolean {
  const walker = document.createTreeWalker(ayah, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (!range.intersectsNode(node) || node.parentElement?.closest(NOT_TEXT)) continue;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (node.data.slice(start, end).trim() !== '') return true;
  }
  return false;
}

/**
 * The Ayahs a selection in the reader is in (the owner's twenty-first pass): from the first to the
 * last of which it holds any word, whole, since a highlight, a recitation and a share are all of
 * whole Ayahs. Null when it reaches outside the text (select all) or holds no word of an Ayah.
 */
export function selectedAyahs(selection: Selection | null, view: Element | null): AyahSpan | null {
  if (!selection || !view || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!view.contains(range.commonAncestorContainer)) return null;
  const touched = [...view.querySelectorAll('[id^="ayah-"]')].filter((element) =>
    range.intersectsNode(element),
  );
  const first = touched.find((element) => holdsWords(range, element));
  const last = touched.findLast((element) => holdsWords(range, element));
  const from = first && placeOfId(first.id);
  const to = last && placeOfId(last.id);
  if (!from || !to) return null;
  return comparePlaces(from, to) <= 0 ? { from, to } : { from: to, to: from };
}

export const sameSpan = (a: AyahSpan | null, b: AyahSpan | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    comparePlaces(a.from, b.from) === 0 &&
    comparePlaces(a.to, b.to) === 0);
