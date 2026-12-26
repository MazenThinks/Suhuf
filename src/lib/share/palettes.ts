import type { BannerColors } from './banner';

/**
 * The colours of the share card and of a video's moods, by themselves: the video's options show
 * them (components/quran/share-video.tsx) without what draws with them (card.ts, moods.ts).
 */

export const CARD_THEMES = ['light', 'dark'] as const;
export type CardTheme = (typeof CARD_THEMES)[number];

export type Palette = BannerColors & {
  /** The end-of-Ayah signs. */
  sign: string;
  /** The mark, the reciter's name. */
  quiet: string;
  /** A video's waveform: what has played, and what hasn't. */
  wave: string;
  waveRest: string;
  /** Around a rounded card, and the card's fine edge. */
  around: string;
  edge: string;
  /** A video's words, the text's own colour: those recited, the word recited now, those to come. */
  played: string;
  now: string;
  ahead: string;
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
    played: '#141312',
    now: '#b0480c',
    ahead: '#8d8375',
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
    played: '#f3eee4',
    now: '#ffb938',
    ahead: '#7d766a',
  },
};

/** A video's moods: the pictures' two colours, and three grounds of their own (moods.ts). */
export const MOODS = ['light', 'dark', 'night', 'parchment', 'geometric'] as const;
export type Mood = (typeof MOODS)[number];

type Ground = {
  /** From its middle outwards, or from its top down. */
  from: string;
  to: string;
  /** The light that drifts over it, at its strongest. */
  light?: { color: string; alpha: number };
  /** How strong the lattice's lines are, away from the text. */
  lines?: number;
};

export const MOOD_PALETTES: Record<Mood, Palette> = {
  ...PALETTES,
  night: {
    ground: '#0f1823',
    field: '#1f2c3b',
    shade: '#162230',
    band: '#5a5140',
    cartouche: '#0f1924',
    line: '#cdae6d',
    ink: '#f2eee3',
    sign: '#cdae6d',
    quiet: '#b9b09b',
    wave: '#cdae6d',
    waveRest: '#37424e',
    around: '#1d2a38',
    edge: '#3b4a5a',
    played: '#f2eee3',
    now: '#ffc24d',
    ahead: '#76808c',
  },
  parchment: {
    ground: '#f3e5c8',
    field: '#dcc08f',
    shade: '#c8a56c',
    band: '#f8edd6',
    cartouche: '#f3e4c4',
    line: '#7d4e1e',
    ink: '#2b1d0e',
    sign: '#7d4e1e',
    quiet: '#59431f',
    wave: '#8a5420',
    waveRest: '#ccb385',
    around: '#cfb483',
    edge: '#b3925c',
    played: '#2b1d0e',
    now: '#9c3a04',
    ahead: '#7d6c50',
  },
  geometric: {
    ground: '#0e2722',
    field: '#1d443a',
    shade: '#14342c',
    band: '#5f6b4d',
    cartouche: '#0e2722',
    line: '#d3b673',
    ink: '#f3f0e4',
    sign: '#d3b673',
    quiet: '#b5bfae',
    wave: '#d3b673',
    waveRest: '#2f5147',
    around: '#1c3f36',
    edge: '#3d6357',
    played: '#f3f0e4',
    now: '#ffc861',
    ahead: '#748a81',
  },
};

/**
 * How strong the reciter's faint picture may be: as much as leaves the names over it their contrast
 * (tests/video-look.test.ts).
 */
export const FAINT: Record<Mood, number> = {
  light: 0.11,
  dark: 0.2,
  night: 0.16,
  parchment: 0.16,
  geometric: 0.2,
};

export const GROUNDS: Record<Exclude<Mood, 'light' | 'dark'>, Ground> = {
  night: { from: '#14202e', to: '#0a1018', light: { color: '#e0b870', alpha: 0.1 } },
  parchment: { from: '#f6ead0', to: '#e7d3ab', light: { color: '#ffffff', alpha: 0.24 } },
  geometric: { from: '#123029', to: '#0b1f1b', lines: 0.26 },
};
