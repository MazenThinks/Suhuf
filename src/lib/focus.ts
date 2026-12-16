/**
 * Moves focus to an element without moving the page under the reader.
 *
 * A plain `focus()` (or `scrollIntoView()`) on an element inside a sticky column scrolls the
 * document to where that column would sit if it did not stick: on a long Mushaf page, that throws
 * the reader back pages. Here the element's own scrolling containers (a column, its list, a drawer)
 * move, only as far as they must; the document moves only if the element is still off screen.
 */
export function focusInPlace(element: HTMLElement | null | undefined) {
  if (!element) return;
  element.focus({ preventScroll: true });
  revealInPlace(element);
}

/** Brings an element into view through its scrolling containers, the document last. */
export function revealInPlace(element: HTMLElement) {
  for (
    let node = element.parentElement;
    node && node !== document.body && node !== document.documentElement;
    node = node.parentElement
  ) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY !== 'auto' && overflowY !== 'scroll') continue;
    if (node.scrollHeight <= node.clientHeight) continue;
    const box = element.getBoundingClientRect();
    const view = node.getBoundingClientRect();
    if (box.top < view.top) node.scrollTop -= view.top - box.top;
    else if (box.bottom > view.bottom) {
      node.scrollTop += Math.min(box.bottom - view.bottom, box.top - view.top);
    }
  }
  const box = element.getBoundingClientRect();
  if (box.top < 0 || box.bottom > window.innerHeight) element.scrollIntoView({ block: 'nearest' });
}
