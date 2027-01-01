// The way from one place in the hive to another. The combs are walls: whoever wants to get to the back of one goes around
// its front, its rear or its lower edge. At the top it hangs from the ceiling.

import { Mode } from '../../../shared/actions.ts';
import type { Body } from '../../../shared/move.ts';
import { COMB, COMB_BOTTOM, HIVE, Surface } from '../../../shared/world.ts';
import type { Vec3 } from './guide-finder.ts';

/** The edges of a comb: front is the one at the entrance. */
export type CombEdge = 'front' | 'rear' | 'bottom';
const EDGES: readonly CombEdge[] = ['front', 'rear', 'bottom'];

/** The combs, as seen by whoever comes in. */
const NAMES = ['left', 'middle', 'right'] as const;

/** Where a target is for the player: behind the comb on which the player walks, or on another one. */
export interface CombPlace {
  comb: 'behind' | (typeof NAMES)[number];
  /** It is on the side that the player cannot see from here. */
  isFarSide: boolean;
}

export interface CombWay {
  /** Where the way turns. None: there is no wax between the player and the target. */
  corners: Vec3[];
  length: number;
  /** The edge around which it leads. */
  edge: CombEdge | null;
  /** Null: on the side on which the player walks, or not on a comb. */
  place: CombPlace | null;
}

/** One side of a comb: the number of the comb, and the direction on the x axis in which it looks (1 or -1). */
export interface Face {
  comb: number;
  facing: number;
}

/** Distance of the way from an edge and from the wax: on foot, and through the air (cm). */
const ON_FOOT = { edge: 0.9, wax: 0.7 } as const;
const IN_AIR = { edge: 4, wax: 3 } as const;
type Distance = typeof ON_FOOT | typeof IN_AIR;
/** What is nearer to the wax than this, is on the comb (cm). */
const ON_COMB = 2.6;
/** The edge chosen last seems nearer than it is, so that the way does not jump between two that are equally far. */
const KEEP_EDGE_FACTOR = 0.85;
/** The way never leads over the top. */
const CEILING = 60;
const TOUCHING = 0.05;

/** Middle of a comb on the x axis. */
export const combX = (comb: number) => HIVE.x + (comb - 1) * COMB.gap;
const spaceBetween = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Whether the height and the depth are those of the combs. */
const isBetweenCombs = ([, y, z]: Vec3, hiveY: number, margin = 0) =>
  Math.abs(z - HIVE.z) < COMB.halfZ + margin && y > hiveY + COMB_BOTTOM - margin;

/** Whether a straight line goes through wax. */
export function isBlocked(from: Vec3, to: Vec3, hiveY: number): boolean {
  for (let comb = 0; comb < COMB.count; comb++) {
    const x = combX(comb);
    const walls = [
      [x - COMB.halfT, x + COMB.halfT],
      [hiveY + COMB_BOTTOM, hiveY + CEILING],
      [HIVE.z - COMB.halfZ, HIVE.z + COMB.halfZ],
    ] as const;
    let enter = 0;
    let leave = 1;
    walls.forEach(([low, high], axis) => {
      const start = from[axis]!;
      const way = to[axis]! - start;
      if (Math.abs(way) < 1e-9) {
        if (start <= low || start >= high) leave = -1;
        return;
      }
      const atLow = (low - start) / way;
      const atHigh = (high - start) / way;
      enter = Math.max(enter, Math.min(atLow, atHigh));
      leave = Math.min(leave, Math.max(atLow, atHigh));
    });
    if (enter < leave) return true;
  }
  return false;
}

/** The side of the comb at which a point is, or null in the open. */
export function faceAt(point: Vec3, hiveY: number): Face | null {
  if (!isBetweenCombs(point, hiveY, 1)) return null;
  for (let comb = 0; comb < COMB.count; comb++) {
    const aside = point[0] - combX(comb);
    if (Math.abs(aside) < COMB.halfT + ON_COMB) return { comb, facing: aside < 0 ? -1 : 1 };
  }
  return null;
}

