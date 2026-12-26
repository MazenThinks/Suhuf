import type { Box } from './card';
import { eased } from './wave';

/**
 * How a video is laid out in space and in time (the owner's thirty-third pass): pure functions, so
 * every combination of its options can be checked (tests/video-plan.test.ts). What is drawn in these
 * boxes at these moments is scene.ts.
 */

/** reel: 9:16 for TikTok, Reels and Shorts, clear of what they lay over a video; the others as before. */
export const VIDEO_SHAPES = ['reel', 'square', 'story'] as const;
export type VideoShape = (typeof VIDEO_SHAPES)[number];

/** The reciter's picture: a circle; a pill with the name; large and faint in a corner; none. */
export const PORTRAITS = ['badge', 'pill', 'watermark', 'none'] as const;
export type Portrait = (typeof PORTRAITS)[number];
/** Left and right as seen, in both languages. The side is the left one: the apps' buttons are right. */
export const PLACES = ['topLeft', 'topRight', 'side', 'bottomLeft', 'bottomRight'] as const;
export type Place = (typeof PLACES)[number];
/**
 * Where a kind may stand. Only the circle fits at the Ayahs' side: a pill is too wide for it, and the
 * faint picture would be behind them, where no picture goes.
 */
export const placesOf = (portrait: Portrait): readonly Place[] =>
  portrait === 'none'
    ? []
    : portrait === 'badge'
      ? PLACES
      : PLACES.filter((place) => place !== 'side');
/** The place asked for, or the nearest this kind may have. */
export const placeOf = (portrait: Portrait, place: Place): Place =>
  placesOf(portrait).includes(place) ? place : 'bottomLeft';

/**
 * What the apps lay over a 9:16 video of 1080 by 1920. None publishes one size for ordinary videos,
 * and guides differ (architecture §6a), so two areas are kept. `strict` is Google's for vertical
 * advertisements in every app, the largest published: the Ayahs, their translation and the names
 * over them stand in its height. `plain` leaves room for an ordinary post's caption: the waveform,
 * the reciter's name and the mark. Both leave the apps' buttons their column, on both sides alike,
 * so that the video stays centred.
 */
export const SAFE = { top: 288, strictBottom: 1248, plainBottom: 1480, side: 144, edge: 48 };

type Room = {
  width: number;
  height: number;
  top: number;
  bottom: number;
  side: number;
  banner: number;
  /** The Ayahs end above this, whatever stands under them. */
  verses: number;
};
const ROOMS: Record<VideoShape, Room> = {
  reel: {
    width: 1080,
    height: 1920,
    top: SAFE.top,
    bottom: SAFE.plainBottom,
    side: SAFE.side,
    banner: 118,
    verses: SAFE.strictBottom,
  },
  square: { width: 1080, height: 1080, top: 60, bottom: 1044, side: 60, banner: 126, verses: 1080 },
  // Clear of what phones lay over a story: its top 220px and its bottom 280px.
  story: {
    width: 1080,
    height: 1920,
    top: 250,
    bottom: 1620,
    side: 60,
    banner: 126,
    verses: 1920,
  },
};
/** In the rounded frame, the square's and the story's banner stands this much further in. */
const BANNER_IN = 22;

/** The rows' heights, in pixels. */
const ROW = { pill: 76, over: 60, wave: 96, name: 60, progress: 48, mark: 92 };
const GAP = 16;
/** The circle beside the waveform, and at the text's side. Beside the banner it is as tall as it. */
const BADGE = { foot: 136, side: 104 };
const WATERMARK = 440;

export type PlanOptions = {
  shape: VideoShape;
  frame: boolean;
  /** The line over the Ayahs: the Surah and the Ayahs, or their Juz' and page, or both. */
  over: boolean;
  wave: boolean;
  /** A thin bar, and the time left. */
  bar: boolean;
  left: boolean;
  mark: boolean;
  portrait: Portrait;
  place: Place;
};

export type VideoPlan = {
  width: number;
  height: number;
  banner: Box;
  over: Box | null;
  /** The Ayah and its translation, centred in it. */
  text: Box;
  wave: Box | null;
  /** The reciter's name as text; in a pill, the pill has it. */
  name: Box | null;
  pill: (Box & { side: 'left' | 'right' }) | null;
  badge: Box | null;
  watermark: Box | null;
  bar: Box | null;
  left: Box | null;
  mark: Box | null;
  /** Where the opening and the ending stand, centred. */
  card: Box;
};

