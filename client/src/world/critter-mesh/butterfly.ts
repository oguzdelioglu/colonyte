// Butterfly, 5 cm from wing tip to wing tip. Its wings are painted pale with a dark pattern: each butterfly has a colour of
// its own, which the tint adds.
import { lerp, smoothStep, valueNoise } from '../../../../shared/rng.ts';
import { type Fan, fanRows } from './fan.ts';
import { mirrored, SIDES } from './helpers.ts';
import { merge, sheet, wire } from './parts.ts';
import { skinMesh } from './skin-mesh.ts';
import type { Blob, Model, Paint, Point, Skin } from './types.ts';

/** The fore wing and the hind wing of a side beat together. The right ones come first. */
export const ButterflyBone = { body: 0, rightWing: 1, leftWing: 2 } as const;

const BODY: Blob[] = [
  { bone: 0, a: [-0.92, -0.05, 0], b: [-0.1, 0.02, 0], ra: 0.055, rb: 0.1, k: 0.08 },
  { bone: 0, a: [0.04, 0.04, 0], b: [0.26, 0.05, 0], ra: 0.145, rb: 0.125, k: 0.08 },
  { bone: 0, a: [0.45, 0.05, 0], ra: 0.095, k: 0.05 },
];

function paintBody([x, y, z]: Point): Paint {
  const isEye = Math.hypot(x - 0.5, y - 0.07, Math.abs(z) - 0.075) < 0.045;
  if (isEye) return [0.02, 0.014, 0.01, 0.1];
  const noise = 0.75 + 0.5 * valueNoise(x * 14 + 30, z * 14 + 30);
  return [0.09 * noise, 0.065 * noise, 0.045 * noise, 0.85];
}

const VEINS = 7;

const PALE: Point = [0.9, 0.86, 0.78];
const DARK: Point = [0.022, 0.015, 0.012];

/** Dark edge with pale dots, and dark veins. `spot`: 0..1, how dark the pattern of this wing is at a point. */
function paintWing(u: number, v: number, isTop: boolean, spot: number): Paint {
  const veins = smoothStep(0.1, 0.03, Math.abs(((v * VEINS) % 1) - 0.5) * (0.35 + u)) * 0.45;
  const edge = smoothStep(0.8, 0.87, u + 0.03 * valueNoise(v * 18 + 7, 3, 5));
  const dots = Math.hypot((u - 0.925) * 11, ((v * VEINS) % 1) - 0.5) < 0.3 ? 1 : 0;
  const atRoot = smoothStep(0.34, 0.06, u) * 0.7;
  const dark = Math.max(edge * (1 - 0.85 * dots), spot, veins, atRoot);
  // the lower side is the colour of a dry leaf
  const brightness = isTop ? 1 : 0.5 + 0.14 * valueNoise(u * 16 + 20, v * 16 + 20, 7);
  const [red, green, blue] = [0, 1, 2].map((i) => lerp(PALE[i]!, DARK[i]!, dark) * brightness) as Point;
  return [red, green, blue, 0.75];
}

const spotAt = (u: number, v: number, atU: number, atV: number, size: number) =>
  smoothStep(size, size * 0.7, Math.hypot(u - atU, (v - atV) * 0.8));

const FORE_WING: Fan = {
  root: [0.2, 0.1, 0.06],
  from: 0.98,
  to: 1.86,
  reach: (across) => lerp(2.5, 1.55, across ** 0.8) * (1 - 0.1 * smoothStep(0.12, 0, across)),
  paint: (u, v, isTop) =>
    paintWing(
      u,
      v,
      isTop,
      Math.max(
        spotAt(u, v, 0.52, 0.16, 0.1),
        spotAt(u, v, 0.34, 0.2, 0.08),
        spotAt(u, v, 0.62, 0.66, 0.09),
        // the corner of the wing is dark, with a pale spot
        smoothStep(0.64, 0.74, u) * smoothStep(0.5, 0.3, v) * (1 - spotAt(u, v, 0.77, 0.22, 0.1)),
      ),
    ),
};
const HIND_WING: Fan = {
  root: [0.06, 0.07, 0.06],
  from: 1.72,
  to: 2.92,
  reach: (across) => 1.62 * (1 - 0.16 * across) * (1 + 0.035 * Math.cos(across * VEINS * Math.PI * 2)),
  paint: (u, v, isTop) => paintWing(u, v, isTop, smoothStep(0.5, 0.25, u) * smoothStep(0.2, 0.5, v) * 0.8),
};

function feeler(side: number): Skin {
  const points: Point[] = [
    [0.5, 0.11, side * 0.03],
    [0.8, 0.27, side * 0.16],
    [1.12, 0.36, side * 0.34],
  ];
  const tip: Point[] = [
    [1.1, 0.355, side * 0.33],
    [1.2, 0.375, side * 0.385],
  ];
  const color: Paint = [0.05, 0.035, 0.025, 0.7];
  return merge([
    wire(points, 0.013, 0.01, ButterflyBone.body, color),
    wire(tip, 0.026, 0.02, ButterflyBone.body, color),
  ]);
}

/** detail: 1 is the full resolution, less is coarser. */
export function butterfly(detail: number): Model {
  const parts = [skinMesh(BODY, 0.05 / detail, paintBody)];
  for (const side of SIDES) {
    const bone = side > 0 ? ButterflyBone.rightWing : ButterflyBone.leftWing;
    for (const wing of [HIND_WING, FORE_WING])
      parts.push(sheet(fanRows(wing, side), 0.008, () => [bone, 0, 1], wing.paint));
    parts.push(feeler(side));
  }
  return {
    skin: merge(parts),
    rig: { pivot: [[0, 0, 0], ...mirrored([0.12, 0.09, 0.05])], parent: [-1, 0, 0] },
  };
}
