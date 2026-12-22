import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Waits until the page is at rest: no running animation or transition (endless ones aside) and
 * the page not scrolling (the reader's glide toward the recited Ayah, `lib/glide.ts`, moves it
 * frame by frame for about a second, and the header and the player bar answer a scroll with fades
 * of their own).
 */
async function atRest(page: Page) {
  let last = Number.NaN;
  await expect
    .poll(
      async () => {
        const { moving, y } = await page.evaluate(() => ({
          moving: document
            .getAnimations()
            .some(
              (animation) =>
                animation.playState === 'running' &&
                animation.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY,
            ),
          y: window.scrollY,
        }));
        const still = !moving && y === last;
        last = y;
        return still;
      },
      { intervals: [100], timeout: 10_000 },
    )
    .toBe(true);
}

/**
 * Runs axe (WCAG 2.2 AA) on the page and expects no violations. Waits first for the page to be at
 * rest: axe reads colors as painted, so text caught mid-fade (the one-Ayah mode fades each Ayah in,
 * the player bar fades as it opens and recedes) would be reported as low contrast. A transition
 * that starts while axe runs makes the result unreliable in the same way, so then axe runs again,
 * once the page is at rest (at most twice more).
 */
export async function expectNoAxeViolations(page: Page) {
  for (let attempt = 0; ; attempt++) {
    await atRest(page);
    await page.evaluate(() => {
      const state = window as unknown as { axeMoved: boolean; axeStop: () => void };
      state.axeMoved = false;
      const mark = () => {
        state.axeMoved = true;
      };
      document.addEventListener('transitionrun', mark, true);
      document.addEventListener('animationstart', mark, true);
      state.axeStop = () => {
        document.removeEventListener('transitionrun', mark, true);
        document.removeEventListener('animationstart', mark, true);
      };
    });
    const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    const moved = await page.evaluate(() => {
      const state = window as unknown as { axeMoved: boolean; axeStop: () => void };
      state.axeStop();
      return state.axeMoved;
    });
    if (moved && results.violations.length > 0 && attempt < 2) continue;
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    return;
  }
}
