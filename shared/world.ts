// Dünyanın kendisi: arazi, kovan ağacı, çiçekler, gölet, orman ve bahçe. Sunucu çarpışma ve yürüyüş için,
// istemci hem öngörü hem çizim için aynı veriyi kullanır. Her cisim işaretli uzaklık (SDF) ile tanımlıdır;
// böylece arılar her yüzeyde yürüyebilir. Yönler: +x doğu, -z kuzey.
import { WORLD_HALF, WORLD_SEED } from './constants.ts';
import { clamp, hash, lerp, Rng, rand, smooth, TAU, vnoise } from './rng.ts';
import { bloomAt } from './seasons.ts';

// ---- arazi ----
export const HM_N = 512,
  HM_STEP = 8,
  HM_HALF = 2048;
export const HIVE = {
  x: 0,
  z: -700,
  r0: 62,
  r1: 50,
  top: 620,
  chamberY: 88,
  hx: 38,
  hy: 36,
  hz: 33,
  round: 9,
  mouthY: -16,
  mouthR: 4.6,
} as const;
export const POND = { x: 950, z: 800, r: 330, level: 24, depth: 44 } as const;
export const GARDEN = { x: -1250, z: -450, r: 330 } as const;
export const NEST = { x: 1300, z: -1090, lift: 24, R: 27, r: 21.5, half: 70, ax: -0.955, ay: 0.02, az: 0.296 } as const;

// ---- petek ----
/** Kovan ağzı: kabuğun kendi üstüne kıvrıldığı yuvarlak dudak. R halka yarıçapı, z gövde eksenine uzaklığı, r kalınlığı. */
export const LIP = { R: 7.2, z: 59.2, r: 2.3 } as const;
/** Konma tahtası: dudağın altından çıkan mantar. Üstü tünelin tabanıyla aynı düzlemde başlar, gövdeyle join genişliğinde kaynaşır; arada boşluk ve basamak yoktur. */
const SHELF = { y: -5.85, z: 61, r: 13, join: 1.8 } as const;
export const COMB = {
  count: 3,
  gap: 21,
  halfT: 1.15,
  cols: 60,
  rows: 80,
  cell: 0.6,
  row: 0.5196,
  halfZ: 18,
  top: 36,
  sides: 6,
} as const;
export const CELLS_PER_SIDE = COMB.cols * COMB.rows,
  CELLS = CELLS_PER_SIDE * COMB.sides,
  COMB_BOTTOM = COMB.top - COMB.rows * COMB.row;

export const Surf = {
  ground: 0,
  flower: 1,
  stone: 2,
  wood: 3,
  oak: 4,
  hive: 5,
  comb: 6,
  shroom: 7,
  pot: 8,
  lily: 9,
  nest: 10,
  paper: 11,
  fungus: 12,
} as const;
export type Surf = (typeof Surf)[keyof typeof Surf];

export type Shape = 'ball' | 'spike' | 'dish';
export interface FlowerSpec {
  key: string;
  shape: Shape;
  h: [number, number];
  r: [number, number] /** çanak eğriliği (k·r) */;
  k: number /** ortadaki kubbe: yarıçap oranı */;
  dome: number;
  len: number;
  tilt: number;
  nectar: number;
  pollen: number /** tam dolma süresi (sn) */;
  refill: number;
  bloom: [number, number];
  color: [number, number, number];
  pc: [number, number, number];
  sway: number;
}
/** Oyundaki besin çiçekleri. Renkler doğrusal uzaydadır. */
export const FLOWERS: FlowerSpec[] = [
  {
    key: 'clover',
    shape: 'ball',
    h: [9, 17],
    r: [1.55, 2.05],
    k: 0,
    dome: 0,
    len: 0,
    tilt: 0.2,
    nectar: 1,
    pollen: 0.5,
    refill: 150,
    bloom: [0.4, 2.5],
    color: [0.78, 0.7, 0.72],
    pc: [0.42, 0.24, 0.07],
    sway: 0.6,
  },
  {
    key: 'daisy',
    shape: 'dish',
    h: [16, 30],
    r: [4.1, 5.2],
    k: 0.1,
    dome: 0.34,
    len: 0,
    tilt: 0.3,
    nectar: 0.6,
    pollen: 0.9,
    refill: 170,
    bloom: [0.5, 2.3],
    color: [0.6, 0.6, 0.575],
    pc: [0.8, 0.42, 0.02],
    sway: 0.9,
  },
  {
    key: 'lavender',
    shape: 'spike',
    h: [32, 48],
    r: [1.25, 1.55],
    k: 0,
    dome: 0,
    len: 9,
    tilt: 0.16,
    nectar: 1.7,
    pollen: 0.35,
    refill: 170,
    bloom: [0.95, 2.2],
    color: [0.2, 0.075, 0.42],
    pc: [0.55, 0.3, 0.05],
    sway: 1.2,
  },
  {
    key: 'poppy',
    shape: 'dish',
    h: [28, 46],
    r: [5.4, 7],
    k: 0.34,
    dome: 0.2,
    len: 0,
    tilt: 0.32,
    nectar: 0,
    pollen: 2.4,
    refill: 210,
    bloom: [0.6, 1.6],
    color: [0.62, 0.02, 0.006],
    pc: [0.055, 0.04, 0.075],
    sway: 1.3,
  },
  {
    key: 'sunflower',
    shape: 'dish',
    h: [112, 150],
    r: [15, 19],
    k: -0.05,
    dome: 0,
    len: 0,
    tilt: 0.98,
    nectar: 4.2,
    pollen: 3.4,
    refill: 260,
    bloom: [1.25, 2.45],
    color: [0.86, 0.44, 0.012],
    pc: [0.86, 0.4, 0.01],
    sway: 0.9,
  },
  {
    key: 'dandelion',
    shape: 'dish',
    h: [8, 18],
    r: [2.5, 3.1],
    k: -0.24,
    dome: 0.55,
    len: 0,
    tilt: 0.22,
    nectar: 1.1,
    pollen: 1.4,
    refill: 150,
    bloom: [0.05, 1.15],
    color: [0.88, 0.5, 0.01],
    pc: [0.88, 0.38, 0.01],
    sway: 0.6,
  },
  {
    key: 'crocus',
    shape: 'dish',
    h: [6, 10],
    r: [2.4, 3.1],
    k: 0.75,
    dome: 0.18,
    len: 0,
    tilt: 0.12,
    nectar: 0.8,
    pollen: 1.5,
    refill: 120,
    bloom: [3.72, 0.55],
    color: [0.3, 0.13, 0.6],
    pc: [0.9, 0.3, 0.01],
    sway: 0.4,
  },
  {
    key: 'geranium',
    shape: 'ball',
    h: [22, 34],
    r: [3.4, 4.4],
    k: 0,
    dome: 0,
    len: 0,
    tilt: 0.2,
    nectar: 0.9,
    pollen: 0.6,
    refill: 190,
    bloom: [0.3, 2.8],
    color: [0.7, 0.03, 0.09],
    pc: [0.7, 0.35, 0.1],
    sway: 0.6,
  },
  {
    key: 'ivy',
    shape: 'ball',
    h: [3, 5],
    r: [1.6, 2.1],
    k: 0,
    dome: 0,
    len: 0,
    tilt: 0.3,
    nectar: 2.1,
    pollen: 1.3,
    refill: 140,
    bloom: [2.05, 3.12],
    color: [0.36, 0.42, 0.08],
    pc: [0.72, 0.46, 0.06],
    sway: 0.15,
  },
];
export const F = {
  clover: 0,
  daisy: 1,
  lavender: 2,
  poppy: 3,
  sunflower: 4,
  dandelion: 5,
  crocus: 6,
  geranium: 7,
  ivy: 8,
} as const;
export interface Flower {
  id: number;
  sp: number /** kök */;
  bx: number;
  by: number;
  bz: number /** baş merkezi */;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  r: number;
  seed: number;
  zone: number;
}

