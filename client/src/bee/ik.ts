// Inverse kinematics of the legs. A leg has five parts: coxa, femur, tibia, basitarsus, tarsus.
// The tip stands on the given point, the tarsus lies on the surface, and the knee points up and outwards.
import { type Quat, qBasis } from '../engine/math.ts';
import { LEG_JOINTS, type Skeleton } from './rig.ts';

type Vec = [number, number, number];
type List = ArrayLike<number>;

// ---- vectors ----

const sub = (a: List, b: List): Vec => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const dot = (a: List, b: List) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: List, b: List): Vec => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
const addScaled = (a: List, b: List, factor: number): Vec => [
  a[0]! + b[0]! * factor,
  a[1]! + b[1]! * factor,
  a[2]! + b[2]! * factor,
];
const distance = (a: List, b: List) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/** Normalizes in place. */
const normalize = (v: Vec): Vec => {
  const scale = 1 / (Math.hypot(v[0], v[1], v[2]) || 1);
  v[0] *= scale;
  v[1] *= scale;
  v[2] *= scale;
  return v;
};
const negate = (v: Vec) => {
  v[0] *= -1;
  v[1] *= -1;
  v[2] *= -1;
};
/** The unit part of v that is perpendicular to the unit vector `axis`. */
const perpendicular = (v: Vec, axis: Vec): Vec => normalize(removeAlong(v, axis));
const removeAlong = (v: Vec, axis: List): Vec => {
  const along = dot(v, axis);
  return [v[0] - axis[0]! * along, v[1] - axis[1]! * along, v[2] - axis[2]! * along];
};

// ---- rotations ----

/** Rotation whose x axis follows a part of the leg, with y as close as possible to the normal of the leg plane. */
const partRotation = (direction: Vec, plane: Vec): Quat => {
  const y = perpendicular(plane, direction);
  const z = cross(direction, y);
  return qBasis(direction[0], direction[1], direction[2], y[0], y[1], y[2], z[0], z[1], z[2]);
};
const conjugate = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

const writeProduct = (a: Quat, b: Quat, out: Float32Array, offset: number) => {
  out[offset] = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1];
  out[offset + 1] = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0];
  out[offset + 2] = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3];
  out[offset + 3] = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2];
};

// ---- the leg at rest ----

/** Dimensions of a leg, taken from the skeleton at rest. */
export interface LegRest {
  hip: Vec;
  /** length and direction of the five parts */
  len: number[];
  dir: Vec[];
  /** normal of the plane that contains the leg */
  plane: Vec;
  /** inverse rotation of the parts at rest */
  restBasis: Quat[];
  /** axis of the knee */
  bend: Vec;
  /** length of the stretched leg */
  reach: number;
  /** direction away from the body */
  out: Vec;
}

export function legRest(skeleton: Skeleton): LegRest[] {
  return skeleton.legs.map((joints, leg) => {
    const dir: Vec[] = [];
    const len: number[] = [];
    for (let part = 0; part < LEG_JOINTS; part++) {
      const along = sub(joints[part + 1]!, joints[part]!);
      len.push(Math.hypot(...along));
      dir.push(normalize(along));
    }
    const side = leg < 3 ? 1 : -1;
    const bend = normalize(cross(dir[1]!, dir[2]!));
    if (bend[2] * side < 0) negate(bend);
    // On the ground the normal of the leg plane points along outwards x up. The plane at rest gets the closest sign.
    const plane: Vec = [...bend];
    const hip = joints[0]!;
    const foot = joints[LEG_JOINTS]!;
    const outwards = normalize([foot[0]! - hip[0]!, 0, foot[2]! - hip[2]!]);
    const standingPlane = cross(outwards, [0, 1, 0]);
    if (dot(plane, standingPlane) < 0) negate(plane);
    return {
      hip: [hip[0]!, hip[1]!, hip[2]!],
      len,
      dir,
      plane,
      restBasis: dir.map((direction) => conjugate(partRotation(direction, plane))),
      bend,
      reach: len.reduce((sum, length) => sum + length, 0),
      out: normalize([dir[0]![0] * 0.6, 0, side * 0.8]),
    };
  });
}

// ---- solving ----

/** The leg never stretches completely. */
const MAX_STRETCH = 0.97;
/** A foot closer to the hip than this (across the surface) gets the direction of the leg at rest. */
const MIN_SPREAD = 0.05;
/** Differences in length that are left as they are. */
const LENGTH_TOLERANCE = 1e-3;
const TIP_TOLERANCE = 5e-4;
const FABRIK_TOLERANCE = 1e-3;
const FABRIK_ROUNDS = 24;

/**
 * The joint between two parts of lengths `a` and `b` that connect a point with another one at the given distance along
 * `axis`. The joint bends towards `side`, a unit vector perpendicular to the axis.
 */
function middleJoint(from: Vec, axis: Vec, distanceAlong: number, side: Vec, a: number, b: number): Vec {
  const along = (a * a - b * b + distanceAlong * distanceAlong) / (2 * distanceAlong);
  const height = Math.sqrt(Math.max(0, a * a - along * along));
  return addScaled(addScaled(from, axis, along), side, height);
}

