// Halkalı uçuşlar: yön bulma uçuşu ve kovan devriyesi. Sunucu geçişi sayar, istemci halkaları çizer.
import { HIVE, type World } from './world.ts';

/** [x, y, z, yarıçap] */
export type Ring = [number, number, number, number];
/** orient: kovan ağzına göre [yan, yukarı, ileri, yarıçap]. */
const ORIENT: Ring[] = [
  [0, 6, 52, 16],
  [68, 16, 84, 17],
  [0, 32, 128, 18],
  [-70, 12, 86, 17],
];
/** patrol: ağacın çevresinde bir tur; halkaların ağız hizasından yüksekliği. */
const LIFT = [6, 16, 22, 14, 4];
const AROUND = 104;
/** race: ağızdan yonca düzlüğüne uzanan slalom. */
const RACE: Ring[] = [
  [-60, -14, 130, 20],
  [70, -34, 240, 20],
  [-90, -46, 350, 20],
  [10, -30, 470, 21],
  [120, -44, 350, 20],
  [30, -18, 200, 20],
];
export const RINGS: Record<string, number> = { orient: ORIENT.length, patrol: LIFT.length, race: RACE.length };
export function ringAt(world: World, k: string, n: number): Ring {
  const g = world.gate(0);
  if (k === 'orient' || k === 'race') {
    const L = k === 'race' ? RACE : ORIENT;
    const o = L[Math.min(n, L.length - 1)]!;
    const x = g[0] + o[0];
    const z = g[2] + o[2];
    return [x, Math.max(g[1] + o[1], world.height(x, z) + 18), z, o[3]];
  }
  const a = Math.PI / 2 + ((n + 1) / LIFT.length) * Math.PI * 2;
  return [HIVE.x + Math.cos(a) * AROUND, g[1] + LIFT[n % LIFT.length]!, HIVE.z + Math.sin(a) * AROUND, 19];
}
