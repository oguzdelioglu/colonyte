// Botlar oyuncularla aynı girdi arayüzünü kullanır: düşünür, yalnızca yön ve düğme üretir.
import { Btn } from '../shared/constants.ts';
import { Mode } from '../shared/actions.ts';
import { FLOWERS, Hit, HIVE, Surf } from '../shared/world.ts';
import { bloomAt, calendar } from '../shared/seasons.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

const ahead = new Hit();
export class Brain {
  g: Game; e: Ent; state = 'seek'; target = -1; timer = 0; visits = 0;
  constructor(g: Game, e: Ent) { this.g = g; this.e = e; }
  /** Engellerden kaçınarak noktaya uçar; uzaklığı döndürür. */
  fly(tx: number, ty: number, tz: number, top = 1, avoid = true): number {
    const b = this.e.body, i = this.e.input, W = this.g.world; let dx = tx - b.x, dy = ty - b.y, dz = tz - b.z; const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, h = Math.hypot(dx, dz); if (avoid && h > 70) { const want = Math.max(W.height(b.x + (dx / h) * 40, b.z + (dz / h) * 40) + 48, ty); dy = (want - b.y) * 2; } const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, k = Math.min(1, Math.max(0.12, d / 14)) * top; dx = (dx / l) * k; dy = (dy / l) * k; dz = (dz / l) * k;
    if (avoid) { const v = Math.hypot(b.vx, b.vy, b.vz), L = Math.min(26, Math.max(4, v * 0.5)), q = v > 1 ? L / v : 0; W.nearest(b.x + b.vx * q, b.y + b.vy * q, b.z + b.vz * q, ahead); const R = 9; if (ahead.d < R && d > 12) { const s = ((R - ahead.d) / R) * 1.7, vn = dx * ahead.nx + dy * ahead.ny + dz * ahead.nz; dx += ahead.nx * (s - Math.min(0, vn)); dy += ahead.ny * (s - Math.min(0, vn)) + 0.25 * s; dz += ahead.nz * (s - Math.min(0, vn)); } }
    i.wx = dx; i.wy = dy; i.wz = dz; if (h > 0.5) i.yaw = Math.atan2(-dx, -dz); i.pitch = 0; i.btn = 0; return d;
  }
  stop() { const i = this.e.input; i.wx = i.wy = i.wz = 0; i.btn = 0; }
  think(dt: number) {
    const { g, e } = this, b = e.body, W = g.world, r = g.rng; this.timer -= dt;
    switch (this.state) {
      case 'seek': { const s = calendar(g.now()).season; let best = -1, bd = 1e9; for (let k = 0; k < 24; k++) { const f = W.flowers[r.int(W.flowers.length)]!; if (bloomAt(FLOWERS[f.sp]!.bloom, s) < 0.5 || g.flora.nectar[f.id]! + g.flora.pollen[f.id]! < 0.5) continue; const d = Math.hypot(f.x - b.x, f.z - b.z) * r.range(0.6, 1.4) + Math.hypot(f.x - HIVE.x, f.z - HIVE.z) * 0.4; if (d < bd) { bd = d; best = f.id; } } this.target = best; this.state = best < 0 ? 'home' : 'go'; this.timer = 40; break; }
      case 'go': { const f = W.flowers[this.target]!; if (b.mode === Mode.walk) { if (b.tag === Surf.flower) { this.state = 'sip'; this.timer = r.range(5, 11); this.stop(); break; } this.stop(); e.input.btn = Btn.up; break; } const d = this.fly(f.x + f.nx * 3, f.y + f.ny * 3 + 1, f.z + f.nz * 3); if (d < 6) e.input.btn = Btn.use; if (this.timer < 0) this.state = 'seek'; break; }
      case 'sip': { this.stop(); e.input.btn = Btn.use; if (e.hint === 0) this.timer -= dt * 4; if (r.chance(0.08)) { const a = r.range(0, 6.28); e.input.wx = Math.cos(a) * 0.5; e.input.wz = Math.sin(a) * 0.5; } if (this.timer < 0) { this.state = ++this.visits % 9 === 0 || (e.nectar > 0.9 && e.pollen > 0.4) ? 'home' : 'seek'; e.input.btn = Btn.up; e.input.wy = 1; } break; }
      case 'home': { const p = W.gate(34); if (b.mode === Mode.walk) { this.stop(); e.input.btn = Btn.up; break; } if (this.fly(p[0], p[1], p[2]) < 7) { this.state = 'enter'; this.timer = 9; } break; }
      case 'enter': { const z = b.z - HIVE.z; if (b.mode === Mode.walk) { this.state = 'inside'; this.timer = r.range(5, 14); break; } this.fly(HIVE.x + (z < 34 ? (e.id & 1 ? 10 : -10) : 0), W.hiveY + HIVE.mouthY + (z < 34 ? 6 : 0), HIVE.z + (z < 34 ? 6 : 20), 0.8, false); if (z < 20) e.input.btn = Btn.use; if (this.timer < 0) this.state = 'home'; break; }
      case 'inside': { this.stop(); e.energy = Math.min(100, e.energy + dt * 8); e.nectar = Math.max(0, e.nectar - dt * 0.2); e.pollen = Math.max(0, e.pollen - dt * 0.2); if (this.timer > 0) { if (r.chance(0.3)) { const a = r.range(0, 6.28); e.input.wy = Math.cos(a); e.input.wz = Math.sin(a); e.input.wx = r.range(-1, 1); } } else { this.state = 'exit'; this.timer = 14; } break; }
      case 'exit': { if (b.mode === Mode.walk) { this.stop(); e.input.btn = Btn.up; break; } const z = b.z - HIVE.z, aligned = Math.hypot(b.x - HIVE.x, b.y - W.hiveY - HIVE.mouthY) < 2.4; if (z > 95) { this.state = 'seek'; break; } if (z < 24 && !aligned) this.fly(HIVE.x + (Math.abs(b.x) > 4 && z < 18 ? b.x : 0), W.hiveY + HIVE.mouthY, HIVE.z + 25, 1, false); else this.fly(HIVE.x, W.hiveY + HIVE.mouthY, HIVE.z + 120, 1, false); if (this.timer < 0) this.timer = 14; break; }
    }
  }
}
