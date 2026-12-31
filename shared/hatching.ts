// The way of a young bee out of its cell: it chews a hole into the cap, climbs through it and folds down onto the comb.
// The server moves the body along this path, and the page draws the same path between two messages.
import { clamp, lerp, smoothStep as smooth } from './rng.ts';
import { COMB, HIVE } from './world.ts';

export const HATCH = {
  /** Seconds from the first bite to the first step on the comb. */
  seconds: 5.6,
  /** Up to this progress the bee chews while the key is held. From then on it climbs out by itself. */
  open: 0.42,
} as const;

/** Position of an unborn bee along the axis of its cell, in cm from the face of the comb: its head touches the cap. */
export const CRADLE_DEPTH = -0.84;
/** Position when the hole is large enough for the shoulders. */
const OPEN_DEPTH = -0.46;
/** The bee stretches out this far before it folds down onto the comb. */
const STRETCHED_DEPTH = 0.66;
/** The body stands this far beside its cell in the end, so that the empty cell can be seen. */
const STEP_ASIDE = 0.55;
/** The front edge of the combs is this far from the middle of the hive. */
const FRONT_EDGE = 17.2;
/** Direction in which the bee looks in the end: along the comb to the light of the entrance, a little downwards. */
const EXIT_Y = -0.3;
const EXIT_Z = Math.sqrt(1 - EXIT_Y * EXIT_Y);
/** Pulls with which the bee drags itself out. */
const PULLS = 3;

export interface HatchPose {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  hx: number;
  hy: number;
  hz: number;
}

/** Number of the comb at this place. */
export const combIndex = (x: number) => Math.round((x - HIVE.x) / COMB.gap) + 1;
export const combMiddle = (x: number) => HIVE.x + (combIndex(x) - 1) * COMB.gap;

/** Side to which a cell opens, from the body that leaves it: it turns from "head outward" to "back outward". */
export const hatchFacing = ({ hx, nx }: Pick<HatchPose, 'hx' | 'nx'>) => (hx + nx < 0 ? -1 : 1);

/** Distance of a hatching body from the face of the comb, negative inside. */
export const hatchDepth = (body: Pick<HatchPose, 'x' | 'hx' | 'nx'>) =>
  (body.x - combMiddle(body.x)) * hatchFacing(body) - COMB.halfT;

/** Size of the hole in the cap, 0..1, when the body has come this far. */
export const openingAt = (depth: number) =>
  0.62 * clamp((depth - CRADLE_DEPTH) / (OPEN_DEPTH - CRADLE_DEPTH)) + 0.38 * smooth(OPEN_DEPTH, 0.1, depth);

/** How far a body has climbed out: 0 while it chews, 1 when it stands on the comb. */
export const climbedShare = (depth: number) => smooth(OPEN_DEPTH, 0.2, depth);

/** Progress of the climb, 0 while the bee still chews. */
export const climbOf = (progress: number) => clamp((progress - HATCH.open) / (1 - HATCH.open));

/** Distance of the body from the face of the comb, negative inside. */
function depthAt(progress: number, stand: number): number {
  const climb = climbOf(progress);
  if (climb <= 0) return lerp(CRADLE_DEPTH, OPEN_DEPTH, smooth(0, HATCH.open, progress));
  const pulled = climb - Math.sin(climb * PULLS * 2 * Math.PI) * (0.6 / (PULLS * 2 * Math.PI));
  return lerp(lerp(OPEN_DEPTH, STRETCHED_DEPTH, smooth(0, 0.72, pulled)), stand, smooth(0.68, 1, climb));
}

/**
 * Writes place and direction of a bee that leaves its cell to `out`.
 * cell: x, y, z and the direction of the opening, from world.cell. stand: height of a standing body.
 */
export function hatchPose(cell: readonly number[], progress: number, stand: number, out: HatchPose) {
  const [x, y, z, outward] = cell as [number, number, number, number];
  const climb = climbOf(progress);
  const aside = Math.min(STEP_ASIDE, Math.max(0, HIVE.z + FRONT_EDGE - z)) * smooth(0.6, 1, climb);
  out.x = x + outward * depthAt(progress, stand);
  out.y = y + EXIT_Y * aside;
  out.z = z + EXIT_Z * aside;
  turn(outward, smooth(0.56, 1, climb), out);
}

/**
 * One turn leads from "head outward, back up" to "head to the entrance, back outward". Its axis is the sum of the cross
 * products of the three directions of the body before and after, and their dot products add up to 1 + 2 cos(angle).
 */
function turn(outward: number, share: number, out: HatchPose) {
  const length = Math.hypot(EXIT_Z, EXIT_Z, 1 - EXIT_Y);
  const x = -EXIT_Z / length;
  const y = (-outward * EXIT_Z) / length;
  const z = (outward * (EXIT_Y - 1)) / length;
  const angle = Math.acos((-EXIT_Y - 1) / 2) * share;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const rest = 1 - cosine;
  out.hx = outward * (cosine + x * x * rest);
  out.hy = outward * (y * x * rest + z * sine);
  out.hz = outward * (z * x * rest - y * sine);
  out.nx = x * y * rest - z * sine;
  out.ny = cosine + y * y * rest;
  out.nz = z * y * rest + x * sine;
}
