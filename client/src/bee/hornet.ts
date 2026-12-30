// Doğu eşek arısı (Vespa orientalis). Bal arısıyla aynı 52 kemikli iskelet; anatomi farklıdır:
// geniş sarı yüz, iri çeneler, ince bel, pürüzsüz konik karın, 3-4. halkada sarı kuşak, seyrek kıl, uzun bacak.

import { bulge, Curve, fbm, Geo, limb, sphere } from '../engine/geo.ts';
import { Color, clamp, lerp, smooth as sst, V3 } from '../engine/math.ts';
import { abdomenSkin, type BuildOpt } from './anatomy.ts';
import { type BeeModel, Builder, type Skin } from './builder.ts';
import { BONE, legBone } from './rig.ts';

const C = (h: number) => new Color(h);
const EDGE = [0, 0.2, 0.41, 0.59, 0.75, 0.885, 1.001];
const LEN = 2.12;
const RUST = 0x561a0a;
const RUST_D = 0x230702;
const YEL = 0xe89c14;
const YEL_D = 0xa85e0a;
const BLACK = 0x0c0302;

export function buildHornet({ q, hair }: BuildOpt): BeeModel {
  const B = new Builder(q, hair);
  const { rnd, pick, seg } = B;
  const thorax = B.material(0.5, 0.45, 0.3, 0.8, 0.45, 0);
  const abdomen = B.material(0.4, 0.6, 0.24, 0.8, 0.22, 0);
  const waistM = B.material(0.4, 0.7, 0.24, 0.85, 0.6, 0);
  const headM = B.material(0.46, 0.5, 0.26, 0.8, 0.4, 0);
  const eyeM = B.material(0.3, 0.5, 0.18, 0.8, 4, 1);
  const ocelli = B.material(0.08, 1, 0.24, 0.85, 0, 0);
  const legM = B.material(0.36, 0.75, 0.24, 0.85, 0.5, 0);
  const antM = B.material(0.55, 0.3, 0.28, 0.85, 0.6, 0);
  const HEAD = new V3(-0.93, -0.06, 0);
  const ABD = new V3(0.86, -0.12, 0);
  const O = new V3();
  B.pivot(BONE.head, HEAD.x + 0.1, HEAD.y, 0);
  const rust = [C(0x8a4a22), C(0x6b3214), C(0xa8662e)];
  const gold = [C(0xb98a3c), C(0xd0a552)];

  // ---- göğüs: uzunca, parlak, kısa seyrek kıl ----
  const th = sphere(1, seg(150, 14), seg(110, 10));
  th.displace((v) => {
    const x = v.x;
    const y = v.y;
    const z = v.z;
    v.set(x * 0.7, y * 0.5 + 0.015, z * 0.5);
    v.y += 0.07 * sst(0.75, -0.25, Math.abs(x + 0.1)) * sst(0, 1, y);
    v.y -= 0.035 * sst(0.05, 0, Math.abs(x - 0.42)) * sst(0.1, 0.7, y);
    v.y -= 0.018 * sst(0.035, 0, Math.abs(Math.abs(z) - 0.4 - 0.1 * x)) * sst(0.2, 0.8, y); // kalkancık ve sırt olukları
    v.scale(1 + 0.012 * (fbm(v.x * 8 + 5, v.y * 8, v.z * 8) - 0.5));
  });
  B.color(th, (v, k) => {
    k.set(RUST).lerp(C(RUST_D), clamp(sst(0.2, -0.45, v.y) * 0.8 + 0.35 * fbm(v.x * 5, v.y * 5, v.z * 5)));
    if (v.x > 0.3 && v.y > 0.18) k.lerp(C(YEL_D), 0.55 * sst(0.3, 0.42, v.x) * sst(0.62, 0.5, v.x));
    if (v.x < -0.42) k.lerp(C(YEL_D), 0.4 * sst(-0.42, -0.56, v.x) * sst(-0.1, 0.2, v.y));
  });
  B.add(th, thorax, BONE.body);
  B.hairs(th, 13000, O, BONE.body, () => ({
    l: 0.085,
    w: 0.0017,
    c: pick(rust),
    comb: new V3(0.5, 0, 0),
    curl: 0.5,
    j: 0.35,
  }));

  // ---- bel: gerçek "yaban arısı beli" ----
  {
    const g = limb(
      [new V3(0.6, -0.1, 0), new V3(0.74, -0.15, 0), new V3(0.95, -0.12, 0)],
      (t) => 0.17 - 0.33 * t * (1 - t) + 0.08 * t + 0.001,
      seg(24, 6),
      seg(24, 8),
    );
    B.color(g, (_, k) => k.set(RUST_D));
    B.add(
      g,
      waistM,
      (_, i): Skin => {
        const t = Math.floor(i / (seg(24, 8) + 1)) / seg(24, 6);
        return [BONE.body, BONE.abd, sst(0.3, 1, t)];
      },
      O,
      true,
    );
  }

  // ---- karın ----
  const R = (u: number) => 1.1 * Math.max(u, 1e-4) ** 0.33 * Math.max(1 - u, 0) ** 0.7;
  const ctr = (u: number) => new V3(u * LEN, -0.03 * Math.sin(u * 2.4) - 0.34 * u * u, 0);
  for (let i = 0; i < 6; i++) {
    const c = ctr(EDGE[i]!);
    B.pivot(BONE.abd + i, ABD.x + c.x, ABD.y + c.y, 0);
  }
  const NU = seg(360, 24);
  const NV = seg(140, 12);
  const P: number[] = [];
  const U: number[] = [];
  const I: number[] = [];
  const K: number[] = [];
  const c = new Color();
  for (let i = 0; i <= NU; i++) {
    const u = i / NU;
    let s = 0;
    while (s < 5 && u >= EDGE[s + 1]!) s++;
    const f = (u - EDGE[s]!) / (EDGE[s + 1]! - EDGE[s]!);
    const c0 = ctr(u);
    const t = ctr(Math.min(1, u + 0.01))
      .sub(ctr(Math.max(0, u - 0.01)))
      .normalize();
    const up = new V3(-t.y, t.x, 0);
    for (let j = 0; j <= NV; j++) {
      const a = (j / NV) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const vent = sst(-0.3, -0.8, ca);
      const side = Math.abs(sa);
      let r = R(u) * (1 + (0.04 * f ** 2 - 0.02) * (1 - 0.5 * vent) * sst(0, 0.1, u) - 0.035 * sst(0.965, 1, f));
      r *= 1 + 0.006 * (fbm(u * 20, ca * 4 + 9, sa * 4) - 0.5);
      const p = c0.clone().addScaled(up, ca * r * (ca < 0 ? 0.86 : 0.95));
      p.z += sa * r;
      P.push(p.x, p.y, p.z);
      U.push(u * 1.2, j / NV);
      const nz = fbm(u * 12, ca * 3, sa * 3 + 20);
      c.set(RUST).lerp(C(RUST_D), clamp(nz * 1.3 - 0.15 + 0.45 * sst(0.5, 0, f)));
      if (s === 0) c.lerp(C(YEL_D), 0.5 * sst(0.82, 0.93, f));
      if (s === 2 || s === 3) {
        // sarı kuşak: ortada çentik, yanlarda birer kahverengi benek
        const notch = 0.16 + 0.2 * Math.exp(-sa * sa * 26) * (ca > 0 ? 1 : 0) + 0.05 * (nz - 0.5);
        const spot = Math.hypot((f - 0.48) * 1.5, (side - 0.62) * 2.3);
        let y = sst(notch - 0.05, notch + 0.05, f);
        y *= sst(0.13, 0.2, spot);
        if (s === 3) y *= sst(1.02, 0.9, f);
        c.lerp(C(YEL).lerp(C(YEL_D), nz * 0.6), y * (1 - 0.35 * vent));
      }
      if (s >= 4) c.lerp(C(RUST_D), 0.3);
      c.scale(lerp(0.4, 1, sst(0, 0.12, f)) * lerp(1, 0.8, sst(0.95, 1, f)));
      K.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NV; j++) {
      const a = i * (NV + 1) + j;
      const b = a + NV + 1;
      I.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const aG = new Geo(P, U, I);
  aG.c = new Float32Array(K);
  const aSkin = (_: V3, i: number): Skin => abdomenSkin(Math.floor(i / (NV + 1)) / NU, EDGE);
  B.add(aG, abdomen, aSkin, ABD, true);
  B.hairs(aG, 5200, ABD, aSkin, () =>
    rnd() < 0.7 ? { l: 0.045, w: 0.0014, c: pick(rust), comb: new V3(1.4, 0, 0), j: 0.2, curl: 0.3 } : null,
  );

  // ---- baş: geniş şakaklar, sarı alın ve klipeus ----
  const hG = sphere(1, seg(140, 14), seg(110, 10));
  hG.displace((v) => {
    const y = v.y;
    const wz = lerp(0.6, 1, sst(-1, 0.2, y));
    v.x *= 0.34 * lerp(0.75, 1, sst(-1, 0.1, y));
    v.z *= 0.54 * wz;
    v.y = y * 0.54 - 0.03;
    if (v.x < 0) {
      v.x -= 0.06 * sst(0.32, 0, Math.hypot(v.z * 1.1, v.y + 0.2));
      v.x += 0.05 * sst(0.11, 0, Math.hypot(Math.abs(v.z) - 0.1, v.y - 0.1));
    }
  });
  B.color(hG, (v, k) => {
    k.set(RUST).lerp(C(RUST_D), 0.3 * fbm(v.x * 6, v.y * 6, v.z * 6));
    const face = v.x < -0.02 ? 1 : 0;
    const cly = sst(0.06, 0.0, Math.hypot(v.z * 0.95, (v.y + 0.2) * 1.15) - 0.24);
    const tri = sst(0.05, 0, Math.abs(v.z) - 0.17 * sst(0.34, 0.1, v.y)) * sst(-0.05, 0.05, v.y) * sst(0.36, 0.28, v.y);
    const cheek = sst(0.36, 0.44, Math.abs(v.z)) * sst(0.1, -0.1, v.y) * 0.7;
    k.lerp(C(YEL), clamp(face * Math.max(cly, tri) + cheek * (v.x > -0.1 ? 1 : 0.6)) * 0.95);
    k.lerp(C(BLACK), 0.8 * sst(0.012, 0, Math.abs(Math.hypot(v.z * 0.95, (v.y + 0.2) * 1.15) - 0.255)) * face);
  });
  B.add(hG, headM, BONE.head, HEAD);
  B.hairs(hG, 2600, HEAD, BONE.head, (p) =>
    Math.abs(p.z) > 0.34 && p.y > -0.1
      ? null
      : { l: p.y > 0.2 ? 0.08 : 0.04, w: 0.0015, c: pick(gold), j: 0.3, curl: 0.4 },
  );
  for (const s of [1, -1]) {
    const g = sphere(1, seg(96, 12), seg(72, 10));
    g.scale(0.225, 0.4, 0.2);
    g.displace((v) => {
      const d = Math.hypot(v.y - 0.08, (v.x + 0.12) * 0.9);
      v.z -= 0.05 * sst(0.13, 0.03, d) * (v.z > 0 ? 1 : 0);
      v.x += 0.09 * sst(0.11, 0, d);
    });
    if (s < 0) {
      g.scale(1, 1, -1).flip().normals();
    }
    g.rotateX(s * 0.22)
      .rotateY(s * 0.4)
      .translate(-0.07, 0.07, s * 0.42);
    B.color(g, (v, k) => k.set(0x0e0402).lerp(C(0x2c0d05), clamp(fbm(v.x * 9, v.y * 7, v.z * 9) * 1.3 - 0.2)));
    B.add(g, eyeM, BONE.head, HEAD);
  }
  for (const [x, y, z] of [
    [-0.12, 0.48, 0],
    [-0.06, 0.495, 0.07],
    [-0.06, 0.495, -0.07],
  ] as const) {
    const g = sphere(0.034, seg(24, 6), seg(18, 5));
    B.color(g, (_, k) => k.set(0x1c0a05));
    B.add(g, ocelli, BONE.head, new V3(HEAD.x + x, HEAD.y + y, HEAD.z + z));
  }

  // ---- çeneler: kısa, geniş, sarı; ucu siyah dişli ----
  for (const s of [1, -1]) {
    const b = s > 0 ? BONE.mandL : BONE.mandR;
    B.pivot(b, HEAD.x - 0.08, HEAD.y - 0.4, s * 0.23);
    const g = limb(
      [
        new V3(-0.08, -0.4, s * 0.23),
        new V3(-0.19, -0.52, s * 0.21),
        new V3(-0.26, -0.62, s * 0.08),
        new V3(-0.26, -0.66, s * 0.01),
      ],
      (t) => (0.092 - 0.038 * t) * Math.sqrt(Math.max(0, 1 - Math.abs(t * 2 - 1) ** 9)) + 0.001,
      seg(34, 7),
      seg(18, 7),
      0.62,
    );
    B.color(g, (v, k) =>
      k
        .set(YEL_D)
        .lerp(C(YEL), 0.4)
        .lerp(C(BLACK), sst(-0.56, -0.62, v.y)),
    );
    B.add(g, legM, b, HEAD, true);
    for (const d of [0, 1, 2]) {
      const t = limb(
        [
          new V3(-0.245 + d * 0.026, -0.63 + d * 0.012, s * (0.05 + d * 0.012)),
          new V3(-0.25 + d * 0.026, -0.655 + d * 0.012, s * 0.02),
          new V3(-0.25 + d * 0.026, -0.665 + d * 0.012, s * -0.008),
        ],
        (u) => 0.02 * (1 - u) + 0.001,
        seg(10, 3),
        seg(8, 4),
      );
      B.color(t, (_, k) => k.set(BLACK));
      B.add(t, legM, b, HEAD, true);
    }
  }
  {
    const pts = [new V3(-0.06, -0.48, 0), new V3(0.0, -0.58, 0), new V3(0.08, -0.65, 0), new V3(0.16, -0.68, 0)];
    const ns = seg(30, 8);
    const nr = seg(14, 6);
    const g = limb(pts, bulge(0.06, 0.045, 0.02), ns, nr);
    B.color(g, (_, k) => k.set(0x8a4a18));
    const cv = new Curve(pts);
    const a = cv.pointAt(0.36);
    const b = cv.pointAt(0.7);
    const PB = BONE.prob;
    B.pivot(PB, HEAD.x - 0.06, HEAD.y - 0.48, 0);
    B.pivot(PB + 1, HEAD.x + a.x, HEAD.y + a.y, 0);
    B.pivot(PB + 2, HEAD.x + b.x, HEAD.y + b.y, 0);
    B.sk.probTip = [HEAD.x + 0.16, HEAD.y - 0.68, 0];
    B.add(
      g,
      legM,
      (_, i): Skin => {
        const t = Math.floor(i / (nr + 1)) / ns;
        return t < 0.36
          ? [PB, PB + 1, 0.5 * sst(0.22, 0.36, t)]
          : t < 0.7
            ? [PB + 1, PB + 2, 0.5 * sst(0.56, 0.7, t)]
            : [PB + 2, PB + 1, 0.5 * sst(0.84, 0.7, t)];
      },
      HEAD,
      true,
    );
  }

  // ---- antenler: kalın, kızıl; alt yüzü sarı ----
  for (const s of [1, -1]) {
    const b = s > 0 ? BONE.antL : BONE.antR;
    const A = new V3(HEAD.x - 0.3, HEAD.y + 0.08, s * 0.1);
    const F = new V3(A.x - 0.17, A.y + 0.33, A.z + s * 0.14);
    B.pivot(b, A.x, A.y, A.z);
    B.pivot(b + 1, F.x, F.y, F.z);
    const g = limb(
      [new V3(), new V3(-0.09, 0.15, s * 0.07), new V3(-0.17, 0.33, s * 0.14)],
      bulge(0.028, 0.034, 0.032),
      seg(30, 6),
      seg(14, 6),
    );
    B.color(g, (_, k) => k.set(YEL_D));
    B.add(g, legM, b, A, true);
    const cv = new Curve([
      new V3(),
      new V3(-0.2, 0.05, s * 0.08),
      new V3(-0.46, 0.0, s * 0.17),
      new V3(-0.68, -0.16, s * 0.24),
    ]);
    const mid = cv.pointAt(5 / 11);
    B.pivot(b + 2, F.x + mid.x, F.y + mid.y, F.z + mid.z);
    for (let i = 0; i < 11; i++) {
      const a = cv.pointAt(i / 11);
      const e = cv.pointAt((i + 1) / 11);
      const m = a.clone().lerp(e, 0.5);
      const r = i === 0 ? 0.024 : 0.034 - 0.0007 * i;
      const f = limb(
        [a, m, e.lerp(a, -0.06)],
        (t) => r * (0.9 + 0.1 * Math.sin(Math.PI * t)) * Math.sqrt(Math.max(0, 1 - Math.abs(t * 2 - 1) ** 22)) + 0.0004,
        seg(24, 4),
        seg(16, 5),
      );
      B.color(f, (_, k) => k.set(i > 7 ? 0x4a1c0a : 0x7a3212));
      B.add(f, antM, i < 5 ? b + 1 : b + 2, F, true);
    }
  }

  // ---- bacaklar: uzun, ince, kızıl; baldır ve tarsus sarımsı ----
  const leg = (idx: number, s: number, x: number, Q: number[][], rs: number) => {
    const H = new V3(x, -0.35, s * 0.24);
    const p = Q.map((a) => new V3(a[0], a[1], a[2]! * s));
    B.sk.legs[idx] = p.map((a) => a.clone().add(H).arr());
    for (let j = 0; j < 5; j++) B.pivot(legBone(idx, j), H.x + p[j]!.x, H.y + p[j]!.y, H.z + p[j]!.z);
    (
      [
        [0, 1, 0.075, 0.08, 0.05],
        [1, 2, 0.045, 0.062, 0.036],
        [2, 3, 0.032, 0.044, 0.036],
        [3, 4, 0.032, 0.028, 0.022],
      ] as const
    ).forEach(([a, b, r0, r1, r2], i) => {
      const m = p[a]!.clone().lerp(p[b]!, 0.5);
      m.y += i === 1 ? 0.035 : 0.012;
      const g = limb([p[a]!, m, p[b]!], bulge(r0 * rs, r1 * rs, r2 * rs), seg(46, 5), seg(18, 6), 0.88);
      B.color(g, (_, k) => k.set([RUST_D, 0x5c1d0b, 0x9a4a14, 0xb8701c][i]!));
      B.add(g, legM, legBone(idx, i), H, true);
      B.hairs(g, 110, H, legBone(idx, i), () => ({
        l: 0.04,
        w: 0.0014,
        c: pick(rust),
        comb: p[b]!.clone().sub(p[a]!).normalize().scale(1.5),
        j: 0.3,
      }));
      if (i === 2)
        for (const z of [1, -1]) {
          const e = p[b]!;
          const sp = limb(
            [e.clone(), new V3(e.x + 0.03, e.y - 0.06, e.z + z * 0.03), new V3(e.x + 0.05, e.y - 0.12, e.z + z * 0.04)],
            (t) => 0.012 * (1 - t) + 0.001,
            seg(10, 3),
            seg(8, 4),
          );
          B.color(sp, (_, k) => k.set(RUST));
          B.add(sp, legM, legBone(idx, i), H, true);
        }
    });
    const tb = legBone(idx, 4);
    const dir = p[5]!.clone().sub(p[4]!);
    let a = p[4]!.clone();
    for (let i = 0; i < 4; i++) {
      const b = p[4]!.clone().addScaled(dir, (i + 1) / 4);
      b.y -= 0.01 * i * i;
      const g = limb([a, a.clone().lerp(b, 0.5), b], bulge(0.015 * rs, 0.022 * rs, 0.02 * rs), seg(16, 3), seg(12, 5));
      B.color(g, (_, k) => k.set(0xc07c20));
      B.add(g, legM, tb, H, true);
      a = b;
    }
    for (const z of [1, -1]) {
      const e = a.clone().addScaled(dir, 0.16);
      e.z += z * 0.035;
      e.y -= 0.05;
      const m = a.clone().addScaled(dir, 0.12);
      m.z += z * 0.03;
      const g = limb([a, m, e], (t) => 0.012 * (1 - t) + 0.001, seg(14, 3), seg(8, 4));
      B.color(g, (_, k) => k.set(BLACK));
      B.add(g, legM, tb, H, true);
    }
    if (idx % 3 === 2) {
      const c0 = p[2]!.clone().lerp(p[3]!, 0.6);
      B.pivot(s > 0 ? BONE.pollenL : BONE.pollenR, H.x + c0.x, H.y + c0.y, H.z + c0.z);
    }
  };
  [1, -1].forEach((s, k) => {
    leg(
      k * 3,
      s,
      -0.36,
      [
        [0, 0, 0],
        [-0.12, -0.22, 0.12],
        [-0.38, -0.36, 0.24],
        [-0.3, -0.72, 0.24],
        [-0.18, -0.94, 0.2],
        [-0.04, -1.1, 0.18],
      ],
      0.95,
    );
    leg(
      k * 3 + 1,
      s,
      -0.02,
      [
        [0, 0, 0],
        [0.02, -0.24, 0.16],
        [-0.1, -0.5, 0.42],
        [0.16, -0.9, 0.44],
        [0.36, -1.14, 0.4],
        [0.56, -1.3, 0.36],
      ],
      0.98,
    );
    leg(
      k * 3 + 2,
      s,
      0.3,
      [
        [0, 0, 0],
        [0.13, -0.22, 0.16],
        [0.44, -0.34, 0.44],
        [0.86, -0.78, 0.52],
        [1.18, -1.1, 0.5],
        [1.46, -1.3, 0.46],
      ],
      1.05,
    );
  });

  {
    const e = ctr(0.93);
    const t = ctr(1).sub(ctr(0.96)).normalize();
    const tip = e.clone().addScaled(t, 0.24);
    B.pivot(BONE.sting, ABD.x + e.x, ABD.y + e.y, 0);
    const g = limb(
      [e.clone().addScaled(t, -0.14), e, tip],
      (u) => 0.034 * (1 - u) ** 0.8 + 0.0008,
      seg(18, 5),
      seg(10, 5),
    );
    B.color(g, (_, k) => k.set(0x2a0d05));
    B.add(g, ocelli, BONE.sting, ABD, true);
  }
  for (const s of [-1, 1])
    for (const h of [true, false])
      B.sk.wings.push({ pos: [h ? 0.12 : -0.12, h ? 0.25 : 0.33, s * 0.37], hind: h, side: s });
  void fbm;
  return B.build();
}
