import { initialOf } from '@/lib/initial';
import { type CardFonts, contextOf, type MakeCanvas } from './card';
import type { Palette } from './palettes';

/**
 * The reciter's picture on a video (the owner's thirty-third pass), from the site's own photos: in a
 * circle with a fine ring, or large and faint in a corner. A reciter without a photo, or one that
 * can't be read, has the first letter of the name, as everywhere on the site.
 */

/** Drawn once at this size and set smaller where it stands. */
const CIRCLE = 320;

async function photoOf(address: string | null): Promise<HTMLImageElement | null> {
  if (!address) return null;
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

/** An image over a whole square, cut at its longer side. */
function cover(context: CanvasRenderingContext2D, image: HTMLImageElement, size: number) {
  const { naturalWidth: w, naturalHeight: h } = image;
  const least = Math.min(w, h);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, (w - least) / 2, (h - least) / 2, least, least, 0, 0, size, size);
}

function letterOn(
  context: CanvasRenderingContext2D,
  name: string,
  fonts: CardFonts,
  color: string,
  size: number,
) {
  const letter = initialOf(name);
  context.fillStyle = color;
  context.font = `600 ${Math.round(size * 0.42)}px ${fonts.ui}`;
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } =
    context.measureText(letter);
  context.fillText(letter, size / 2, size / 2 + (up - down) / 2);
}

export type Portraits = {
  /** Whether it is the reciter's photo, or the letter in its place. */
  photo: boolean;
  /** In a circle, with its ring. */
  circle: HTMLCanvasElement;
  /** One colour, its edge soft, `strength` at its strongest (palettes.ts FAINT). */
  faint: (strength: number) => HTMLCanvasElement;
};

export async function portraitsOf(
  make: MakeCanvas,
  address: string | null,
  name: string,
  fonts: CardFonts,
  colors: Palette,
): Promise<Portraits> {
  const photo = await photoOf(address);
  const circle = make(CIRCLE, CIRCLE);
  const context = contextOf(circle, true);
  const middle = CIRCLE / 2;
  const ring = 7;
  context.save();
  context.beginPath();
  context.arc(middle, middle, middle - ring + 1, 0, 2 * Math.PI);
  context.clip();
  context.fillStyle = colors.cartouche;
  context.fillRect(0, 0, CIRCLE, CIRCLE);
  if (photo) cover(context, photo, CIRCLE);
  else letterOn(context, name, fonts, colors.line, CIRCLE);
  context.restore();
  context.strokeStyle = colors.line;
  context.lineWidth = ring;
  context.beginPath();
  context.arc(middle, middle, middle - ring / 2, 0, 2 * Math.PI);
  context.stroke();

  const faint = (strength: number) => {
    const size = 440;
    const canvas = make(size, size);
    const on = contextOf(canvas, true);
    if (photo) {
      cover(on, photo, size);
    } else {
      on.fillStyle = '#808080';
      on.fillRect(0, 0, size, size);
      letterOn(on, name, fonts, '#ffffff', size);
    }
    // One colour, the ornament's: stronger where the picture stands out from the ground.
    const image = on.getImageData(0, 0, size, size);
    const { data } = image;
    const part = (n: number) => Number.parseInt(colors.line.slice(n, n + 2), 16);
    const [red, green, blue] = [part(1), part(3), part(5)];
    const dark = Number.parseInt(colors.ground.slice(3, 5), 16) < 128;
    for (let i = 0; i < data.length; i += 4) {
      const n = i / 4;
      const from = Math.hypot((n % size) - size / 2, Math.floor(n / size) - size / 2) / (size / 2);
      const edge = Math.min(1, Math.max(0, (1 - from) / 0.45));
      const bright =
        ((data[i] as number) * 0.3 +
          (data[i + 1] as number) * 0.59 +
          (data[i + 2] as number) * 0.11) /
        255;
      data[i] = red;
      data[i + 1] = green;
      data[i + 2] = blue;
      data[i + 3] = 255 * strength * (dark ? bright : 1 - bright) * edge * edge * (3 - 2 * edge);
    }
    on.putImageData(image, 0, 0);
    return canvas;
  };
  return { photo: photo !== null, circle, faint };
}
