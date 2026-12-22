import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGlide, GLIDE_RATE, springStep } from '@/lib/glide';

/** Steps the spring at 60 frames a second; the distances left, frame by frame. */
function run(x0: number, v0 = 0, frames = 120, dt = 1 / 60) {
  const path: number[] = [];
  let x = x0;
  let v = v0;
  for (let i = 0; i < frames; i++) {
    [x, v] = springStep(x, v, dt);
    path.push(x);
  }
  return path;
}

describe('the recitation glide (a critically damped spring)', () => {
  it('sets off gently, never overshoots, and arrives in about a second', () => {
    const path = run(400);
    // The first frame moves under 1% of the way: no jolt at the start.
    expect(400 - (path[0] ?? 0)).toBeLessThan(4);
    // Never past the target, always closer.
    for (let i = 1; i < path.length; i++) {
      expect(path[i]).toBeGreaterThanOrEqual(0);
      expect(path[i]).toBeLessThanOrEqual(path[i - 1] ?? 400);
    }
    // Within 5% by 0.95s, within half a pixel by 2s.
    expect(path[56]).toBeLessThan(20);
    expect(Math.abs(path[119] ?? 1)).toBeLessThan(0.5);
  });

  it('is exact whatever the frame rate', () => {
    const [x60] = [run(300, 0, 60).at(-1)];
    const [x30] = [run(300, 0, 30, 1 / 30).at(-1)];
    expect(Math.abs((x60 ?? 0) - (x30 ?? 0))).toBeLessThan(1e-6);
  });

  it('keeps its speed when the target moves, so a new Ayah turns the slide without a jolt', () => {
    let x = 300;
    let v = 0;
    for (let i = 0; i < 20; i++) [x, v] = springStep(x, v, 1 / 60);
    // The next Ayah: the target moves 120px further on. The speed is the same; only the distance
    // left changes.
    const before = v;
    [x, v] = springStep(x + 120, v, 1 / 60);
    expect(Math.abs(v - before)).toBeLessThan(Math.abs(before) * 0.25);
    expect(GLIDE_RATE).toBe(5);
  });
});

/** A window to glide in: a 10,000px page, frames run by hand. */
function stubWindow() {
  const listeners = new Map<string, Set<() => void>>();
  let queued: ((time: number) => void)[] = [];
  let time = performance.now();
  const page = {
    scrollY: 0,
    innerHeight: 800,
    scrollTo({ top }: { top: number }) {
      page.scrollY = top;
    },
    addEventListener(type: string, listener: () => void) {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
    },
    removeEventListener(type: string, listener: () => void) {
      listeners.get(type)?.delete(listener);
    },
  };
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', { documentElement: { scrollHeight: 10_000 } });
  vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => {
    queued.push(callback);
    return queued.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    queued = [];
  });
  return {
    page,
    /** Runs one frame, 1/60s after the last. */
    frame() {
      time += 1000 / 60;
      const now = queued;
      queued = [];
      for (const callback of now) callback(time);
    },
    running: () => queued.length > 0,
    fire: (type: string) => {
      for (const listener of listeners.get(type) ?? []) listener();
    },
  };
}

describe('the glide on a page', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('arrives at the target, and stops there', () => {
    const { page, frame, running } = stubWindow();
    const glide = createGlide();
    const element = 1000;
    glide.to(() => element - page.scrollY);
    for (let i = 0; i < 180 && running(); i++) frame();
    expect(running()).toBe(false);
    expect(page.scrollY).toBe(1000);
  });

  it('carries on when the browser moves the page with the text (scroll anchoring)', () => {
    const { page, frame, running } = stubWindow();
    const glide = createGlide();
    let element = 1000;
    glide.to(() => element - page.scrollY);
    for (let i = 0; i < 10; i++) frame();
    // 300px of text joins above: the text and the page both move down by it.
    element += 300;
    page.scrollY += 300;
    frame();
    expect(running()).toBe(true);
    for (let i = 0; i < 180 && running(); i++) frame();
    expect(page.scrollY).toBe(1300);
  });

  it('gives way to the reader: a scrollbar dragged, or a wheel, touch, pointer or key', () => {
    const { page, frame, running, fire } = stubWindow();
    const glide = createGlide();
    glide.to(() => 1000 - page.scrollY);
    for (let i = 0; i < 10; i++) frame();
    // Dragged up by 200px: the page moved, the text didn't.
    page.scrollY -= 200;
    const there = page.scrollY;
    frame();
    expect(running()).toBe(false);
    expect(page.scrollY).toBe(there);
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
      glide.to(() => 1000 - page.scrollY);
      frame();
      expect(running()).toBe(true);
      fire(type);
      expect(running(), type).toBe(false);
    }
  });
});
