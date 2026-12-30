// Abdomen of the honey bee: amber rings with dark borders, a pale belly and bands of hair.
import { fbm, sphere } from '../../engine/geo.ts';
import { type Color, clamp, lerp, smooth, V3 } from '../../engine/math.ts';
import type { HairSpec } from '../builder.ts';
import { type AbdomenPoint, addAbdomen, addSting, ringAt } from '../parts/abdomen.ts';
import { hex } from '../parts/shape.ts';
import { BONE } from '../rig.ts';
import { type BeeBody, DARK, GOLD, PALE, WAIST } from './body.ts';

/** Length of the abdomen in body space. */
export const ABD_LEN = 1.95;
const QUEEN_LENGTH = 2.85;
/** Borders of the rings along the abdomen. */
export const RING_EDGES = [0, 0.14, 0.32, 0.5, 0.67, 0.83, 1.001];
/** Where the dark band of each ring starts, 0..1 within the ring. */
const BAND_STARTS = [0.8, 0.6, 0.5, 0.28, 0.1, -0.2];

/** Middle line of the abdomen, relative to the waist. */
const middleLine = (length: number) => (u: number) => new V3(u * length, -0.06 * Math.sin(u * 2.4) - 0.4 * u * u, 0);

const outline = (u: number) => 0.53 * 2.05 * Math.max(u, 1e-4) ** 0.42 * Math.max(1 - u, 0) ** 0.56;

const bellyShare = (cos: number) => smooth(-0.35, -0.8, cos);

function radius({ u, within, cos, sin }: AbdomenPoint): number {
  // Every ring widens towards its end and overlaps the next one.
  const step = (0.055 * within ** 1.6 - 0.03) * (1 - 0.4 * bellyShare(cos)) * smooth(0, 0.1, u);
  const smoothRadius = outline(u) * (1 + step - 0.02 * smooth(0.97, 1, within));
  return smoothRadius * (1 + 0.012 * (fbm(u * 26, cos * 4 + 9, sin * 4) - 0.5));
}

function painter(queen: boolean) {
  const amber = hex(queen ? 0x9a4a10 : 0xb85f12);
  const lightAmber = hex(queen ? 0xb9621a : 0xd98426);
  const dark = hex(queen ? 0x3a1a0a : 0x140a05);
  const belly = hex(0x9a6a34);
  const border = hex(0x7a4a20);
  return (color: Color, { u, ring, within, cos, sin }: AbdomenPoint) => {
    const vent = bellyShare(cos);
    const noise = fbm(u * 14, cos * 3, sin * 3 + 20);
    const bandStart = BAND_STARTS[ring]! + 0.1 * (noise - 0.5) * 2 - 0.08 * smooth(0.9, 1, Math.abs(cos));
    const band = smooth(bandStart - 0.09, bandStart + 0.09, within);
    color.copy(amber).lerp(lightAmber, clamp(noise * 1.5 - 0.2));
    color.lerp(dark, band * (1 - 0.55 * vent));
    if (ring > 3) color.lerp(dark, 0.55);
    if (vent > 0) color.lerp(belly, vent * 0.45);
    color.lerp(border, smooth(0.95, 1, within) * 0.5);
    color.scale(lerp(0.45, 1, smooth(0, 0.1, within)));
  };
}

/** Chooses the hair at a position: fur at the waist, bands at the start of the rings, few hairs elsewhere. */
function hairChooser({ B, queen }: BeeBody, length: number) {
  const { rnd, pick } = B;
  return (p: V3, n: V3): HairSpec | null => {
    const u = clamp(p.x / length);
    const [ring, within] = ringAt(u, RING_EDGES);
    if (queen && rnd() < 0.6) return null;
    if (ring === 0 || u < 0.1)
      return rnd() < 0.6 ? { l: 0.15, w: 0.0024, c: pick(GOLD), comb: new V3(0.7, 0, 0), j: 0.4 } : null;
    if (rnd() < smooth(0.34, 0.06, within) * 0.55)
      return {
        l: ring > 1 ? 0.06 : 0.09,
        w: 0.0022,
        c: pick(rnd() < 0.35 ? GOLD : PALE),
        comb: new V3(1.5, -0.2, 0),
        j: 0.25,
        curl: 0.4,
      };
    const onBelly = n.y < -0.35;
    if (onBelly && rnd() < 0.16) return { l: 0.1, w: 0.0026, c: pick(PALE), comb: new V3(0.9, 0, 0), j: 0.3 };
    if (rnd() < 0.13)
      return { l: 0.075, w: 0.0018, c: pick(ring > 2 ? DARK : GOLD), comb: new V3(1.3, 0, 0), j: 0.25, curl: 0.4 };
    return null;
  };
}

export function addBeeAbdomen(body: BeeBody) {
  const { B, materials, queen } = body;
  const { seg } = B;
  const length = queen ? QUEEN_LENGTH : ABD_LEN;
  const { geo, skin } = addAbdomen(B, {
    material: materials.abdomen,
    origin: WAIST,
    center: middleLine(length),
    edges: RING_EDGES,
    segments: [seg(420, 24), seg(160, 12)],
    radius,
    heightAbove: 0.94,
    heightBelow: 0.9,
    paint: painter(queen),
  });
  B.hairs(geo, 30000, WAIST, skin, hairChooser(body, length));

  const waist = sphere(0.17, seg(48, 8), seg(32, 6));
  B.color(waist, (_, color) => color.set(0x170d07));
  B.add(waist, materials.waist, BONE.body, WAIST);
}

/** The original scene has no sting. At rest it is hidden in the abdomen. */
export function addBeeSting({ B, materials, queen }: BeeBody) {
  const center = middleLine(queen ? QUEEN_LENGTH : ABD_LEN);
  addSting(
    B,
    { origin: WAIST, center },
    { material: materials.gloss, color: 0x3a1a08, at: 0.94, inside: 0.12, outside: 0.16, thickness: 0.026 },
  );
}
