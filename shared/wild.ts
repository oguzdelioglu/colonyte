// Yaban: çayırın avcıları ve avları. Sayılar sunucunun, göstergelerin ve oyun rehberinin ortak kaynağıdır.
import { Kind } from './constants.ts';
import { Rng } from './rng.ts';
import { FLOWERS, treeRadius, type World } from './world.ts';

export type WildKey = 'crab' | 'mantis' | 'dragonfly' | 'lizard' | 'moth' | 'ant' | 'grub';
export interface WildSpec {
  key: WildKey;
  hp: number /** fark ettiği uzaklık */;
  see: number /** vuruşunun yetiştiği uzaklık */;
  reach: number /** vurmadan önceki uyarı süresi, sn: kaçınma payı */;
  aim: number;
  dmg: number /** iki saldırı arası, sn */;
  cool: number;
  speed: number /** yerden gövde yüksekliği */;
  stand: number /** isabet noktasının gövdeden yüksekliği */;
  head: number;
  /** öldürene verilen ustalık */ xp: number /** geceleri de etkin */;
  night: boolean;
}
export const WILD: Record<number, WildSpec> = {
  [Kind.crab]: {
    key: 'crab',
    hp: 40,
    see: 4.2,
    reach: 3.4,
    aim: 0.95,
    dmg: 26,
    cool: 4,
    speed: 1.5,
    stand: 0.32,
    head: 0.3,
    xp: 10,
    night: true,
  },
  [Kind.mantis]: {
    key: 'mantis',
    hp: 150,
    see: 26,
    reach: 9,
    aim: 1.15,
    dmg: 50,
    cool: 4.5,
    speed: 4.5,
    stand: 1.6,
    head: 3.6,
    xp: 26,
    night: true,
  },
  [Kind.dragonfly]: {
    key: 'dragonfly',
    hp: 70,
    see: 130,
    reach: 6,
    aim: 0.85,
    dmg: 32,
    cool: 7,
    speed: 94,
    stand: 0.6,
    head: 0,
    xp: 18,
    night: false,
  },
  [Kind.lizard]: {
    key: 'lizard',
    hp: 120,
    see: 40,
    reach: 15,
    aim: 1,
    dmg: 58,
    cool: 6,
    speed: 42,
    stand: 0.85,
    head: 0.8,
    xp: 24,
    night: false,
  },
  [Kind.moth]: {
    key: 'moth',
    hp: 26,
    see: 6,
    reach: 0,
    aim: 0,
    dmg: 0,
    cool: 7,
    speed: 3.4,
    stand: 0.3,
    head: 0,
    xp: 8,
    night: true,
  },
  [Kind.ant]: {
    key: 'ant',
    hp: 16,
    see: 7,
    reach: 1.9,
    aim: 0.55,
    dmg: 9,
    cool: 1.5,
    speed: 6,
    stand: 0.2,
    head: 0.1,
    xp: 4,
    night: true,
  },
  [Kind.grub]: {
    key: 'grub',
    hp: 45,
    see: 0,
    reach: 0,
    aim: 0,
    dmg: 0,
    cool: 0,
    speed: 0.5,
    stand: 0.28,
    head: 0,
    xp: 5,
    night: true,
  },
};
/** Bölgenin tehlikesi (1 sakin, 2 riskli, 3 ölümcül) ve sakinleri. Sıra ZONES ile aynıdır. */
export interface Ground {
  risk: 1 | 2 | 3;
  foes: [number, number][];
}
export const GROUNDS: Ground[] = [
  {
    risk: 1,
    foes: [
      [Kind.crab, 1],
      [Kind.grub, 3],
    ],
  },
  {
    risk: 2,
    foes: [
      [Kind.mantis, 2],
      [Kind.crab, 1],
    ],
  },
  {
    risk: 2,
    foes: [
      [Kind.lizard, 1],
      [Kind.crab, 1],
      [Kind.grub, 2],
    ],
  },
  {
    risk: 2,
    foes: [
      [Kind.crab, 2],
      [Kind.mantis, 1],
    ],
  },
  {
    risk: 1,
    foes: [
      [Kind.crab, 2],
      [Kind.grub, 2],
    ],
  },
  {
    risk: 3,
    foes: [
      [Kind.lizard, 1],
      [Kind.mantis, 1],
    ],
  },
  { risk: 3, foes: [[Kind.dragonfly, 2]] },
  { risk: 3, foes: [[Kind.ant, 6]] },
  { risk: 1, foes: [] },
  { risk: 1, foes: [] },
];
/** Bölgenin ağdaki ve göstergedeki sakinleri: buranın yerlisi olan eski avcılar da sayılır. */
export const DWELLERS: Record<number, number[]> = Object.fromEntries(
  GROUNDS.map((g, z) => [
    z,
    [
      ...g.foes.map((f) => f[0]).filter((k) => k !== Kind.grub),
      ...(z === 6 ? [Kind.frog] : z === 7 ? [Kind.spider, Kind.hornet] : z === 8 ? [Kind.hornet] : []),
    ],
  ]),
);

/** Bölgelerin merkezi ve yarıçapı; sıra ZONES ile aynıdır. */
export const AREAS: readonly { x: number; z: number; r: number }[] = [
  { x: 0, z: -230, r: 400 },
  { x: -780, z: 280, r: 380 },
  { x: 720, z: -160, r: 350 },
  { x: -240, z: 1250, r: 330 },
  { x: 330, z: 560, r: 300 },
  { x: -1250, z: -450, r: 330 },
  { x: 950, z: 800, r: 440 },
  { x: 900, z: -900, r: 500 },
  { x: 0, z: -700, r: 200 },
  { x: 0, z: 0, r: 2000 },
];

export interface Dew {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
}
let dews: Dew[] | null = null;
let of: World | null = null;
/** Çam balı: yaprak bitlerinin çam gövdesine bıraktığı şekerli çiy. Dünya düzenini değiştirmez, ondan türetilir. */
export function dewSpots(W: World): Dew[] {
  if (dews && of === W) return dews;
  const R = new Rng(4187);
  const L: Dew[] = [];
  const T = W.trees
    .filter((t) => t.pine && W.zone(t.x, t.z) === 7)
    .sort((a, b) => Math.hypot(a.x, a.z + 700) - Math.hypot(b.x, b.z + 700))
    .slice(0, 5);
  for (const t of T) {
    const a = Math.atan2(-620 - t.z, -t.x) + R.range(-0.5, 0.5);
    const h = R.range(34, 58);
    const r = treeRadius(t.r, t.h, h);
    L.push({ x: t.x + Math.cos(a) * r, y: t.y + h, z: t.z + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a) });
  }
  dews = L;
  of = W;
  return L;
}
export const nearDew = (W: World, x: number, y: number, z: number, r = 6.5) => {
  const L = dewSpots(W);
  for (let i = 0; i < L.length; i++) {
    const d = L[i]!;
    if ((d.x - x) ** 2 + (d.y - y) ** 2 + (d.z - z) ** 2 < r * r) return i;
  }
  return -1;
};
/** Bölgenin açık çiçekleri; tırmanılmayacak kadar yüksek olanlar dışında. */
export const blooms = (W: World, zone: number) =>
  W.flowers.filter((f) => f.zone === zone && W.open[f.sp] && FLOWERS[f.sp]!.key !== 'ivy');
