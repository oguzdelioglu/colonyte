// İstemci oyunu: ağ, öngörü, kamera ve çizimi her karede bir araya getirir.
import { gl, stats } from '../engine/gl.ts';
import { V3, clamp, damp, wrapPi } from '../engine/math.ts';
import { Pipeline, type PostFx } from '../engine/pipeline.ts';
import { Governor, type Quality } from '../engine/quality.ts';
import { SP, type Actor, type Crew } from '../bee/crew.ts';
import type { AnimInput } from '../bee/animator.ts';
import { Scene, type Weather } from '../world/scene.ts';
import { Net, sampleAt, type Sample } from '../net/net.ts';
import { Predictor } from './predict.ts';
import { Input } from './input.ts';
import { ChaseCam } from './camera.ts';
import { Btn, Kind, MOVE } from '../../../shared/constants.ts';
import { Mode } from '../../../shared/actions.ts';
import { wishFrom } from '../../../shared/move.ts';
import { unpackLook } from '../../../shared/protocol.ts';
import { FLOWERS, Hit, Surf, type World } from '../../../shared/world.ts';

const hit = new Hit(), wish: number[] = [0, 0, 0];
/** Çiçeğe konmuş arı çiçekle birlikte sallanır; w kalkışta ve konuşta yumuşak geçer. */
class Sway { w = 0; id = -1; private o = [0, 0]; apply(g: GameClient, i: AnimInput, id: number, dt: number) { if (id >= 0) this.id = id; this.w += ((id >= 0 ? 1 : 0) - this.w) * damp(id >= 0 ? 7 : 12, dt); if (this.w < 0.004 || this.id < 0) { i.sx = i.sy = i.sz = 0; return; } g.scene.flowers.sway(this.id, g.time, g.scene.wind, this.o); i.sx = this.o[0]! * this.w; i.sy = 0; i.sz = this.o[1]! * this.w; } }
interface Remote3 { actor: Actor; s: Sample & { vx: number; vy: number; vz: number }; delay: number; kind: number; sway: Sway }
export class GameClient {
  canvas: HTMLCanvasElement; q: Quality; crew: Crew; world: World; net: Net; pred: Predictor; input: Input; cam = new ChaseCam(); pipe: Pipeline; scene: Scene; gov = new Governor(); private others = new Map<number, Remote3>(); private me: Actor | null = null; private meKind = -1; time = 0; joined = false; weather: Weather = { cloud: 0.2, rain: 0, fog: 0, windX: 4, windZ: 2, snow: 0 }; vision = 0; hurt = 0; private actT = 0; private act = 0; private sway = new Sway(); visionOn = false; res = 1; /** ölçüm */ jumps = 0; private pv = new V3(); private pvel = new V3(); onFrame: (dt: number) => void = () => {}; fx: PostFx = { vision: 0, hurt: 0, sat: 1.06, vignette: 0.5, tint: [1, 1, 1], interior: 0, bloom: 1 };
  constructor(canvas: HTMLCanvasElement, q: Quality, crew: Crew, world: World, net: Net) {
    this.canvas = canvas; this.q = q; this.crew = crew; this.world = world; this.net = net; this.pred = new Predictor(world); this.input = new Input(canvas); this.pipe = new Pipeline(q); this.scene = new Scene(world, q, Date.now() / 1000);
    net.onSelf = (s) => { if (s.act !== this.act) { this.act = s.act; this.actT = s.actAge; } this.pred.reconcile(s); };
    net.onFlower = () => { this.scene.flowerBytes = net.flowers; this.scene.flowers.dirty = true; }; net.listen('wx', (m) => { this.weather = m; }); net.onComb = () => { this.scene.combBytes = net.comb; this.scene.comb.dirty = true; };
  }
  start() { this.joined = true; this.pred.reset(); this.cam.snap(); this.others.clear(); this.input.enabled = true; }

