// Antennae of all species: a stem (scape) and a flagellum of eleven pieces with a joint in the middle.
import { type bulge, Curve, limb } from '../../engine/geo.ts';
import { V3 } from '../../engine/math.ts';
import type { Builder } from '../builder.ts';
import { BONE } from '../rig.ts';
import { type Point, SIDES, sided } from './shape.ts';

const PIECES = 11;
/** The pieces from this one on hang on the last bone. */
const JOINT_PIECE = 5;

export interface AntennaPlan {
  scapeMaterial: number;
  scapeColor: number;
  /** root of the scape, relative to the head */
  root: Point;
  /** middle and upper end of the scape, relative to its root */
  scapeMiddle: Point;
  scapeEnd: Point;
  scapeRadius: ReturnType<typeof bulge>;
  flagellumMaterial: number;
  /** middle line of the flagellum, relative to the end of the scape */
  flagellum: readonly Point[];
  pieceRadius: (piece: number) => number;
  pieceColor: (piece: number) => number;
}

/** Radius along a piece of the flagellum: almost a cylinder with rounded ends. */
const pieceShape = (radius: number) => (t: number) =>
  radius * (0.9 + 0.1 * Math.sin(Math.PI * t)) * Math.sqrt(Math.max(0, 1 - Math.abs(t * 2 - 1) ** 22)) + 0.0004;

export function addAntennae(B: Builder, head: V3, plan: AntennaPlan) {
  const { seg } = B;
  for (const side of SIDES) {
    const bone = side > 0 ? BONE.antL : BONE.antR;
    const [root, middle, end] = sided([plan.root, plan.scapeMiddle, plan.scapeEnd], side) as [V3, V3, V3];
    const base = new V3(head.x + root.x, head.y + root.y, root.z);
    const elbow = base.clone().add(end);
    B.pivot(bone, base.x, base.y, base.z);
    B.pivot(bone + 1, elbow.x, elbow.y, elbow.z);
    const scape = limb([new V3(), middle, end], plan.scapeRadius, seg(30, 6), seg(14, 6));
    B.color(scape, (_, color) => color.set(plan.scapeColor));
    B.add(scape, plan.scapeMaterial, bone, base, true);

    const curve = new Curve(sided(plan.flagellum, side));
    const joint = curve.pointAt(JOINT_PIECE / PIECES);
    B.pivot(bone + 2, elbow.x + joint.x, elbow.y + joint.y, elbow.z + joint.z);
    for (let piece = 0; piece < PIECES; piece++) {
      const from = curve.pointAt(piece / PIECES);
      const to = curve.pointAt((piece + 1) / PIECES);
      const center = from.clone().lerp(to, 0.5);
      // The pieces overlap a little.
      const geo = limb(
        [from, center, to.lerp(from, -0.06)],
        pieceShape(plan.pieceRadius(piece)),
        seg(24, 4),
        seg(16, 5),
      );
      B.color(geo, (_, color) => color.set(plan.pieceColor(piece)));
      B.add(geo, plan.flagellumMaterial, piece < JOINT_PIECE ? bone + 1 : bone + 2, elbow, true);
    }
  }
}
