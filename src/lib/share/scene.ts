import calligraphy from '@content/surah-calligraphy.json';
import { wordGroups } from '@/lib/line-breaks';
import { type AyahSound, SAMPLE_RATE } from './audio';
import { bannerSvg, titleIn, titleSvg } from './banner';
import { CAPTION_LINE, type CaptionText, captionLines, captionOf } from './captions';
import {
  type Box,
  type CardContent,
  type CardFonts,
  canvases,
  contextOf,
  drawEdge,
  drawLines,
  drawMark,
  FRAME,
  frameOf,
  loadCardFonts,
  type MakeCanvas,
  measured,
  picture,
  pngOf,
  roundedPath,
  SIZES,
  titleOf,
} from './card';
import { type CardText, fitText, LINE_HEIGHT, type Recited } from './layout';
import type { VideoLook } from './look';
import { groundOf } from './moods';
import { FAINT, MOOD_PALETTES } from './palettes';
import { ENDING, FPS, OPENING, planOf, type Timeline, timelineOf } from './plan';
import { portraitsOf } from './portrait';
import { eased, waveOf } from './wave';
import { fits } from './word-times';
import { estimateWords, recitedAt, voicedParts, type WordTime } from './words';

/**
 * What a video shows at any moment (the owner's twenty-first pass; its opening, names, reciter's
 * picture, moods, translation and ending since the thirty-third). Every picture depends on its time
 * alone, so the maker (video.ts) may draw them faster than they play, and the panel one of them.
 *
 * Drawn in this order: the mood's ground, the frame around it, what stands still over it, the Ayah,
 * the sound's shape and time, the Surah's title, and the opening's or the ending's card.
 */

/** One Ayah fades out just before the next begins, which then fades in: never one over the other. */
const FADE_S = 0.2;
/** With motion, an Ayah comes from this far below its place, and leaves as far above it. */
const DRIFT = 12;
/** The words' colours pass from one to the next over this long. */
const WORD_S = 0.18;
/** The waveform's bars, and how wide the soft edge is between what has played and what hasn't. */
const WAVE = { pitch: 8, bar: 4, tall: 30, edge: 44 };
/** The title over the opening and the ending, at its tallest, and how much larger it is at the start. */
const TITLE = { tall: 290, larger: 0.05 };

/** An Ayah too long for the shape: it says which, so fewer or another shape can be chosen. */
export class AyahTooLongError extends Error {
  constructor(readonly ayah: number) {
    super(`share: Ayah ${ayah} doesn't fit`);
  }
}

export type Captions = {
  /** One for each of the content's Ayahs, as the edition has them. */
  texts: readonly string[];
  language: string;
  direction: 'ltr' | 'rtl';
};

export type SceneRequest = {
  content: CardContent;
  look: VideoLook;
  /** The card rounded, in its frame; otherwise it fills the picture. */
  frame: boolean;
  /** The words written on it, in the interface's language. */
  words: {
    reciter: string;
    /** The Surah and the Ayahs: "Al-Baqara · Ayahs 10–20". */
    names: string;
    /** Each Ayah's Juz' and page. */
    divisions: readonly string[];
    /** Seconds, as a clock shows them. */
    clock: (seconds: number) => string;
  };
  /** The reciter's photo, if there is one. */
  photo: string | null;
  captions: Captions | null;
};

export type Scene = {
  canvas: HTMLCanvasElement;
  timeline: Timeline;
  /** Draws the video as it is at `time` seconds. */
  draw: (time: number) => void;
  /** Gives back its canvases: nothing can be drawn with it after. */
  free: () => void;
};

/** A colour between two (`#rrggbb`), `share` of the way from the first to the second. */
const mixed = (one: string, other: string, share: number) => {
  const part = (color: string, n: number) => Number.parseInt(color.slice(n, n + 2), 16);
  const parts = [1, 3, 5].map((n) => part(one, n) + (part(other, n) - part(one, n)) * share);
  return `rgb(${parts.map(Math.round).join(' ')})`;
};

const between = (from: Box, to: Box, share: number): Box => {
  const at = (a: number, b: number) => a + (b - a) * share;
  return {
    x: at(from.x, to.x),
    y: at(from.y, to.y),
    width: at(from.width, to.width),
    height: at(from.height, to.height),
  };
};

