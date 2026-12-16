'use client';

import { useSyncExternalStore } from 'react';
import { themeInitScript } from '@/lib/theme';

const subscribeNever = () => () => {};

/**
 * Sets the theme before the first paint. Only the copy in the server HTML can do
 * that: a script React creates in the browser never runs (and React warns about it).
 * So on a browser-only render, such as the root layout re-mounting after a language
 * switch, this renders nothing; ThemeToggle restores the theme in that case.
 */
export function ThemeScript() {
  const isBrowserRender = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  if (isBrowserRender) return null;
  // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script built from our own constants, no user input.
  return <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />;
}
