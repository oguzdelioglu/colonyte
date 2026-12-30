// Parts of the head that all species have: ocelli (the three small eyes) and proboscis.
import { type bulge, Curve, type Geo, limb, sphere } from '../../engine/geo.ts';
import { V3 } from '../../engine/math.ts';
import type { Builder, Skin, SkinFn } from '../builder.ts';
import { BONE } from '../rig.ts';
import type { Point } from './shape.ts';

export interface OcelliPlan {
  material: number;
  color: number;
  radius: number;
  /** relative to the head */
  positions: readonly Point[];
}

export function addOcelli(B: Builder, head: V3, plan: OcelliPlan) {
  for (const [x, y, z] of plan.positions) {
    const geo = sphere(plan.radius, B.seg(24, 6), B.seg(18, 5));
    B.color(geo, (_, color) => color.set(plan.color));
    B.add(geo, plan.material, BONE.head, new V3(head.x + x, head.y + y, head.z + z));
  }
}

/** Positions of the two joints along the proboscis, 0..1. */
export const PROBOSCIS_JOINTS = [0.36, 0.7] as const;

export interface ProboscisPlan {
  material: number;
  color: number;
  /** middle line from the mouth to the tip, relative to the head */
  points: V3[];
  radius: ReturnType<typeof bulge>;
  segments: [along: number, around: number];
  /** bone weights along the proboscis, 0..1 */
  skin: (t: number) => Skin;
}

/** Adds the proboscis and returns its mesh and bone weights for the hairs. */
export function addProboscis(B: Builder, head: V3, plan: ProboscisPlan): { geo: Geo; skin: SkinFn } {
  const [along, around] = plan.segments;
  const geo = limb(plan.points, plan.radius, along, around);
  B.color(geo, (_, color) => color.set(plan.color));
  const curve = new Curve(plan.points);
  const mouth = plan.points[0]!;
  const tip = plan.points.at(-1)!;
  [mouth, ...PROBOSCIS_JOINTS.map((t) => curve.pointAt(t))].forEach((joint, i) => {
    B.pivot(BONE.proboscis + i, head.x + joint.x, head.y + joint.y, 0);
  });
  B.sk.probTip = [head.x + tip.x, head.y + tip.y, 0];
  const skin = (_: V3, i: number): Skin => plan.skin(Math.floor(i / (around + 1)) / along);
  B.add(geo, plan.material, skin, head, true);
  return { geo, skin };
}