const isRtl = (text: string) => /[\u0590-\u08ff]/.test(text);

/** Words in the interface's face, on one line, made smaller only where the room asks for it. */
function write(
  context: CanvasRenderingContext2D,
  fonts: CardFonts,
  text: string,
  {
    x,
    middle,
    size,
    weight = 600,
    color,
    align = 'center',
    room,
  }: {
    x: number;
    /** The line's middle. */
    middle: number;
    size: number;
    weight?: 400 | 600;
    color: string;
    align?: 'left' | 'center' | 'right';
    room: number;
  },
) {
  const font = (px: number) => `${weight} ${px}px ${fonts.ui}`;
  context.font = font(size);
  context.direction = isRtl(text) ? 'rtl' : 'ltr';
  const wide = context.measureText(text).width;
  if (wide > room) context.font = font(Math.floor((size * room) / wide));
  context.textAlign = align;
  context.textBaseline = 'alphabetic';
  context.fillStyle = color;
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = context.measureText(text);
  context.fillText(text, x, middle + (up - down) / 2);
}

/** An Ayah as it is set on the video, with its translation. */
type Verse = {
  text: CardText;
  top: number;
  caption: { lines: string[]; size: number; top: number } | null;
};

export async function sceneOf(request: SceneRequest, sound: AyahSound): Promise<Scene> {
  const { content, look, frame: framed, words, captions } = request;
  const { mood, motion, byWord, portrait } = look;
  const colors = MOOD_PALETTES[mood];
  const plan = planOf({
    ...look,
    frame: framed,
    over: look.names || look.division,
  });
  const { width, height } = plan;
  const timeline = timelineOf(sound.duration, look.opening, look.ending);
  const said = [
    words.reciter,
    words.names,
    ...words.divisions,
    words.clock(0),
    words.clock(123456),
    ...(captions?.texts ?? []),
  ].join(' ');
  const [fonts, title] = await Promise.all([loadCardFonts(content, said), titleOf(content.surah)]);
  const { make, free } = canvases();
  const { circle, faint } = await portraitsOf(make, request.photo, words.reciter, fonts, colors);
  const canvas = make(width, height);
  const context = contextOf(canvas);
  context.imageSmoothingQuality = 'high';

  // The Ayahs, each set before anything is made: one that doesn't fit is known at once.
  const probe = contextOf(make(8, 8), true);
  const verses = content.ayahs.map((ayah, i) => {
    const verse = setVerse(probe, fonts, content, i, captions, plan.text, SIZES[look.shape]);
    if (verse) return verse;
    free();
    throw new AyahTooLongError(ayah.number);
  });

  // The Surah's title: at its place in the banner, and large on the opening's and the ending's card.
  const titleWidth = calligraphy.widths[content.surah - 1] ?? 1;
  const titleHeight = calligraphy.height;
  const inBanner = titleIn(plan.banner.width, plan.banner.height, titleWidth, titleHeight);
  const settled: Box = {
    ...inBanner,
    x: plan.banner.x + inBanner.x,
    y: plan.banner.y + inBanner.y,
  };
  const tall = Math.min(TITLE.tall, (plan.card.width * titleHeight) / titleWidth);
  const wide = (tall * titleWidth) / titleHeight;
  const titled = (w: number, h: number) =>
    picture(titleSvg(title, titleWidth, titleHeight, colors.ink, Math.ceil(w), Math.ceil(h)));
  const [banner, small, large] = await Promise.all([
    picture(
      bannerSvg({
        width: plan.banner.width,
        height: plan.banner.height,
        title: '',
        titleWidth,
        titleHeight,
        colors,
      }),
    ),
    titled(settled.width, settled.height),
    look.opening || look.ending
      ? titled(wide * (1 + TITLE.larger), tall * (1 + TITLE.larger))
      : null,
  ]);

  const drawBanner = (target: CanvasRenderingContext2D) => {
    const { x, y, width: w, height: h } = plan.banner;
    target.drawImage(banner, x, y, w, h);
  };

  // What else stands still while the Ayahs change, on a layer of its own over the ground.
  const still = make(width, height);
  const on = contextOf(still, true);
  on.imageSmoothingQuality = 'high';
  if (plan.name)
    write(on, fonts, words.reciter, {
      x: plan.name.x + plan.name.width / 2,
      middle: plan.name.y + plan.name.height / 2,
      size: 34,
      color: colors.quiet,
      room: plan.name.width,
    });
  if (plan.badge) {
    const { x, y, width: d } = plan.badge;
    on.drawImage(circle, x, y, d, d);
  }
  if (plan.pill) drawPill(on, fonts, plan.pill, words.reciter, circle, colors);

  // The line over the Ayahs: the names, and the Juz' and page of the Ayah being recited.
  const overs = new Map<string, HTMLCanvasElement>();
  const overOf = (i: number): HTMLCanvasElement | null => {
    if (!plan.over) return null;
    const division = look.division ? (words.divisions[i] ?? '') : '';
    let layer = overs.get(division);
    if (!layer) {
      layer = make(plan.over.width, plan.over.height);
      drawOver(contextOf(layer, true), fonts, look.names ? words.names : '', division, colors);
      overs.set(division, layer);
    }
    return layer;
  };

  // The ground, with the reciter's faint picture on it, the frame around it, and Suhuf's mark, which
  // stays from the first picture to the last.
  const ground = groundOf(make, mood, width, height, plan.text, motion);
  const faded = plan.watermark ? faint(FAINT[mood]) : null;
  const around = framed ? surround(make, width, height, colors) : null;
  // Where the ground stands still, one picture holds it all.
  let whole: HTMLCanvasElement | null = null;
  const drawGround = (target: CanvasRenderingContext2D, time: number, stage: number) => {
    ground.draw(target, time, timeline.total);
    if (faded && plan.watermark) {
      target.globalAlpha = stage;
      const { x, y, width: d } = plan.watermark;
      target.drawImage(faded, x, y, d, d);
      target.globalAlpha = 1;
    }
    if (around) target.drawImage(around, 0, 0);
    if (plan.mark) drawMark(target, fonts, width / 2, plan.mark.y + plan.mark.height - 26, colors);
  };

  // The sound's shape: what has played fills behind a soft edge.
  const bars = new Path2D();
  const { wave } = plan;
  const count = wave ? Math.min(88, Math.floor(wave.width / WAVE.pitch)) : 0;
  const waveWidth = count * WAVE.pitch;
  const waveX = wave ? wave.x + (wave.width - waveWidth) / 2 : 0;
  if (wave) {
    const middle = wave.y + wave.height / 2;
    waveOf(sound.channels[0], count).forEach((level, n) => {
      const x = waveX + (n + 0.5) * WAVE.pitch;
      // Its round ends reach half its width further. A line of no length would not be drawn.
      const half = Math.max(0.1, level * WAVE.tall);
      bars.moveTo(x, middle - half);
      bars.lineTo(x, middle + half);
    });
  }
  const drawSound = (time: number) => {
    // It fills as the recitation plays, evenly from picture to picture.
    const played = Math.min(1, Math.max(0, (time - timeline.voiceAt) / sound.duration));
    context.lineCap = 'round';
    if (wave) {
      const from = waveX - WAVE.edge + played * (waveWidth + WAVE.edge);
      const fill = context.createLinearGradient(from, 0, from + WAVE.edge, 0);
      for (let n = 0; n <= 6; n++)
        fill.addColorStop(n / 6, mixed(colors.wave, colors.waveRest, eased(n / 6)));
      context.strokeStyle = fill;
      context.lineWidth = WAVE.bar;
      context.stroke(bars);
    }
    if (plan.bar) {
      const { x, y, width: long, height: room } = plan.bar;
      const [thick, middle] = [6, y + room / 2];
      for (const [color, share] of [
        [colors.waveRest, 1],
        [colors.wave, played],
      ] as const) {
        if (share * long < thick) continue;
        context.strokeStyle = color;
        context.lineWidth = thick;
        context.beginPath();
        context.moveTo(x + thick / 2, middle);
        context.lineTo(x + share * long - thick / 2, middle);
        context.stroke();
      }
    }
    if (plan.left) {
      const { x, y, width: room, height: line } = plan.left;
      const alone = !plan.bar;
      write(context, fonts, words.clock(Math.ceil(sound.duration * (1 - played) - 1e-6)), {
        x: alone ? x + room / 2 : x + room,
        middle: y + line / 2,
        size: 28,
        color: colors.quiet,
        align: alone ? 'center' : 'right',
        room,
      });
    }
  };

  // An Ayah with its words as they are at one moment, on layers kept for it: the state before a
  // change, and the one after. Both are clear around the letters, so any ground may move behind.
  const reach = 24;
  const area = {
    x: Math.max(0, plan.text.x - reach),
    y: plan.text.y,
    width: Math.min(width, plan.text.width + 2 * reach),
    height: plan.text.height,
  };
  const layerOn = () => {
    const layer = make(area.width, area.height);
    return { canvas: layer, context: contextOf(layer, true), holds: '' };
  };
  const layers = [layerOn(), layerOn()];
  const blend = layerOn();
  const verseOn = (i: number, recited: Recited | undefined) => {
    const holds = `${i}/${recited?.now}/${recited?.reached}`;
    const held = layers.find((layer) => layer.holds === holds);
    if (held) return held.canvas;
    const layer = layers.shift() as (typeof layers)[number];
    layers.push(layer);
    const verse = verses[i] as Verse;
    const pen = layer.context;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, area.width, area.height);
    pen.setTransform(1, 0, 0, 1, -area.x, -area.y);
    drawLines(pen, fonts, verse.text, width / 2, verse.top, colors, recited);
    if (verse.caption && captions) {
      const { lines, size, top } = verse.caption;
      pen.font = `400 ${size}px ${fonts.ui}`;
      pen.direction = captions.direction;
      pen.textAlign = 'center';
      pen.textBaseline = 'alphabetic';
      pen.fillStyle = colors.quiet;
      const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText('x');
      lines.forEach((line, n) => {
        const middle = top + (n + 0.5) * CAPTION_LINE * size;
        pen.fillText(line, width / 2, middle + (up - down) / 2);
      });
    }
    layer.holds = holds;
    return layer.canvas;
  };
  const timed = new Map<number, { words: readonly WordTime[]; count: number }>();
  const wordsOf = (i: number) => {
    let found = timed.get(i);
    if (!found) {
      const { number, text } = content.ayahs[i] as CardContent['ayahs'][number];
      const from = sound.starts[i]?.at ?? 0;
      const to = sound.starts[i + 1]?.at ?? sound.duration;
      const published = sound.words?.get(number);
      found = {
        words:
          published && fits(published, text)
            ? published
            : estimateWords(text, voicedParts(sound.channels[0], SAMPLE_RATE, from, to)),
        count: wordGroups(text).length,
      };
      timed.set(i, found);
    }
    return found;
  };
  /** The Ayah at `time` seconds of the recitation, a colour passing over included. */
  const verseAt = (i: number, time: number): HTMLCanvasElement => {
    if (!byWord) return verseOn(i, undefined);
    const { words: times, count: all } = wordsOf(i);
    const recited = recitedAt(times, all, time);
    // When this state began: a word's start, or the last one's end.
    const n = times.findLastIndex((word) => word.start <= time + 1e-6);
    const began = recited.now < 0 ? times[n]?.end : times[n]?.start;
    if (recited.reached >= 0 && began !== undefined) {
      // Done before the next word begins, however short this one is.
      const next = times[n + 1]?.start ?? Number.POSITIVE_INFINITY;
      const since = (time - began) / Math.min(WORD_S, Math.max(next - began, 1 / FPS));
      if (since < 1) {
        // One state goes as the other comes, their sum always whole: no letter ever thins.
        const before = verseOn(i, recitedAt(times, all, began - 1e-3));
        const after = verseOn(i, recited);
        const share = eased(since);
        const pen = blend.context;
        pen.globalCompositeOperation = 'copy';
        pen.globalAlpha = 1 - share;
        pen.drawImage(before, 0, 0);
        pen.globalCompositeOperation = 'lighter';
        pen.globalAlpha = share;
        pen.drawImage(after, 0, 0);
        return blend.canvas;
      }
    }
    return verseOn(i, recited);
  };

  const drawAyahs = (time: number, stage: number) => {
    const recited = time - timeline.voiceAt;
    const i = Math.max(
      0,
      sound.starts.findLastIndex(({ at }) => at <= recited + 1e-6),
    );
    // How much of the Ayah shows: it comes in at its start, and goes just before the next one's.
    const since = i > 0 ? (recited - (sound.starts[i]?.at ?? 0)) / FADE_S : 1;
    const left = ((sound.starts[i + 1]?.at ?? Number.POSITIVE_INFINITY) - recited) / FADE_S;
    const shown = eased(Math.min(1, since, left));
    const goes = left < since ? -1 : 1;
    context.globalAlpha = stage * shown;
    context.drawImage(
      verseAt(i, recited),
      area.x,
      area.y + (motion ? Math.round((1 - shown) * DRIFT * goes * 4) / 4 : 0),
    );
    const over = overOf(i);
    if (over && plan.over) {
      // It passes over with the Ayah only where the next one's is another.
      const other = overOf(left < since ? i + 1 : Math.max(0, i - 1));
      context.globalAlpha = stage * (other === over ? 1 : shown);
      context.drawImage(over, plan.over.x, plan.over.y);
    }
    context.globalAlpha = 1;
  };

  const drawCard = (
    kind: 'opening' | 'ending',
    since: number,
    until: number,
    travel: number,
  ): Box => {
    const box = plan.card;
    const middle = box.x + box.width / 2;
    const picture = portrait === 'none' ? 0 : 168;
    // The title, the names, the divider, the reciter.
    const total = tall + 34 + 64 + 86 + (picture && picture + 18) + 56;
    let y = box.y + (box.height - total) / 2;
    // The name is a little larger at the first picture and at the last, so that they are the same.
    const length = kind === 'opening' ? OPENING.hold + OPENING.settle : ENDING.settle + ENDING.hold;
    const near = kind === 'opening' ? since / length : until / length;
    const grown = motion ? TITLE.larger * (1 - eased(near)) : 0;
    const at: Box = {
      x: middle - (wide * (1 + grown)) / 2,
      y: y - (tall * grown) / 2,
      width: wide * (1 + grown),
      height: tall * (1 + grown),
    };
    // The reciter comes after the names, and is gone at the last picture, which is again the first;
    // with no opening to go on to, everything goes.
    const shows = (after: number) => {
      const names = after === 0;
      const comes = (kind === 'opening' ? since : since - ENDING.settle * 0.6) - after;
      const leaves = kind === 'opening' || (names && look.opening) ? 1 : until / 0.45;
      const come = kind === 'opening' && names ? 1 : comes / 0.45;
      return eased(Math.min(come, leaves)) * eased(1 - travel * 2.2);
    };
    const rise = (share: number) => (motion ? (1 - share) * 14 : 0);
    y += tall + 34;
    const first = shows(0);
    context.globalAlpha = first;
    write(context, fonts, words.names, {
      x: middle,
      middle: y + 32 + rise(first),
      size: 48,
      color: colors.ink,
      room: box.width,
    });
    y += 64;
    const second = shows(0.25);
    context.globalAlpha = second;
    drawDivider(context, middle, y + 43, 250 * (motion ? 0.4 + 0.6 * second : 1), colors);
    y += 86;
    const third = shows(0.4);
    context.globalAlpha = third;
    if (picture) {
      context.drawImage(circle, middle - picture / 2, y + rise(third), picture, picture);
      y += picture + 18;
    }
    write(context, fonts, words.reciter, {
      x: middle,
      middle: y + 28 + rise(third),
      size: 40,
      color: colors.quiet,
      room: box.width,
    });
    context.globalAlpha = 1;
    return at;
  };

  const draw = (time: number) => {
    const { stage, travel, card, since, until } = timeline.at(time);
    if (!ground.moves && stage === 1) {
      if (!whole) {
        whole = make(width, height);
        const all = contextOf(whole);
        drawGround(all, 0, 1);
        drawBanner(all);
        all.drawImage(still, 0, 0);
      }
      context.drawImage(whole, 0, 0);
    } else {
      drawGround(context, time, stage);
      context.globalAlpha = travel;
      if (travel > 0) drawBanner(context);
      context.globalAlpha = stage;
      if (stage > 0) context.drawImage(still, 0, 0);
      context.globalAlpha = 1;
    }
    if (stage > 0) {
      drawAyahs(time, stage);
      context.globalAlpha = stage;
      drawSound(time);
      context.globalAlpha = 1;
    }
    if (card && large) {
      const at = between(drawCard(card, since, until, travel), settled, travel);
      // With no opening to go on to, the ending fades out.
      if (!look.opening) context.globalAlpha = eased(until / 0.5);
      context.drawImage(large, at.x, at.y, at.width, at.height);
      context.globalAlpha = 1;
    } else context.drawImage(small, settled.x, settled.y, settled.width, settled.height);
  };
  return { canvas, timeline, draw, free };
}