/** Closes the chain between hip and foot (FABRIK), so that a foot on the ground does not slip. */
function closeChain(joints: Vec[], lengths: number[], foot: Vec) {
  const hip = joints[0]!;
  for (let round = 0; round < FABRIK_ROUNDS; round++) {
    joints[5] = foot;
    for (let k = 4; k > 0; k--)
      joints[k] = addScaled(joints[k + 1]!, normalize(sub(joints[k]!, joints[k + 1]!)), lengths[k]!);
    joints[0] = hip;
    for (let k = 0; k < 5; k++)
      joints[k + 1] = addScaled(joints[k]!, normalize(sub(joints[k + 1]!, joints[k]!)), lengths[k]!);
    if (distance(joints[5]!, foot) < FABRIK_TOLERANCE) break;
  }
}

/**
 * Finds the pose of a leg for a foot position and a surface normal in body space. Writes the absolute rotations of the
 * five parts to out[offset .. offset + 20].
 * flat: how much the tarsus lies on the surface (0 in the air, 1 on the ground).
 * Returns the distance from hip to foot as a share of the reach. Near 1 the foot has to be lifted.
 */
export function solveLeg(
  rest: LegRest,
  foot: List,
  normal: List,
  flat: number,
  out: Float32Array,
  offset: number,
): number {
  const lengths = rest.len as [number, number, number, number, number];
  const [coxa, femur, tibia, basitarsus, tarsus] = lengths;
  const { hip, reach } = rest;

  // foot within reach
  const hipToFoot = sub(foot, hip);
  const wantedDistance = Math.hypot(...hipToFoot);
  const maxDistance = reach * MAX_STRETCH;
  const tip: Vec =
    wantedDistance > maxDistance
      ? addScaled(hip, hipToFoot, maxDistance / wantedDistance)
      : [foot[0]!, foot[1]!, foot[2]!];

  // direction away from the hip along the surface
  const alongSurface = removeAlong(sub(tip, hip), normal);
  const surfaceDistance = Math.hypot(...alongSurface);
  const outwards = normalize(
    surfaceDistance < MIN_SPREAD ? addScaled(alongSurface, rest.out, MIN_SPREAD) : alongSurface,
  );

  // Tarsus and basitarsus rise from the foot: steeply if it is close, flat if it is far away.
  const spread = Math.min(1, surfaceDistance / (reach * 0.62));
  const tarsusAngle = (0.95 - 0.55 * spread) * (1 - flat) + (0.5 - 0.22 * spread) * flat;
  const basitarsusAngle = 1.25 - 0.45 * spread;
  const wantedHeel = addScaled(
    addScaled(tip, outwards, -tarsus * Math.cos(tarsusAngle)),
    normal,
    tarsus * Math.sin(tarsusAngle),
  );
  let ankle = addScaled(
    addScaled(wantedHeel, outwards, -basitarsus * Math.cos(basitarsusAngle)),
    normal,
    basitarsus * Math.sin(basitarsusAngle),
  );

  // The coxa turns only a little towards the foot.
  const coxaAtRest = rest.dir[0]!;
  const coxaDirection = normalize([
    coxaAtRest[0] * 0.55 + outwards[0] * 0.6 - normal[0]! * 0.18,
    coxaAtRest[1] * 0.55 + outwards[1] * 0.6 - normal[1]! * 0.18,
    coxaAtRest[2] * 0.55 + outwards[2] * 0.6 - normal[2]! * 0.18,
  ]);
  const femurRoot = addScaled(hip, coxaDirection, coxa);

  // Femur and tibia: the ankle moves if they cannot reach it.
  let toAnkle = sub(ankle, femurRoot);
  let ankleDistance = Math.hypot(...toAnkle);
  const longest = (femur + tibia) * 0.995;
  const shortest = Math.abs(femur - tibia) + 0.02;
  if (ankleDistance > longest || ankleDistance < shortest) {
    const possible = Math.min(longest, Math.max(shortest, ankleDistance));
    ankle = addScaled(femurRoot, toAnkle, possible / ankleDistance);
    toAnkle = sub(ankle, femurRoot);
    ankleDistance = possible;
  }
  normalize(toAnkle);
  const kneeSide = perpendicular(addScaled(normal, outwards, 0.3), toAnkle);
  const knee = middleJoint(femurRoot, toAnkle, ankleDistance, kneeSide, femur, tibia);

  // If the ankle has moved, basitarsus and tarsus are connected to the foot again.
  let heel = wantedHeel;
  if (Math.abs(distance(wantedHeel, ankle) - basitarsus) > LENGTH_TOLERANCE) {
    const toTip = sub(tip, ankle);
    const tipDistance = Math.min(
      (basitarsus + tarsus) * 0.999,
      Math.max(Math.abs(basitarsus - tarsus) + 0.01, Math.hypot(...toTip)),
    );
    normalize(toTip);
    const heelSide = perpendicular(addScaled(normal, outwards, -0.4), toTip);
    heel = middleJoint(ankle, toTip, tipDistance, heelSide, basitarsus, tarsus);
  }

  const joints: Vec[] = [hip, femurRoot, knee, ankle, heel, tip];
  if (Math.abs(distance(tip, heel) - tarsus) > TIP_TOLERANCE) closeChain(joints, lengths, tip);

  const plane = normalize(cross(outwards, normal));
  for (let part = 0; part < LEG_JOINTS; part++) {
    const direction = normalize(sub(joints[part + 1]!, joints[part]!));
    writeProduct(partRotation(direction, plane), rest.restBasis[part]!, out, offset + part * 4);
  }
  return wantedDistance / reach;
}
