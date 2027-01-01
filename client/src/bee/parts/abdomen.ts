// The abdomen of all species: a tube of six rings, each with its own bone. The sting is hidden in its tip.
import { Geo, limb, tubeIndex } from '../../engine/geo.ts';
import { Color, smooth, V3 } from '../../engine/math.ts';
import type { Builder, Skin, SkinFn } from '../builder.ts';
import { ABDOMEN_RINGS, BONE } from '../rig.ts';

const LAST_RING = ABDOMEN_RINGS - 1;

/** Where the ring at `u` (0 waist .. 1 tip) is: its number and the position within it (0..1). */
export function ringAt(u: number, edges: readonly number[]): [ring: number, within: number] {
  let ring = 0;
  while (ring < LAST_RING && u >= edges[ring + 1]!) ring++;
  return [ring, (u - edges[ring]!) / (edges[ring + 1]! - edges[ring]!)];
}

/** Bone weights with a smooth passage between neighbouring rings. */
export function ringSkin(u: number, edges: readonly number[]): Skin {
  const [ring, within] = ringAt(u, edges);
  const bone = BONE.abdomen + ring;
  if (within > 0.7 && ring < LAST_RING) return [bone, bone + 1, 0.5 * smooth(0.7, 1, within)];
  if (within < 0.3 && ring > 0) return [bone, bone - 1, 0.5 * smooth(0.3, 0, within)];
  return [bone, bone, 0];
}

/** A point on the surface of the abdomen. */
export interface AbdomenPoint {
  /** 0 waist .. 1 tip */
  u: number;
  ring: number;
  /** position within the ring, 0..1 */
  within: number;
  /** cosine and sine of the angle around the abdomen: cos 1 is the back, -1 the belly */
  cos: number;
  sin: number;
}

export interface AbdomenPlan {
  material: number;
  /** position of the waist */
  origin: V3;
  /** middle line, relative to the origin */
  center: (u: number) => V3;
  /** borders of the rings, 0..1 */
  edges: readonly number[];
  /** number of segments along and around the abdomen */
  segments: [along: number, around: number];
  radius: (point: AbdomenPoint) => number;
  /** factors for the height above and below the middle line */
  heightAbove: number;
  heightBelow: number;
  paint: (color: Color, point: AbdomenPoint) => void;
}

/** Adds the abdomen and returns its mesh and bone weights for the hairs. */
export function addAbdomen(B: Builder, plan: AbdomenPlan): { geo: Geo; skin: SkinFn } {
  const { center, edges, origin } = plan;
  for (let ring = 0; ring < ABDOMEN_RINGS; ring++) {
    const start = center(edges[ring]!);
    B.pivot(BONE.abdomen + ring, origin.x + start.x, origin.y + start.y, 0);
  }
  const [along, around] = plan.segments;
  const positions: number[] = [];
  const uv: number[] = [];
  const colors: number[] = [];
  const color = new Color();
  for (let i = 0; i <= along; i++) {
    const u = i / along;
    const [ring, within] = ringAt(u, edges);
    const middle = center(u);
    const direction = center(Math.min(1, u + 0.01))
      .sub(center(Math.max(0, u - 0.01)))
      .normalize();
    const up = new V3(-direction.y, direction.x, 0);
    for (let j = 0; j <= around; j++) {
      const angle = (j / around) * Math.PI * 2;
      const point: AbdomenPoint = { u, ring, within, cos: Math.cos(angle), sin: Math.sin(angle) };
      const radius = plan.radius(point);
      const height = point.cos < 0 ? plan.heightBelow : plan.heightAbove;
      const vertex = middle.clone().addScaled(up, point.cos * radius * height);
      vertex.z += point.sin * radius;
      positions.push(vertex.x, vertex.y, vertex.z);
      uv.push(u * 1.2, j / around);
      plan.paint(color, point);
      colors.push(color.r, color.g, color.b);
    }
  }
  const geo = new Geo(positions, uv, tubeIndex(along, around), null, around + 1);
  geo.colors = new Float32Array(colors);
  const skin = (_: V3, i: number): Skin => ringSkin(Math.floor(i / (around + 1)) / along, edges);
  B.add(geo, plan.material, skin, origin, true);
  return { geo, skin };
}

export interface StingPlan {
  material: number;
  color: number;
  /** position along the abdomen, 0..1 */
  at: number;
  /** length of the part inside and outside of this position */
  inside: number;
  outside: number;
  thickness: number;
}

export function addSting(B: Builder, { origin, center }: Pick<AbdomenPlan, 'origin' | 'center'>, plan: StingPlan) {
  const base = center(plan.at);
  const direction = center(1).sub(center(0.96)).normalize();
  B.pivot(BONE.sting, origin.x + base.x, origin.y + base.y, 0);
  const geo = limb(
    [base.clone().addScaled(direction, -plan.inside), base, base.clone().addScaled(direction, plan.outside)],
    (t) => plan.thickness * (1 - t) ** 0.8 + 0.0008,
    B.seg(18, 5),
    B.seg(10, 5),
  );
  B.color(geo, (_, color) => color.set(plan.color));
  B.add(geo, plan.material, BONE.sting, origin, true);
}