/** An Ayah's lines and its translation's, as large as the room allows; null when they don't fit. */
function setVerse(
  probe: CanvasRenderingContext2D,
  fonts: CardFonts,
  content: CardContent,
  i: number,
  captions: Captions | null,
  room: Box,
  sizes: { min: number; max: number },
): Verse | null {
  const ayah = measured(probe, fonts, content.ayahs.slice(i, i + 1));
  const caption = captions?.texts[i]
    ? captionMeasured(probe, fonts, captions.texts[i], captions.language)
    : null;
  // The translation goes with the Ayah's size, and only where nothing else fits, smaller than that.
  for (const least of caption ? [28, 24] : [0]) {
    const small = least === 24;
    const sizeOf = (size: number) =>
      small ? least : Math.round(Math.min(40, Math.max(least, size * 0.5)));
    const linesOf = (size: number) => {
      const lines = caption ? captionLines(caption, room.width / size) : [];
      return { lines, height: lines.length * CAPTION_LINE * size };
    };
    const gap = (size: number) => (caption ? Math.round(10 + size * 0.2) : 0);
    const text = fitText(ayah, {
      width: room.width,
      height: room.height,
      ...sizes,
      under: (size) => (caption ? gap(size) + linesOf(sizeOf(size)).height : 0),
    });
    if (!text) continue;
    const size = sizeOf(text.size);
    const { lines, height } = linesOf(size);
    const own = text.lines.length * LINE_HEIGHT * text.size;
    const top = room.y + (room.height - own - gap(text.size) - height) / 2;
    return {
      text,
      top,
      caption: caption && { lines, size, top: top + own + gap(text.size) },
    };
  }
  return null;
}

