import type { Page } from '@playwright/test';

/**
 * A finger's own path on a touch screen, from one point to another in about ten frames, as the
 * browser's input: it scrolls, swipes and stops as touch does (Playwright's touchscreen only taps).
 * Let go while moving it is a flick, which carries on; with `rest`, it stops first.
 */
export async function finger(
  page: Page,
  [x0, y0]: readonly [number, number],
  [x1, y1]: readonly [number, number],
  { steps = 10, rest = false } = {},
) {
  const session = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  await touch('touchStart', { x: x0, y: y0 });
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', { x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps });
    await page.waitForTimeout(12);
  }
  for (let i = 0; rest && i < 10; i++) {
    await touch('touchMove', { x: x1 + (i % 2), y: y1 });
    await page.waitForTimeout(16);
  }
  await touch('touchEnd');
  await session.detach();
}
