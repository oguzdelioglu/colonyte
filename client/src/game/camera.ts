// Takip kamerası: hıza göre geri açılır, engele girmez, yüzeyde ve kovanda yaklaşır.
import { Camera } from '../engine/pipeline.ts';
import { V3, clamp, damp, lerp, smooth } from '../engine/math.ts';
import { Surf, type World } from '../../../shared/world.ts';
import type { Body } from '../../../shared/move.ts';
import { lookDir } from '../../../shared/move.ts';
import { Mode } from '../../../shared/actions.ts';

export class ChaseCam {
  cam = new Camera(); private dist = 6; private lag = new V3(); private last = new V3(); private fov = 1; shake = 0; zoom = 1; private anchor = new V3(); private first = true; private t = 0; private free = 9;
  snap() { this.first = true; }
  update(b: Body, yaw: number, pitch: number, dt: number, world: World, scale: number, inside: number, aspect: number) {
    const c = this.cam, sp = Math.hypot(b.vx, b.vy, b.vz), walk = b.mode !== Mode.fly, k = scale / 0.4; this.t += dt; const d = lookDir(yaw, pitch), f = c.fwd.set(d[0]!, d[1]!, d[2]!); const P = new V3(b.x, b.y, b.z); if (this.first || P.clone().sub(this.last).length() > 30) { this.lag.set(0, 0, 0); this.anchor.copy(P); this.first = false; }
    this.anchor.lerp(P, damp(walk ? 16 : 26, dt)); this.last.copy(P); // yumuşak çapa
    const want = lerp(walk ? 4.3 : 5.4 + 1.7 * smooth(20, 85, sp), 3.7, inside) * k * this.zoom, up = (walk ? 0.55 : 0.75) * k, a = this.anchor; this.dist += (want - this.dist) * damp(5, dt);
    const px = a.x + b.nx * 0.35 * k, py = a.y + b.ny * 0.35 * k + up * 0.6, pz = a.z + b.nz * 0.35 * k; let D = this.dist; const clear = world.march(px, py, pz, -f.x, -f.y, -f.z, D, 0.28, undefined, Surf.flower); this.free += (clear - this.free) * damp(clear < this.free ? 30 : 5, dt); D = Math.max(0.9 * k, Math.min(D, this.free));
    c.pos.set(px - f.x * D, py - f.y * D + up * 0.25, pz - f.z * D); const h = world.height(c.pos.x, c.pos.z) + 0.25; if (c.pos.y < h) c.pos.y = h;
    if (this.shake > 0.001) { const s = this.shake * 0.16 * k; c.pos.x += Math.sin(this.t * 71) * s; c.pos.y += Math.sin(this.t * 83 + 1) * s; c.pos.z += Math.sin(this.t * 67 + 2) * s; this.shake *= Math.exp(-7 * dt); }
    this.fov += ((walk ? 0.86 : 0.98 + 0.26 * smooth(46, 82, sp)) - this.fov) * damp(4, dt); c.fov = this.fov * (aspect < 1 ? lerp(1.25, 1, aspect) : 1); c.near = 0.06; c.focus = D + 0.4 * k; c.aperture = lerp(walk ? 0.42 : lerp(0.24, 0.12, smooth(5, 45, sp)), 0.4, inside); c.up.set(0, 1, 0); if (Math.abs(f.y) > 0.995) c.up.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  }
}
void clamp;