/** Zones of the world, in the order of their numbers. The names shown to players are in the client's locales. */
export const ZONE_KEYS = [
  'clover',
  'lavender',
  'poppy',
  'sunflower',
  'daisy',
  'garden',
  'pond',
  'forest',
  'hive',
  'meadow',
] as const;

export class Hit {
  d = 1e9;
  nx = 0;
  ny = 1;
  nz = 0; /** cisim sırası, -1 arazi */
  prim = -1;
  tag: number = Surf.ground;
  ref = -1;
  copy(h: Hit) {
    this.d = h.d;
    this.nx = h.nx;
    this.ny = h.ny;
    this.nz = h.nz;
    this.prim = h.prim;
    this.tag = h.tag;
    this.ref = h.ref;
    return this;
  }
}
export interface Prim {
  id: number;
  tag: number;
  ref: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  sd: (x: number, y: number, z: number, o: Hit) => void /** çizim için ölçüler */;
  draw?: Shape3 /** mevsimi geçmiş çiçek: yok sayılır */;
  off?: boolean;
}
/** Çizicinin kullandığı serbest ölçü kaydı. */
export type Shape3 = { type: string } & Record<string, any>;
type PrimIn = Omit<Prim, 'id'>;
export interface Tree {
  x: number;
  y: number;
  z: number;
  r: number;
  h: number;
  seed: number;
  pine: boolean;
  lean: number;
}
/** Ana dal: düz parçalardan oluşur, uca doğru incelir. tree -1: kovan ağacı. */
export interface Limb {
  tree: number;
  pts: [number, number, number][];
  r: number;
  len: number;
  seed: number;
}
export const limbR = (l: Limb, k: number) => l.r * lerp(1, 0.12, k / (l.pts.length - 1));
export interface Web {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  r: number;
}
export interface Resin {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
}

