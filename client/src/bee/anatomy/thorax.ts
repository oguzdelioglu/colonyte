// Thorax of the honey bee: dense fur with a bald spot on the back.
import { fbm, sphere } from '../../engine/geo.ts';
import { type Color, lerp, smooth, V3 } from '../../engine/math.ts';
import { BONE } from '../rig.ts';
import { type BeeBody, DARK, GOLD, PALE } from './body.ts';

export function addThorax({ B, materials, queen }: BeeBody) {
  const { rnd, pick, seg } = B;
  const geo = sphere(1, seg(160, 14), seg(120, 10));
  geo.displace((v) => {
    const { x, y } = v;
    v.set(x * 0.6, y * 0.52 + 0.02, v.z * 0.52);
    v.y += 0.05 * smooth(0.6, -0.4, Math.abs(x)) * smooth(0, 1, y);
    const roughness = fbm(v.x * 9 + 5, v.y * 9, v.z * 9);
    v.scale(1 + 0.02 * (roughness - 0.5));
  });
  B.color(geo, (_, color) => color.set(0x120b07));
  B.add(geo, materials.thorax, BONE.body);

  const [baldRadius, baldFrom] = queen ? [0.5, 0.15] : [0.36, 0.35];
  const hairColor = (under: number): Color => {
    if (rnd() < 0.1) return pick(DARK);
    return under * 0.7 > rnd() ? pick(PALE) : pick(GOLD);
  };
  B.hairs(geo, 30000, new V3(), BONE.body, (p) => {
    const bald = smooth(baldRadius, 0.14, Math.hypot(p.x - 0.04, p.z)) * smooth(baldFrom, 0.5, p.y);
    if (rnd() < bald * 0.8) return null;
    const under = smooth(0.0, -0.45, p.y);
    return {
      l: lerp(0.19, 0.07, bald) * lerp(1, 0.85, under) * (0.85 + 0.35 * fbm(p.x * 6, p.y * 6, p.z * 6 + 3)),
      w: 0.0024,
      c: hairColor(under),
      comb: new V3(0.42, -0.05, 0),
      curl: 0.75,
      j: 0.38,
    };
  });
}
