'use client';

import { type RefObject, useLayoutEffect } from 'react';
import { clearParagraph, justifyParagraphs } from '@/lib/mushaf-lines';

/**
 * Keeps Mushaf flow's lines filled (lib/mushaf-lines): when a paragraph is first drawn, when its
 * words change, when its width or the text size changes, when a Quran face arrives late (the face
 * that draws two rare marks, U+06EA and U+06EB, loads only when one is on the page) and when the
 * reader chooses another face. Only paragraphs on or near the screen (within a screen's height) are
 * filled, all together before the next paint; the others as they come near. Filling never moves a
 * word to another line, so a paragraph filled late changes nothing around it.
 */

const watched = new Set<HTMLElement>();
const due = new Set<HTMLElement>();
const near = new Set<Element>();
const filled = new WeakSet<HTMLElement>();
const sizes = new WeakMap<Element, string>();
let frame = 0;
let observers: { resize: ResizeObserver; view: IntersectionObserver } | null = null;

/** The default face, DigitalKhatt New Madina, has the Mushaf's lengthened letters. */
const lengthens = () => !document.documentElement.dataset.quranFont;

function fill() {
  frame = 0;
  const paragraphs = [...due].filter((paragraph) => near.has(paragraph));
  for (const paragraph of paragraphs) due.delete(paragraph);
  if (paragraphs.length > 0) justifyParagraphs(paragraphs, lengthens());
  for (const paragraph of paragraphs) filled.add(paragraph);
  // Filled for another width or size, and not near: plain until it is (its old fill could move
  // words to other lines there).
  for (const paragraph of due) {
    if (filled.delete(paragraph)) clearParagraph(paragraph);
  }
}

function schedule(paragraphs: Iterable<HTMLElement>) {
  for (const paragraph of paragraphs) due.add(paragraph);
  if (frame === 0) frame = requestAnimationFrame(fill);
}

function observe() {
  if (observers) return observers;
  const resize = new ResizeObserver((entries) => {
    const changed: HTMLElement[] = [];
    for (const entry of entries) {
      // Its width or its text size, not its height (which filling never changes).
      const key = `${Math.round(entry.contentRect.width)}/${getComputedStyle(entry.target).fontSize}`;
      if (sizes.get(entry.target) === key) continue;
      sizes.set(entry.target, key);
      changed.push(entry.target as HTMLElement);
    }
    if (changed.length > 0) schedule(changed);
  });
  const view = new IntersectionObserver(
    (entries) => {
      let coming = false;
      for (const entry of entries) {
        if (!entry.isIntersecting) near.delete(entry.target);
        else {
          near.add(entry.target);
          coming ||= due.has(entry.target as HTMLElement);
        }
      }
      if (coming) schedule([]);
    },
    { rootMargin: '100% 0px' },
  );
  // A Quran face that arrives late (not the interface's own fonts).
  document.fonts?.addEventListener('loadingdone', (event) => {
    const first = watched.values().next().value;
    const faces = first ? getComputedStyle(first).fontFamily : '';
    if ((event as FontFaceSetLoadEvent).fontfaces.some((face) => faces.includes(face.family))) {
      schedule(watched);
    }
  });
  new MutationObserver(() => schedule(watched)).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-quran-font'],
  });
  observers = { resize, view };
  return observers;
}

/** Fills the lines of the paragraph in `ref`; `words` changes when its words do. */
export function useMushafLines(ref: RefObject<HTMLElement | null>, words: unknown) {
  useLayoutEffect(() => {
    const paragraph = ref.current;
    if (!paragraph) return;
    const { resize, view } = observe();
    watched.add(paragraph);
    resize.observe(paragraph);
    view.observe(paragraph);
    return () => {
      watched.delete(paragraph);
      due.delete(paragraph);
      near.delete(paragraph);
      resize.unobserve(paragraph);
      view.unobserve(paragraph);
      sizes.delete(paragraph);
    };
  }, [ref]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: new words are filled again.
  useLayoutEffect(() => {
    if (ref.current) schedule([ref.current]);
  }, [ref, words]);
}
