import { type Box, contextOf, type MakeCanvas } from './card';
import { GROUNDS, MOOD_PALETTES, type Mood } from './palettes';

/**
 * A video's moods (the owner's thirty-third pass): the pictures' two colours, plain, and three
 * grounds of their own, drawn here by calculation: a calm night with a low warm light, warm
 * parchment, and a fine lattice of eight-pointed stars. With motion they drift, slowly, and end
 * where they began, so a video played again goes on without a jump. The text and its colours stand
 * on them unchanged: every ground keeps the contrast of a plain one (tests/video-look.test.ts).
 * The colours are palettes.ts's.
 */

/** Numbers from 0 to 1, the same ones every time. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const withAlpha = (color: string, alpha: number) =>
  `${color}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;

/** A soft light, whole at its middle and nothing at its rim. */
function lightOf(
  make: MakeCanvas,
  color: string,
  alpha: number,
  radius: number,
): HTMLCanvasElement {
  const canvas = make(radius * 2, radius * 2);
  const context = contextOf(canvas, true);
  const fill = context.createRadialGradient(radius, radius, 0, radius, radius, radius);
  // A bell's curve: no ring shows where it ends.
  for (let i = 0; i <= 10; i++) {
    const at = i / 10;
    fill.addColorStop(at, withAlpha(color, alpha * (Math.exp(-4 * at * at) - Math.exp(-4))));
  }
  context.fillStyle = fill;
  context.fillRect(0, 0, radius * 2, radius * 2);
  return canvas;
}

/** Grain of a level or two: a slow change of colour then shows no bands. */
function grained(canvas: HTMLCanvasElement, strength: number) {
  const context = contextOf(canvas);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  const next = random(7);
  for (let i = 0; i < data.length; i += 4) {
    const grain = (next() + next() - 1) * strength;
    for (let n = 0; n < 3; n++) data[i + n] = (data[i + n] as number) + grain;
  }
  context.putImageData(image, 0, 0);
}

/** The lattice's repeat, in pixels. */
const TILE = 180;
/** One star of the lattice, its points on its neighbours'; the crosses are what is left between. */
function star(make: MakeCanvas, color: string, alpha: number): HTMLCanvasElement {
  const canvas = make(TILE, TILE);
  const context = contextOf(canvas, true);
  const [outer, inner] = [TILE / 2, (TILE / 2) * (Math.SQRT1_2 / Math.cos(Math.PI / 8))];
  context.translate(TILE / 2, TILE / 2);
  context.beginPath();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? inner : outer;
    const turn = (i * Math.PI) / 8;
    context.lineTo(r * Math.cos(turn), r * Math.sin(turn));
  }
  context.closePath();
  context.strokeStyle = withAlpha(color, alpha);
  context.lineWidth = 2;
  context.lineJoin = 'round';
  context.stroke();
  return canvas;
}

export type DrawnGround = {
  /** Whether it is another picture at another time. */
  moves: boolean;
  /** Draws it whole, as it is at `time` seconds of a video `total` seconds long. */
  draw: (on: CanvasRenderingContext2D, time: number, total: number) => void;
};

/** A mood's ground, `width` by `height`; quietest around `text`. */
export function groundOf(
  make: MakeCanvas,
  mood: Mood,
  width: number,
  height: number,
  text: Box,
  motion: boolean,
): DrawnGround {
  const colors = MOOD_PALETTES[mood];
  if (mood === 'light' || mood === 'dark')
    return {
      moves: false,
      draw: (on) => {
        on.fillStyle = colors.ground;
        on.fillRect(0, 0, width, height);
      },
    };
  const { from, to, light, lines } = GROUNDS[mood];
  const [x, y] = [text.x + text.width / 2, text.y + text.height / 2];
  const base = make(width, height);
  const context = contextOf(base);
  const fill =
    mood === 'parchment'
      ? context.createRadialGradient(x, y, width * 0.2, x, y, Math.hypot(width, height) * 0.56)
      : context.createLinearGradient(0, 0, 0, height);
  fill.addColorStop(0, from);
  fill.addColorStop(1, to);
  context.fillStyle = fill;
  context.fillRect(0, 0, width, height);
  if (mood === 'parchment') {
    // The sheet's fibres.
    const next = random(3);
    context.strokeStyle = withAlpha(colors.line, 0.055);
    context.lineWidth = 1.5;
    for (let i = 0; i < 520; i++) {
      const [px, py, turn] = [next() * width, next() * height, next() * Math.PI];
      const long = 14 + next() * 46;
      context.beginPath();
      context.moveTo(px, py);
      context.quadraticCurveTo(
        px + Math.cos(turn) * long * 0.5 + (next() - 0.5) * 16,
        py + Math.sin(turn) * long * 0.5 + (next() - 0.5) * 16,
        px + Math.cos(turn) * long,
        py + Math.sin(turn) * long,
      );
      context.stroke();
    }
  }
  grained(base, mood === 'parchment' ? 3 : 1.5);

  if (lines) {
    const tile = star(make, colors.line, lines);
    // The ground again over the lattice, whole behind the text and gone at the edges: lines nearly
    // out of sight there would be smudges once a video is compressed.
    const cover = make(width, height);
    const over = contextOf(cover, true);
    over.drawImage(base, 0, 0);
    over.globalCompositeOperation = 'destination-in';
    over.translate(x, y);
    over.scale(1, Math.max(1, text.height / text.width));
    const mask = over.createRadialGradient(0, 0, 0, 0, 0, width * 0.78);
    for (const [at, alpha] of [
      [0, 1],
      [0.5, 1],
      [0.78, 0.4],
      [1, 0],
    ] as const)
      mask.addColorStop(at, `rgb(0 0 0 / ${alpha})`);
    over.fillStyle = mask;
    over.fillRect(-width, -height, 2 * width, 2 * height);
    return {
      moves: motion,
      draw: (on, time, total) => {
        on.drawImage(base, 0, 0);
        // About 7px a second, by whole repeats from the first picture to the last.
        const repeats = Math.max(1, Math.round((total * 7) / TILE));
        const gone = motion ? ((time / total) * repeats * TILE) % TILE : 0;
        on.save();
        on.translate((x % TILE) + gone, (y % TILE) - gone);
        on.fillStyle = on.createPattern(tile, 'repeat') as CanvasPattern;
        on.fillRect(-2 * TILE, -TILE, width + 4 * TILE, height + 4 * TILE);
        on.restore();
        on.drawImage(cover, 0, 0);
      },
    };
  }
  const radius = Math.round(width * 0.8);
  const glow = light ? lightOf(make, light.color, light.alpha, radius) : null;
  return {
    moves: motion,
    draw: (on, time, total) => {
      on.drawImage(base, 0, 0);
      if (!glow) return;
      // One round of its slow path in about half a minute, by whole rounds.
      const rounds = Math.max(1, Math.round(total / 28));
      const turn = motion ? (time / total) * rounds * 2 * Math.PI : 0;
      on.drawImage(
        glow,
        x + Math.sin(turn) * width * 0.3 - radius,
        y + Math.sin(2 * turn) * 110 - Math.cos(turn) * height * 0.1 - radius,
      );
    },
  };
}
