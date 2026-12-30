// Shape of trunks and main branches.
import { clamp, lerp } from '../rng.ts';
import { HIVE } from './landmarks.ts';

export interface Tree {
  /** Foot of the trunk. */
  x: number;
  y: number;
  z: number;
  /** Radius and height of the trunk. */
  r: number;
  h: number;
  seed: number;
  pine: boolean;
  lean: number;
}

/** A main branch: straight pieces that become thinner towards the tip. */
export interface Limb {
  /** Index of the tree, HIVE_TREE for the hive tree. */
  tree: number;
  pts: [number, number, number][];
  /** Radius at the trunk. */
  r: number;
  len: number;
  seed: number;
}
export const HIVE_TREE = -1;

/** Drop of resin on a pine. */
export interface Resin {
  x: number;
  y: number;
  z: number;
  /** Direction away from the trunk. */
  nx: number;
  nz: number;
}

/** Height at which the hive tree has reached its upper radius. */
const OAK_TAPER_HEIGHT = 420;

/** Radius of the hive tree without the roots, at a height above the ground. */
export const oakTaper = (y: number) => HIVE.r0 + (HIVE.r1 - HIVE.r0) * clamp(y / OAK_TAPER_HEIGHT);
/** Radius of the hive tree: the roots spread at the foot, and the trunk becomes thinner further up. */
export const oakRadius = (y: number) => oakTaper(y) + 30 * Math.exp(-Math.max(y, -8) / 15);
/** The same for the trees of the forest. r and h are the radius and the height of the trunk. */
export const treeRadius = (r: number, h: number, y: number) =>
  r * (1 - 0.55 * clamp(y / h)) + r * 0.55 * Math.exp(-Math.max(y, -6) / 11);
/** Radius of a branch at one of its points. */
export const limbRadius = (limb: Limb, point: number) => limb.r * lerp(1, 0.12, point / (limb.pts.length - 1));
