// Everything that a player can wear: the colours, and the shapes of the flowers. The shaders paint with them, the
// window of the lineage shows them as samples.
import { LOOKS, type LookPlace, styleOf } from '../../../shared/lineage.ts';
import { CROWN_LOOK } from '../../../shared/results.ts';

type Rgb = readonly [number, number, number];

interface LookColor {
  /** As on the screen, `#rrggbb`. */
  main: string;
  /** The middle of a flower, or the other end of a shimmer. */
  second: string;
}

/**
 * In the order of `LOOKS`, then that of the twins (see `TWIN_LOOK`). After the flowers come the crown (see `CROWN_LOOK`)
 * and the flowers of the adventures (see `flowerOf`). The emblems have no colour of their own.
 */
const COLORS: Record<LookPlace, readonly LookColor[]> = {
  crest: LOOKS.crest.map(() => ({ main: '#ffd76a', second: '#f5b335' })),
  shimmer: [
    { main: '#ffc247', second: '#ff8a2a' },
    { main: '#8fdcff', second: '#c9f4ff' },
    { main: '#ff86ad', second: '#ffc0d3' },
    { main: '#9be15d', second: '#4fc7a0' },
    { main: '#ff9ce0', second: '#7fe7ff' },
    { main: '#ffd76a', second: '#ff6f9f' },
  ],
  flower: [
    { main: '#fffaf0', second: '#f5b335' },
    { main: '#ef3d22', second: '#2a140a' },
    { main: '#4a78ff', second: '#2a2f86' },
    { main: '#ffd91f', second: '#d98f0c' },
    { main: '#f2fff0', second: '#8fc95e' },
    { main: '#ffae2b', second: '#a3102e' },
    { main: '#5b9ff5', second: '#ffd23c' },
    { main: '#d8588f', second: '#dcec86' },
    { main: '#fff4f4', second: '#ff86aa' },
  ],
  trail: [
    { main: '#ffbf33', second: '#ffe59a' },
    { main: '#ff9fc2', second: '#ffe1ec' },
    { main: '#a97bff', second: '#d9c6ff' },
    { main: '#6fe6b0', second: '#d3ffe9' },
    { main: '#fff1bd', second: '#9fd4ff' },
    { main: '#ff7a9c', second: '#ffdf8a' },
  ],
};

/** All colours of a place, in the order of the choices. */
export const colorsOf = (place: LookPlace) => COLORS[place];

/** The colours of a choice, 1 for the first one. */
export const lookColor = (place: LookPlace, choice: number): LookColor | undefined => COLORS[place][choice - 1];

/** What a packed style shows in this place. What only a newer version has is left out: no shader here could draw it. */
export function wornLook(style: number, place: LookPlace): number {
  const choice = styleOf(style, place);
  return lookColor(place, choice) ? choice : 0;
}

const channel = (hex: string, index: number) => {
  const value = Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};
/** A colour of the screen in linear space, as the shaders need it. */
export const toLinear = (hex: string): Rgb => [channel(hex, 0), channel(hex, 1), channel(hex, 2)];
/** A linear colour for the style sheet. */
export const toCss = (color: Rgb) => `color(srgb-linear ${color.join(' ')})`;

/** The shape of a flower with a radius of about 1. */
export interface FlowerShape {
  petals: number;
  /** length and half width of a petal */
  length: number;
  width: number;
  /** below 1: widest near the middle of the flower, above 1: widest near the tip */
  belly: number;
  /** small: a round tip, 1: a pointed one */
  tip: number;
  /** how steeply a petal rises, in radians, and how far its tip bends down again */
  rise: number;
  droop: number;
  /** 1: the petal opens like a trumpet and ends in teeth */
  fringe: number;
  /** radius and height of the middle */
  heart: number;
  dome: number;
  /** the part of a petal that has the colour of the middle: a share from the inside, or from the tip if negative */
  mark: number;
  /** varnish, 0..1 */
  gloss: number;
}

/** The crown has so many points, with a pearl on each. */
export const CROWN_POINTS = 6;
/** Its number in the shaders, where the flowers are counted from 0. */
export const CROWN = CROWN_LOOK - 1;

/** In the order of `LOOKS.flower`, then the crown and the flowers of the adventures. */
export const FLOWER_SHAPES: readonly FlowerShape[] = [
  // daisy
  {
    petals: 13,
    length: 0.74,
    width: 0.135,
    belly: 0.85,
    tip: 0.42,
    rise: 0.12,
    droop: 0.1,
    fringe: 0,
    heart: 0.31,
    dome: 0.18,
    mark: 0.06,
    gloss: 0,
  },
  // poppy
  {
    petals: 5,
    length: 0.86,
    width: 0.62,
    belly: 1.5,
    tip: 0.4,
    rise: 0.44,
    droop: 0.08,
    fringe: 0,
    heart: 0.2,
    dome: 0.2,
    mark: 0.36,
    gloss: 0.15,
  },
  // cornflower
  {
    petals: 9,
    length: 0.86,
    width: 0.24,
    belly: 1.6,
    tip: 0.5,
    rise: 0.36,
    droop: 0.06,
    fringe: 1,
    heart: 0.26,
    dome: 0.22,
    mark: 0.3,
    gloss: 0,
  },
  // buttercup
  {
    petals: 5,
    length: 0.76,
    width: 0.48,
    belly: 1.25,
    tip: 0.4,
    rise: 0.4,
    droop: 0.02,
    fringe: 0,
    heart: 0.25,
    dome: 0.16,
    mark: 0.18,
    gloss: 1,
  },
  // snowdrop
  {
    petals: 6,
    length: 0.86,
    width: 0.27,
    belly: 0.9,
    tip: 0.8,
    rise: 0.3,
    droop: 0.14,
    fringe: 0,
    heart: 0.17,
    dome: 0.16,
    mark: -0.3,
    gloss: 0.2,
  },
  // the crown has a shape of its own in the shader, of which only the number of its parts is told here
  {
    petals: 2 * CROWN_POINTS,
    length: 1,
    width: 1,
    belly: 1,
    tip: 1,
    rise: 0,
    droop: 0,
    fringe: 0,
    heart: 1,
    dome: 1,
    mark: 0,
    gloss: 0,
  },
  // forget-me-not
  {
    petals: 5,
    length: 0.72,
    width: 0.45,
    belly: 1.3,
    tip: 0.3,
    rise: 0.1,
    droop: 0.03,
    fringe: 0,
    heart: 0.18,
    dome: 0.12,
    mark: 0.13,
    gloss: 0,
  },
  // winter rose
  {
    petals: 5,
    length: 0.9,
    width: 0.5,
    belly: 1.02,
    tip: 0.62,
    rise: 0.34,
    droop: 0.1,
    fringe: 0,
    heart: 0.27,
    dome: 0.3,
    mark: 0.12,
    gloss: 0.1,
  },
  // apple blossom
  {
    petals: 5,
    length: 0.82,
    width: 0.5,
    belly: 1.4,
    tip: 0.36,
    rise: 0.24,
    droop: 0.02,
    fringe: 0,
    heart: 0.19,
    dome: 0.2,
    mark: -0.36,
    gloss: 0,
  },
];

/** The mesh has room for so many petals. */
export const MAX_PETALS = Math.max(...FLOWER_SHAPES.map(({ petals }) => petals));
/** The petals begin below the edge of the middle, at this share of its radius. */
export const PETAL_ROOT = 0.55;