function captionMeasured(
  probe: CanvasRenderingContext2D,
  fonts: CardFonts,
  text: string,
  language: string,
): CaptionText {
  probe.font = `400 100px ${fonts.ui}`;
  return captionOf(text, language, (part) => probe.measureText(part).width / 100);
}

type Colors = (typeof MOOD_PALETTES)['light'];

/** The rounded frame: what is around the card, clear where the card is. */
function surround(
  make: MakeCanvas,
  width: number,
  height: number,
  colors: Colors,
): HTMLCanvasElement {
  const canvas = make(width, height);
  const context = contextOf(canvas, true);
  const frame = frameOf({ width, height }, FRAME);
  context.fillStyle = colors.around;
  context.fillRect(0, 0, width, height);
  drawEdge(context, frame, colors);
  context.globalCompositeOperation = 'destination-out';
  roundedPath(context, frame, frame.radius);
  context.fill();
  return canvas;
}

/** The reciter's picture and name in one rounded shape, at the left or the right of its row. */
function drawPill(
  context: CanvasRenderingContext2D,
  fonts: CardFonts,
  { x, y, width, height, side }: Box & { side: 'left' | 'right' },
  name: string,
  circle: HTMLCanvasElement,
  colors: Colors,
) {
  const [inset, size] = [6, 32];
  const d = height - 2 * inset;
  const room = width - d - 60;
  context.font = `600 ${size}px ${fonts.ui}`;
  const long = Math.min(room, context.measureText(name).width);
  const own = { y, height, width: inset + d + 18 + long + 30, x };
  if (side === 'right') own.x = x + width - own.width;
  roundedPath(context, own, height / 2);
  context.fillStyle = colors.cartouche;
  context.fill();
  context.strokeStyle = colors.edge;
  context.lineWidth = 2;
  context.stroke();
  // The picture at the side the name is read from.
  const rtl = isRtl(name);
  context.drawImage(circle, rtl ? own.x + own.width - inset - d : own.x + inset, y + inset, d, d);
  write(context, fonts, name, {
    x: rtl ? own.x + own.width - inset - d - 18 : own.x + inset + d + 18,
    middle: y + height / 2,
    size,
    color: colors.quiet,
    align: rtl ? 'right' : 'left',
    room,
  });
}