  /** Ayak hedefini gerçek yüzeye izdüşürür. */
  ground = (x: number, y: number, z: number, o: number[]) => { this.world.nearest(x, y, z, hit); o[0] = x - hit.nx * hit.d; o[1] = y - hit.ny * hit.d; o[2] = z - hit.nz * hit.d; o[3] = hit.nx; o[4] = hit.ny; o[5] = hit.nz; };
  private ttc(i: AnimInput, stand: number) { if (i.mode !== Mode.fly) { i.ttc = 0; return; } this.world.nearest(i.x, i.y, i.z, hit); const v = -(i.vx * hit.nx + i.vy * hit.ny + i.vz * hit.nz); i.ttc = v > 0.6 ? Math.max(0, hit.d - stand) / v : 9; }
  private pose(i: AnimInput, b: { x: number; y: number; z: number; vx: number; vy: number; vz: number; nx: number; ny: number; nz: number; hx: number; hy: number; hz: number; mode: number }) { i.x = b.x; i.y = b.y; i.z = b.z; i.vx = b.vx; i.vy = b.vy; i.vz = b.vz; i.mode = b.mode; i.ux = b.nx; i.uy = b.ny; i.uz = b.nz; const d = b.hx * b.nx + b.hy * b.ny + b.hz * b.nz; let x = b.hx - b.nx * d, y = b.hy - b.ny * d, z = b.hz - b.nz * d; const l = Math.hypot(x, y, z) || 1; i.fx = x / l; i.fy = y / l; i.fz = z / l; void x; void y; void z; }
  private skin(i: AnimInput, look: number) { const l = unpackLook(look); i.pollen = l.pollen; i.nectar = l.nectar; i.age = l.age; i.wet = l.wet; i.heat = l.heat; i.dust = l.dust; i.wear = l.wear; i.pollenColor = FLOWERS[l.pollenSp]?.pc ?? [0.62, 0.33, 0.03]; }

