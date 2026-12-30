// Head of the hornet: wide temples, yellow face, strong mandibles, proboscis and thick antennae.
import { bulge, fbm, limb, sphere } from '../../engine/geo.ts';
import { clamp, lerp, smooth, V3 } from '../../engine/math.ts';
import type { Skin } from '../builder.ts';
import { addAntennae } from '../parts/antenna.ts';
import { addOcelli, addProboscis } from '../parts/head.ts';
import { hex, SIDES, type Side } from '../parts/shape.ts';
import { BONE } from '../rig.ts';
import { BLACK, DARK_RUST, DARK_YELLOW, GOLD_HAIRS, HEAD, type HornetBody, RUST, YELLOW } from './body.ts';

export function addHead(body: HornetBody) {
  const { B, materials } = body;
  const { seg, pick } = B;
  const geo = sphere(1, seg(140, 14), seg(110, 10));
  geo.displace((v) => {
    const y = v.y;
    // narrower towards the mouth
    const width = lerp(0.6, 1, smooth(-1, 0.2, y));
    v.x *= 0.34 * lerp(0.75, 1, smooth(-1, 0.1, y));
    v.z *= 0.54 * width;
    v.y = y * 0.54 - 0.03;
    if (v.x < 0) {
      // raised clypeus and hollows for the antennae
      v.x -= 0.06 * smooth(0.32, 0, Math.hypot(v.z * 1.1, v.y + 0.2));
      v.x += 0.05 * smooth(0.11, 0, Math.hypot(Math.abs(v.z) - 0.1, v.y - 0.1));
    }
  });
  const darkRust = hex(DARK_RUST);
  const yellow = hex(YELLOW);
  const black = hex(BLACK);
  B.color(geo, (v, color) => {
    color.set(RUST).lerp(darkRust, 0.3 * fbm(v.x * 6, v.y * 6, v.z * 6));
    const face = v.x < -0.02 ? 1 : 0;
    const clypeusDistance = Math.hypot(v.z * 0.95, (v.y + 0.2) * 1.15);
    const clypeus = smooth(0.06, 0.0, clypeusDistance - 0.24);
    const forehead =
      smooth(0.05, 0, Math.abs(v.z) - 0.17 * smooth(0.34, 0.1, v.y)) *
      smooth(-0.05, 0.05, v.y) *
      smooth(0.36, 0.28, v.y);
    const cheek = smooth(0.36, 0.44, Math.abs(v.z)) * smooth(0.1, -0.1, v.y) * 0.7;
    color.lerp(yellow, clamp(face * Math.max(clypeus, forehead) + cheek * (v.x > -0.1 ? 1 : 0.6)) * 0.95);
    // black line around the clypeus
    color.lerp(black, 0.8 * smooth(0.012, 0, Math.abs(clypeusDistance - 0.255)) * face);
  });
  B.add(geo, materials.head, BONE.head, HEAD);
  B.hairs(geo, 2600, HEAD, BONE.head, (p) => {
    const onCheek = Math.abs(p.z) > 0.34 && p.y > -0.1;
    return onCheek ? null : { l: p.y > 0.2 ? 0.08 : 0.04, w: 0.0015, c: pick(GOLD_HAIRS), j: 0.3, curl: 0.4 };
  });

  addEyes(body);
  addOcelli(B, HEAD, {
    material: materials.gloss,
    color: 0x1c0a05,
    radius: 0.034,
    positions: [
      [-0.12, 0.48, 0],
      [-0.06, 0.495, 0.07],
      [-0.06, 0.495, -0.07],
    ],
  });
}

function addEyes({ B, materials }: HornetBody) {
  const { seg } = B;
  const light = hex(0x2c0d05);
  for (const side of SIDES) {
    const eye = sphere(1, seg(96, 12), seg(72, 10));
    eye.scale(0.225, 0.4, 0.2);
    // notch at the antenna that gives the eye the shape of a kidney
    eye.displace((v) => {
      const notchDistance = Math.hypot(v.y - 0.08, (v.x + 0.12) * 0.9);
      v.z -= 0.05 * smooth(0.13, 0.03, notchDistance) * (v.z > 0 ? 1 : 0);
      v.x += 0.09 * smooth(0.11, 0, notchDistance);
    });
    if (side < 0) eye.scale(1, 1, -1).flip().normals();
    eye
      .rotateX(side * 0.22)
      .rotateY(side * 0.4)
      .translate(-0.07, 0.07, side * 0.42);
    B.color(eye, (v, color) => color.set(0x0e0402).lerp(light, clamp(fbm(v.x * 9, v.y * 7, v.z * 9) * 1.3 - 0.2)));
    B.add(eye, materials.eye, BONE.head, HEAD);
  }
}

