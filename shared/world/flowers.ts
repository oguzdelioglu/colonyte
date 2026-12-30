// The species of flowers that give nectar and pollen.

export type Shape = 'ball' | 'spike' | 'dish';

export interface FlowerSpec {
  key: string;
  shape: Shape;
  /** Height of the plant: [smallest, largest]. */
  h: [number, number];
  /** Radius of the head: [smallest, largest]. */
  r: [number, number];
  /** Curvature of the dish: the rim is k × radius above the middle. */
  k: number;
  /** Radius of the dome in the middle, as a fraction of the radius of the head. */
  dome: number;
  /** Length of a spike. */
  len: number;
  /** Largest lean of the head (radians). */
  tilt: number;
  nectar: number;
  pollen: number;
  /** Time until an empty flower is full again (s). */
  refill: number;
  /** Start and end of the bloom on the axis of the seasons, see `bloomAt`. */
  bloom: [number, number];
  /** Colours of the petals and of the pollen, in linear space. */
  color: [number, number, number];
  pc: [number, number, number];
  /** How much the wind moves it. */
  sway: number;
}

export const FLOWERS: FlowerSpec[] = [
  {
    key: 'clover',
    shape: 'ball',
    h: [9, 17],
    r: [1.55, 2.05],
    k: 0,
    dome: 0,
    len: 0,
    tilt: 0.2,
    nectar: 1,
    pollen: 0.5,
    refill: 150,
    bloom: [0.4, 2.5],
    color: [0.78, 0.7, 0.72],
    pc: [0.42, 0.24, 0.07],
    sway: 0.6,
  },
  {
    key: 'daisy',
    shape: 'dish',
    h: [16, 30],
    r: [4.1, 5.2],
    k: 0.1,
    dome: 0.34,
    len: 0,
    tilt: 0.3,
    nectar: 0.6,
    pollen: 0.9,
    refill: 170,
    bloom: [0.5, 2.3],
    color: [0.6, 0.6, 0.575],
    pc: [0.8, 0.42, 0.02],
    sway: 0.9,
  },
  {
    key: 'lavender',
    shape: 'spike',
    h: [32, 48],
    r: [1.25, 1.55],
    k: 0,
    dome: 0,
    len: 9,
    tilt: 0.16,
    nectar: 1.7,
    pollen: 0.35,
    refill: 170,
    bloom: [0.95, 2.2],
    color: [0.2, 0.075, 0.42],
    pc: [0.55, 0.3, 0.05],
    sway: 1.2,
  },
  {
    key: 'poppy',
    shape: 'dish',
    h: [28, 46],
    r: [5.4, 7],
    k: 0.34,
    dome: 0.2,
    len: 0,
    tilt: 0.32,
    nectar: 0,
    pollen: 2.4,
    refill: 210,
    bloom: [0.6, 1.6],
    color: [0.62, 0.02, 0.006],
    pc: [0.055, 0.04, 0.075],
    sway: 1.3,
  },
  {
    key: 'sunflower',
    shape: 'dish',
    h: [112, 150],
    r: [15, 19],
    k: -0.05,
    dome: 0,
    len: 0,
    tilt: 0.98,
    nectar: 4.2,
    pollen: 3.4,
    refill: 260,
    bloom: [1.25, 2.45],
    color: [0.86, 0.44, 0.012],
    pc: [0.86, 0.4, 0.01],
    sway: 0.9,
  },
  {
    key: 'dandelion',
    shape: 'dish',
    h: [8, 18],
    r: [2.5, 3.1],
    k: -0.24,
    dome: 0.55,
    len: 0,
    tilt: 0.22,
    nectar: 1.1,
    pollen: 1.4,
    refill: 150,
    bloom: [0.05, 1.15],
    color: [0.88, 0.5, 0.01],
    pc: [0.88, 0.38, 0.01],
    sway: 0.6,
  },
  {
    key: 'crocus',
    shape: 'dish',
    h: [6, 10],
    r: [2.4, 3.1],
    k: 0.75,
    dome: 0.18,
    len: 0,
    tilt: 0.12,
    nectar: 0.8,
    pollen: 1.5,
    refill: 120,
    bloom: [3.72, 0.55],
    color: [0.3, 0.13, 0.6],
    pc: [0.9, 0.3, 0.01],
    sway: 0.4,
  },
  {
    key: 'geranium',
    shape: 'ball',
    h: [22, 34],
    r: [3.4, 4.4],
    k: 0,
    dome: 0,
    len: 0,
    tilt: 0.2,
    nectar: 0.9,
    pollen: 0.6,
    refill: 190,
    bloom: [0.3, 2.8],
    color: [0.7, 0.03, 0.09],
    pc: [0.7, 0.35, 0.1],
    sway: 0.6,
  },
  {
    key: 'ivy',
    shape: 'ball',
    h: [3, 5],
    r: [1.6, 2.1],
    k: 0,
    dome: 0,
    len: 0,
    tilt: 0.3,
    nectar: 2.1,
    pollen: 1.3,
    refill: 140,
    bloom: [2.05, 3.12],
    color: [0.36, 0.42, 0.08],
    pc: [0.72, 0.46, 0.06],
    sway: 0.15,
  },
];

/** Index of each species in FLOWERS. */
export const F = {
  clover: 0,
  daisy: 1,
  lavender: 2,
  poppy: 3,
  sunflower: 4,
  dandelion: 5,
  crocus: 6,
  geranium: 7,
  ivy: 8,
} as const;

/** A flower in the world. */
export interface Flower {
  id: number;
  /** Species: index in FLOWERS. */
  sp: number;
  /** Root. */
  bx: number;
  by: number;
  bz: number;
  /** Middle of the head. */
  x: number;
  y: number;
  z: number;
  /** Direction the head faces. */
  nx: number;
  ny: number;
  nz: number;
  /** Radius of the head. */
  r: number;
  /** Random number of this flower, 0..1. */
  seed: number;
  zone: number;
}
