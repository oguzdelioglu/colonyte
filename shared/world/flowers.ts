// The species of flowers that give nectar and pollen.
import { smoothStep } from '../rng.ts';

export type Shape = 'ball' | 'spike' | 'dish';

export interface FlowerSpec {
  key: string;
  shape: Shape;
  /** Height of the plant: [smallest, largest]. */
  heightRange: [number, number];
  /** Radius of the head: [smallest, largest]. */
  radiusRange: [number, number];
  /** Curvature of the dish: the rim is k × radius above the middle. */
  curvature: number;
  /** Radius of the dome in the middle, as a fraction of the radius of the head. */
  domeRadius: number;
  /** Length of a spike. */
  spikeLength: number;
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
  pollenColor: [number, number, number];
  /** How much the wind moves it. */
  sway: number;
}

export const FLOWERS: FlowerSpec[] = [
  {
    key: 'clover',
    shape: 'ball',
    heightRange: [9, 17],
    radiusRange: [1.55, 2.05],
    curvature: 0,
    domeRadius: 0,
    spikeLength: 0,
    tilt: 0.2,
    nectar: 1,
    pollen: 0.5,
    refill: 150,
    bloom: [0.4, 2.5],
    color: [0.78, 0.7, 0.72],
    pollenColor: [0.42, 0.24, 0.07],
    sway: 0.6,
  },
  {
    key: 'daisy',
    shape: 'dish',
    heightRange: [16, 30],
    radiusRange: [4.1, 5.2],
    curvature: 0.1,
    domeRadius: 0.34,
    spikeLength: 0,
    tilt: 0.3,
    nectar: 0.6,
    pollen: 0.9,
    refill: 170,
    bloom: [0.5, 2.3],
    color: [0.6, 0.6, 0.575],
    pollenColor: [0.8, 0.42, 0.02],
    sway: 0.9,
  },
  {
    key: 'lavender',
    shape: 'spike',
    heightRange: [32, 48],
    radiusRange: [1.25, 1.55],
    curvature: 0,
    domeRadius: 0,
    spikeLength: 9,
    tilt: 0.16,
    nectar: 1.7,
    pollen: 0.35,
    refill: 170,
    bloom: [0.95, 2.2],
    color: [0.2, 0.075, 0.42],
    pollenColor: [0.55, 0.3, 0.05],
    sway: 1.2,
  },
  {
    key: 'poppy',
    shape: 'dish',
    heightRange: [28, 46],
    radiusRange: [5.4, 7],
    curvature: 0.34,
    domeRadius: 0.2,
    spikeLength: 0,
    tilt: 0.32,
    nectar: 0,
    pollen: 2.4,
    refill: 210,
    bloom: [0.6, 1.6],
    color: [0.62, 0.02, 0.006],
    pollenColor: [0.055, 0.04, 0.075],
    sway: 1.3,
  },
  {
    key: 'sunflower',
    shape: 'dish',
    heightRange: [112, 150],
    radiusRange: [15, 19],
    curvature: -0.05,
    domeRadius: 0,
    spikeLength: 0,
    tilt: 0.98,
    nectar: 4.2,
    pollen: 3.4,
    refill: 260,
    bloom: [1.25, 2.45],
    color: [0.86, 0.44, 0.012],
    pollenColor: [0.86, 0.4, 0.01],
    // the stem is as thick as a branch, and its solid body does not move
    sway: 0.1,
  },
  {
    key: 'dandelion',
    shape: 'dish',
    heightRange: [8, 18],
    radiusRange: [2.5, 3.1],
    curvature: -0.24,
    domeRadius: 0.55,
    spikeLength: 0,
    tilt: 0.22,
    nectar: 1.1,
    pollen: 1.4,
    refill: 150,
    bloom: [0.05, 1.15],
    color: [0.88, 0.5, 0.01],
    pollenColor: [0.88, 0.38, 0.01],
    sway: 0.6,
  },
  {
    key: 'crocus',
    shape: 'dish',
    heightRange: [6, 10],
    radiusRange: [2.4, 3.1],
    curvature: 0.75,
    domeRadius: 0.18,
    spikeLength: 0,
    tilt: 0.12,
    nectar: 0.8,
    pollen: 1.5,
    refill: 120,
    bloom: [3.22, 0.55],
    color: [0.3, 0.13, 0.6],
    pollenColor: [0.9, 0.3, 0.01],
    sway: 0.4,
  },
  {
    key: 'geranium',
    shape: 'ball',
    heightRange: [22, 34],
    radiusRange: [3.4, 4.4],
    curvature: 0,
    domeRadius: 0,
    spikeLength: 0,
    tilt: 0.2,
    nectar: 0.9,
    pollen: 0.6,
    refill: 190,
    bloom: [0.3, 2.8],
    color: [0.7, 0.03, 0.09],
    pollenColor: [0.7, 0.35, 0.1],
    sway: 0.6,
  },
  {
    key: 'ivy',
    shape: 'ball',
    heightRange: [3, 5],
    radiusRange: [1.6, 2.1],
    curvature: 0,
    domeRadius: 0,
    spikeLength: 0,
    tilt: 0.3,
    nectar: 2.1,
    pollen: 1.3,
    refill: 140,
    bloom: [2.05, 3.12],
    color: [0.36, 0.42, 0.08],
    pollenColor: [0.72, 0.46, 0.06],
    sway: 0.15,
  },
];

// ---- opening and withering, drawn by the shader of the flowers and solid in sunflower.ts ----

/** A flower is open for bees above this share of its bloom. */
export const OPEN_BLOOM = 0.3;
/** Below this share of its bloom a flower withers: the head hangs lower and shrinks. */
export const WITHERED_BLOOM = 0.12;
/** How far a withered head sinks, as a share of the height of the plant. */
export const WITHERED_DROP = 0.12;
/** Size of a withered sunflower, 1 in bloom. */
export const WITHERED_SIZE = 0.42;
/** The petals open between these shares of the bloom: a flower that bees can land on looks open. */
export const OPENING = [0.08, 0.38] as const;
/** Angle by which the petals stand up on a closed flower (radians). */
export const PETAL_CLOSED_ANGLE = 1.5;

/** 0 in bloom, 1 withered. */
export const witheredShare = (bloom: number) => 1 - smoothStep(0, WITHERED_BLOOM, bloom);
/** 0 with open petals, 1 closed. */
export const closedShare = (bloom: number) => 1 - smoothStep(OPENING[0], OPENING[1], bloom);

/** Index of each species in FLOWERS. */
export const Species = {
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
  species: number;
  /** Root. */
  rootX: number;
  rootY: number;
  rootZ: number;
  /** Middle of the head. */
  x: number;
  y: number;
  z: number;
  /** Direction the head faces. */
  nx: number;
  ny: number;
  nz: number;
  /** Radius of the head. */
  radius: number;
  /** Random number of this flower, 0..1. */
  seed: number;
  zone: number;
}