/** A bee in a cell is inside the wax: the way begins in front of it. */
function beforeWax(point: Vec3, hiveY: number): Vec3 {
  if (!isBetweenCombs(point, hiveY)) return point;
  const face = faceAt(point, hiveY);
  if (!face) return point;
  const x = combX(face.comb);
  const nearest = COMB.halfT + TOUCHING;
  return Math.abs(point[0] - x) < nearest ? [x + face.facing * nearest, point[1], point[2]] : point;
}

/** The two turns of the way around an edge: where it leaves the side of the player, and where it reaches the other. */
function turnsAt(
  edge: CombEdge,
  from: Vec3,
  to: Vec3,
  xs: readonly [number, number],
  margin: number,
  hiveY: number,
): [Vec3, Vec3] {
  const axis = edge === 'bottom' ? 1 : 2;
  const bottom = hiveY + COMB_BOTTOM - margin;
  const beyond = COMB.halfZ + margin;
  const line = edge === 'bottom' ? bottom : HIVE.z + (edge === 'front' ? beyond : -beyond);
  const toLine = Math.abs(from[axis]! - line);
  const across = Math.abs(xs[1] - xs[0]);
  const whole = toLine + across + Math.abs(to[axis]! - line) || 1;
  // As on a sheet of paper that is folded around the edge, the way also climbs or sinks evenly.
  const along = axis === 1 ? 2 : 1;
  const at = (share: number) => from[along]! + (to[along]! - from[along]!) * share;
  const point = (x: number, other: number): Vec3 => (axis === 1 ? [x, line, other] : [x, other, line]);
  return [point(xs[0], at(toLine / whole)), point(xs[1], at((toLine + across) / whole))];
}

/** Which comb it is, and whether its side looks away from the player. */
function placeOf(face: Face | null, from: Vec3, ownComb: number, facing: number, hiveY: number): CombPlace | null {
  if (!face) return null;
  if (face.comb === ownComb) return face.facing === facing ? null : { comb: 'behind', isFarSide: false };
  const isLeftOfIt = from[0] < combX(face.comb);
  const isFarSide = isBetweenCombs(from, hiveY) && isLeftOfIt === face.facing > 0;
  return { comb: NAMES[face.comb]!, isFarSide };
}

/**
 * The shortest way from the player to a point in the hive that does not go through wax.
 * @param lastEdge the edge of this way a moment ago
 */
export function findCombWay(body: Body, target: Vec3, hiveY: number, lastEdge: CombEdge | null = null): CombWay {
  const ownComb = body.mode !== Mode.fly && body.tag === Surface.comb ? body.ref : -1;
  const from = beforeWax([body.x, body.y, body.z], hiveY);
  const to = beforeWax(target, hiveY);
  const face = faceAt(to, hiveY);
  const facing = Math.abs(body.nx) < 0.5 ? 0 : Math.sign(body.nx);
  const place = placeOf(face, from, ownComb, facing, hiveY);
  const direct: CombWay = { corners: [], length: spaceBetween(from, to), edge: null, place };
  if (!isBlocked(from, to, hiveY)) return direct;

  const distance: Distance = face && face.comb === ownComb ? ON_FOOT : IN_AIR;
  const offWax = COMB.halfT + distance.wax;
  const start = ownComb >= 0 && facing ? combX(ownComb) + facing * offWax : from[0];
  const end = face ? combX(face.comb) + face.facing * offWax : to[0];
  let best: CombWay | null = null;
  let lowestCost = Infinity;
  for (const edge of EDGES) {
    const [first, second] = turnsAt(edge, from, to, [start, end], distance.edge, hiveY);
    for (const corners of [[first], [second], [first, second]]) {
      const points = [from, ...corners, to];
      if (corners.some((_, i) => isBlocked(points[i]!, points[i + 1]!, hiveY))) continue;
      if (isBlocked(corners[corners.length - 1]!, to, hiveY)) continue;
      const length = points.slice(1).reduce((sum, point, i) => sum + spaceBetween(points[i]!, point), 0);
      const cost = length * (edge === lastEdge ? KEEP_EDGE_FACTOR : 1);
      if (cost >= lowestCost) continue;
      lowestCost = cost;
      best = { corners, length, edge, place };
    }
  }
  return best ?? direct;
}
