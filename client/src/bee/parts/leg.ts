// Parts of the legs that all species have. Joints: 0 hip, 1 femur, 2 tibia, 3 basitarsus, 4 tarsus, 5 tip.
import { bulge, type Geo, limb } from '../../engine/geo.ts';
import type { V3 } from '../../engine/math.ts';
import type { Builder } from '../builder.ts';
import { LEG_JOINTS, legBone } from '../rig.ts';
import { type Point, type Side, sided } from './shape.ts';

/** Radius at the root, in the middle and at the tip of a part. */
export type Radii = readonly [root: number, middle: number, tip: number];

export interface Leg {
  /** number of the leg, 0..5 */
  index: number;
  side: Side;
  /** position of the hip */
  hip: V3;
  /** the six joints, relative to the hip */
  joints: V3[];
  /** factor for the thickness */
  size: number;
}

const sizedBulge = ([root, middle, tip]: Radii, size: number) => bulge(root * size, middle * size, tip * size);

/** Sets the joints of a leg in the skeleton. `points` are the joints of a left leg. */
export function placeLeg(B: Builder, index: number, side: Side, hip: V3, points: readonly Point[], size: number): Leg {
  const joints = sided(points, side);
  B.sk.legs[index] = joints.map((joint) => joint.clone().add(hip).arr());
  for (let j = 0; j < LEG_JOINTS; j++) {
    const joint = joints[j]!;
    B.pivot(legBone(index, j), hip.x + joint.x, hip.y + joint.y, hip.z + joint.z);
  }
  return { index, side, hip, joints, size };
}

/** Direction of one of the four long parts, as the combing of its hairs. */
export const combAlong = ({ joints }: Leg, part: number) =>
  joints[part + 1]!.clone().sub(joints[part]!).normalize().scale(1.5);

export interface ShaftPlan {
  material: number;
  color: number;
  radii: Radii;
  /** how far the middle rises above the straight line */
  lift: number;
  segments: [along: number, around: number];
  /** below 1: pressed flat */
  flat: number;
}

/** Adds one of the four long parts (0 coxa .. 3 basitarsus). */
export function addShaft(B: Builder, leg: Leg, part: number, plan: ShaftPlan): Geo {
  const from = leg.joints[part]!;
  const to = leg.joints[part + 1]!;
  const middle = from.clone().lerp(to, 0.5);
  middle.y += plan.lift;
  const geo = limb([from, middle, to], sizedBulge(plan.radii, leg.size), ...plan.segments, plan.flat);
  B.color(geo, (_, color) => color.set(plan.color));
  B.add(geo, plan.material, legBone(leg.index, part), leg.hip, true);
  return geo;
}

const TARSUS_BONE = 4;
const TARSUS_PIECES = 4;

export interface TarsusPlan {
  material: number;
  color: number;
  radii: Radii;
  /** how much the pieces sink towards the tip */
  sink: number;
}

/** Adds the four short pieces of the tarsus. Returns the end of the last one. */
export function addTarsus(B: Builder, leg: Leg, plan: TarsusPlan, onPiece?: (geo: Geo, bone: number) => void): V3 {
  const bone = legBone(leg.index, TARSUS_BONE);
  const root = leg.joints[4]!;
  const direction = leg.joints[5]!.clone().sub(root);
  let from = root.clone();
  for (let i = 0; i < TARSUS_PIECES; i++) {
    const to = root.clone().addScaled(direction, (i + 1) / TARSUS_PIECES);
    to.y -= plan.sink * i * i;
    const middle = from.clone().lerp(to, 0.5);
    const geo = limb([from, middle, to], sizedBulge(plan.radii, leg.size), B.seg(16, 3), B.seg(12, 5));
    B.color(geo, (_, color) => color.set(plan.color));
    B.add(geo, plan.material, bone, leg.hip, true);
    onPiece?.(geo, bone);
    from = to;
  }
  return from;
}

export interface ClawPlan {
  material: number;
  color: number;
  thickness: number;
  /** distance along the tarsus and to the side, for the middle and the tip of a claw */
  middle: readonly [along: number, aside: number];
  tip: readonly [along: number, aside: number];
  /** how much the tip hangs down */
  drop: number;
}

/** Adds the two claws at the end of the tarsus. */
export function addClaws(B: Builder, leg: Leg, root: V3, plan: ClawPlan) {
  const direction = leg.joints[5]!.clone().sub(leg.joints[4]!);
  for (const claw of [1, -1]) {
    const tip = root.clone().addScaled(direction, plan.tip[0]);
    tip.z += claw * plan.tip[1];
    tip.y -= plan.drop;
    const middle = root.clone().addScaled(direction, plan.middle[0]);
    middle.z += claw * plan.middle[1];
    const geo = limb([root, middle, tip], (t) => plan.thickness * (1 - t) + 0.001, B.seg(14, 3), B.seg(8, 4));
    B.color(geo, (_, color) => color.set(plan.color));
    B.add(geo, plan.material, legBone(leg.index, TARSUS_BONE), leg.hip, true);
  }
}
