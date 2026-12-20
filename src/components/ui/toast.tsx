'use client';

import { useSyncExternalStore } from 'react';

/**
 * Short confirmations ("Added to the queue"): one polite status region for the whole site, in the
 * locale layout, so screen readers hear them and a message survives the component that sent it.
 * Shown above the player and the phone's section bar. Any component calls `say`.
 */

const TOAST_MS = 4000;

type Toast = { text: string; key: number } | null;
let current: Toast = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function emit(next: Toast) {
  current = next;
  for (const listener of listeners) listener();
}

export function say(text: string) {
  clearTimeout(timer);
  emit({ text, key: Date.now() });
  timer = setTimeout(() => emit(null), TOAST_MS);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function ToastRegion() {
  const toast = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  return (
    <div
      role="status"
      data-toast
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4"
      style={{ bottom: 'calc(var(--player-height, 0px) + var(--tabbar-height) + 1.5rem)' }}
    >
      {toast && (
        <span
          key={toast.key}
          className="rounded-full bg-ink px-4 py-2 text-sm text-paper shadow-float"
        >
          {toast.text}
        </span>
      )}
    </div>
  );
}
