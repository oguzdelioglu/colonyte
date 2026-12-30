// Kendi arın için öngörü ve uzlaştırma: girdi anında uygulanır, sunucu düzeltmesi görünmez biçimde eritilir.

import { Mode } from '../../../shared/actions.ts';
import { DASH, DT, SNAP_EVERY } from '../../../shared/constants.ts';
import { type Body, copyBody, type MoveEnv, newBody, stepMove } from '../../../shared/move.ts';
import { Flag, type NetInput, quantInput, type SelfState } from '../../../shared/protocol.ts';
import type { World } from '../../../shared/world.ts';

export class Predictor {
  body: Body = newBody();
  view: Body = newBody();
  pending: NetInput[] = [];
  private seq = 0;
  private acc = 0;
  env: MoveEnv;
  private ex = 0;
  private ey = 0;
  private ez = 0;
  ready = false;
  private cur: NetInput = { seq: 0, wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 };
  /** Taşınırken ve toptayken yer yalnız sunucudan gelir (saniyede 15 kez): aradaki kareler son hızla doldurulur, kamera basamak basamak sarsılmaz. */
  private drift: { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number } | null = null;
  /** Ölçüm: son düzeltmelerin en büyüğü (birim). */ worst = 0;
  corrections = 0;
  frozen = false;
  constructor(world: World) {
    this.env = { world, speed: 1, windX: 0, windZ: 0, canFly: true, dash: 0 };
  }
  reset() {
    this.pending = [];
    this.ready = false;
    this.ex = this.ey = this.ez = 0;
    this.drift = null;
  }
  /** Bir kare ilerler; tamamlanan her tik için gönderilecek girdiyi üretir. */
  update(dt: number, read: () => Omit<NetInput, 'seq'>, send: (i: NetInput) => void) {
    if (!this.ready) return;
    this.acc += Math.min(dt, 0.25);
    this.cur = quantInput({ seq: 0, ...read() });
    while (this.acc >= DT) {
      this.acc -= DT;
      this.seq = (this.seq + 1) & 65535;
      const i = { ...this.cur, seq: this.seq };
      this.pending.push(i);
      send(i);
      if (this.pending.length > 90) this.pending.shift();
      stepMove(this.body, i, this.env, DT);
    }
    const D = this.drift;
    if (D && (D.age += dt) < 0.25) {
      this.body.x += D.vx * dt;
      this.body.y += D.vy * dt;
      this.body.z += D.vz * dt;
    }
    copyBody(this.view, this.body);
    if (!this.frozen) stepMove(this.view, this.cur, this.env, this.acc);
    const k = Math.exp(-9 * dt);
    this.ex *= k;
    this.ey *= k;
    this.ez *= k;
    this.view.x += this.ex;
    this.view.y += this.ey;
    this.view.z += this.ez;
  }
  reconcile(s: SelfState) {
    this.env.speed = s.speed;
    this.env.windX = s.windX;
    this.env.windZ = s.windZ;
    this.env.canFly = (s.flags & Flag.canFly) !== 0;
    const b = this.body;
    const ox = b.x;
    const oy = b.y;
    const oz = b.z;
    const was = this.ready;
    if (!this.ready) {
      this.seq = s.ack;
      this.pending = [];
      this.ready = true;
    }
    while (this.pending.length && ((s.ack - this.pending[0]!.seq) & 65535) < 32768) this.pending.shift();
    b.kind = s.kind;
    b.mode = s.mode;
    b.x = s.x;
    b.y = s.y;
    b.z = s.z;
    b.vx = s.vx;
    b.vy = s.vy;
    b.vz = s.vz;
    b.nx = s.nx;
    b.ny = s.ny;
    b.nz = s.nz;
    b.hx = s.hx;
    b.hy = s.hy;
    b.hz = s.hz;
    b.air = s.air;
    b.swim = s.swim;
    b.dash = s.dash;
    this.env.dash = s.flags & Flag.dash ? (s.flags & Flag.quick ? DASH.quick : DASH.cool) : 0;
    if (s.mode === Mode.held || s.mode === Mode.cling) {
      const D = this.drift;
      const far = D ? Math.hypot(s.x - D.x, s.y - D.y, s.z - D.z) : 99;
      const q = far < 12 ? 0.6 : 1;
      const r = 1 / (SNAP_EVERY * DT);
      this.drift = {
        x: s.x,
        y: s.y,
        z: s.z,
        age: 0,
        vx: D && far < 12 ? D.vx + ((s.x - D.x) * r - D.vx) * q : 0,
        vy: D && far < 12 ? D.vy + ((s.y - D.y) * r - D.vy) * q : 0,
        vz: D && far < 12 ? D.vz + ((s.z - D.z) * r - D.vz) * q : 0,
      };
    } else this.drift = null;
    for (const i of this.pending) stepMove(b, i, this.env, DT);
    if (!was) {
      copyBody(this.view, b);
      return;
    }
    const dx = ox - b.x;
    const dy = oy - b.y;
    const dz = oz - b.z;
    const e = Math.hypot(dx, dy, dz);
    if (e > 1e-4) this.corrections++;
    this.worst = Math.max(this.worst, e);
    if (e > 14) {
      this.ex = this.ey = this.ez = 0;
      return;
    }
    this.ex += dx;
    this.ey += dy;
    this.ez += dz;
  }
}
