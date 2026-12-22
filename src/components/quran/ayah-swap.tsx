'use client';

import { Component, createRef, type ReactNode } from 'react';

/**
 * The outgoing Ayah's fade, and the incoming one's (ms). They overlap only a little: the outgoing
 * one is mostly gone (its fade drops fast, then eases) before the next shows, so two Ayahs are
 * never read over each other, yet the area is never blank.
 */
export const SWAP_OUT_MS = 170;
export const SWAP_IN_MS = 340;
const SWAP_IN_DELAY_MS = 90;
const DECELERATE = 'cubic-bezier(0.2, 0, 0, 1)';
/**
 * How far each drifts, along the reading (px): little, so it reads as a turn, not a slide. It is a
 * transform, so it takes no room: the Ayah's own box, like everything around it, stays put.
 */
const DRIFT_OUT = 6;
const DRIFT_IN = 10;

type Snapshot = { ghost: HTMLElement; scrollTop: number; forward: boolean; opacity: number };

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The turn from one Ayah to the next in One Ayah (the owner's seventeenth pass; its drift, taken
 * out in the eighteenth, is back since the nineteenth, inside the locked frame): the Ayah that
 * leaves fades out as it drifts a few pixels the way the reading goes, while the next rises into
 * its place from the other side and fades in, the two overlapping. Forward (the next Ayah, by hand
 * or as the recitation moves on) they move up, as a page read down; back, down. Only the Ayah's
 * area moves: the line above it and the buttons under it stay still, and the outgoing Ayah is a
 * copy laid over the area (absolutely placed, hidden from assistive technology, inert, without
 * ids) that is gone when its fade ends. Nothing moves when the reader prefers reduced motion.
 *
 * The outgoing copy is taken with getSnapshotBeforeUpdate, the one moment the old Ayah is still
 * on the page as React swaps it; `at` orders the Ayahs (a later one is further on). The area must
 * be the only `[data-swap-area]` element among the children, keyed by its Ayah.
 */
export class AyahSwap extends Component<{ at: number; className?: string; children: ReactNode }> {
  private stage = createRef<HTMLDivElement>();
  private layer = createRef<HTMLDivElement>();

  private area() {
    return this.stage.current?.querySelector<HTMLElement>('[data-swap-area]') ?? null;
  }

  componentDidMount() {
    // Opening One Ayah: the Ayah fades in where it is.
    const area = this.area();
    if (!area || reduced()) return;
    area.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: SWAP_IN_MS - 80,
      easing: DECELERATE,
    });
  }

  getSnapshotBeforeUpdate(previous: Readonly<{ at: number }>): Snapshot | null {
    if (previous.at === this.props.at || reduced()) return null;
    const area = this.area();
    if (!area) return null;
    const ghost = area.cloneNode(true) as HTMLElement;
    // A picture of the Ayah, nothing more: no ids (the next Ayah's page may hold the same ones),
    // no role, name or focus stop.
    for (const element of [ghost, ...ghost.querySelectorAll<HTMLElement>('*')]) {
      element.removeAttribute('id');
      element.removeAttribute('aria-current');
      element.removeAttribute('role');
      element.removeAttribute('aria-label');
      element.removeAttribute('tabindex');
      element.removeAttribute('data-swap-area');
    }
    ghost.setAttribute('data-swap-ghost', '');
    return {
      ghost,
      scrollTop: area.scrollTop,
      forward: this.props.at > previous.at,
      // Stepped again mid-turn: it leaves from as faded in as it got.
      opacity: Number(getComputedStyle(area).opacity) || 1,
    };
  }

  componentDidUpdate(_previous: unknown, _state: unknown, snapshot: Snapshot | null) {
    const layer = this.layer.current;
    if (!snapshot || !layer) return;
    const { ghost, scrollTop, forward, opacity } = snapshot;
    const way = forward ? -1 : 1;
    ghost.style.height = '100%';
    layer.replaceChildren(ghost);
    ghost.scrollTop = scrollTop;
    ghost
      .animate(
        [
          { opacity, transform: 'none' },
          { opacity: 0, transform: `translateY(${way * DRIFT_OUT}px)` },
        ],
        { duration: SWAP_OUT_MS, easing: DECELERATE, fill: 'forwards' },
      )
      .finished.then(
        () => ghost.remove(),
        () => ghost.remove(),
      );
    this.area()?.animate(
      [
        { opacity: 0, transform: `translateY(${-way * DRIFT_IN}px)` },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: SWAP_IN_MS,
        delay: SWAP_IN_DELAY_MS,
        easing: DECELERATE,
        fill: 'backwards',
      },
    );
  }

  componentWillUnmount() {
    this.layer.current?.replaceChildren();
  }

  render() {
    return (
      <div ref={this.stage} className={this.props.className}>
        {this.props.children}
        {/* React renders nothing here: the outgoing copy is put in by hand, for its fade. */}
        <div
          ref={this.layer}
          aria-hidden="true"
          inert
          className="pointer-events-none absolute inset-0 flex flex-col"
        />
      </div>
    );
  }
}