/** The names, and the Juz' and page in a fine outline, as one centred group read in its own order. */
function drawOver(
  context: CanvasRenderingContext2D,
  fonts: CardFonts,
  names: string,
  division: string,
  colors: Colors,
) {
  const { width, height } = context.canvas;
  const middle = height / 2;
  const [size, small, side, gap] = [36, 27, 18, 20];
  const wide = (text: string, font: string) => {
    context.font = `${font} ${fonts.ui}`;
    return text ? context.measureText(text).width : 0;
  };
  const outline = division ? wide(division, `600 ${small}px`) + 2 * side : 0;
  const room = width - outline - (outline && names ? gap : 0);
  const text = Math.min(room, wide(names, `600 ${size}px`));
  const total = text + outline + (text && outline ? gap : 0);
  const rtl = isRtl(names || division);
  const start = (width - total) / 2;
  if (names)
    write(context, fonts, names, {
      x: (rtl ? start + total - text : start) + text / 2,
      middle,
      size,
      color: colors.quiet,
      room: text + 1,
    });
  if (!division) return;
  const box = {
    x: rtl ? start : start + total - outline,
    y: middle - 22,
    width: outline,
    height: 44,
  };
  roundedPath(context, box, 22);
  context.strokeStyle = colors.edge;
  context.lineWidth = 2;
  context.stroke();
  write(context, fonts, division, {
    x: box.x + outline / 2,
    middle,
    size: small,
    color: colors.quiet,
    room: outline,
  });
}

