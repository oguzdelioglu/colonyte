// The fixed places of the world and the measures of the two nests. 1 unit = 1 cm, +x is east, -z is north.

/** The hive tree: an old oak with a hollow. */
export const HIVE = {
  x: 0,
  z: -700,
  /** Radius of the trunk at the ground and higher up. */
  r0: 62,
  r1: 50,
  /** Height of the trunk. */
  top: 620,
  /** Height of the middle of the hollow above the ground. */
  chamberY: 88,
  /** Half sizes of the hollow and the radius of its rounded edges. */
  hx: 38,
  hy: 36,
  hz: 33,
  round: 9,
  /** Entrance: height relative to the middle of the hollow, and radius of the tunnel. */
  mouthY: -16,
  mouthR: 4.6,
} as const;

/** The round lip of the entrance, where the bark curls inwards. R: radius of the ring, z: distance from the axis of the trunk, r: thickness. */
export const LIP = { R: 7.2, z: 59.2, r: 2.3 } as const;

/**
 * The landing board: a bracket fungus below the lip. Its top begins level with the floor of the tunnel and melts into
 * the trunk over a width of `join`, so that there is neither a gap nor a step.
 */
export const LANDING_BOARD = { y: -5.85, z: 61, r: 13, join: 1.8 } as const;

/** The combs hang side by side in the hollow, each with cells on two sides. */
export const COMB = {
  count: 3,
  /** Distance between two combs and half their thickness. */
  gap: 21,
  halfT: 1.15,
  /** Cells of one side. */
  cols: 60,
  rows: 80,
  /** Distance between two columns and between two rows. */
  cell: 0.6,
  row: 0.5196,
  halfZ: 18,
  /** Upper edge, relative to the middle of the hollow. */
  top: 36,
  sides: 6,
} as const;
export const CELLS_PER_SIDE = COMB.cols * COMB.rows;
export const CELLS = CELLS_PER_SIDE * COMB.sides;
/** Lower edge of the combs, relative to the middle of the hollow. */
export const COMB_BOTTOM = COMB.top - COMB.rows * COMB.row;

/** r: average radius, level: height of the water, depth: of the deepest point below the water. */
export const POND = { x: 950, z: 800, r: 330, level: 24, depth: 44 } as const;

export const GARDEN = { x: -1250, z: -450, r: 330 } as const;

/** The nest of the hornets: a hollow log. lift: height of its axis above the ground, R and r: outer and inner radius, half: half its length, a*: direction of the axis. */
export const NEST = { x: 1300, z: -1090, lift: 24, R: 27, r: 21.5, half: 70, ax: -0.955, ay: 0.02, az: 0.296 } as const;

/** Horizontal distance from a place. */
export const distanceTo = (place: { readonly x: number; readonly z: number }, x: number, z: number) =>
  Math.hypot(x - place.x, z - place.z);