/** Short, wide and yellow; the tip is black and has teeth. */
export function addMandibles(body: HornetBody) {
  const { B, materials } = body;
  const yellow = hex(YELLOW);
  const black = hex(BLACK);
  for (const side of SIDES) {
    const bone = side > 0 ? BONE.mandL : BONE.mandR;
    B.pivot(bone, HEAD.x - 0.08, HEAD.y - 0.4, side * 0.23);
    const geo = limb(
      [
        new V3(-0.08, -0.4, side * 0.23),
        new V3(-0.19, -0.52, side * 0.21),
        new V3(-0.26, -0.62, side * 0.08),
        new V3(-0.26, -0.66, side * 0.01),
      ],
      (t) => (0.092 - 0.038 * t) * Math.sqrt(Math.max(0, 1 - Math.abs(t * 2 - 1) ** 9)) + 0.001,
      B.seg(34, 7),
      B.seg(18, 7),
      0.62,
    );
    B.color(geo, (v, color) =>
      color
        .set(DARK_YELLOW)
        .lerp(yellow, 0.4)
        .lerp(black, smooth(-0.56, -0.62, v.y)),
    );
    B.add(geo, materials.leg, bone, HEAD, true);
    addTeeth(body, side, bone);
  }
}

function addTeeth({ B, materials }: HornetBody, side: Side, bone: number) {
  for (const tooth of [0, 1, 2]) {
    const geo = limb(
      [
        new V3(-0.245 + tooth * 0.026, -0.63 + tooth * 0.012, side * (0.05 + tooth * 0.012)),
        new V3(-0.25 + tooth * 0.026, -0.655 + tooth * 0.012, side * 0.02),
        new V3(-0.25 + tooth * 0.026, -0.665 + tooth * 0.012, side * -0.008),
      ],
      (t) => 0.02 * (1 - t) + 0.001,
      B.seg(10, 3),
      B.seg(8, 4),
    );
    B.color(geo, (_, color) => color.set(BLACK));
    B.add(geo, materials.leg, bone, HEAD, true);
  }
}

/** Passages around the two joints of the proboscis. */
function proboscisSkin(t: number): Skin {
  const root = BONE.proboscis;
  if (t < 0.36) return [root, root + 1, 0.5 * smooth(0.22, 0.36, t)];
  if (t < 0.7) return [root + 1, root + 2, 0.5 * smooth(0.56, 0.7, t)];
  return [root + 2, root + 1, 0.5 * smooth(0.84, 0.7, t)];
}

export function addHornetProboscis({ B, materials }: HornetBody) {
  addProboscis(B, HEAD, {
    material: materials.leg,
    color: 0x8a4a18,
    points: [new V3(-0.06, -0.48, 0), new V3(0.0, -0.58, 0), new V3(0.08, -0.65, 0), new V3(0.16, -0.68, 0)],
    radius: bulge(0.06, 0.045, 0.02),
    segments: [B.seg(30, 8), B.seg(14, 6)],
    skin: proboscisSkin,
  });
}

/** Thick and red with a yellow scape. */
export function addHornetAntennae({ B, materials }: HornetBody) {
  addAntennae(B, HEAD, {
    scapeMaterial: materials.leg,
    scapeColor: DARK_YELLOW,
    root: [-0.3, 0.08, 0.1],
    scapeMiddle: [-0.09, 0.15, 0.07],
    scapeEnd: [-0.17, 0.33, 0.14],
    scapeRadius: bulge(0.028, 0.034, 0.032),
    flagellumMaterial: materials.antenna,
    flagellum: [
      [0, 0, 0],
      [-0.2, 0.05, 0.08],
      [-0.46, 0.0, 0.17],
      [-0.68, -0.16, 0.24],
    ],
    pieceRadius: (piece) => (piece === 0 ? 0.024 : 0.034 - 0.0007 * piece),
    pieceColor: (piece) => (piece > 7 ? 0x4a1c0a : 0x7a3212),
  });
}
