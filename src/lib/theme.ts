export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'suhuf.theme';

/**
 * Runs in <head> before the first paint, so the page never flashes the wrong theme.
 * Uses the visitor's saved choice, otherwise the system setting.
 * Keep it in step with `resolveTheme` below.
 */
export const themeInitScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){}})()`;

export function resolveTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Storage can be unavailable (private mode, blocked cookies); fall back to the system.
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

const listeners = new Set<() => void>();

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAppliedTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

/** Sets the theme on <html>; with `save`, remembers it as the visitor's choice. */
export function applyTheme(theme: Theme, { save = false }: { save?: boolean } = {}): void {
  document.documentElement.dataset.theme = theme;
  if (save) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Not saved; the choice still applies to this page.
    }
  }
  for (const listener of listeners) listener();
}
