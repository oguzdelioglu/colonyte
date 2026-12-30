// Head of the honey bee with eyes, mandibles, proboscis and antennae.
import { bulge, fbm, limb, sphere } from '../../engine/geo.ts';
import { clamp, lerp, smooth, V3 } from '../../engine/math.ts';
import type { HairSpec, Skin } from '../builder.ts';
import { addAntennae } from '../parts/antenna.ts';
import { addOcelli, addProboscis } from '../parts/head.ts';
import { hex, SIDES } from '../parts/shape.ts';
import { BONE } from '../rig.ts';
import { type BeeBody, GOLD, HEAD, PALE } from './body.ts';

export function addHead(body: BeeBody) {
  const { B, materials } = body;
  const { seg } = B;
  const geo = sphere(1, seg(140, 14), seg(110, 10));
  geo.displace((v) => {
    const y = v.y;
    // narrower towards the mouth
    const width = lerp(0.52, 1, smooth(-1, 0.25, y));
    v.x *= 0.27 * lerp(0.8, 1, smooth(-1, 0.2, y));
    v.z *= 0.41 * width;
    v.y = y * 0.47 - 0.03;
    if (v.x < 0) {
      // raised clypeus and hollows for the antennae
      v.x -= 0.05 * smooth(0.3, 0, Math.hypot(v.z * 1.3, v.y + 0.16));
      v.x += 0.035 * smooth(0.12, 0, Math.hypot(Math.abs(v.z) - 0.09, v.y - 0.1));
    }
  });
  const mouth = hex(0x4a2510);
  B.color(geo, (v, color) => color.set(0x130c08).lerp(mouth, smooth(-0.33, -0.45, v.y) * 0.8));
  B.add(geo, materials.head, BONE.head, HEAD);

  addEyes(body);
  addOcelli(B, HEAD, {
    material: materials.gloss,
    color: 0x2a1408,
    radius: 0.032,
    positions: [
      [-0.1, 0.415, 0],
      [-0.055, 0.425, 0.065],
      [-0.055, 0.425, -0.065],
    ],
  });
  B.hairs(geo, 9000, HEAD, BONE.head, faceHairs(body));
}

function faceHairs({ B: { rnd, pick } }: BeeBody) {
  return (p: V3): HairSpec | null => {
    const besideEye = Math.abs(p.z) > 0.22;
    if (besideEye && Math.hypot((p.y - 0.055) / 0.33, (Math.abs(p.z) - 0.33) / 0.13) < 1) return null;
    const onClypeus = p.x < -0.12 && p.y < -0.02;
    if (onClypeus) {
      if (rnd() < 0.62) return null;
      return { l: 0.045, w: 0.002, c: pick(PALE), comb: new V3(0, -0.8, 0), j: 0.35, curl: 0.6 };
    }
    const onTop = p.y > 0.2;
    return { l: onTop ? 0.12 : 0.075, w: 0.002, c: pick(GOLD), comb: new V3(-0.1, 0.25, 0), j: 0.35, curl: 0.6 };
  };
}

function addEyes({ B, materials }: BeeBody) {
  const { seg, pick } = B;
  const light = hex(0x2a150a);
  for (const side of SIDES) {
    const eye = sphere(1, seg(96, 12), seg(72, 10));
    eye
      .scale(0.195, 0.365, 0.145)
      .rotateX(side * 0.2)
      .rotateY(side * 0.3)
      .translate(-0.035, 0.055, side * 0.315);
    B.color(eye, (v, color) => color.set(0x100704).lerp(light, clamp(fbm(v.x * 9, v.y * 7, v.z * 9) * 1.4 - 0.2)));
    B.add(eye, materials.eye, BONE.head, HEAD);
    B.hairs(eye, 420, HEAD, BONE.head, () => ({ l: 0.022, w: 0.0011, c: pick(GOLD), j: 0.15 }));
  }
}

export function addMandibles({ B, materials }: BeeBody) {
  for (const side of SIDES) {
    const bone = side > 0 ? BONE.mandL : BONE.mandR;
    B.pivot(bone, HEAD.x - 0.08, HEAD.y - 0.38, side * 0.14);
    const geo = limb(
      [new V3(-0.08, -0.38, side * 0.14), new V3(-0.13, -0.46, side * 0.1), new V3(-0.15, -0.525, side * 0.015)],
      bulge(0.042, 0.034, 0.01),
      B.seg(30, 6),
      B.seg(16, 6),
    );
    B.color(geo, (_, color) => color.set(0x2e160a));
    B.add(geo, materials.leg, bone, HEAD, true);
  }
}

/** Smooth passages around the two joints of the proboscis. */
function proboscisSkin(t: number): Skin {
  const root = BONE.proboscis;
  if (t < 0.36) return [root, root + 1, 0.5 * smooth(0.22, 0.36, t)];
  if (t < 0.53) return [root + 1, root, 0.5 * smooth(0.5, 0.36, t)];
  if (t < 0.7) return [root + 1, root + 2, 0.5 * smooth(0.56, 0.7, t)];
  return [root + 2, root + 1, 0.5 * smooth(0.84, 0.7, t)];
}

export function addBeeProboscis({ B, materials }: BeeBody) {
  const { geo, skin } = addProboscis(B, HEAD, {
    material: materials.leg,
    color: 0x43200c,
    points: [new V3(-0.06, -0.44, 0), new V3(-0.02, -0.6, 0), new V3(0.1, -0.74, 0), new V3(0.22, -0.8, 0)],
    radius: bulge(0.05, 0.035, 0.012),
    segments: [B.seg(40, 8), B.seg(16, 6)],
    skin: proboscisSkin,
  });
  B.hairs(geo, 500, HEAD, skin, () => ({ l: 0.05, w: 0.002, c: B.pick(GOLD), j: 0.3 }));
}

export function addBeeAntennae({ B, materials }: BeeBody) {
  addAntennae(B, HEAD, {
    scapeMaterial: materials.leg,
    scapeColor: 0x1c0f08,
    root: [-0.255, 0.06, 0.075],
    scapeMiddle: [-0.09, 0.13, 0.05],
    scapeEnd: [-0.17, 0.3, 0.1],
    scapeRadius: bulge(0.022, 0.026, 0.024),
    flagellumMaterial: materials.antenna,
    flagellum: [
      [0, 0, 0],
      [-0.17, 0.035, 0.05],
      [-0.36, -0.03, 0.1],
      [-0.52, -0.17, 0.13],
    ],
    pieceRadius: (piece) => (piece === 0 ? 0.018 : 0.0255),
    pieceColor: (piece) => (piece > 8 ? 0x3a200f : 0x22130a),
  });
}
