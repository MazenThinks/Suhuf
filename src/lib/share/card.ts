import calligraphy from '@content/surah-calligraphy.json';
import { bannerSvg } from './banner';
import {
  type CardAyah,
  type CardGroup,
  type CardText,
  cardGroups,
  fitText,
  LINE_HEIGHT,
  piecesOf,
  type Recited,
} from './layout';
import { type CardTheme, PALETTES, type Palette } from './palettes';

/**
 * A share card (the owner's twenty-first pass): the Surah's banner, the Ayahs centred under it in
 * the Mushaf's face, and at its foot Suhuf's quiet mark, if wanted. Drawn on a canvas in this
 * browser, so nothing is sent anywhere; a video (scene.ts) is drawn with the same faces, banner,
 * lines and frame. The text's source is not named on it (the owner's twenty-eighth pass; what that
 * gives up: architecture, section 6a).
 *
 * Always DigitalKhatt New Madina, whatever face the reader reads in, with Scheherazade New for the
 * two marks it lacks: a canvas can't ask a face for the features the other two need.
 */

/** wide: as tall as the text needs; square: a post; story: a phone's whole screen. */
export const CARD_SHAPES = ['wide', 'square', 'story'] as const;
export type CardShape = (typeof CARD_SHAPES)[number];

export type CardContent = {
  surah: number;
  /** Shown over the Ayahs when they begin with the Surah's first (that Surah's own). */
  bismillah: string | null;
  ayahs: readonly CardAyah[];
};

export type CardFooter = {
  /** Suhuf's mark. */
  mark: boolean;
};

export type CardFonts = { quran: string; wordmark: string; ui: string };

/**
 * The faces a card is drawn in, loaded for every character on it (`words`: what a video says in the
 * interface's face). The Quran's must be there: a card is never drawn with its text in another face.
 */
