// Thorax of the hornet: longish and shiny with short, sparse hair; behind it the real "wasp waist".
import { fbm, limb, sphere } from '../../engine/geo.ts';
import { clamp, smooth, V3 } from '../../engine/math.ts';
import type { Skin } from '../builder.ts';
import { hex } from '../parts/shape.ts';
import { BONE } from '../rig.ts';
import { DARK_RUST, DARK_YELLOW, type HornetBody, RUST, RUST_HAIRS } from './body.ts';

export function addThorax({ B, materials }: HornetBody) {
  const { seg, pick } = B;
  const geo = sphere(1, seg(150, 14), seg(110, 10));
  geo.displace((v) => {
    const { x, y, z } = v;
    v.set(x * 0.7, y * 0.5 + 0.015, z * 0.5);
    v.y += 0.07 * smooth(0.75, -0.25, Math.abs(x + 0.1)) * smooth(0, 1, y);
    // scutellum (the small shield) and grooves of the back
    v.y -= 0.035 * smooth(0.05, 0, Math.abs(x - 0.42)) * smooth(0.1, 0.7, y);
    v.y -= 0.018 * smooth(0.035, 0, Math.abs(Math.abs(z) - 0.4 - 0.1 * x)) * smooth(0.2, 0.8, y);
    v.scale(1 + 0.012 * (fbm(v.x * 8 + 5, v.y * 8, v.z * 8) - 0.5));
  });
  const darkRust = hex(DARK_RUST);
  const darkYellow = hex(DARK_YELLOW);
  B.color(geo, (v, color) => {
    const darkness = smooth(0.2, -0.45, v.y) * 0.8 + 0.35 * fbm(v.x * 5, v.y * 5, v.z * 5);
    color.set(RUST).lerp(darkRust, clamp(darkness));
    if (v.x > 0.3 && v.y > 0.18) color.lerp(darkYellow, 0.55 * smooth(0.3, 0.42, v.x) * smooth(0.62, 0.5, v.x));
    if (v.x < -0.42) color.lerp(darkYellow, 0.4 * smooth(-0.42, -0.56, v.x) * smooth(-0.1, 0.2, v.y));
  });
  B.add(geo, materials.thorax, BONE.body);
  B.hairs(geo, 13000, new V3(), BONE.body, () => ({
    l: 0.085,
    w: 0.0017,
    c: pick(RUST_HAIRS),
    comb: new V3(0.5, 0, 0),
    curl: 0.5,
    j: 0.35,
  }));
}

export function addWaist({ B, materials }: HornetBody) {
  const along = B.seg(24, 6);
  const around = B.seg(24, 8);
  const geo = limb(
    [new V3(0.6, -0.1, 0), new V3(0.74, -0.15, 0), new V3(0.95, -0.12, 0)],
    (t) => 0.17 - 0.33 * t * (1 - t) + 0.08 * t + 0.001,
    along,
    around,
  );
  const darkRust = hex(DARK_RUST);
  B.color(geo, (_, color) => color.copy(darkRust));
  const skin = (_: V3, i: number): Skin => {
    const t = Math.floor(i / (around + 1)) / along;
    return [BONE.body, BONE.abdomen, smooth(0.3, 1, t)];
  };
  B.add(geo, materials.waist, skin, new V3(), true);
}
