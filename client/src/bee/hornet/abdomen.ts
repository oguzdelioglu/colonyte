// Abdomen of the hornet: a smooth cone with a yellow belt over the third and fourth ring.
import { fbm } from '../../engine/geo.ts';
import { type Color, clamp, lerp, smooth, V3 } from '../../engine/math.ts';
import { type AbdomenPoint, addAbdomen, addSting } from '../parts/abdomen.ts';
import { hex } from '../parts/shape.ts';
import { ABDOMEN, DARK_RUST, DARK_YELLOW, type HornetBody, RUST, RUST_HAIRS, YELLOW } from './body.ts';

/** Length of the abdomen in body space. */
const LENGTH = 2.12;
/** Borders of the rings along the abdomen. */
const RING_EDGES = [0, 0.2, 0.41, 0.59, 0.75, 0.885, 1.001];

/** Middle line, relative to the start of the abdomen. */
const middleLine = (u: number) => new V3(u * LENGTH, -0.03 * Math.sin(u * 2.4) - 0.34 * u * u, 0);

const outline = (u: number) => 1.1 * Math.max(u, 1e-4) ** 0.33 * Math.max(1 - u, 0) ** 0.7;

const bellyShare = (cos: number) => smooth(-0.3, -0.8, cos);

function radius({ u, within, cos, sin }: AbdomenPoint): number {
  // Every ring widens towards its end and overlaps the next one.
  const step = (0.04 * within ** 2 - 0.02) * (1 - 0.5 * bellyShare(cos)) * smooth(0, 0.1, u);
  const smoothRadius = outline(u) * (1 + step - 0.035 * smooth(0.965, 1, within));
  return smoothRadius * (1 + 0.006 * (fbm(u * 20, cos * 4 + 9, sin * 4) - 0.5));
}

/** Strength of the yellow belt: a notch in the middle of the back and a brown spot on each side. */
function beltShare({ ring, within, cos, sin }: AbdomenPoint, noise: number): number {
  const notch = 0.16 + 0.2 * Math.exp(-sin * sin * 26) * (cos > 0 ? 1 : 0) + 0.05 * (noise - 0.5);
  const spotDistance = Math.hypot((within - 0.48) * 1.5, (Math.abs(sin) - 0.62) * 2.3);
  const share = smooth(notch - 0.05, notch + 0.05, within) * smooth(0.13, 0.2, spotDistance);
  return ring === 3 ? share * smooth(1.02, 0.9, within) : share;
}

function painter() {
  const darkRust = hex(DARK_RUST);
  const yellow = hex(YELLOW);
  const darkYellow = hex(DARK_YELLOW);
  const belt = hex(YELLOW);
  return (color: Color, point: AbdomenPoint) => {
    const { u, ring, within, cos, sin } = point;
    const noise = fbm(u * 12, cos * 3, sin * 3 + 20);
    color.set(RUST).lerp(darkRust, clamp(noise * 1.3 - 0.15 + 0.45 * smooth(0.5, 0, within)));
    if (ring === 0) color.lerp(darkYellow, 0.5 * smooth(0.82, 0.93, within));
    if (ring === 2 || ring === 3) {
      belt.copy(yellow).lerp(darkYellow, noise * 0.6);
      color.lerp(belt, beltShare(point, noise) * (1 - 0.35 * bellyShare(cos)));
    }
    if (ring >= 4) color.lerp(darkRust, 0.3);
    color.scale(lerp(0.4, 1, smooth(0, 0.12, within)) * lerp(1, 0.8, smooth(0.95, 1, within)));
  };
}

export function addHornetAbdomen({ B, materials }: HornetBody) {
  const { rnd, pick, seg } = B;
  const { geo, skin } = addAbdomen(B, {
    material: materials.abdomen,
    origin: ABDOMEN,
    center: middleLine,
    edges: RING_EDGES,
    segments: [seg(360, 24), seg(140, 12)],
    radius,
    heightAbove: 0.95,
    heightBelow: 0.86,
    paint: painter(),
  });
  B.hairs(geo, 5200, ABDOMEN, skin, () =>
    rnd() < 0.7 ? { l: 0.045, w: 0.0014, c: pick(RUST_HAIRS), comb: new V3(1.4, 0, 0), j: 0.2, curl: 0.3 } : null,
  );
}

export function addHornetSting({ B, materials }: HornetBody) {
  addSting(
    B,
    { origin: ABDOMEN, center: middleLine },
    { material: materials.gloss, color: 0x2a0d05, at: 0.93, inside: 0.14, outside: 0.24, thickness: 0.034 },
  );
}
