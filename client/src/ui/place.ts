// Dünya noktalarını ekrana yerleştirir: kadrajdaysa üstüne, değilse kenara ve yön okuyla. Kart, gösterge ve düğmelerin altına işaret konmaz.
import type { GameClient } from '../game/game.ts';

/** Sol, üst, sağ, alt. */
export type Box = [number, number, number, number];
/** İşaretlerin kullanabileceği alan; put: kenardaki işaretler üst üste binmesin; no: arayüzün kapladığı yerler. */
export interface Area {
  w: number;
  h: number;
  L: number;
  T: number;
  B: number;
  phone: boolean;
  put: [number, number][];
  no: Box[];
}
export function area(g: GameClient, no: Box[] = []): Area {
  const w = g.view.w;
  const h = g.view.h;
  const phone = w < 600;
  const flat = h < 500;
  return {
    w,
    h,
    L: phone ? 34 : flat ? 44 : 70,
    T: phone ? 210 : flat ? 84 : 120,
    B: phone ? 300 : flat ? 64 : 130,
    phone,
    put: [],
    no,
  };
}
export interface Spot2 {
  x: number;
  y: number /** kadraj dışındaysa okun yönü */;
  ang: number | null;
}
/** İşaretin yarı eni; dayanak noktası alt ucudur: üstünde simge ve yazı kadar yer tutar. */
const HW = 32;
const UP = 82;
const DN = 6;
const inside = (b: Box, x: number, y: number) => x > b[0] - HW && x < b[2] + HW && y > b[1] - DN && y < b[3] + UP;
export function place(g: GameClient, a: Area, x: number, y: number, z: number, keep: boolean): Spot2 | null {
  const q = g.project(x, y, z);
  const out = !q || q[0] < a.L || q[0] > a.w - a.L || q[1] < a.T || q[1] > a.h - a.B;
  const hid = !out && a.no.some((b) => inside(b, q[0], q[1]));
  if (!out && !hid) return { x: q[0], y: q[1], ang: null };
  if (!keep) return null;
  const c = g.cam.cam.pos;
  const V = g.cam.cam.view;
  const ex = x - c.x;
  const ey = y - c.y;
  const ez = z - c.z;
  const vx = V[0]! * ex + V[4]! * ey + V[8]! * ez;
  const vy = V[1]! * ex + V[5]! * ey + V[9]! * ez;
  const l = Math.hypot(vx, vy) || 1;
  const rx = a.w / 2 - a.L;
  const ry = (a.h - a.B - a.T) / 2;
  const ux = vx / l;
  const uy = -vy / l;
  const k = 1 / Math.max(Math.abs(ux) / rx, Math.abs(uy) / Math.max(40, ry));
  let px = hid ? q[0] : a.w / 2 + ux * k;
  let py = hid ? q[1] : (a.T + a.h - a.B) / 2 + uy * k + 16;
  for (let i = 0; i < 5; i++) {
    let moved = false;
    for (const b of a.no)
      if (inside(b, px, py)) {
        /* en kısa yoldan, ekranda kalan yana itilir */ const to: [number, number][] = [
          [b[2] + HW, py],
          [b[0] - HW, py],
          [px, b[3] + UP],
          [px, b[1] - DN],
        ];
        let best: [number, number] | null = null;
        let bd = 1e9;
        for (const p of to) {
          if (p[0] < 30 || p[0] > a.w - 30 || p[1] < 44 || p[1] > a.h - 34) continue;
          const d = Math.hypot(p[0] - px, p[1] - py) + (a.no.some((n) => n !== b && inside(n, p[0], p[1])) ? 400 : 0);
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
        if (best) {
          [px, py] = best;
          moved = true;
        }
      }
    for (const o of a.put)
      if (Math.abs(o[0] - px) < 56 && Math.abs(o[1] - py) < 75) {
        py = o[1] + (o[1] > a.h / 2 ? -76 : 76);
        moved = true;
      }
    if (!moved) break;
  }
  a.put.push([px, py]);
  return { x: px, y: py, ang: hid ? Math.atan2(q[1] - py, q[0] - px) : Math.atan2(uy, ux) };
}
