import calligraphy from '@content/surah-calligraphy.json';
import { type BannerColors, bannerSvg } from './banner';
import {
  bandsOf,
  type CardAyah,
  type CardGroup,
  type CardText,
  cardGroups,
  fitText,
  LINE_HEIGHT,
  piecesOf,
  type Recited,
} from './layout';

/**
 * A share card (the owner's twenty-first pass): the Surah's banner, the Ayahs centred under it in
 * the Mushaf's face, and at its foot Suhuf's quiet mark, if wanted, and the text's source. Drawn on
 * a canvas in this browser, so nothing is sent anywhere; the video (video.ts) draws the same card.
 *
 * Always DigitalKhatt New Madina, whatever face the reader reads in, with Scheherazade New for the
 * two marks it lacks: a canvas can't ask a face for the features the other two need.
 */

/** wide: as tall as the text needs; square: a post; story: a phone's whole screen. */
export const CARD_SHAPES = ['wide', 'square', 'story'] as const;
export type CardShape = (typeof CARD_SHAPES)[number];
export const CARD_THEMES = ['light', 'dark'] as const;
export type CardTheme = (typeof CARD_THEMES)[number];

type Palette = BannerColors & {
  /** The end-of-Ayah signs. */
  sign: string;
  /** The mark, the credit, the reciter's name. */
  quiet: string;
  /** A video's waveform: what has played, and what hasn't. */
  wave: string;
  waveRest: string;
  /** Around a video's rounded card, and the card's fine edge. */
  around: string;
  edge: string;
  /** A video's words: those still to come; the bands under what was recited, and the word recited now. */
  ahead: string;
  played: string;
  now: string;
};

/** The cards' own colours: warm paper and sand, or a dark ground and gilt. */
export const PALETTES: Record<CardTheme, Palette> = {
  light: {
    ground: '#fffdf8',
    field: '#e0ccb5',
    shade: '#cdb294',
    band: '#fffaf2',
    cartouche: '#f4eadf',
    line: '#8a5c2c',
    ink: '#141312',
    sign: '#8a5c2c',
    quiet: '#7c6750',
    wave: '#8a5c2c',
    waveRest: '#dccbb7',
    around: '#e6d6c1',
    edge: '#cdb294',
    ahead: '#776d5f',
    played: '#f5e9d9',
    now: '#e3c69d',
  },
  dark: {
    ground: '#141412',
    field: '#3b3123',
    shade: '#2a2319',
    band: '#5d4d36',
    cartouche: '#1d1a15',
    line: '#c9a867',
    ink: '#f3eee4',
    sign: '#c9a867',
    quiet: '#b3a287',
    wave: '#c9a867',
    waveRest: '#4a3f2e',
    around: '#2b241a',
    edge: '#5d4d36',
    ahead: '#968f82',
    played: '#2f281c',
    now: '#5f4b28',
  },
};

export type CardContent = {
  surah: number;
  /** Shown over the Ayahs when they begin with the Surah's first (that Surah's own). */
  bismillah: string | null;
  ayahs: readonly CardAyah[];
};

export type CardFooter = {
  /** Suhuf's mark. */
  mark: boolean;
  /** "Text: tanzil.net": Tanzil's terms ask that its text always names its source. */
  credit: string;
  /** Who recites (a video only). */
  reciter?: string;
};

export type CardFonts = { quran: string; wordmark: string; ui: string };

/**
 * The faces a card is drawn in, loaded for every character on it. The Quran's must be there: a card
 * is never drawn with its text in another face.
 */
export async function loadCardFonts(content: CardContent, footer: CardFooter): Promise<CardFonts> {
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
  const quiet = `${footer.credit}${footer.reciter ?? ''}`;
  const [quran, marks] = await Promise.all([
    document.fonts.load(`48px ${madina}`, text),
    document.fonts.load(`48px ${scheherazade}`, text),
    document.fonts.load(`48px ${amiri}`, WORDMARK),
    document.fonts.load(`600 24px ${latin}`, quiet),
    document.fonts.load(`600 24px ${arabic}`, quiet),
    document.fonts.load(`24px ${latin}`, quiet),
    document.fonts.load(`24px ${arabic}`, quiet),
  ]);
  if (!quran.length || !marks.length) throw new Error('share: the Quran face is missing');
  return {
    quran: `${madina}, ${scheherazade}`,
    wordmark: amiri,
    ui: `${latin}, ${arabic}, sans-serif`,
  };
}

