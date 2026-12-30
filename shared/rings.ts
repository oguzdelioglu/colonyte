// Halkalı uçuşlar: yön bulma uçuşu ve kovan devriyesi. Sunucu geçişi sayar, istemci halkaları çizer.
import { HIVE, type World } from './world.ts';

/** [x, y, z, yarıçap] */
export type Ring = [number, number, number, number];
/** orient: kovan ağzına göre [yan, yukarı, ileri, yarıçap]. */
const ORIENT: Ring[] = [[0, 6, 52, 16], [68, 16, 84, 17], [0, 32, 128, 18], [-70, 12, 86, 17]];
/** patrol: ağacın çevresinde bir tur; halkaların ağız hizasından yüksekliği. */
const LIFT = [6, 16, 22, 14, 4], AROUND = 104;
export const RINGS: Record<string, number> = { orient: ORIENT.length, patrol: LIFT.length };
export function ringAt(world: World, k: string, n: number): Ring {
  const g = world.gate(0); if (k === 'orient') { const o = ORIENT[Math.min(n, ORIENT.length - 1)]!; return [g[0] + o[0], g[1] + o[1], g[2] + o[2], o[3]]; }
  const a = Math.PI / 2 + ((n + 1) / LIFT.length) * Math.PI * 2; return [HIVE.x + Math.cos(a) * AROUND, g[1] + LIFT[n % LIFT.length]!, HIVE.z + Math.sin(a) * AROUND, 19];
}