export async function loadCardFonts(content: CardContent, words = ''): Promise<CardFonts> {
  const style = getComputedStyle(document.documentElement);
  // next/font names a stand-in after each face, for the page's layout only: left out here.
  const face = (name: string) =>
    style
      .getPropertyValue(`--font-face-${name}`)
      .split(',')
      .map((family) => family.trim())
      .filter((family) => family && !/ Fallback["']?$/.test(family))
      .join(', ');
  const [madina, scheherazade, amiri, latin, arabic] = [
    face('madina'),
    face('scheherazade'),
    face('amiri'),
    face('ui-en'),
    face('ui-ar'),
  ];
  const text = [content.bismillah, ...content.ayahs.map((ayah) => ayah.text), '۝٠١٢٣٤٥٦٧٨٩'].join(
    ' ',
  );
  const [quran, marks] = await Promise.all([
    document.fonts.load(`48px ${madina}`, text),
    document.fonts.load(`48px ${scheherazade}`, text),
    document.fonts.load(`48px ${amiri}`, WORDMARK),
    ...(words
      ? ['600 24px', '24px'].flatMap((style) => [
          document.fonts.load(`${style} ${latin}`, words),
          document.fonts.load(`${style} ${arabic}`, words),
        ])
      : []),
  ]);
  if (!quran.length || !marks.length) throw new Error('share: the Quran face is missing');
  return {
    quran: `${madina}, ${scheherazade}`,
    wordmark: amiri,
    ui: `${latin}, ${arabic}, sans-serif`,
  };
}

export const WORDMARK = 'صُحُف';

export type Box = { x: number; y: number; width: number; height: number };

export type CardLayout = {
  width: number;
  height: number;
  /** The rounded card on its surround, if wanted; otherwise the card is the whole picture. */
  frame?: Box & { radius: number; edge: number };
  banner: Box;
  /** Where the text may stand; it is centred in it. */
  text: Box;
  /** The room of the footer, at the card's end. */
  foot: Box;
};

/**
 * Fixed frames for the square and the story; the wide card's height comes from its text. A video's
 * are plan.ts's.
 */
const FRAMES: Record<Exclude<CardShape, 'wide'>, CardLayout> = {
  square: {
    width: 1080,
    height: 1080,
    banner: { x: 60, y: 60, width: 960, height: 126 },
    text: { x: 70, y: 200, width: 940, height: 690 },
    foot: { x: 60, y: 890, width: 960, height: 150 },
  },
  // Clear of what phones lay over a story: its top 220px and its bottom 280px.
  story: {
    width: 1080,
    height: 1920,
    banner: { x: 60, y: 250, width: 960, height: 126 },
    text: { x: 70, y: 400, width: 940, height: 1010 },
    foot: { x: 60, y: 1420, width: 960, height: 190 },
  },
};
/**
 * The rounded frame (videos since the owner's twenty-seventh pass, pictures since the twenty-ninth,
 * and a switch in both): the card stands a little inside the picture, with softly rounded corners. A
 * video has no transparency, and a picture's is lost where an app makes a JPEG of it, so what is
 * outside the corners is drawn too.
 */
export const FRAME = { inset: 26, radius: 84, edge: 3 };
/** The wide card is larger: the same frame on it, at its scale. */
const WIDE_FRAME = { inset: 36, radius: 116, edge: 4 };
export const frameOf = (
  { width, height }: { width: number; height: number },
  { inset, radius, edge }: typeof FRAME,
): NonNullable<CardLayout['frame']> => ({
  x: inset,
  y: inset,
  width: width - 2 * inset,
  height: height - 2 * inset,
  radius,
  edge,
});
const BANNER_IN = 22;
const framed = (layout: CardLayout): CardLayout => ({
  ...layout,
  frame: frameOf(layout, FRAME),
  banner: {
    x: layout.banner.x + BANNER_IN,
    y: layout.banner.y + BANNER_IN,
    width: layout.banner.width - 2 * BANNER_IN,
    height: layout.banner.height - 6,
  },
  text: { ...layout.text, y: layout.text.y + 18, height: layout.text.height - 18 },
  foot: { ...layout.foot, y: layout.foot.y - 12, height: layout.foot.height + 16 },
});

const WIDE = { width: 1560, side: 82, banner: 156, gap: 44, foot: 132, bare: 60, tallest: 5000 };
/** What the text is given of the footer's room where there is no mark. */
const NO_MARK = 56;
/** The Quran text's sizes on each shape, in pixels: never so small that it is hard to read. */
export const SIZES = {
  wide: { min: 48, max: 76 },
  square: { min: 30, max: 82 },
  story: { min: 30, max: 92 },
  /** A video's: its lines are shorter. */
  reel: { min: 30, max: 84 },
} as const;

/** The Bismillah's size over the Ayahs, beside theirs. */
const HEADING = 0.86;

export const canvasOf = (width: number, height: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // The text's direction, where a canvas can't be told it itself.
  canvas.dir = 'rtl';
  return canvas;
};

/**
 * Canvases given back together. A phone lets a page's canvases hold only so much memory, and takes
 * back those no longer used when it likes; a video's options draw a dozen large ones a change.
 */
export function canvases() {
  const made: HTMLCanvasElement[] = [];
  return {
    make: (width: number, height: number) => {
      const canvas = canvasOf(width, height);
      made.push(canvas);
      return canvas;
    },
    free: () => {
      for (const canvas of made) canvas.width = canvas.height = 0;
    },
  };
}
export type MakeCanvas = typeof canvasOf;

/** What draws on a canvas, a whole picture's or (`clear`) a layer's to be laid over one. */
export function contextOf(canvas: HTMLCanvasElement, clear = false): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', { alpha: clear });
  if (!context) throw new Error('share: no canvas');
  return context;
}

/** Groups measured in the Mushaf's face. */
export function measured(
  context: CanvasRenderingContext2D,
  fonts: CardFonts,
  ayahs: readonly CardAyah[],
) {
  const size = 200;
  context.font = `${size}px ${fonts.quran}`;
  context.direction = 'rtl';
  return cardGroups(ayahs, (text) => context.measureText(text).width / size);
}

/** An SVG drawn as a picture at the size it will have. */
export async function picture(svg: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const titles = new Map<number, Promise<string>>();
export function titleOf(surah: number): Promise<string> {
  let title = titles.get(surah);
  if (!title) {
    title = fetch(`/surah-names/${String(surah).padStart(3, '0')}.svg`).then((response) => {
      if (!response.ok) throw new Error(`share: title ${surah}: HTTP ${response.status}`);
      return response.text();
    });
    title.catch(() => titles.delete(surah));
    titles.set(surah, title);
  }
  return title;
}

/** A rectangle with round corners, as a path. */
export function roundedPath(
  context: CanvasRenderingContext2D,
  { x, y, width, height }: Box,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

/**
 * Lines of Quran text, centred on `x`, the first line's box beginning at `top`. With `recited`, as a
 * video shows them, by the colour of the words alone: those recited, the word recited now, and those
 * to come, dimmed. Nothing is drawn behind them, and nothing moves.
 */
export function drawLines(
  context: CanvasRenderingContext2D,
  fonts: CardFonts,
  { size, lines, gap }: Pick<CardText, 'size' | 'lines' | 'gap'>,
  x: number,
  top: number,
  colors: Palette,
  recited?: Recited,
) {
  context.font = `${size}px ${fonts.quran}`;
  context.direction = 'rtl';
  context.textAlign = 'right';
  context.textBaseline = 'alphabetic';
  // As CSS sets a line: its text in the middle of its height.
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } =
    context.measureText('ا');
  const pitch = LINE_HEIGHT * size;
  lines.forEach((line, i) => {
    const baseline = top + i * pitch + (pitch + ascent - descent) / 2;
    const { pieces, width } = piecesOf(line, gap);
    const right = x + (width * size) / 2;
    for (const { token, from, width: advance } of pieces) {
      if (token.kind === 'sign') {
        // The sign's oval, filled as the banner's cartouche is, under its drawing and its number.
        const box = context.measureText(token.text);
        const [up, down] = [box.actualBoundingBoxAscent, box.actualBoundingBoxDescent];
        context.fillStyle = colors.cartouche;
        context.beginPath();
        context.ellipse(
          right - (from + advance / 2) * size,
          baseline - (up - down) / 2,
          advance * size * 0.42,
          (up + down) * 0.35,
          0,
          0,
          2 * Math.PI,
        );
        context.fill();
      }
      context.fillStyle =
        token.kind === 'sign'
          ? colors.sign
          : recited === undefined
            ? colors.ink
            : token.word === recited.now
              ? colors.now
              : token.word > recited.reached
                ? colors.ahead
                : colors.played;
      context.fillText(token.text, right - from * size, baseline);
    }
  });
}

export type Card = {
  canvas: HTMLCanvasElement;
  layout: CardLayout;
};

/**
 * Draws a card, with or without the rounded frame. Null when the Ayahs are too long for the shape at
 * the smallest size that reads well.
 */
export async function drawCard(
  content: CardContent,
  footer: CardFooter,
  { shape, theme, frame: wanted }: { shape: CardShape; theme: CardTheme; frame: boolean },
): Promise<Card | null> {
  const [fonts, title] = await Promise.all([loadCardFonts(content), titleOf(content.surah)]);
  const colors = PALETTES[theme];
  const probe = contextOf(canvasOf(8, 8));
  const ayahs = measured(probe, fonts, content.ayahs);
  // The heading has no numbered sign after it.
  const heading: CardGroup[] = content.bismillah
    ? measured(probe, fonts, [{ number: 0, text: content.bismillah }]).groups.map((group) => ({
        tokens: group.tokens.slice(0, 1),
        width: group.tokens[0]?.width ?? 0,
      }))
    : [];
  // The Bismillah's line, over the Ayahs, a little smaller.
  const headingShare = heading.length ? LINE_HEIGHT * HEADING : 0;
  const sizes = SIZES[shape];

  let layout: CardLayout;
  let text: CardText | null;
  const over = headingShare;
  if (shape === 'wide') {
    const inset = wanted ? WIDE_FRAME.inset : 0;
    const side = WIDE.side + inset;
    const inner = WIDE.width - 2 * side;
    text = fitText(ayahs, {
      width: inner - 20,
      height: WIDE.tallest,
      ...sizes,
      maxLines: 5,
      over,
    });
    if (!text) return null;
    const textHeight = (text.lines.length * LINE_HEIGHT + headingShare) * text.size;
    const textTop = side + WIDE.banner + WIDE.gap;
    const foot = footer.mark ? WIDE.foot : WIDE.bare;
    const size = {
      width: WIDE.width,
      height: Math.round(textTop + textHeight + WIDE.gap / 2 + foot + inset),
    };
    layout = {
      ...size,
      ...(wanted && { frame: frameOf(size, WIDE_FRAME) }),
      banner: { x: side, y: side, width: inner, height: WIDE.banner },
      text: { x: side, y: textTop, width: inner, height: textHeight },
      foot: { x: side, y: textTop + textHeight + WIDE.gap / 2, width: inner, height: foot },
    };
  } else {
    const frame = wanted ? framed(FRAMES[shape]) : FRAMES[shape];
    const room = frame.text.height;
    const more = footer.mark ? 0 : NO_MARK;
    layout = {
      ...frame,
      text: { ...frame.text, height: room + more },
      foot: { ...frame.foot, y: frame.foot.y + more, height: frame.foot.height - more },
    };
    text = fitText(ayahs, { width: frame.text.width, height: room + more, ...sizes, over });
    if (!text) return null;
  }

  const canvas = canvasOf(layout.width, layout.height);
  const context = contextOf(canvas);
  const { banner, frame } = layout;
  context.fillStyle = frame ? colors.around : colors.ground;
  context.fillRect(0, 0, layout.width, layout.height);
  if (frame) {
    drawEdge(context, frame, colors);
    context.fillStyle = colors.ground;
    roundedPath(context, frame, frame.radius);
    context.fill();
  }

  const art = await picture(
    bannerSvg({
      width: banner.width,
      height: banner.height,
      title,
      titleWidth: calligraphy.widths[content.surah - 1] ?? 1,
      titleHeight: calligraphy.height,
      colors,
    }),
  );
  context.drawImage(art, banner.x, banner.y, banner.width, banner.height);

  const middle = layout.width / 2;
  const height = (text.lines.length * LINE_HEIGHT + headingShare) * text.size;
  let top = layout.text.y + Math.max(0, (layout.text.height - height) / 2);
  if (heading.length) {
    drawLines(
      context,
      fonts,
      { size: text.size * HEADING, lines: [heading], gap: text.gap },
      middle,
      top,
      colors,
    );
    top += headingShare * text.size;
  }
  drawLines(context, fonts, text, middle, top, colors);
  if (footer.mark)
    drawMark(context, fonts, middle, layout.foot.y + layout.foot.height - 56, colors);
  return { canvas, layout };
}

/** The frame's fine edge, under the card and showing around it: nothing crosses the round corners. */
export function drawEdge(
  context: CanvasRenderingContext2D,
  frame: NonNullable<CardLayout['frame']>,
  colors: Palette,
) {
  const { edge } = frame;
  const outer = {
    x: frame.x - edge,
    y: frame.y - edge,
    width: frame.width + 2 * edge,
    height: frame.height + 2 * edge,
  };
  context.fillStyle = colors.edge;
  roundedPath(context, outer, frame.radius + edge);
  context.fill();
}

/** Suhuf's quiet mark, centred on `x`. */
export function drawMark(
  context: CanvasRenderingContext2D,
  fonts: CardFonts,
  x: number,
  baseline: number,
  colors: Palette,
) {
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  context.fillStyle = colors.quiet;
  context.direction = 'rtl';
  context.font = `46px ${fonts.wordmark}`;
  context.fillText(WORDMARK, x, baseline);
}

export const pngOf = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('share: no picture'))),
      'image/png',
    );
  });