const WORDMARK = 'صُحُف';

type Box = { x: number; y: number; width: number; height: number };

export type CardLayout = {
  width: number;
  height: number;
  /** A video's card, rounded, on its surround (a picture's card is the whole picture). */
  frame?: Box & { radius: number };
  banner: Box;
  /** Where the text may stand; it is centred in it. */
  text: Box;
  /** The baseline of the footer's last line, and the room it has. */
  foot: Box;
};

/** Fixed frames for the square and the story; the wide card's height comes from its text. */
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
/** A video's waveform and reciter take room from the text. */
const WAVE_ROOM = 150;
/**
 * A video's card stands a little inside the picture, with softly rounded corners (the owner's
 * twenty-seventh pass). A video has no transparency, so what is outside them is drawn too.
 */
const FRAME = { inset: 26, radius: 84 };
const BANNER_IN = 22;
const framed = (layout: CardLayout): CardLayout => ({
  ...layout,
  frame: {
    x: FRAME.inset,
    y: FRAME.inset,
    width: layout.width - 2 * FRAME.inset,
    height: layout.height - 2 * FRAME.inset,
    radius: FRAME.radius,
  },
  banner: {
    x: layout.banner.x + BANNER_IN,
    y: layout.banner.y + BANNER_IN,
    width: layout.banner.width - 2 * BANNER_IN,
    height: layout.banner.height - 6,
  },
  text: { ...layout.text, y: layout.text.y + 18, height: layout.text.height - 18 },
  foot: { ...layout.foot, y: layout.foot.y - 12, height: layout.foot.height + 16 },
});

const WIDE = { width: 1560, side: 82, banner: 156, gap: 44, foot: 170, bare: 96, tallest: 5000 };
/** The Quran text's sizes on each shape, in pixels: never so small that it is hard to read. */
const SIZES: Record<CardShape, { min: number; max: number }> = {
  wide: { min: 48, max: 76 },
  square: { min: 30, max: 82 },
  story: { min: 30, max: 92 },
};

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

export function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('share: no canvas');
  return context;
}

/** Groups measured in the Mushaf's face. */
function measured(context: CanvasRenderingContext2D, fonts: CardFonts, ayahs: readonly CardAyah[]) {
  const size = 200;
  context.font = `${size}px ${fonts.quran}`;
  context.direction = 'rtl';
  return cardGroups(ayahs, (text) => context.measureText(text).width / size);
}

/** An SVG drawn as a picture at the size it will have. */
async function picture(svg: string): Promise<HTMLImageElement> {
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
function titleOf(surah: number): Promise<string> {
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
function roundedPath(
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

/** The bands' height, in ems of the text: shorter than a line, so two lines' never touch. */
const BAND = 1.86;
/** The bands stand a little low, as the words do on their line: tails go further than marks. */
const BAND_LOW = 0.05;
/** How far a band goes past its words, in ems. */
const BAND_PAST = 0.13;

/**
 * Lines of Quran text, centred on `x`, the first line's box beginning at `top`. With `recited`, as a
 * video shows them: the words still to come quieter, a band under what was recited, and a stronger
 * one under the word recited now. The words themselves are drawn the same way whatever their state.
 */
function drawLines(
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
    if (recited) {
      const bands = bandsOf(pieces, recited);
      const box = (band: { from: number; to: number }): Box => ({
        x: right - (band.to + BAND_PAST) * size,
        y: top + i * pitch + ((LINE_HEIGHT - BAND) / 2 + BAND_LOW) * size,
        width: (band.to - band.from + 2 * BAND_PAST) * size,
        height: BAND * size,
      });
      for (const state of ['played', 'now'] as const) {
        const band = bands[state];
        if (!band) continue;
        context.fillStyle = colors[state];
        roundedPath(context, box(band), 0.3 * size);
        context.fill();
      }
    }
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
      const ahead = recited !== undefined && token.word > recited.reached;
      context.fillStyle = token.kind === 'sign' ? colors.sign : ahead ? colors.ahead : colors.ink;
      context.fillText(token.text, right - from * size, baseline);
    }
  });
}

