'use client';

import { Moon, Sun } from 'lucide-react';
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { applyTheme, getAppliedTheme, resolveTheme, subscribeTheme } from '@/lib/theme';

export function ThemeToggle({ label }: { label: string }) {
  // null while rendering on the server and during hydration: the theme is only known in the browser.
  const theme = useSyncExternalStore(subscribeTheme, getAppliedTheme, () => null);

  // Re-mounting the root layout (a language switch) resets the attributes of <html>.
  // Put the theme back before the browser paints.
  useLayoutEffect(() => {
    if (!document.documentElement.dataset.theme) applyTheme(resolveTheme());
  }, []);

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={theme === null ? undefined : theme === 'dark'}
      onClick={() => applyTheme(getAppliedTheme() === 'dark' ? 'light' : 'dark', { save: true })}
      className="inline-flex size-10 items-center justify-center rounded-control text-ink-muted transition-colors duration-150 hover:bg-paper-sunken hover:text-ink"
    >
      {/* The icon follows the theme through CSS, so it is right before hydration too. */}
      <Moon aria-hidden="true" strokeWidth={1.5} className="size-5 dark:hidden" />
      <Sun aria-hidden="true" strokeWidth={1.5} className="hidden size-5 dark:block" />
    </button>
  );
}