// ---- SDF kurucuları ----
const box3 = (
  tag: number,
  ref: number,
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number,
  yaw: number,
  round: number,
  draw?: Shape3,
): PrimIn => {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const ex = Math.abs(c) * hx + Math.abs(s) * hz;
  const ez = Math.abs(s) * hx + Math.abs(c) * hz;
  const ix = hx - round;
  const iy = hy - round;
  const iz = hz - round;
  return {
    tag,
    ref,
    x0: cx - ex,
    x1: cx + ex,
    y0: cy - hy,
    y1: cy + hy,
    z0: cz - ez,
    z1: cz + ez,
    draw: draw ?? { type: 'box', cx, cy, cz, hx, hy, hz, yaw, round },
    sd(x, y, z, o) {
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;
      const lx = c * dx - s * dz;
      const lz = s * dx + c * dz;
      boxSd(lx, dy, lz, ix, iy, iz, round, o);
      const nx = o.nx;
      const nz = o.nz;
      o.nx = c * nx + s * nz;
      o.nz = -s * nx + c * nz;
    },
  };
};
/** İki yüzeyi k genişliğinde yuvarlatarak birleştirir; sonuç a'ya yazılır. */
function smin(a: Hit, b: Hit, k: number) {
  const h = clamp(0.5 + (0.5 * (b.d - a.d)) / k);
  const x = b.nx + (a.nx - b.nx) * h;
  const y = b.ny + (a.ny - b.ny) * h;
  const z = b.nz + (a.nz - b.nz) * h;
  const l = Math.sqrt(x * x + y * y + z * z);
  a.d = b.d + (a.d - b.d) * h - k * h * (1 - h);
  if (l > 1e-6) {
    a.nx = x / l;
    a.ny = y / l;
    a.nz = z / l;
  }
}
function boxSd(x: number, y: number, z: number, hx: number, hy: number, hz: number, r: number, o: Hit) {
  const qx = Math.abs(x) - hx;
  const qy = Math.abs(y) - hy;
  const qz = Math.abs(z) - hz;
  const sx = x < 0 ? -1 : 1;
  const sy = y < 0 ? -1 : 1;
  const sz = z < 0 ? -1 : 1;
  if (qx > 0 || qy > 0 || qz > 0) {
    const a = Math.max(qx, 0);
    const b = Math.max(qy, 0);
    const c = Math.max(qz, 0);
    const l = Math.sqrt(a * a + b * b + c * c) || 1e-9;
    o.d = l - r;
    o.nx = (a / l) * sx;
    o.ny = (b / l) * sy;
    o.nz = (c / l) * sz;
  } else if (qx > qy && qx > qz) {
    o.d = qx - r;
    o.nx = sx;
    o.ny = 0;
    o.nz = 0;
  } else if (qy > qz) {
    o.d = qy - r;
    o.nx = 0;
    o.ny = sy;
    o.nz = 0;
  } else {
    o.d = qz - r;
    o.nx = 0;
    o.ny = 0;
    o.nz = sz;
  }
}
/** low: alt yarının dikey yarıçapı (mantar şapkasının yassı altı). */
const ellipsoid = (
  tag: number,
  ref: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ru: number,
  rz: number,
  yaw: number,
  draw?: Shape3,
  low = ru,
): PrimIn => {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const R = Math.max(rx, rz);
  return {
    tag,
    ref,
    x0: cx - R,
    x1: cx + R,
    y0: cy - low,
    y1: cy + ru,
    z0: cz - R,
    z1: cz + R,
    draw: draw ?? { type: 'stone', cx, cy, cz, rx, ry: ru, rz, yaw },
    sd(x, y, z, o) {
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;
      const ry = dy < 0 ? low : ru;
      const lx = c * dx - s * dz;
      const lz = s * dx + c * dz;
      const ax = lx / rx;
      const ay = dy / ry;
      const az = lz / rz;
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
      const bx = ax / rx;
      const by = ay / ry;
      const bz = az / rz;
      const k1 = Math.sqrt(bx * bx + by * by + bz * bz) || 1e-9;
      o.d = k0 < 0.02 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
      const nx = bx / k1;
      const nz = bz / k1;
      o.nx = c * nx + s * nz;
      o.ny = by / k1;
      o.nz = -s * nx + c * nz;
      if (k0 < 0.02) {
        o.nx = 0;
        o.ny = 1;
        o.nz = 0;
      }
    },
  };
};
const capsule = (
  tag: number,
  ref: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  ra: number,
  rb: number,
  draw?: Shape3,
): PrimIn => {
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const L2 = ux * ux + uy * uy + uz * uz;
  const R = Math.max(ra, rb);
  return {
    tag,
    ref,
    x0: Math.min(ax, bx) - R,
    x1: Math.max(ax, bx) + R,
    y0: Math.min(ay, by) - R,
    y1: Math.max(ay, by) + R,
    z0: Math.min(az, bz) - R,
    z1: Math.max(az, bz) + R,
    draw: draw ?? { type: 'capsule', ax, ay, az, bx, by, bz, ra, rb },
    sd(x, y, z, o) {
      const t = clamp(((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / L2);
      const dx = x - ax - ux * t;
      const dy = y - ay - uy * t;
      const dz = z - az - uz * t;
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      o.d = l - (ra + (rb - ra) * t);
      o.nx = dx / l;
      o.ny = dy / l;
      o.nz = dz / l;
    },
  };
};
/** Çanak/disk: a = k·ρ²/R yüzeyi, yarı kalınlık h. */
const dish = (
  tag: number,
  ref: number,
  cx: number,
  cy: number,
  cz: number,
  nx: number,
  ny: number,
  nz: number,
  R: number,
  curve: number,
  h: number,
  draw?: Shape3,
): PrimIn => {
  const k = curve / R;
  const rim = curve * R;
  return {
    tag,
    ref,
    x0: cx - R - 1,
    x1: cx + R + 1,
    y0: cy - R - 1,
    y1: cy + R + 1,
    z0: cz - R - 1,
    z1: cz + R + 1,
    ...(draw && { draw }),
    sd(x, y, z, o) {
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;
      const a = dx * nx + dy * ny + dz * nz;
      let rx = dx - nx * a;
      let ry = dy - ny * a;
      let rz = dz - nz * a;
      const p = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (p > 1e-6) {
        rx /= p;
        ry /= p;
        rz /= p;
      } else {
        rx = ry = rz = 0;
      }
      if (p > R) {
        const e = p - R;
        const b = a - rim;
        const l = Math.sqrt(e * e + b * b) || 1e-9;
        o.d = l - h;
        o.nx = (rx * e + nx * b) / l;
        o.ny = (ry * e + ny * b) / l;
        o.nz = (rz * e + nz * b) / l;
        return;
      }
      const s = a - k * p * p;
      const g = 2 * k * p;
      const q = 1 / Math.sqrt(1 + g * g);
      const m = s < 0 ? -q : q;
      o.d = Math.abs(s) * q - h;
      o.nx = (nx - g * rx) * m;
      o.ny = (ny - g * ry) * m;
      o.nz = (nz - g * rz) * m;
    },
  };
};
/** Dikey silindir (saksı, kütük): yuvarlatılmış kenar. */
const cylinder = (
  tag: number,
  ref: number,
  cx: number,
  cy: number,
  cz: number,
  R: number,
  hh: number,
  round: number,
  draw?: Shape3,
): PrimIn => ({
  tag,
  ref,
  x0: cx - R,
  x1: cx + R,
  y0: cy - hh,
  y1: cy + hh,
  z0: cz - R,
  z1: cz + R,
  draw: draw ?? { type: 'cylinder', cx, cy, cz, R, hh, round },
  sd(x, y, z, o) {
    const dx = x - cx;
    const dz = z - cz;
    const p = Math.sqrt(dx * dx + dz * dz) || 1e-9;
    const a = p - R + round;
    const dy = y - cy;
    const b = Math.abs(dy) - hh + round;
    const sy = dy < 0 ? -1 : 1;
    if (a > 0 && b > 0) {
      const l = Math.sqrt(a * a + b * b);
      o.d = l - round;
      o.nx = ((dx / p) * a) / l;
      o.ny = (sy * b) / l;
      o.nz = ((dz / p) * a) / l;
    } else if (a > b) {
      o.d = a - round;
      o.nx = dx / p;
      o.ny = 0;
      o.nz = dz / p;
    } else {
      o.d = b - round;
      o.nx = 0;
      o.ny = sy;
      o.nz = 0;
    }
  },
});

/** Ağaç gövdesi yarıçapı: dipte kök yayılması, yukarı doğru incelme. */
export const oakRadius = (y: number) =>
  HIVE.r0 + (HIVE.r1 - HIVE.r0) * clamp(y / 420) + 30 * Math.exp(-Math.max(y, -8) / 15);
export const treeRadius = (r: number, h: number, y: number) =>
  r * (1 - 0.55 * clamp(y / h)) + r * 0.55 * Math.exp(-Math.max(y, -6) / 11);

const CELL = 24;
const PAD = 11;
const GN = Math.ceil((HM_HALF * 2) / CELL);
const tmp = new Hit();
const tmp2 = new Hit();

export class World {
  hm = new Float32Array(HM_N * HM_N);
  prims: Prim[] = [];
  flowers: Flower[] = [];
  trees: Tree[] = [];
  limbs: Limb[] = [];
  webs: Web[] = [];
  resins: Resin[] = [];
  grid: (number[] | undefined)[] = new Array(GN * GN);
  hiveY = 0;
  nestY = 0;
  digest = 0;
  /** Konma tahtasının yüzeydeki payı: 0 gövde, 1 mantar, arası kaynaşma yeri. */
  shelfShare: (x: number, y: number, z: number) => number = () => 0;
  constructor(seed = WORLD_SEED) {
    this.bake(seed);
    this.hiveY = this.height(HIVE.x, HIVE.z) + HIVE.chamberY;
    this.nestY = this.height(NEST.x, NEST.z) + NEST.lift;
    const R = new Rng(seed ^ 0x51ed);
    this.addHive();
    this.addNest();
    this.addPond(R);
    this.addForest(R);
    this.addGarden(R);
    this.addStones(R);
    this.addFlowers(R);
    this.addWebs(R);
    this.trees.forEach((t, k) => {
      if (!t.pine) this.addLimbs(k, t.x, t.y, t.z, t.r, t.h, 0.3);
    });
    this.addLimbs(-1, HIVE.x, this.hiveY - HIVE.chamberY, HIVE.z, HIVE.r1, HIVE.top, 0.46);
    let h = 0x811c9dc5;
    const mix = (v: number) => {
      h = Math.imul(h ^ Math.round(v * 32), 0x01000193) >>> 0;
    };
    for (const f of this.flowers) {
      mix(f.x);
      mix(f.y);
      mix(f.z);
      mix(f.r);
    }
    for (const p of this.prims) {
      mix(p.x0);
      mix(p.y0);
      mix(p.z1);
    }
    for (let i = 0; i < this.hm.length; i += 97) mix(this.hm[i]!);
    this.digest = h;
  }

  // ---- arazi ----
  private bake(seed: number) {
    const raw = (x: number, z: number) =>
      34 +
      58 * (vnoise(x / 940 + 3.7, z / 940 + 1.3, seed) - 0.5) +
      20 * (vnoise(x / 330, z / 330, seed + 1) - 0.5) +
      7 * (vnoise(x / 120, z / 120, seed + 2) - 0.5) +
      2.4 * (vnoise(x / 46, z / 46, seed + 3) - 0.5);
    const flats = [
      { x: HIVE.x, z: HIVE.z, a: 80, b: 240 },
      { x: NEST.x, z: NEST.z, a: 90, b: 220 },
      { x: GARDEN.x, z: GARDEN.z, a: 230, b: 420 },
    ].map((f) => ({ ...f, h: raw(f.x, f.z) }));
    for (let j = 0; j < HM_N; j++)
      for (let i = 0; i < HM_N; i++) {
        const x = i * HM_STEP - HM_HALF;
        const z = j * HM_STEP - HM_HALF;
        let h = raw(x, z);
        for (const f of flats) h = lerp(f.h, h, smooth(f.a, f.b, Math.hypot(x - f.x, z - f.z)));
        const dx = x - POND.x;
        const dz = z - POND.z;
        const a = Math.atan2(dz, dx);
        const rr = POND.r * (1 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5 + 2.2));
        const p = Math.hypot(dx, dz) / rr;
        if (p < 2) {
          h = lerp(POND.level + 5, h, smooth(1.02, 1.9, p));
          if (p < 1.04) h = Math.min(h, POND.level + 5 - (POND.depth + 5) * (1 - smooth(0.12, 1.04, p)));
        }
        const e = Math.max(Math.abs(x), Math.abs(z));
        h += smooth(1720, 2048, e) * 120;
        this.hm[j * HM_N + i] = h;
      }
  }
  /** Kübik B-spline yükseklik; g verilirse [h, nx, ny, nz] yazar. */
  height(x: number, z: number, g?: number[]): number {
    const u = clamp((x + HM_HALF) / HM_STEP, 1, HM_N - 3);
    const v = clamp((z + HM_HALF) / HM_STEP, 1, HM_N - 3);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const f = u - i;
    const q = v - j;
    const H = this.hm;
    const wx0 = ((1 - f) * (1 - f) * (1 - f)) / 6;
    const wx3 = (f * f * f) / 6;
    const wx1 = (3 * f * f * f - 6 * f * f + 4) / 6;
    const wx2 = 1 - wx0 - wx1 - wx3;
    const wz0 = ((1 - q) * (1 - q) * (1 - q)) / 6;
    const wz3 = (q * q * q) / 6;
    const wz1 = (3 * q * q * q - 6 * q * q + 4) / 6;
    const wz2 = 1 - wz0 - wz1 - wz3;
    const o = (j - 1) * HM_N + i - 1;
    const r0 = this.row(H, o, wx0, wx1, wx2, wx3);
    const r1 = this.row(H, o + HM_N, wx0, wx1, wx2, wx3);
    const r2 = this.row(H, o + 2 * HM_N, wx0, wx1, wx2, wx3);
    const r3 = this.row(H, o + 3 * HM_N, wx0, wx1, wx2, wx3);
    const h = r0 * wz0 + r1 * wz1 + r2 * wz2 + r3 * wz3;
    if (g) {
      const dx0 = -((1 - f) * (1 - f)) / 2;
      const dx3 = (f * f) / 2;
      const dx1 = (3 * f * f - 4 * f) / 2;
      const dx2 = -dx0 - dx1 - dx3;
      const dz0 = -((1 - q) * (1 - q)) / 2;
      const dz3 = (q * q) / 2;
      const dz1 = (3 * q * q - 4 * q) / 2;
      const dz2 = -dz0 - dz1 - dz3;
      const gx =
        (this.row(H, o, dx0, dx1, dx2, dx3) * wz0 +
          this.row(H, o + HM_N, dx0, dx1, dx2, dx3) * wz1 +
          this.row(H, o + 2 * HM_N, dx0, dx1, dx2, dx3) * wz2 +
          this.row(H, o + 3 * HM_N, dx0, dx1, dx2, dx3) * wz3) /
        HM_STEP;
      const gz = (r0 * dz0 + r1 * dz1 + r2 * dz2 + r3 * dz3) / HM_STEP;
      const l = 1 / Math.sqrt(gx * gx + gz * gz + 1);
      g[0] = h;
      g[1] = -gx * l;
      g[2] = l;
      g[3] = -gz * l;
    }
    return h;
  }
  private row(H: Float32Array, o: number, a: number, b: number, c: number, d: number) {
    return H[o]! * a + H[o + 1]! * b + H[o + 2]! * c + H[o + 3]! * d;
  }

  // ---- cisimler ----
  add(p: PrimIn): Prim {
    const q: Prim = { ...p, id: this.prims.length };
    this.prims.push(q);
    const f = (v: number) => clamp(Math.floor((v + HM_HALF) / CELL), 0, GN - 1);
    for (let j = f(p.z0 - PAD); j <= f(p.z1 + PAD); j++)
      for (let i = f(p.x0 - PAD); i <= f(p.x1 + PAD); i++) (this.grid[j * GN + i] ??= []).push(q.id);
    return q;
  }
  /** Türün açık olup olmadığı; kapalı çiçeklere konulmaz. */
  open: boolean[] = FLOWERS.map(() => true);
  setSeason(season: number) {
    let ch = false;
    FLOWERS.forEach((f, i) => {
      const o = bloomAt(f.bloom, season) > 0.3;
      if (o !== this.open[i]) {
        this.open[i] = o;
        ch = true;
      }
    });
    if (ch) for (const p of this.prims) if (p.tag === Surf.flower) p.off = !this.open[this.flowers[p.ref]!.sp];
    return ch;
  }
  private g4 = [0, 0, 1, 0];
  /** En yakın yüzey. d işaretlidir (içeride eksi). */
  nearest(x: number, y: number, z: number, o: Hit, skip = -1): Hit {
    const g = this.g4;
    const h = this.height(x, z, g);
    o.d = (y - h) * g[2]!;
    o.nx = g[1]!;
    o.ny = g[2]!;
    o.nz = g[3]!;
    o.prim = -1;
    o.tag = Surf.ground;
    o.ref = -1;
    const c =
      this.grid[
        clamp(Math.floor((z + HM_HALF) / CELL), 0, GN - 1) * GN + clamp(Math.floor((x + HM_HALF) / CELL), 0, GN - 1)
      ];
    if (!c) return o;
    for (const id of c) {
      const p = this.prims[id]!;
      if (y < p.y0 - PAD || y > p.y1 + PAD || p.tag === skip || p.off) continue;
      tmp.tag = p.tag;
      tmp.ref = p.ref;
      p.sd(x, y, z, tmp);
      if (tmp.d < o.d) {
        o.copy(tmp);
        o.prim = id;
      }
    }
    return o;
  }
  /** Işın boyunca ilk engel uzaklığı (kamera ve görüş hattı için). */
  march(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    max: number,
    r: number,
    h = tmp2,
    skip = -1,
  ): number {
    let t = 0;
    for (let i = 0; i < 40 && t < max; i++) {
      this.nearest(x + dx * t, y + dy * t, z + dz * t, h, skip);
      const d = h.d - r;
      if (d < 0.02) return t;
      t += Math.min(d * 0.9 + 0.01, 8);
    }
    return Math.min(t, max);
  }
  /** Kovan ağacının içinde mi? 0 dışarıda, 1 tamamen içeride (ışık geçişi için kesirli). */
  inHive(x: number, y: number, z: number): number {
    const dx = x - HIVE.x;
    const dz = z - HIVE.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > 4900 || y > this.hiveY + 60 || y < this.hiveY - 60) return 0;
    const R = oakRadius(y - this.hiveY + HIVE.chamberY);
    return smooth(R - 1, R - 13, Math.sqrt(d2));
  }
  inNest(x: number, y: number, z: number): number {
    const dx = x - NEST.x;
    const dy = y - this.nestY;
    const dz = z - NEST.z;
    const a = dx * NEST.ax + dy * NEST.ay + dz * NEST.az;
    if (Math.abs(a) > NEST.half + 4) return 0;
    const r = Math.hypot(dx - NEST.ax * a, dy - NEST.ay * a, dz - NEST.az * a);
    return r > NEST.R ? 0 : smooth(NEST.half + 2, NEST.half - 14, a);
  }
  water(x: number, z: number) {
    const dx = x - POND.x;
    const dz = z - POND.z;
    return dx * dx + dz * dz < 420 * 420 ? POND.level : -1e9;
  }
  zone(x: number, z: number): number {
    if (Math.hypot(x - HIVE.x, z - HIVE.z) < 110) return 8;
    const q: [number, number, number][] = [
      [0, -230, 400],
      [-780, 280, 380],
      [720, -160, 350],
      [-240, 1250, 330],
      [330, 560, 300],
    ];
    for (let i = 0; i < 5; i++) if (Math.hypot(x - q[i]![0], z - q[i]![1]) < q[i]![2]) return i;
    if (Math.hypot(x - GARDEN.x, z - GARDEN.z) < 400) return 5;
    if (Math.hypot(x - POND.x, z - POND.z) < 400) return 6;
    if (x + -z > 1700) return 7;
    return 9;
  }

  private addHive() {
    const { x: X, z: Z } = HIVE;
    const CY = this.hiveY;
    const g0 = CY - HIVE.chamberY;
    const a = new Hit();
    const b = new Hit();
    const c = new Hit();
    const ix = HIVE.hx - HIVE.round;
    const iy = HIVE.hy - HIVE.round;
    const iz = HIVE.hz - HIVE.round;
    const shelf = dish(Surf.fungus, 0, X, CY + HIVE.mouthY + SHELF.y, Z + SHELF.z, 0, 0.995, 0.1, SHELF.r, -0.03, 0.9, {
      type: 'fungus',
      n: [0, 0.995, 0.1],
    });
    const near = (dx: number, dy: number, dz: number) =>
      dz > 40 && dx * dx + (dy - HIVE.mouthY) * (dy - HIVE.mouthY) < 1156;
    /** Gövde ve ağız çevresindeki dudak, boşluklar oyulmadan. */
    const bark = (dx: number, dy: number, dz: number, mouth: boolean, o: Hit) => {
      const p = Math.sqrt(dx * dx + dz * dz) || 1e-9;
      o.d = (p - oakRadius(dy + HIVE.chamberY)) * 0.985;
      o.nx = dx / p;
      o.ny = 0;
      o.nz = dz / p;
      if (!mouth) return;
      const ey = dy - HIVE.mouthY;
      const e = Math.sqrt(dx * dx + ey * ey) || 1e-9;
      const q = e - LIP.R;
      const w = dz - LIP.z;
      const l = Math.sqrt(q * q + w * w) || 1e-9;
      b.d = l - LIP.r;
      b.nx = (dx * q) / e / l;
      b.ny = (ey * q) / e / l;
      b.nz = w / l;
      smin(o, b, 2.6);
    };
    this.shelfShare = (x, y, z) => {
      const dx = x - X;
      const dy = y - CY;
      const dz = z - Z;
      if (!near(dx, dy, dz)) return 0;
      bark(dx, dy, dz, true, c);
      shelf.sd(x, y, z, b);
      return clamp(0.5 + (0.5 * (c.d - b.d)) / SHELF.join);
    };
    this.add({
      tag: Surf.oak,
      ref: 0,
      x0: X - 96,
      x1: X + 96,
      y0: g0 - 20,
      y1: g0 + HIVE.top,
      z0: Z - 96,
      z1: Z + 96,
      draw: { type: 'oak' },
      sd(x, y, z, o) {
        const dx = x - X;
        const dz = z - Z;
        const dy = y - CY;
        const mouth = near(dx, dy, dz);
        bark(dx, dy, dz, mouth, o);
        o.tag = Surf.oak;
        if ((o.d > 1 && !mouth) || Math.abs(dy) > 60) return;
        if (mouth) {
          shelf.sd(x, y, z, b);
          if (b.d < o.d) o.tag = Surf.fungus;
          smin(o, b, SHELF.join);
        }
        boxSd(dx, dy, dz, ix, iy, iz, HIVE.round, a); // oda boşluğu
        const ex = dx;
        const ey = dy - HIVE.mouthY;
        const ez = dz - clamp(dz, 24, 62.5);
        const l = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-9;
        b.d = l - HIVE.mouthR;
        b.nx = ex / l;
        b.ny = ey / l;
        b.nz = ez / l;
        smin(a, b, 5); // tünel, odaya huni gibi açılır; dışta tahtanın üstünde sığ bir yalak olarak biter
        if (-a.d > o.d) o.tag = Surf.hive;
        o.d = -o.d;
        o.nx = -o.nx;
        o.ny = -o.ny;
        o.nz = -o.nz;
        smin(o, a, 2.4);
        o.d = -o.d;
        o.nx = -o.nx;
        o.ny = -o.ny;
        o.nz = -o.nz; // boşluğu gövdeden oy
      },
    });
    for (let i = 0; i < COMB.count; i++)
      this.add(
        box3(
          Surf.comb,
          i,
          X + (i - 1) * COMB.gap,
          CY + (COMB.top + COMB_BOTTOM) / 2,
          Z,
          COMB.halfT,
          (COMB.top - COMB_BOTTOM) / 2,
          COMB.halfZ,
          0,
          0.35,
          { type: 'comb' },
        ),
      );
    this.add({
      ...shelf,
      sd(_x, _y, _z, o) {
        o.d = 1e9;
      },
    }); // yalnız çizim için: çarpışması gövdeyle birlikte hesaplanır
    for (const [a0, y0, r] of [
      [0.9, 34, 10],
      [2.2, 52, 8],
      [3.9, 40, 11],
      [5.2, 150, 9],
      [1.2, 170, 8],
    ] as const) {
      const R = oakRadius(y0) - 1;
      this.add(
        dish(
          Surf.fungus,
          1,
          X + Math.cos(a0) * R,
          g0 + y0,
          Z + Math.sin(a0) * R,
          Math.cos(a0) * 0.1,
          0.99,
          Math.sin(a0) * 0.1,
          r,
          -0.05,
          0.8,
          { type: 'fungus', n: [Math.cos(a0) * 0.1, 0.99, Math.sin(a0) * 0.1] },
        ),
      );
    }
  }
  /** Girişin hemen dışı ve içi. */
  gate(out = 14): [number, number, number] {
    return [HIVE.x, this.hiveY + HIVE.mouthY, HIVE.z + 62 + out];
  }

  private addNest() {
    const { x: X, z: Z, ax, ay, az, R, r, half } = NEST;
    const Y = this.nestY;
    this.add({
      tag: Surf.wood,
      ref: 0,
      x0: X - 82,
      x1: X + 82,
      y0: Y - 34,
      y1: Y + 34,
      z0: Z - 60,
      z1: Z + 60,
      draw: { type: 'nest' },
      sd(x, y, z, o) {
        const dx = x - X;
        const dy = y - Y;
        const dz = z - Z;
        const a = dx * ax + dy * ay + dz * az;
        const rx = dx - ax * a;
        const ry = dy - ay * a;
        const rz = dz - az * a;
        const p = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1e-9;
        const f = (rr: number, lo: number, hi: number, rd: number, q: Hit) => {
          const c = (lo + hi) / 2;
          const u = p - rr + rd;
          const v = Math.abs(a - c) - (hi - lo) / 2 + rd;
          const s = a < c ? -1 : 1;
          if (u > 0 && v > 0) {
            const l = Math.sqrt(u * u + v * v);
            q.d = l - rd;
            const m = u / l;
            const n = (v / l) * s;
            q.nx = (rx / p) * m + ax * n;
            q.ny = (ry / p) * m + ay * n;
            q.nz = (rz / p) * m + az * n;
          } else if (u > v) {
            q.d = u - rd;
            q.nx = rx / p;
            q.ny = ry / p;
            q.nz = rz / p;
          } else {
            q.d = v - rd;
            q.nx = ax * s;
            q.ny = ay * s;
            q.nz = az * s;
          }
        };
        f(R, -half, half, 2, o);
        o.tag = Surf.wood;
        if (o.d > 1) return;
        const d = o.d;
        const nx = o.nx;
        const ny = o.ny;
        const nz = o.nz;
        f(r, -half + 6, half + 30, 3, o);
        if (-o.d > d) {
          o.d = -o.d;
          o.nx *= -1;
          o.ny *= -1;
          o.nz *= -1;
          o.tag = Surf.nest;
        } else {
          o.d = d;
          o.nx = nx;
          o.ny = ny;
          o.nz = nz;
        }
      },
    });
    for (const [a, y, rr] of [
      [-44, 7, 15],
      [-14, 9, 13],
      [-30, -5, 14],
    ] as const)
      this.add(dish(Surf.paper, 0, X + ax * a, Y + y, Z + az * a, 0, 1, 0, rr, 0, 0.8, { type: 'paper' }));
    // petekler tavana ve birbirine kâğıt ayaklarla tutunur: [eksen, yan, alt, üst]
    for (const [a, s, y0, y1] of [
      [-24, 6, 9.6, 21],
      [-51, -5, 7.6, 21.2],
      [-38, 4, -4.4, 6.4],
      [-21, -5, -4.4, 8.4],
    ] as const) {
      const l = Math.hypot(ax, az);
      const cx = X + ax * a - (az / l) * s;
      const cz = Z + az * a + (ax / l) * s;
      this.add(
        capsule(Surf.paper, 1, cx, Y + y0, cz, cx, Y + y1, cz, 0.7, 0.7, {
          type: 'pedicel',
          cx,
          cz,
          y0: Y + y0,
          y1: Y + y1,
          r: 0.7,
        }),
      );
    }
  }

  private addPond(R: Rng) {
    for (let i = 0; i < 26; i++) {
      const a = R.range(0, TAU);
      const d = POND.r * R.range(0.3, 0.86);
      const x = POND.x + Math.cos(a) * d;
      const z = POND.z + Math.sin(a) * d;
      const r = R.range(8, 15);
      if (this.height(x, z) > POND.level - 2) continue;
      const p = this.add(
        dish(Surf.lily, i, x, POND.level + 0.15, z, R.range(-0.03, 0.03), 1, R.range(-0.03, 0.03), r, 0.02, 0.12, {
          type: 'lily',
          cx: x,
          cy: POND.level + 0.15,
          cz: z,
          r,
          seed: R.next(),
          bloom: R.chance(0.4) ? 1 : 0,
        }),
      );
      if (p.draw!.bloom)
        this.add(
          dish(Surf.lily, 100 + i, x, POND.level + 0.5, z, 0, 1, 0, 3.7, 0.86, 0.14, {
            type: 'lotus',
            cx: x,
            cy: POND.level + 0.5,
            cz: z,
            r: 3.7,
            seed: p.draw!.seed,
          }),
        );
    } // çiçeği bir çanaktır: içine konulabilir
  }
  private stone(x: number, z: number, r: number, R: Rng, wet = false) {
    const ry = r * R.range(0.5, 0.8);
    const g = this.height(x, z);
    this.add(
      ellipsoid(
        Surf.stone,
        wet ? 1 : 0,
        x,
        g + ry * R.range(0.05, 0.4),
        z,
        r,
        ry,
        r * R.range(0.7, 1),
        R.range(0, TAU),
      ),
    );
  }
  private addStones(R: Rng) {
    for (let i = 0; i < 90; i++) {
      const x = R.range(-1750, 1750);
      const z = R.range(-1750, 1750);
      if (
        Math.hypot(x - HIVE.x, z - HIVE.z) < 140 ||
        Math.hypot(x - POND.x, z - POND.z) < 380 ||
        Math.hypot(x - NEST.x, z - NEST.z) < 130 ||
        Math.hypot(x - GARDEN.x, z - GARDEN.z) < 260
      )
        continue;
      const n = R.int(4) + 1;
      const big = R.range(6, 34);
      for (let k = 0; k < n; k++)
        this.stone(
          x + R.range(-1, 1) * big * 1.7,
          z + R.range(-1, 1) * big * 1.7,
          big * (k ? R.range(0.2, 0.6) : 1),
          R,
        );
    }
    for (let i = 0; i < 34; i++) {
      const a = R.range(0, TAU);
      const d = POND.r * R.range(0.94, 1.14);
      this.stone(POND.x + Math.cos(a) * d, POND.z + Math.sin(a) * d, R.range(4, 17), R, true);
    }
    for (let i = 0; i < 9; i++) {
      const x = R.range(-1500, 1500);
      const z = R.range(-1500, 1500);
      const L = R.range(50, 95);
      const a = R.range(0, TAU);
      const r = R.range(7, 12);
      if (
        Math.hypot(x, z + 700) < 260 ||
        Math.hypot(x - POND.x, z - POND.z) < 440 ||
        Math.hypot(x - GARDEN.x, z - GARDEN.z) < 360
      )
        continue;
      const x1 = x + Math.cos(a) * L;
      const z1 = z + Math.sin(a) * L;
      this.add(
        capsule(Surf.wood, 1, x, this.height(x, z) + r * 0.6, z, x1, this.height(x1, z1) + r * 0.6, z1, r, r * 0.8),
      );
    }
    for (let i = 0; i < 46; i++) {
      const f = i % 2 === 0;
      const x = f ? R.range(700, 1800) : R.range(-130, 130);
      const z = f ? R.range(-1800, -900) : -700 + R.range(-130, 130);
      if (Math.hypot(x, z + 700) < 76 || Math.hypot(x - NEST.x, z - NEST.z) < 90) continue;
      const h = R.range(5, 15);
      const r = h * R.range(0.42, 0.62);
      const g = this.height(x, z);
      const s = this.prims.length;
      this.add(
        capsule(Surf.shroom, s, x, g - 1, z, x, g + h, z, r * 0.24, r * 0.18, {
          type: 'shroomstem',
          cx: x,
          cy: g,
          cz: z,
          h,
          r,
        }),
      );
      this.add(
        ellipsoid(
          Surf.shroom,
          s,
          x,
          g + h,
          z,
          r,
          r * 0.55,
          r,
          0,
          { type: 'shroomcap', cx: x, cy: g + h, cz: z, r, seed: R.next() },
          r * 0.17,
        ),
      );
    }
  }
  private addForest(R: Rng) {
    const put = (x: number, z: number, r: number, h: number, pine: boolean) => {
      const y = this.height(x, z);
      const t: Tree = { x, y, z, r, h, seed: R.next(), pine, lean: R.range(-0.04, 0.04) };
      this.trees.push(t);
      this.add({
        tag: Surf.wood,
        ref: 100 + this.trees.length - 1,
        x0: x - r * 1.7,
        x1: x + r * 1.7,
        y0: y - 10,
        y1: y + h,
        z0: z - r * 1.7,
        z1: z + r * 1.7,
        draw: { type: 'tree' },
        sd(px, py, pz, o) {
          const dx = px - x;
          const dz = pz - z;
          const p = Math.sqrt(dx * dx + dz * dz) || 1e-9;
          o.d = (p - treeRadius(r, h, py - y)) * 0.98;
          o.nx = dx / p;
          o.ny = 0;
          o.nz = dz / p;
        },
      });
      if (pine)
        for (let k = 0; k < 3; k++) {
          const a = R.range(0, TAU);
          const hy = R.range(18, 90);
          const rr = treeRadius(r, h, hy);
          this.resins.push({
            x: x + Math.cos(a) * rr,
            y: y + hy,
            z: z + Math.sin(a) * rr,
            nx: Math.cos(a),
            nz: Math.sin(a),
          });
        }
    };
    let n = 0;
    for (let i = 0; i < 400 && n < 46; i++) {
      const u = R.range(0, 1);
      const x = lerp(200, 1950, u) + R.range(-160, 160);
      const z = lerp(-1950, -300, u * u) + R.range(-330, 60);
      if (
        Math.abs(x) > 1960 ||
        Math.abs(z) > 1960 ||
        Math.hypot(x, z + 700) < 420 ||
        Math.hypot(x - NEST.x, z - NEST.z) < 130 ||
        Math.hypot(x - 720, z + 160) < 380
      )
        continue;
      if (this.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 105)) continue;
      put(x, z, R.range(17, 34), R.range(620, 980), R.chance(0.6));
      n++;
    }
    for (const [x, z] of [
      [-1750, 900],
      [-1600, 1500],
      [-900, 1800],
      [1700, 1500],
      [500, 1850],
      [-1850, -1500],
      [-700, -1700],
    ] as const)
      put(x, z, R.range(22, 34), R.range(620, 900), false);
  }
  /** Gövdeden çıkan ana dallar: çizilen her dal gerçek bir cisimdir, içinden geçilmez. */
  private addLimbs(tree: number, x: number, y: number, z: number, r: number, h: number, from: number) {
    const R = new Rng(hash(tree + 7, 991));
    const n = tree < 0 ? 15 : 9;
    const S = 7;
    for (let i = 0; i < n; i++) {
      const t = lerp(from, 0.99, i / (n - 1));
      const a = i * 2.4 + R.range(-0.4, 0.4);
      const len = (tree < 0 ? 330 : h * 0.36) * (1.05 - 0.55 * t) * R.range(0.8, 1.15);
      const y0 = h * t;
      const rr = (tree < 0 ? 62 - 12 * clamp(y0 / 420) : treeRadius(r, h, y0)) * 0.8;
      const r0 = rr * lerp(0.42, 0.5, t);
      const pts: [number, number, number][] = [];
      let px = x + Math.cos(a) * rr * 0.5;
      let py = y + y0;
      let pz = z + Math.sin(a) * rr * 0.5;
      let el = R.range(0.2, 0.55) + 0.55 * t;
      let an = a;
      for (let k = 0; k <= S; k++) {
        pts.push([px, py, pz]);
        const st = len / S;
        px += Math.cos(an) * Math.cos(el) * st;
        pz += Math.sin(an) * Math.cos(el) * st;
        py += Math.sin(el) * st;
        an += R.range(-0.28, 0.28);
        el += R.range(-0.16, 0.2);
      }
      const l: Limb = { tree, pts, r: r0, len, seed: (R.s % 97) / 97 };
      this.limbs.push(l);
      for (let k = 0; k < S; k++) {
        const p = pts[k]!;
        const q = pts[k + 1]!;
        this.add(
          capsule(Surf.wood, 2, p[0], p[1], p[2], q[0], q[1], q[2], limbR(l, k), limbR(l, k + 1), { type: 'limb' }),
        );
      }
    }
  }
  private addGarden(R: Rng) {
    const { x: X, z: Z } = GARDEN;
    const g = this.height(X, Z);
    const wood = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw = 0, kind = 0) =>
      this.add(
        box3(Surf.wood, 50 + kind, cx, cy, cz, hx, hy, hz, yaw, Math.min(0.8, hy * 0.4, hx * 0.4, hz * 0.4), {
          type: 'plank',
          cx,
          cy,
          cz,
          hx,
          hy,
          hz,
          yaw,
          kind,
        }),
      );
    for (let i = 0; i < 9; i++) {
      const x = X - 250 + i * 62;
      wood(x, g + 34, Z - 235, 4, 40, 4);
      if (i < 8) for (const y of [20, 52]) wood(x + 31, g + y, Z - 235, 31, 5, 1.4);
    } // çit
    for (let i = 0; i < 4; i++) {
      const z = Z - 235 + 58 * (i + 1);
      wood(X - 252, g + 34, z, 4, 40, 4);
      for (const y of [20, 52]) wood(X - 252, g + y, z - 29, 1.4, 5, 29);
    }
    for (let k = 0; k < 2; k++) {
      const x = X - 90 + k * 170;
      const z = Z + 60;
      wood(x, g + 9, z - 42, 66, 10, 2.4);
      wood(x, g + 9, z + 42, 66, 10, 2.4);
      wood(x - 66, g + 9, z, 2.4, 10, 42);
      wood(x + 66, g + 9, z, 2.4, 10, 42);
      this.add(
        box3(Surf.ground, 1, x, g + 6, z, 64, 9, 40, 0, 1, {
          type: 'soil',
          cx: x,
          cy: g + 6,
          cz: z,
          hx: 64,
          hy: 9,
          hz: 40,
        }),
      );
    } // yükseltilmiş tarh
    for (let i = 0; i < 9; i++) {
      const x = X - 210 + (i % 5) * 70 + R.range(-8, 8);
      const z = Z - 150 + Math.floor(i / 5) * 60 + R.range(-8, 8);
      const r = R.range(12, 17);
      const h = r * 0.85;
      this.add(
        cylinder(Surf.pot, i, x, g + h, z, r, h, 1.4, {
          type: 'pot',
          cx: x,
          cy: g + h,
          cz: z,
          R: r,
          hh: h,
          seed: R.next(),
        }),
      );
    }
    this.add(
      cylinder(Surf.stone, 60, X + 190, g + 26, Z - 120, 7, 26, 1.5, {
        type: 'bathstem',
        cx: X + 190,
        cy: g + 26,
        cz: Z - 120,
        R: 7,
        hh: 26,
      }),
    );
    this.add(
      dish(Surf.stone, 61, X + 190, g + 52, Z - 120, 0, 1, 0, 26, 0.12, 1.4, {
        type: 'bath',
        cx: X + 190,
        cy: g + 52,
        cz: Z - 120,
        R: 26,
      }),
    ); // kuş banyosu
  }
  get birdbath(): [number, number, number, number] {
    const g = this.height(GARDEN.x, GARDEN.z);
    return [GARDEN.x + 190, g + 54.2, GARDEN.z - 120, 20];
  }

  // ---- çiçekler ----
  private flower(sp: number, x: number, z: number, R: Rng, base?: number): Flower {
    const s = FLOWERS[sp]!;
    const h = R.range(s.h[0], s.h[1]);
    const r = R.range(s.r[0], s.r[1]);
    const a = sp === F.sunflower ? R.range(-0.5, 0.5) : R.range(0, TAU);
    const t = s.tilt * (sp === F.sunflower ? R.range(0.8, 1.15) : R.range(0.2, 1));
    const by = base ?? this.height(x, z);
    const nx = Math.sin(t) * Math.cos(a);
    const nz = Math.sin(t) * Math.sin(a);
    const ny = Math.cos(t);
    const lean = h * 0.13;
    const id = this.flowers.length;
    const f: Flower = {
      id,
      sp,
      bx: x,
      by,
      bz: z,
      x: x + nx * lean,
      y: by + h,
      z: z + nz * lean,
      nx,
      ny,
      nz,
      r,
      seed: rand(id, sp, 77),
      zone: this.zone(x, z),
    };
    this.flowers.push(f);
    if (s.shape === 'ball') this.add(ellipsoid(Surf.flower, id, f.x, f.y, f.z, r, r * 0.9, r, 0, { type: 'flower' }));
    else if (s.shape === 'spike') {
      const L = s.len / 2 + r * 0.6;
      this.add(
        capsule(
          Surf.flower,
          id,
          f.x - nx * L,
          f.y - ny * L,
          f.z - nz * L,
          f.x + nx * L,
          f.y + ny * L,
          f.z + nz * L,
          r,
          r * 0.72,
          { type: 'flower' },
        ),
      );
    } else {
      this.add(
        dish(Surf.flower, id, f.x, f.y, f.z, nx, ny, nz, r, s.k, sp === F.sunflower ? 0.7 : 0.16, { type: 'flower' }),
      );
      if (s.dome) {
        const q = r * s.dome;
        this.add(
          ellipsoid(
            Surf.flower,
            id,
            f.x + nx * 0.1,
            f.y + ny * 0.1,
            f.z + nz * 0.1,
            q,
            q * (sp === F.poppy ? 1.1 : sp === F.crocus ? 2 : 0.62),
            q,
            0,
            { type: 'flower' },
          ),
        );
      }
    }
    if (sp === F.sunflower)
      this.add(
        capsule(Surf.wood, 900, x, by, z, f.x - nx * 2.5, f.y - ny * 2.5 - 1.5, f.z - nz * 2.5, 1.5, 1.05, {
          type: 'flower',
        }),
      );
    return f;
  }
  private addFlowers(R: Rng) {
    const free = (x: number, z: number, d: number) => {
      const h = tmp2;
      this.nearest(x, this.height(x, z) + 2, z, h);
      if (h.prim >= 0 && h.d < d) return false;
      for (const f of this.flowers)
        if (Math.abs(f.bx - x) < d * 4 && Math.hypot(f.bx - x, f.bz - z) < d + f.r * 0.8) return false;
      return this.height(x, z) > POND.level + 2 || Math.hypot(x - POND.x, z - POND.z) > 420;
    };
    const patch = (sp: number, cx: number, cz: number, rad: number, n: number, gap: number, clump = 1) => {
      for (let k = 0, t = 0; k < n && t < n * 9; t++) {
        const a = R.range(0, TAU);
        const d = rad * R.next() ** 0.62;
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d;
        for (let c = 0; c < clump && k < n; c++) {
          const px = x + (c ? R.range(-1, 1) * gap * 3.2 : 0);
          const pz = z + (c ? R.range(-1, 1) * gap * 3.2 : 0);
          if (Math.abs(px) > WORLD_HALF - 80 || Math.abs(pz) > WORLD_HALF - 80 || !free(px, pz, gap)) continue;
          this.flower(sp, px, pz, R);
          k++;
        }
      }
    };
    patch(F.clover, 0, -230, 390, 900, 4.6, 7);
    patch(F.clover, -520, 760, 280, 260, 5, 6);
    patch(F.clover, 480, 1300, 240, 160, 5, 6);
    patch(F.dandelion, 60, -330, 480, 260, 7, 3);
    patch(F.dandelion, 330, 420, 560, 170, 7, 3);
    patch(F.dandelion, -900, -700, 420, 120, 7, 3);
    patch(F.crocus, 30, -480, 320, 260, 5, 6);
    patch(F.crocus, -420, -150, 360, 130, 5, 5);
    patch(F.daisy, 330, 560, 310, 420, 9, 5);
    patch(F.daisy, -330, -80, 350, 150, 9, 4);
    patch(F.daisy, 180, -420, 300, 60, 10, 3);
    patch(F.poppy, 720, -160, 350, 420, 10, 5);
    patch(F.poppy, 250, 80, 280, 80, 11, 3);
    patch(F.poppy, -1150, 500, 260, 90, 11, 4);
    // lavanta sıraları
    for (let row = -5; row <= 5; row++)
      for (let i = -21; i <= 21; i++) {
        const u = i * 16 + R.range(-4, 4);
        const v = row * 58 + R.range(-7, 7);
        const x = -780 + u * 0.94 - v * 0.34;
        const z = 280 + u * 0.34 + v * 0.94;
        if (Math.hypot(u, v) > 350 || R.chance(0.08) || !free(x, z, 5)) continue;
        this.flower(F.lavender, x, z, R);
      }
    patch(F.sunflower, -240, 1250, 300, 56, 34);
    patch(F.sunflower, GARDEN.x + 90, GARDEN.z + 190, 90, 6, 34);
    for (const p of this.prims.filter((q) => q.tag === Surf.pot)) {
      const d = p.draw!;
      const n = 5;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + R.range(-0.3, 0.3);
        const r = d.R! * R.range(0.25, 0.72);
        this.flower(F.geranium, d.cx! + Math.cos(a) * r, d.cz! + Math.sin(a) * r, R, d.cy! + d.hh! - 0.5);
      }
    }
    // sarmaşık: yaşlı gövdelerin güneş gören yüzünde
    for (const [tx, tz, r0, h0, n, a0] of [
      [HIVE.x, HIVE.z, 0, 0, 26, 2.6],
      ...this.trees
        .filter((t) => !t.pine)
        .slice(0, 7)
        .map((t) => [t.x, t.z, t.r, t.h, 11, 1.57]),
    ] as [number, number, number, number, number, number][])
      for (let i = 0; i < n; i++) {
        const a = a0 + R.range(-0.9, 0.9);
        const hy = R.range(8, r0 ? 120 : 60);
        const gy = this.height(tx, tz);
        const rr = r0 ? treeRadius(r0, h0, hy) : oakRadius(hy);
        const x = tx + Math.cos(a) * rr;
        const z = tz + Math.sin(a) * rr;
        const r = R.range(1.6, 2.1);
        const out = r + R.range(1, 2.4);
        const id = this.flowers.length;
        const f: Flower = {
          id,
          sp: F.ivy,
          bx: x,
          by: gy + hy - 1,
          bz: z,
          x: x + Math.cos(a) * out,
          y: gy + hy + 1.4,
          z: z + Math.sin(a) * out,
          nx: Math.cos(a) * 0.7,
          ny: 0.71,
          nz: Math.sin(a) * 0.7,
          r,
          seed: rand(id, 8, 77),
          zone: this.zone(x, z),
        };
        this.flowers.push(f);
        this.add(ellipsoid(Surf.flower, id, f.x, f.y, f.z, r, r * 0.92, r, 0, { type: 'flower' }));
      }
  }
  private addWebs(R: Rng) {
    const spots: [number, number][] = [
      [860, -760],
      [1080, -900],
      [1420, -620],
      [640, -1020],
      [1000, -560],
      [380, 300],
      [1250, 560],
      [-1010, -240],
      [-420, 520],
      [560, 330],
    ];
    for (const [x, z] of spots) {
      const a = R.range(0, TAU);
      const r = R.range(9, 14);
      this.webs.push({ x, y: this.height(x, z) + r + R.range(14, 26), z, nx: Math.cos(a), nz: Math.sin(a), r });
    }
  }

  // ---- petek hücreleri ----
  /** Hücre merkezinin dünya konumu ve dışa bakan normalin x işareti. */
  cell(id: number, o: number[] = []): number[] {
    const side = Math.floor(id / CELLS_PER_SIDE);
    const k = id % CELLS_PER_SIDE;
    const row = Math.floor(k / COMB.cols);
    const col = k % COMB.cols;
    const sgn = side & 1 ? 1 : -1;
    o[0] = HIVE.x + ((side >> 1) - 1) * COMB.gap + sgn * COMB.halfT;
    o[1] = this.hiveY + COMB_BOTTOM + (row + 0.5) * COMB.row;
    o[2] = HIVE.z + (col - 29.5 + (row & 1 ? 0.25 : -0.25)) * COMB.cell;
    o[3] = sgn;
    return o;
  }
  /** Petek yüzeyindeki noktaya en yakın hücre; petek üzerinde değilse -1. */
  cellAt(comb: number, nx: number, y: number, z: number): number {
    if (Math.abs(nx) < 0.5) return -1;
    const side = comb * 2 + (nx > 0 ? 1 : 0);
    const v = (y - this.hiveY - COMB_BOTTOM) / COMB.row - 0.5;
    const u = (z - HIVE.z) / COMB.cell + 29.5;
    let best = -1;
    let bd = 9;
    for (let r = Math.floor(v); r <= Math.floor(v) + 1; r++) {
      if (r < 0 || r >= COMB.rows) continue;
      const off = r & 1 ? 0.25 : -0.25;
      const c = Math.round(u - off);
      if (c < 0 || c >= COMB.cols) continue;
      const du = (u - off - c) * COMB.cell;
      const dv = (v - r) * COMB.row;
      const d = du * du + dv * dv;
      if (d < bd) {
        bd = d;
        best = side * CELLS_PER_SIDE + r * COMB.cols + c;
      }
    }
    return best;
  }
}
export { hash };