export type Card = {
  canvas: HTMLCanvasElement;
  layout: CardLayout;
  colors: Palette;
  fonts: CardFonts;
  /** All that is drawn for the Ayahs, the bands' ends too. */
  area: Box;
  /** Draws the Ayahs as they are at one moment of a recitation, on a canvas of the card's size. */
  recite: (on: CanvasRenderingContext2D, recited: Recited) => void;
};

/**
 * Draws a card. `forVideo` leaves the waveform's room over the footer. Null when the Ayahs are too
 * long for the shape at the smallest size that reads well.
 */
export async function drawCard(
  content: CardContent,
  footer: CardFooter,
  { shape, theme, forVideo = false }: { shape: CardShape; theme: CardTheme; forVideo?: boolean },
): Promise<Card | null> {
  const [fonts, title] = await Promise.all([
    loadCardFonts(content, footer),
    titleOf(content.surah),
  ]);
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
    const inner = WIDE.width - 2 * WIDE.side;
    text = fitText(ayahs, {
      width: inner - 20,
      height: WIDE.tallest,
      ...sizes,
      maxLines: 5,
      over,
    });
    if (!text) return null;
    const textHeight = (text.lines.length * LINE_HEIGHT + headingShare) * text.size;
    const textTop = WIDE.side + WIDE.banner + WIDE.gap;
    const foot = footer.mark ? WIDE.foot : WIDE.bare;
    layout = {
      width: WIDE.width,
      height: Math.round(textTop + textHeight + WIDE.gap / 2 + foot),
      banner: { x: WIDE.side, y: WIDE.side, width: inner, height: WIDE.banner },
      text: { x: WIDE.side, y: textTop, width: inner, height: textHeight },
      foot: { x: WIDE.side, y: textTop + textHeight + WIDE.gap / 2, width: inner, height: foot },
    };
  } else {
    const frame = forVideo ? framed(FRAMES[shape]) : FRAMES[shape];
    const room = frame.text.height - (forVideo ? WAVE_ROOM : 0);
    layout = { ...frame, text: { ...frame.text, height: room } };
    text = fitText(ayahs, { width: frame.text.width, height: room, ...sizes, over });
    if (!text) return null;
  }

  const canvas = canvasOf(layout.width, layout.height);
  const context = contextOf(canvas);
  const { banner, frame } = layout;
  context.fillStyle = frame ? colors.around : colors.ground;
  context.fillRect(0, 0, layout.width, layout.height);
  if (frame) {
    // Its fine edge is drawn under it and shows around it, so nothing crosses the rounded corners.
    const edge = 3;
    const outer = {
      x: frame.x - edge,
      y: frame.y - edge,
      width: frame.width + 2 * edge,
      height: frame.height + 2 * edge,
    };
    context.fillStyle = colors.edge;
    roundedPath(context, outer, frame.radius + edge);
    context.fill();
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
  const lines = text;
  drawLines(context, fonts, lines, middle, top, colors);
  drawFoot(context, fonts, footer, layout, colors);
  const area = { ...layout.text, x: layout.text.x - 22, width: layout.text.width + 44 };
  const recite = (on: CanvasRenderingContext2D, recited: Recited) => {
    on.fillStyle = colors.ground;
    on.fillRect(area.x, area.y, area.width, area.height);
    drawLines(on, fonts, lines, middle, top, colors, recited);
  };
  return { canvas, layout, colors, fonts, area, recite };
}

/** The foot: Suhuf's mark, if wanted, over the text's source, both quiet. */
function drawFoot(
  context: CanvasRenderingContext2D,
  fonts: CardFonts,
  footer: CardFooter,
  { foot, width }: CardLayout,
  colors: Palette,
) {
  const middle = width / 2;
  const bottom = foot.y + foot.height;
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  context.fillStyle = colors.quiet;
  if (footer.mark) {
    context.direction = 'rtl';
    context.font = `46px ${fonts.wordmark}`;
    context.fillText(WORDMARK, middle, bottom - 82);
  }
  context.direction = 'inherit';
  context.font = `21px ${fonts.ui}`;
  context.fillText(footer.credit, middle, bottom - 38);
}

export const pngOf = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('share: no picture'))),
      'image/png',
    );
  });
