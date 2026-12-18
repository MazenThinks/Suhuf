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

/**
 * Elements that use the arrow keys themselves (fields, selects, sliders, radio groups, lists,
 * menus, tabs, media). A page-wide arrow-key shortcut leaves these alone.
 */
const OWNS_ARROWS = [
  'input',
  'textarea',
  'select',
  'audio',
  'video',
  '[contenteditable]:not([contenteditable="false"])',
  ...['listbox', 'slider', 'radiogroup', 'menu', 'menubar', 'tablist', 'grid', 'tree'].map(
    (role) => `[role="${role}"]`,
  ),
  '[role="combobox"]',
  '[role="spinbutton"]',
].join(', ');

/** True when the key event's target (or a container of it) uses the arrow keys itself. */
export function ownsArrowKeys(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(OWNS_ARROWS) !== null;
}
