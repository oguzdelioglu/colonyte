// Bal arısının anatomisi. Ölçüler, renkler ve kıl dağılımı ari-saf-webgl.html satır 274-358 ile birebir aynıdır;
// fark, her parçanın artık bir kemiğe bağlı olmasıdır.

import { bulge, Curve, fbm, Geo, limb, sphere } from '../engine/geo.ts';
import { Color, clamp, lerp, smooth as sst, V3 } from '../engine/math.ts';
import { type BeeModel, Builder, type Skin } from './builder.ts';
import { BONE, legBone } from './rig.ts';

const C = (h: number) => new Color(h);
export const ABD_LEN = 1.95;
const SEG_EDGE = [0, 0.14, 0.32, 0.5, 0.67, 0.83, 1.001];
const segOf = (u: number): [number, number] => {
  let i = 0;
  while (i < 5 && u >= SEG_EDGE[i + 1]!) i++;
  return [i, (u - SEG_EDGE[i]!) / (SEG_EDGE[i + 1]! - SEG_EDGE[i]!)];
};

/** Karın halkaları arasında yumuşak geçişli kemik ağırlığı. */
export function abdomenSkin(u: number, edges = SEG_EDGE): Skin {
  let s = 0;
  while (s < 5 && u >= edges[s + 1]!) s++;
  const f = (u - edges[s]!) / (edges[s + 1]! - edges[s]!);
  if (f > 0.7 && s < 5) return [BONE.abd + s, BONE.abd + s + 1, 0.5 * sst(0.7, 1, f)];
  if (f < 0.3 && s > 0) return [BONE.abd + s, BONE.abd + s - 1, 0.5 * sst(0.3, 0, f)];
  return [BONE.abd + s, BONE.abd + s, 0];
}

export interface BuildOpt {
  q: number;
  hair: number;
  queen?: boolean;
}

