// Takip kamerası: hıza göre geri açılır, engele girmez, yüzeyde ve kovanda yaklaşır.
import { Camera } from '../engine/pipeline.ts';
import { V3, damp, lerp, smooth } from '../engine/math.ts';
import { Hit, Surf, type World } from '../../../shared/world.ts';
import type { Body } from '../../../shared/move.ts';
import { lookDir } from '../../../shared/move.ts';
import { Mode } from '../../../shared/actions.ts';

const hit = new Hit();
export class ChaseCam {
  cam = new Camera(); private dist = 6; private lag = new V3(); private last = new V3(); private fov = 1; shake = 0; zoom = 1; private anchor = new V3(); private first = true; private t = 0; private free = 9;
  snap() { this.first = true; }
  update(b: Body, yaw: number, pitch: number, dt: number, world: World, scale: number, inside: number, aspect: number) {
    const c = this.cam, sp = Math.hypot(b.vx, b.vy, b.vz), walk = b.mode !== Mode.fly, k = scale / 0.4; this.t += dt; const down = b.mode === Mode.down; if (down) pitch = Math.min(pitch, -0.72); const d = lookDir(yaw, pitch), f = c.fwd.set(d[0]!, d[1]!, d[2]!); const P = new V3(b.x, b.y, b.z); if (this.first || P.clone().sub(this.last).length() > 30) { this.lag.set(0, 0, 0); this.anchor.copy(P); this.first = false; }
    this.anchor.lerp(P, damp(walk ? 16 : 26, dt)); this.last.copy(P); // yumuşak çapa
    if (b.mode === Mode.cell) { // hücreden çıkarken: kamera dışarıda, arının yüzüne bakar
      const s = b.hx > 0 ? 1 : -1, ax = b.x + s * 0.9, D = 2.7 * k * this.zoom; this.dist = D; this.free = D; c.pos.set(ax + s * D * Math.max(0.55, -f.x * s), b.y - f.y * D * 0.9 + 0.25, b.z - f.z * D * 0.9); const g = new V3(ax - c.pos.x, b.y + 0.05 - c.pos.y, b.z - c.pos.z).normalize(); c.fwd.copy(g); this.fov += (0.78 - this.fov) * damp(4, dt); c.fov = this.fov * (aspect < 1 ? lerp(1.25, 1, aspect) : 1); c.near = 0.06; c.focus = D - 0.2; c.aperture = 0.5; c.up.set(0, 1, 0); this.anchor.copy(P); return;
    }
    const want = lerp(down ? 5.4 : walk ? 4.3 : 5.4 + 1.7 * smooth(20, 85, sp), 3.7, inside) * k * this.zoom, up = (walk ? 0.55 : 0.75) * k, a = this.anchor; this.dist += (want - this.dist) * damp(5, dt);
    const px = a.x + b.nx * 0.35 * k, py = a.y + b.ny * 0.35 * k + up * 0.6, pz = a.z + b.nz * 0.35 * k; let D = this.dist; // yüzeyde: kamera hep arının sırt tarafında kalır, petek ya da zemin içine girmez
    let bx = -f.x, by = -f.y, bz = -f.z; if (walk) { const q = 0.2 - (bx * b.nx + by * b.ny + bz * b.nz); if (q > 0) { bx += b.nx * q; by += b.ny * q; bz += b.nz * q; const l = Math.hypot(bx, by, bz) || 1; bx /= l; by /= l; bz /= l; } } const clear = world.march(px, py, pz, bx, by, bz, D, 0.28, undefined, Surf.flower); this.free += (clear - this.free) * damp(clear < this.free ? 30 : 5, dt); D = Math.max(0.9 * k, Math.min(D, this.free));
    c.pos.set(px + bx * D, py + by * D + up * 0.25, pz + bz * D); const h = world.height(c.pos.x, c.pos.z) + 0.25; if (c.pos.y < h) c.pos.y = h; world.nearest(c.pos.x, c.pos.y, c.pos.z, hit, Surf.flower); if (hit.d < 0.3) { const q = 0.3 - hit.d; c.pos.x += hit.nx * q; c.pos.y += hit.ny * q; c.pos.z += hit.nz * q; }
    if (this.shake > 0.001) { const s = this.shake * 0.16 * k; c.pos.x += Math.sin(this.t * 71) * s; c.pos.y += Math.sin(this.t * 83 + 1) * s; c.pos.z += Math.sin(this.t * 67 + 2) * s; this.shake *= Math.exp(-7 * dt); }
    this.fov += ((walk ? 0.86 : 0.98 + 0.26 * smooth(46, 82, sp)) - this.fov) * damp(4, dt); c.fov = this.fov * (aspect < 1 ? lerp(1.25, 1, aspect) : 1); c.near = 0.06; c.focus = D + 0.4 * k; c.aperture = lerp(walk ? 0.42 : lerp(0.24, 0.12, smooth(5, 45, sp)), 0.4, inside); c.up.set(0, 1, 0); if (Math.abs(f.y) > 0.995) c.up.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  }
}