  frame(dt: number) {
    const { net, pred, input, crew, scene, world, cam, pipe } = this; this.time += dt; input.poll(dt); net.stats(performance.now());
    if (this.joined) pred.update(dt, () => { const b = pred.body, up = (input.btn & Btn.up ? 1 : 0) - (input.btn & Btn.down ? 1 : 0); wishFrom(b, input.fwd, input.right, up, input.yaw, input.pitch, wish); return { wx: wish[0]!, wy: wish[1]!, wz: wish[2]!, yaw: input.yaw, pitch: input.pitch, btn: input.btn }; }, (i) => net.input(i));
    const v = pred.view, self = net.self, inside = Math.max(world.inHive(v.x, v.y, v.z), world.inNest(v.x, v.y, v.z)); this.vision += ((this.visionOn ? 1 : 0) - this.vision) * damp(6, dt); scene.tick(dt, net.now(), this.weather, inside);
    const cw = this.canvas.clientWidth || innerWidth, ch = this.canvas.clientHeight || innerHeight, r = Math.min(devicePixelRatio, this.q.dpr) * this.gov.scale * this.res, w = Math.round(cw * r), h = Math.round(ch * r); if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } pipe.resize(w, h);
    if (pred.ready && dt > 0) { const e = Math.hypot(v.x - this.pv.x - this.pvel.x * dt, v.y - this.pv.y - this.pvel.y * dt, v.z - this.pv.z - this.pvel.z * dt); if (e > 1.2 + 160 * dt * dt * 60) this.jumps++; this.pvel.set((v.x - this.pv.x) / dt, (v.y - this.pv.y) / dt, (v.z - this.pv.z) / dt); this.pv.set(v.x, v.y, v.z); }
    const spec = MOVE[v.kind] ?? MOVE[0]!; cam.update(v, input.yaw, input.pitch, dt, world, spec.scale, inside, w / h); cam.cam.aspect = w / h; cam.cam.update(); crew.begin(cam.cam, h); this.actT += dt;
    // ---- kendi arın ----
    if (self && pred.ready) { if (!this.me || this.meKind !== self.kind) { this.me = crew.actor(self.kind === Kind.hornet ? SP.hornet : self.kind === Kind.queen ? SP.queen : SP.bee, self.id); this.meKind = self.kind; crew.hero = this.me; } const i = this.me.input; this.pose(i, v); i.act = self.act; i.actT = this.actT; i.pollen = self.pollen; i.nectar = self.nectar; i.age = clamp(self.age / 42); i.wet = self.wet; i.heat = clamp((self.heat - 38) / 6); i.wear = self.wear; i.dust += (self.pollen * 0.7 - i.dust) * damp(1, dt); i.pollenColor = FLOWERS[self.pollenSp]?.pc ?? [0.62, 0.33, 0.03]; i.inside = inside > 0.5 ? 1 : 0; this.ttc(i, spec.stand); const hy = Math.atan2(-i.fx, -i.fz); i.lookYaw = clamp(wrapPi(input.yaw - hy), -0.9, 0.9); i.lookPitch = clamp(input.pitch, -0.7, 0.7) * 0.6; this.sway.apply(this, i, v.mode === Mode.walk && v.tag === Surf.flower ? v.ref : -1, dt); crew.add(this.me, dt, this.time, this.ground); }
    // ---- ötekiler: ara değerleme ----
    const T = net.serverT(); for (const [id, o] of net.remotes) {
      let a = this.others.get(id); if (!a || a.kind !== o.net.kind) { a = { actor: crew.actor(o.net.kind === Kind.hornet ? SP.hornet : o.net.kind === Kind.queen ? SP.queen : SP.bee, id), s: { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, hx: 0, hy: 0, hz: -1, mode: 0, vx: 0, vy: 0, vz: 0 }, delay: 0.12, kind: o.net.kind, sway: new Sway() }; this.others.set(id, a); }
      a.delay += (clamp(o.gap * 1.3 + 0.04, 0.1, 0.4) - a.delay) * damp(1.5, dt); if (!sampleAt(o.buf, T - a.delay, a.s)) continue; const i = a.actor.input, s = a.s, sp = MOVE[o.net.kind] ?? MOVE[0]!; this.pose(i, s); i.act = o.net.act; i.actT = Math.max(0, T - a.delay - o.actT); this.skin(i, o.net.look); i.inside = Math.max(world.inHive(s.x, s.y, s.z), world.inNest(s.x, s.y, s.z)) > 0.5 ? 1 : 0; const near = Math.abs(s.x - v.x) + Math.abs(s.y - v.y) + Math.abs(s.z - v.z) < 90; if (near) this.ttc(i, sp.stand); else i.ttc = 9; let fl = -1; if (near && s.mode === Mode.walk) { this.world.nearest(s.x, s.y, s.z, hit); if (hit.tag === Surf.flower && hit.d < 1.4) fl = hit.ref; } a.sway.apply(this, i, fl, dt); crew.add(a.actor, dt, this.time, near ? this.ground : null);
    }
    if (inside > 0.02) { const B: number[] = [], c = cam.cam.pos, add = (p: { x: number; y: number; z: number }, k: number) => B.push(p.x - c.x, p.y - c.y, p.z - c.z, k); add(v, 0.62); const l: [number, Remote3][] = []; for (const a of this.others.values()) { const d = Math.abs(a.s.x - v.x) + Math.abs(a.s.y - v.y) + Math.abs(a.s.z - v.z); if (d < 26 && a.s.mode !== Mode.fly) l.push([d, a]); } l.sort((p, q) => p[0] - q[0]); for (const [, a] of l.slice(0, 19)) add(a.s, a.kind === Kind.queen ? 0.8 : 0.62); scene.blobs = B; }
    for (const id of this.others.keys()) if (!net.remotes.has(id)) this.others.delete(id); crew.finish(); stats.calls = stats.tris = 0;
    this.fx.interior = inside; this.fx.vision = this.vision; this.fx.hurt = this.hurt; const u = scene.u, focus = new V3(v.x, v.y, v.z); u.uShadowMap = pipe.shadowTex; scene.prepare(cam.cam, focus, v.mode === Mode.fly ? 3.4 : 1.1, h, dt);
    pipe.render(cam.cam, scene.at, focus, this.time, scene.wind, { shadow: (m, i, c, R) => { crew.shadow(m, c, R); scene.shadow(m, i, c, R); }, opaque: () => { crew.opaque(u); scene.opaque(cam.cam); }, background: () => scene.background(cam.cam), transparent: () => { scene.transparent(cam.cam); crew.transparent(u); } }, this.fx, scene.wx.rain); this.onFrame(dt);
  }
  /** Kare süresi ölçümü: GPU işi okuma ile beklenir. */
  bench(n: number) { const g = gl, px = new Uint8Array(4), sync = () => { g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); }; sync(); const t = performance.now(); let cpu = 0; for (let i = 0; i < n; i++) { const a = performance.now(); this.frame(1 / 60); cpu += performance.now() - a; sync(); } return { ms: +((performance.now() - t) / n).toFixed(2), cpu: +(cpu / n).toFixed(2), calls: stats.calls, mtris: +(stats.tris / 1e6).toFixed(2), size: `${this.canvas.width}×${this.canvas.height}` }; }
  get count() { return this.others.size; }
  positions() { const o: Record<number, number[]> = {}; for (const [id, a] of this.others) o[id] = [a.s.x, a.s.y, a.s.z]; return o; }
}