export function buildBee({ q, hair, queen }: BuildOpt): BeeModel {
  // Kraliçe aynı kalıptandır: uzun karın, daha çıplak sırt, kehribar tonlar.
  const B = new Builder(q, hair);
  const { rnd, pick, seg } = B;
  const LEN = queen ? 2.85 : ABD_LEN;
  const thorax = B.material(0.5, 0.55, 0.28, 0.8, 1.2, 0);
  const abdomen = B.material(0.48, 0.4, 0.34, 0.8, 0.8, 0);
  const waistM = B.material(0.42, 0.55, 0.28, 0.8, 1.2, 0);
  const headM = B.material(0.46, 0.55, 0.28, 0.8, 1.2, 0);
  const eyeM = B.material(0.34, 0.35, 0.22, 0.75, 5, 1);
  const ocelli = B.material(0.08, 1, 0.28, 0.8, 0, 0);
  const legM = B.material(0.38, 0.7, 0.28, 0.8, 1.2, 0);
  const antM = B.material(0.6, 0.2, 0.28, 0.8, 1.2, 0);
  const pollenM = B.material(0.92, 0, 0, 1, 3, 0);
  const HEAD = new V3(-0.8, -0.07, 0);
  const ABD = new V3(0.56, -0.1, 0);
  const O = new V3();
  B.pivot(BONE.head, HEAD.x, HEAD.y, HEAD.z);

  // ---- göğüs ----
  const gold = [C(0x80552a), C(0x967040), C(0x5e3d1c), C(0xa98a58)];
  const pale = [C(0xb39a6a), C(0xa1834e), C(0xc4b083)];
  const dark = [C(0x1a100a), C(0x2c1a0c)];
  const thG = sphere(1, seg(160, 14), seg(120, 10));
  thG.displace((v) => {
    const x = v.x;
    const y = v.y;
    v.set(x * 0.6, y * 0.52 + 0.02, v.z * 0.52);
    v.y += 0.05 * sst(0.6, -0.4, Math.abs(x)) * sst(0, 1, y);
    const n = fbm(v.x * 9 + 5, v.y * 9, v.z * 9);
    v.scale(1 + 0.02 * (n - 0.5));
  });
  B.color(thG, (_, k) => k.set(0x120b07));
  B.add(thG, thorax, BONE.body);
  B.hairs(thG, 30000, O, BONE.body, (p) => {
    const bald = sst(queen ? 0.5 : 0.36, 0.14, Math.hypot(p.x - 0.04, p.z * 1.0)) * sst(queen ? 0.15 : 0.35, 0.5, p.y);
    if (rnd() < bald * 0.8) return null;
    const under = sst(0.0, -0.45, p.y);
    const l = lerp(0.19, 0.07, bald) * lerp(1, 0.85, under) * (0.85 + 0.35 * fbm(p.x * 6, p.y * 6, p.z * 6 + 3));
    return {
      l,
      w: 0.0024,
      c: rnd() < 0.1 ? pick(dark) : under * 0.7 > rnd() ? pick(pale) : pick(gold),
      comb: new V3(0.42, -0.05, 0),
      curl: 0.75,
      j: 0.38,
    };
  });

  // ---- karın ----
  const R = (u: number) => 0.53 * 2.05 * Math.max(u, 1e-4) ** 0.42 * Math.max(1 - u, 0) ** 0.56;
  const ctr = (u: number) => new V3(u * LEN, -0.06 * Math.sin(u * 2.4) - 0.4 * u * u, 0);
  for (let i = 0; i < 6; i++) {
    const c = ctr(i ? SEG_EDGE[i]! : 0);
    B.pivot(BONE.abd + i, ABD.x + c.x, ABD.y + c.y, 0);
  }
  const NU = seg(420, 24);
  const NV = seg(160, 12);
  const aP: number[] = [];
  const aU: number[] = [];
  const aI: number[] = [];
  const aK: number[] = [];
  {
    const am = C(queen ? 0x9a4a10 : 0xb85f12);
    const am2 = C(queen ? 0xb9621a : 0xd98426);
    const dk = C(queen ? 0x3a1a0a : 0x140a05);
    const c = new Color();
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      const [s, f] = segOf(u);
      const c0 = ctr(u);
      const c1 = ctr(Math.min(1, u + 0.01));
      const c2 = ctr(Math.max(0, u - 0.01));
      const t = c1.sub(c2).normalize();
      const up = new V3(-t.y, t.x, 0);
      for (let j = 0; j <= NV; j++) {
        const a = (j / NV) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const vent = sst(-0.35, -0.8, ca);
        let r = R(u) * (1 + (0.055 * f ** 1.6 - 0.03) * (1 - 0.4 * vent) * sst(0, 0.1, u) - 0.02 * sst(0.97, 1, f));
        r *= 1 + 0.012 * (fbm(u * 26, ca * 4 + 9, sa * 4) - 0.5);
        const p = c0.clone().addScaled(up, ca * r * (ca < 0 ? 0.9 : 0.94));
        p.z += sa * r * 1.0;
        aP.push(p.x, p.y, p.z);
        aU.push(u * 1.2, j / NV);
        const nz = fbm(u * 14, ca * 3, sa * 3 + 20);
        const thr = [0.8, 0.6, 0.5, 0.28, 0.1, -0.2][s]! + 0.1 * (nz - 0.5) * 2 - 0.08 * sst(0.9, 1, Math.abs(ca));
        const band = sst(thr - 0.09, thr + 0.09, f);
        c.copy(am).lerp(am2, clamp(nz * 1.5 - 0.2));
        c.lerp(dk, band * (1 - 0.55 * vent));
        if (s > 3) c.lerp(dk, 0.55);
        if (vent > 0) c.lerp(C(0x9a6a34), vent * 0.45);
        const e = sst(0.95, 1, f);
        c.lerp(C(0x7a4a20), e * 0.5);
        c.scale(lerp(0.45, 1, sst(0, 0.1, f)));
        aK.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < NU; i++)
      for (let j = 0; j < NV; j++) {
        const a = i * (NV + 1) + j;
        const b = a + NV + 1;
        aI.push(a, a + 1, b, a + 1, b + 1, b);
      }
  }
  const aG = new Geo(aP, aU, aI);
  aG.c = new Float32Array(aK);
  const abdSkin = (v: V3, i: number): Skin => {
    void v;
    return abdomenSkin(Math.floor(i / (NV + 1)) / NU);
  };
  B.add(aG, abdomen, abdSkin, ABD, true);
  B.hairs(aG, 30000, ABD, abdSkin, (p, n) => {
    const u = clamp(p.x / LEN);
    const [s, f] = segOf(u);
    const vent = n.y < -0.35;
    if (queen && rnd() < 0.6) return null;
    if (s === 0 || u < 0.1)
      return rnd() < 0.6 ? { l: 0.15, w: 0.0024, c: pick(gold), comb: new V3(0.7, 0, 0), j: 0.4 } : null;
    const base = sst(0.34, 0.06, f);
    if (rnd() < base * 0.55)
      return {
        l: s > 1 ? 0.06 : 0.09,
        w: 0.0022,
        c: pick(rnd() < 0.35 ? gold : pale),
        comb: new V3(1.5, -0.2, 0),
        j: 0.25,
        curl: 0.4,
      };
    if (vent && rnd() < 0.16) return { l: 0.1, w: 0.0026, c: pick(pale), comb: new V3(0.9, 0, 0), j: 0.3 };
    if (rnd() < 0.13)
      return { l: 0.075, w: 0.0018, c: s > 2 ? pick(dark) : pick(gold), comb: new V3(1.3, 0, 0), j: 0.25, curl: 0.4 };
    return null;
  });
  const waist = sphere(0.17, seg(48, 8), seg(32, 6));
  B.color(waist, (_, k) => k.set(0x170d07));
  B.add(waist, waistM, BONE.body, ABD);

  // ---- baş ----
  const hG = sphere(1, seg(140, 14), seg(110, 10));
  hG.displace((v) => {
    const y = v.y;
    const wz = lerp(0.52, 1, sst(-1, 0.25, y));
    v.x *= 0.27 * lerp(0.8, 1, sst(-1, 0.2, y));
    v.z *= 0.41 * wz;
    v.y = y * 0.47 - 0.03;
    if (v.x < 0) {
      v.x -= 0.05 * sst(0.3, 0, Math.hypot(v.z * 1.3, v.y + 0.16));
      v.x += 0.035 * sst(0.12, 0, Math.hypot(Math.abs(v.z) - 0.09, v.y - 0.1));
    }
  });
  B.color(hG, (v, k) => {
    k.set(0x130c08);
    const m = sst(-0.33, -0.45, v.y);
    k.lerp(C(0x4a2510), m * 0.8);
  });
  B.add(hG, headM, BONE.head, HEAD);
  for (const s of [1, -1]) {
    const g = sphere(1, seg(96, 12), seg(72, 10));
    g.scale(0.195, 0.365, 0.145)
      .rotateX(s * 0.2)
      .rotateY(s * 0.3)
      .translate(-0.035, 0.055, s * 0.315);
    B.color(g, (v, k) => k.set(0x100704).lerp(C(0x2a150a), clamp(fbm(v.x * 9, v.y * 7, v.z * 9) * 1.4 - 0.2)));
    B.add(g, eyeM, BONE.head, HEAD);
    B.hairs(g, 420, HEAD, BONE.head, () => ({ l: 0.022, w: 0.0011, c: pick(gold), j: 0.15 }));
  }
  for (const [x, y, z] of [
    [-0.1, 0.415, 0],
    [-0.055, 0.425, 0.065],
    [-0.055, 0.425, -0.065],
  ] as const) {
    const g = sphere(0.032, seg(24, 6), seg(18, 5));
    B.color(g, (_, k) => k.set(0x2a1408));
    B.add(g, ocelli, BONE.head, new V3(HEAD.x + x, HEAD.y + y, HEAD.z + z));
  }
  B.hairs(hG, 9000, HEAD, BONE.head, (p) => {
    if (Math.hypot((p.y - 0.055) / 0.33, (Math.abs(p.z) - 0.33) / 0.13) < 1 && Math.abs(p.z) > 0.22) return null;
    const cly = p.x < -0.12 && p.y < -0.02;
    const top = p.y > 0.2;
    if (cly && rnd() < 0.62) return null;
    return {
      l: cly ? 0.045 : top ? 0.12 : 0.075,
      w: 0.002,
      c: pick(cly ? pale : gold),
      comb: cly ? new V3(0, -0.8, 0) : new V3(-0.1, 0.25, 0),
      j: 0.35,
      curl: 0.6,
    };
  });

  // ---- çene + hortum ----
  for (const s of [1, -1]) {
    const b = s > 0 ? BONE.mandL : BONE.mandR;
    B.pivot(b, HEAD.x - 0.08, HEAD.y - 0.38, s * 0.14);
    const g = limb(
      [new V3(-0.08, -0.38, s * 0.14), new V3(-0.13, -0.46, s * 0.1), new V3(-0.15, -0.525, s * 0.015)],
      bulge(0.042, 0.034, 0.01),
      seg(30, 6),
      seg(16, 6),
    );
    B.color(g, (_, k) => k.set(0x2e160a));
    B.add(g, legM, b, HEAD, true);
  }
  {
    const pts = [new V3(-0.06, -0.44, 0), new V3(-0.02, -0.6, 0), new V3(0.1, -0.74, 0), new V3(0.22, -0.8, 0)];
    const ns = seg(40, 8);
    const nr = seg(16, 6);
    const g = limb(pts, bulge(0.05, 0.035, 0.012), ns, nr);
    B.color(g, (_, k) => k.set(0x43200c));
    const cv = new Curve(pts);
    const a = cv.pointAt(0.36);
    const b = cv.pointAt(0.7);
    B.pivot(BONE.prob, HEAD.x - 0.06, HEAD.y - 0.44, 0);
    B.pivot(BONE.prob + 1, HEAD.x + a.x, HEAD.y + a.y, 0);
    B.pivot(BONE.prob + 2, HEAD.x + b.x, HEAD.y + b.y, 0);
    const skin = (_: V3, i: number): Skin => {
      const t = Math.floor(i / (nr + 1)) / ns;
      const P = BONE.prob;
      return t < 0.36
        ? [P, P + 1, 0.5 * sst(0.22, 0.36, t)]
        : t < 0.7
          ? t < 0.53
            ? [P + 1, P, 0.5 * sst(0.5, 0.36, t)]
            : [P + 1, P + 2, 0.5 * sst(0.56, 0.7, t)]
          : [P + 2, P + 1, 0.5 * sst(0.84, 0.7, t)];
    };
    B.sk.probTip = [HEAD.x + 0.22, HEAD.y - 0.8, 0];
    B.add(g, legM, skin, HEAD, true);
    B.hairs(g, 500, HEAD, skin, () => ({ l: 0.05, w: 0.002, c: pick(gold), j: 0.3 }));
  }

  // ---- antenler ----
  for (const s of [1, -1]) {
    const b = s > 0 ? BONE.antL : BONE.antR;
    const A = new V3(HEAD.x - 0.255, HEAD.y + 0.06, s * 0.075);
    const F = new V3(A.x - 0.17, A.y + 0.3, A.z + s * 0.1);
    B.pivot(b, A.x, A.y, A.z);
    B.pivot(b + 1, F.x, F.y, F.z);
    const g = limb(
      [new V3(0, 0, 0), new V3(-0.09, 0.13, s * 0.05), new V3(-0.17, 0.3, s * 0.1)],
      bulge(0.022, 0.026, 0.024),
      seg(30, 6),
      seg(14, 6),
    );
    B.color(g, (_, k) => k.set(0x1c0f08));
    B.add(g, legM, b, A, true);
    const cv = new Curve([
      new V3(0, 0, 0),
      new V3(-0.17, 0.035, s * 0.05),
      new V3(-0.36, -0.03, s * 0.1),
      new V3(-0.52, -0.17, s * 0.13),
    ]);
    const mid = cv.pointAt(5 / 11);
    B.pivot(b + 2, F.x + mid.x, F.y + mid.y, F.z + mid.z);
    for (let i = 0; i < 11; i++) {
      const a = cv.pointAt(i / 11);
      const e = cv.pointAt((i + 1.0) / 11);
      const m = a.clone().lerp(e, 0.5);
      const r = i === 0 ? 0.018 : 0.0255;
      const f = limb(
        [a, m, e.lerp(a, -0.06)],
        (t) => r * (0.9 + 0.1 * Math.sin(Math.PI * t)) * Math.sqrt(Math.max(0, 1 - Math.abs(t * 2 - 1) ** 22)) + 0.0004,
        seg(24, 4),
        seg(16, 5),
      );
      B.color(f, (_, k) => k.set(i > 8 ? 0x3a200f : 0x22130a));
      B.add(f, antM, i < 5 ? b + 1 : b + 2, F, true);
    }
  }

  // ---- bacaklar ----
  const leg = (idx: number, s: number, x: number, P: number[][], rs: number, hind: boolean) => {
    const H = new V3(x, -0.36, s * 0.24);
    const p = P.map((a) => new V3(a[0], a[1], a[2]! * s));
    B.sk.legs[idx] = p.map((a) => a.clone().add(H).arr());
    for (let j = 0; j < 5; j++) B.pivot(legBone(idx, j), H.x + p[j]!.x, H.y + p[j]!.y, H.z + p[j]!.z);
    const parts = [
      [0, 1, 0.06, 0.07, 0.045],
      [1, 2, 0.04, 0.058, 0.034],
      [2, 3, 0.03, hind ? 0.078 : 0.04, hind ? 0.066 : 0.034],
      [3, 4, 0.034, hind ? 0.056 : 0.027, 0.022],
    ] as const;
    parts.forEach(([a, b, r0, r1, r2], i) => {
      const m = p[a]!.clone().lerp(p[b]!, 0.5);
      m.y += i === 1 ? 0.03 : 0.015;
      const g = limb(
        [p[a]!, m, p[b]!],
        bulge(r0 * rs, r1 * rs, r2 * rs),
        seg(50, 5),
        seg(20, 6),
        hind && i > 1 ? 0.55 : 0.85,
      );
      B.color(g, (_, k) => {
        k.set(i < 2 ? 0x160b06 : i === 2 ? 0x1e0f07 : 0x34190a);
      });
      B.add(g, legM, legBone(idx, i), H, true);
      B.hairs(g, hind ? 620 : 380, H, legBone(idx, i), () => ({
        l: (hind && i > 1 ? 0.085 : 0.055) * (i === 0 ? 1.2 : 1),
        w: 0.0019,
        c: rnd() < 0.25 ? pick(dark) : rnd() < 0.6 ? pick(gold) : pick(pale),
        comb: p[b]!.clone().sub(p[a]!).normalize().scale(1.5),
        j: 0.35,
        curl: 0.5,
      }));
    });
    const tb = legBone(idx, 4);
    let a = p[4]!.clone();
    const dir = p[5]!.clone().sub(p[4]!);
    for (let i = 0; i < 4; i++) {
      const b = p[4]!.clone().addScaled(dir, (i + 1) / 4);
      b.y -= 0.012 * i * i;
      const m = a.clone().lerp(b, 0.5);
      const g = limb([a, m, b], bulge(0.014 * rs, 0.021 * rs, 0.019 * rs), seg(16, 3), seg(12, 5));
      B.color(g, (_, k) => k.set(0x4a2812));
      B.add(g, legM, tb, H, true);
      B.hairs(g, 40, H, tb, () => ({ l: 0.03, w: 0.002, c: pick(gold), j: 0.3 }));
      a = b;
    }
    for (const q of [1, -1]) {
      const e = a.clone().addScaled(dir, 0.18);
      e.z += q * 0.03;
      e.y -= 0.045;
      const m = a.clone().addScaled(dir, 0.13);
      m.z += q * 0.025;
      const g = limb([a, m, e], (t) => 0.01 * (1 - t) + 0.001, seg(14, 3), seg(8, 4));
      B.color(g, (_, k) => k.set(0x120a06));
      B.add(g, legM, tb, H, true);
    }
    if (hind) {
      const c = p[2]!.clone().lerp(p[3]!, 0.6);
      const g = sphere(1, seg(90, 10), seg(70, 8));
      const ax = p[3]!.clone().sub(p[2]!).normalize();
      const pb = s > 0 ? BONE.pollenL : BONE.pollenR;
      g.displace((v) => {
        const n = fbm(v.x * 4 + s, v.y * 4, v.z * 4);
        const n2 = fbm(v.x * 13, v.y * 13 + s, v.z * 13);
        v.scale(1 + 0.28 * (n - 0.45) + 0.14 * (n2 - 0.45));
        v.set(v.x * 0.185, v.y * 0.115, v.z * 0.1);
      });
      g.aim(ax);
      g.translate(c.x, c.y, c.z + s * 0.055);
      g.normals();
      B.pivot(pb, H.x + c.x, H.y + c.y, H.z + c.z + s * 0.03);
      B.color(g, (v, k) => {
        k.set(0xa85206).lerp(C(0xcf8412), clamp(fbm(v.x * 30, v.y * 30, v.z * 30) * 1.6 - 0.3));
      });
      B.add(g, pollenM, pb, H);
      B.hairs(g, 60, H, pb, () => ({ l: 0.07, w: 0.0024, c: pick(gold), comb: ax.clone(), j: 0.4 }));
    }
  };
  [1, -1].forEach((s, k) => {
    leg(
      k * 3,
      s,
      -0.3,
      [
        [0, 0, 0],
        [-0.1, -0.2, 0.1],
        [-0.3, -0.36, 0.18],
        [-0.16, -0.62, 0.16],
        [-0.02, -0.8, 0.13],
        [0.1, -0.93, 0.12],
      ],
      0.85,
      false,
    );
    leg(
      k * 3 + 1,
      s,
      -0.02,
      [
        [0, 0, 0],
        [0.02, -0.22, 0.14],
        [-0.08, -0.5, 0.3],
        [0.16, -0.8, 0.3],
        [0.34, -1.0, 0.27],
        [0.5, -1.13, 0.25],
      ],
      0.9,
      false,
    );
    leg(
      k * 3 + 2,
      s,
      0.24,
      [
        [0, 0, 0],
        [0.12, -0.2, 0.14],
        [0.36, -0.36, 0.32],
        [0.72, -0.72, 0.38],
        [1.0, -1.02, 0.36],
        [1.24, -1.2, 0.34],
      ],
      1.08,
      true,
    );
  });

  // ---- iğne (orijinalde yok; dinlenirken karnın içinde gizlidir) ----
  {
    const e = ctr(0.94);
    const t = ctr(1).sub(ctr(0.96)).normalize();
    const tip = e.clone().addScaled(t, 0.16);
    B.pivot(BONE.sting, ABD.x + e.x, ABD.y + e.y, 0);
    const g = limb(
      [e.clone().addScaled(t, -0.12), e, tip],
      (u) => 0.026 * (1 - u) ** 0.8 + 0.0008,
      seg(18, 5),
      seg(10, 5),
    );
    B.color(g, (_, k) => k.set(0x3a1a08));
    B.add(g, ocelli, BONE.sting, ABD, true);
  }

  for (const s of [-1, 1])
    for (const h of [true, false])
      B.sk.wings.push({ pos: [h ? 0.13 : -0.1, h ? 0.24 : 0.33, s * 0.38], hind: h, side: s });
  return B.build();
}