/** Where everything stands on a video. */
export function planOf(options: PlanOptions): VideoPlan {
  const { shape, frame, over, wave, bar, left, mark, portrait } = options;
  const place = placeOf(portrait, options.place);
  const room = ROOMS[shape];
  const within = frame && shape !== 'reel' ? BANNER_IN : 0;
  const side = room.side + within;
  const inner = room.width - 2 * side;
  const [atTop, atRight] = [place.startsWith('top'), place.endsWith('Right')];
  const badge = portrait === 'badge';
  const pill = portrait === 'pill';

  let y = room.top + within;
  const box = (x: number, top: number, width: number, height: number): Box => ({
    x,
    y: top,
    width,
    height,
  });
  let pillBox: Box | null = null;
  if (pill && atTop) {
    pillBox = box(side, y, inner, ROW.pill);
    y += ROW.pill + GAP;
  }
  const tall = room.banner - (within ? 6 : 0);
  let banner = box(side, y, inner, tall);
  let circle: Box | null = null;
  if (badge && atTop) {
    circle = box(atRight ? side + inner - tall : side, y, tall, tall);
    banner = box(atRight ? side : side + tall + GAP, y, inner - tall - GAP, tall);
  }
  y += tall + GAP;
  const overBox = over ? box(side, y, inner, ROW.over) : null;
  if (over) y += ROW.over;

  // From the bottom up: the mark, the progress, the reciter's name, the waveform.
  let foot = room.bottom;
  const row = (height: number) => {
    foot -= height;
    return box(side, foot, inner, height);
  };
  const markBox = mark ? row(ROW.mark) : null;
  const progress = bar || left ? row(ROW.progress) : null;
  const time = 132;
  const leftBox =
    progress && left
      ? bar
        ? box(side + inner - time, progress.y, time, progress.height)
        : progress
      : null;
  const barBox = progress && bar ? { ...progress, width: inner - (left ? time : 0) } : null;
  let name: Box | null = null;
  // In a pill, wherever it is, the name is in it.
  if (!pill) name = row(ROW.name);
  else if (!atTop) pillBox = row(ROW.pill);
  let waveBox = wave ? row(ROW.wave) : null;
  if (badge && !atTop && place !== 'side') {
    // Beside the waveform and the name, which stay in the middle of the video.
    const d = BADGE.foot;
    if (!waveBox) foot -= d - ROW.name;
    const end = (name as Box).y + ROW.name;
    circle = box(atRight ? side + inner - d : side, (foot + end - d) / 2, d, d);
    const rest = { x: side + d + GAP, width: inner - 2 * (d + GAP) };
    if (waveBox) waveBox = { ...waveBox, ...rest };
    name = waveBox
      ? { ...(name as Box), ...rest }
      : { ...(name as Box), ...rest, y: (foot + end - ROW.name) / 2 };
  }

  const end = Math.min(foot - GAP, room.verses);
  // The Ayahs may stand a little wider than the banner, as on the pictures.
  let margin = shape === 'reel' ? side : room.side + 10;
  if (badge && place === 'side') {
    const d = BADGE.side;
    circle = box(SAFE.edge, (y + end - d) / 2, d, d);
    margin = SAFE.edge + d + GAP;
  }
  const text = box(margin, y, room.width - 2 * margin, end - y);
  let watermark: Box | null = null;
  if (portrait === 'watermark') {
    // In its corner, over the Ayahs or under them: never behind them.
    const d = Math.min(WATERMARK, atTop ? text.y + 30 : room.height - end + 30);
    watermark = box(atRight ? room.width - d + 30 : -30, atTop ? text.y - d : end, d, d);
  }
  const cardEnd = Math.min(room.bottom, room.verses);
  return {
    width: room.width,
    height: room.height,
    banner,
    over: overBox,
    text,
    wave: waveBox,
    name,
    pill: pillBox && { ...pillBox, side: atRight ? 'right' : 'left' },
    badge: circle,
    watermark,
    bar: barBox,
    left: leftBox,
    mark: markBox,
    card: box(side, room.top + within, inner, cardEnd - room.top - within),
  };
}

/** Pictures a second. */
export const FPS = 30;
/** The card stays a moment after the last word. */
const TAIL_S = 0.7;
/**
 * The opening: the Surah's name and its Ayahs, there from the first picture (a cover is often taken
 * from it), then the reciter; then the name goes to its place over the Ayahs, and the recitation
 * begins.
 */
export const OPENING = { hold: 1.8, settle: 0.8, voice: 2.5 };
/** The ending: a rest after the last word, the name back to the middle, and a rest there. */
export const ENDING = { rest: 0.6, settle: 0.8, hold: 1.7 };
/** On its way the name passes where the Ayahs stand: it is over it before they are to be read. */
const TRAVEL = { name: 0.65, ayahs: 0.45 };
const between = (way: number) => ({
  travel: eased(way / TRAVEL.name),
  stage: eased((way - TRAVEL.ayahs) / (1 - TRAVEL.ayahs)),
});

export type Moment = {
  /** How much the Ayahs and what is around them show: 0 on the opening's and the ending's card. */
  stage: number;
  /** Where the Surah's name is: 0 in the middle of the card, 1 at its place over the Ayahs. */
  travel: number;
  /** Which card there is while `stage` is under 1. */
  card: 'opening' | 'ending' | null;
  /** Seconds since the card began, and until it ends. */
  since: number;
  until: number;
};
export type Timeline = {
  /** When the recitation begins, and ends. */
  voiceAt: number;
  voiceEnd: number;
  total: number;
  frames: number;
  at: (time: number) => Moment;
};

/** The video's course around a recitation of `voice` seconds. */
export function timelineOf(voice: number, opening: boolean, ending: boolean): Timeline {
  const voiceAt = opening ? OPENING.voice : 0;
  const voiceEnd = voiceAt + voice;
  const goes = voiceEnd + ENDING.rest;
  const total = ending ? goes + ENDING.settle + ENDING.hold : voiceEnd + TAIL_S;
  const frames = Math.ceil(total * FPS);
  return {
    voiceAt,
    voiceEnd,
    total,
    frames,
    at: (time) => {
      const settled = OPENING.hold + OPENING.settle;
      if (opening && time < settled)
        return {
          ...between((time - OPENING.hold) / OPENING.settle),
          card: 'opening',
          since: time,
          until: settled - time,
        };
      if (ending && time > goes)
        return {
          ...between(1 - (time - goes) / ENDING.settle),
          card: 'ending',
          since: time - goes,
          // To the last picture, which then is the opening's first: played again, it goes on.
          until: Math.max(0, (frames - 1) / FPS - time),
        };
      return { stage: 1, travel: 1, card: null, since: 0, until: 0 };
    },
  };
}
