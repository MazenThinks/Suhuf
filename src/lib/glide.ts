/**
 * The page's own slide toward the Ayah being recited (the owner's sixteenth pass: a calmer follow
 * than the browser's smooth scroll, which is quick and starts and stops abruptly). The page moves
 * as a critically damped spring: it sets off gently, eases in without overshooting, and when the
 * next Ayah moves the target mid-way it carries on from the speed it has, with no jolt. About
 * 0.95s to come within 5% of a move, whatever its length; most of it in the first half.
 */

/** How quickly the spring settles, per second (5: within 5% in about 0.95s). */
export const GLIDE_RATE = 5;

/**
 * One step of a critically damped spring, exact for any `dt` (seconds): `x` the distance left to
 * the target (px), `v` the speed (px/s). From rest it never passes the target.
 */
export function springStep(x: number, v: number, dt: number, rate = GLIDE_RATE): [number, number] {
  const decay = Math.exp(-rate * dt);
  const a = v + rate * x;
  return [(x + a * dt) * decay, (v - rate * a * dt) * decay];
}

/** Where the page should be, as a distance from where it is now (px, down positive); null: gone. */
export type GlideTarget = () => number | null;

/** Input that is the reader's own scrolling (or a start of it): the glide gives way at once. */
const READER_INPUT = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * Slides the window toward a target that may move as it goes (a target is asked again every frame,
 * so text that moves above it, or the header sliding away, is followed). Stops when it arrives,
 * when the reader scrolls or touches, and when the page is scrolled by anything else: the glide
 * finds the page somewhere it didn't put it, and the target no longer where it was from there (a
 * scrollbar dragged). Where the browser moved the page with the text (scroll anchoring, as text
 * above changes size), the target is still as far away as it was: the glide carries on. `rebase`
 * tells it the page moved for a reason it should accept (the reader keeping its place as text
 * above changes size). `moved` hears of each step it takes.
 */
export function createGlide(moved: () => void = () => {}) {
  let frame = 0;
  let speed = 0;
  let last = 0;
  let expected = 0;
  // Where the last frame meant the page to be: the browser rounds it to whole pixels, and steps
  // under half of one would never add up.
  let exact: number | null = null;
  // How far the target was after the last frame's move (px), to tell the page moved with the text.
  let after: number | null = null;
  let target: GlideTarget | null = null;

  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    speed = 0;
    exact = null;
    after = null;
    target = null;
    for (const type of READER_INPUT) window.removeEventListener(type, stop);
  };

  const tick = (now: number) => {
    frame = 0;
    if (!target) return;
    const y = window.scrollY;
    const wanted = target();
    if (wanted === null) return stop();
    if (Math.abs(y - expected) > 2 && (after === null || Math.abs(wanted - after) > 2))
      return stop();
    // Real time, unless frames are very far apart (a hidden tab), so a busy page doesn't slow it.
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    // Never past the page's ends, or the spring would lean on an edge it can't reach.
    const end = document.documentElement.scrollHeight - window.innerHeight;
    const goal = Math.min(Math.max(0, y + wanted), Math.max(0, end));
    const from = exact !== null && Math.abs(y - exact) <= 1 ? exact : y;
    const [left, next] = springStep(from - goal, speed, dt);
    speed = next;
    if (Math.abs(left) < 0.5 && Math.abs(next) < 8) {
      window.scrollTo({ top: goal, behavior: 'instant' });
      moved();
      return stop();
    }
    exact = goal + left;
    window.scrollTo({ top: exact, behavior: 'instant' });
    moved();
    expected = window.scrollY;
    after = goal - expected;
    frame = requestAnimationFrame(tick);
  };

  return {
    /** Glides toward `next`, from the speed it already has if it is under way. */
    to(next: GlideTarget) {
      target = next;
      if (frame) return;
      last = performance.now();
      expected = window.scrollY;
      for (const type of READER_INPUT) window.addEventListener(type, stop, { passive: true });
      frame = requestAnimationFrame(tick);
    },
    stop,
    /** The page was moved on purpose (the place kept): carry on from there. */
    rebase() {
      expected = window.scrollY;
      after = null;
    },
  };
}

export type Glide = ReturnType<typeof createGlide>;