/** A fine line with an eight-pointed star at its middle. */
function drawDivider(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  long: number,
  colors: Colors,
) {
  context.strokeStyle = colors.line;
  context.fillStyle = colors.line;
  context.lineWidth = 2;
  context.lineCap = 'round';
  context.beginPath();
  for (const side of [-1, 1]) {
    context.moveTo(x + side * 26, y);
    context.lineTo(x + side * (26 + long / 2), y);
  }
  context.stroke();
  for (const turn of [0, Math.PI / 4]) {
    context.save();
    context.translate(x, y);
    context.rotate(turn);
    context.fillRect(-7, -7, 14, 14);
    context.restore();
  }
}

/** A stand-in for a recitation that hasn't been fetched: its length, and no sound. */
function silent(content: CardContent): AyahSound {
  const each = 10;
  const none = new Float32Array(1000);
  return {
    channels: [none, none],
    starts: content.ayahs.map(({ number }, i) => ({ ayah: number, at: i * each })),
    duration: content.ayahs.length * each,
    words: new Map(
      content.ayahs.map(({ number, text }, i) => [
        number,
        wordGroups(text).map((_, word, all) => ({
          word,
          start: i * each + (word * each) / all.length,
          end: i * each + ((word + 1) * each) / all.length,
        })),
      ]),
    ),
  };
}

export type Still = 'opening' | 'ayahs' | 'ending';

/** One picture of a video before it is made: its opening, its first Ayah a few words in, its ending. */
export async function stillOf(request: SceneRequest, moment: Still): Promise<Blob> {
  const sound = silent(request.content);
  const { canvas, timeline, draw, free } = await sceneOf(request, sound);
  if (moment === 'opening' && request.look.opening) draw(OPENING.hold - 0.3);
  else if (moment === 'ending' && request.look.ending) draw(timeline.total - 0.9);
  else {
    const first = wordGroups(request.content.ayahs[0]?.text ?? '').length;
    draw(timeline.voiceAt + (1.6 / Math.max(2, first)) * 10);
  }
  return pngOf(canvas).finally(free);
}
