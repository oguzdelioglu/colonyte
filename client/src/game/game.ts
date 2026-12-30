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
import { Ambient } from './ambient.ts';
import { Guide } from './guide.ts';
import { Btn, Kind, MOVE } from '../../../shared/constants.ts';
import { Act, Hint, Mode } from '../../../shared/actions.ts';
import { wishFrom, type Body } from '../../../shared/move.ts';
import { Flag, unpackLook } from '../../../shared/protocol.ts';
import { FLOWERS, Hit, Surf, type World } from '../../../shared/world.ts';

const hit = new Hit(), wish: number[] = [0, 0, 0];
/** Hedefi petek hücresi olan işler: seçili hücre parlar. */
const CELL_HINTS = new Set<number>([Hint.eat, Hint.eatPollen, Hint.storeNectar, Hint.storePollen, Hint.clean, Hint.feedLarva, Hint.build, Hint.ripen, Hint.cool]);
/** Çiçeğe konmuş arı çiçekle birlikte sallanır; w kalkışta ve konuşta yumuşak geçer. */
class Sway { w = 0; id = -1; private o = [0, 0]; apply(g: GameClient, i: AnimInput, id: number, dt: number) { if (id >= 0) this.id = id; this.w += ((id >= 0 ? 1 : 0) - this.w) * damp(id >= 0 ? 7 : 12, dt); if (this.w < 0.004 || this.id < 0) { i.sx = i.sy = i.sz = 0; return; } g.scene.flowers.sway(this.id, g.time, g.scene.wind, this.o); i.sx = this.o[0]! * this.w; i.sy = 0; i.sz = this.o[1]! * this.w; } }
interface Remote3 { id?: number; act?: number; actT?: number; actor: Actor; s: Sample & { vx: number; vy: number; vz: number }; delay: number; kind: number; sway: Sway }
export class GameClient {
  canvas: HTMLCanvasElement; q: Quality; crew: Crew; world: World; net: Net; pred: Predictor; input: Input; cam = new ChaseCam(); pipe: Pipeline; scene: Scene; gov = new Governor(); private others = new Map<number, Remote3>(); private me: Actor | null = null; private meKind = -1; time = 0; joined = false; weather: Weather = { cloud: 0.2, rain: 0, fog: 0, windX: 4, windZ: 2, snow: 0 }; vision = 0; hurt = 0; private actT = 0; private act = 0; private sway = new Sway(); visionOn = false; res = 1; /** ölçüm */ jumps = 0; private pv = new V3(); private pvel = new V3(); onFrame: (dt: number) => void = () => {}; fx: PostFx = { vision: 0, hurt: 0, sat: 1.06, vignette: 0.5, tint: [1, 1, 1], interior: 0, bloom: 1 }; guide: Guide; private ambient: Ambient; private prey: { x: number; y: number; z: number } | null = null; /** ölüm sonrası yavaş dönen kamera */ private orbit = 0; shakeOn = true; /** ekranda izdüşüm için son kare boyutu (css px) */ view = { w: 1, h: 1 };
  constructor(canvas: HTMLCanvasElement, q: Quality, crew: Crew, world: World, net: Net) {
    this.canvas = canvas; this.q = q; this.crew = crew; this.world = world; this.net = net; this.pred = new Predictor(world); this.input = new Input(canvas); this.pipe = new Pipeline(q); this.scene = new Scene(world, q, Date.now() / 1000); this.guide = new Guide(world, net); const many = q.name === 'yüksek' ? 60 : q.name === 'orta' ? 40 : 18; this.ambient = new Ambient(crew, world, many, Math.round(many / 4));
    net.onSelf = (s) => { if (s.act !== this.act) { this.act = s.act; this.actT = s.actAge; } this.pred.reconcile(s); };
    net.onFlower = () => { this.scene.flowerBytes = net.flowers; this.scene.flowers.dirty = true; }; net.listen('wx', (m) => { this.weather = m; }); net.onComb = () => { this.scene.combBytes = net.comb; this.scene.comb.dirty = true; };
    const C = this.scene.critters; net.listen('hz', (m) => { C.webOn = (m.webs as number[]).slice(); C.sprayOn = !!m.spray; }); net.listen('web', (m) => { if (m.on < 2) C.webOn[m.i] = m.on; else this.bump(0.6); }); net.listen('spray', (m) => { if (!m.on) C.sprayOn = false; else setTimeout(() => { C.sprayOn = true; }, (m.s ?? 0) * 1000); });
    net.listen('hurt', (m) => { this.hurt = Math.min(1, this.hurt + 0.25 + m.d / 50); this.bump(Math.min(1.6, 0.3 + m.d / 22)); }); net.listen('hit', () => this.bump(0.35)); net.listen('grabbed', () => this.bump(1.2)); net.listen('dodge', () => this.bump(0.8));
  }
  private bump(k: number) { if (this.shakeOn) this.cam.shake = Math.min(2, this.cam.shake + k); }
  /** Yeni bir bedene girilince: bakış yönü sunucudan gelir. */
  start(yaw = 0) { this.joined = true; this.pred.reset(); this.cam.snap(); this.others.clear(); this.me = null; this.input.enabled = true; this.input.yaw = yaw; this.input.pitch = -0.12; this.orbit = 0; this.hurt = 0; }
  stop() { this.joined = false; this.input.enabled = false; this.pred.reset(); }
  /** Dünya noktasının ekrandaki yeri (css px) ya da null. */
  project(x: number, y: number, z: number) { return this.cam.cam.project(x, y, z, this.view.w, this.view.h); }
  /** Ötekilerin çizilen yeri. */
  seen(id: number) { return this.others.get(id)?.s ?? null; }
  get self() { return this.net.self; }

  /** Ayak hedefini gerçek yüzeye izdüşürür. */
  ground = (x: number, y: number, z: number, o: number[]) => { this.world.nearest(x, y, z, hit); o[0] = x - hit.nx * hit.d; o[1] = y - hit.ny * hit.d; o[2] = z - hit.nz * hit.d; o[3] = hit.nx; o[4] = hit.ny; o[5] = hit.nz; };
  private ttc(i: AnimInput, stand: number) { if (i.mode !== Mode.fly) { i.ttc = 0; return; } this.world.nearest(i.x, i.y, i.z, hit); const v = -(i.vx * hit.nx + i.vy * hit.ny + i.vz * hit.nz); i.ttc = v > 0.6 ? Math.max(0, hit.d - stand) / v : 9; }
  private pose(i: AnimInput, b: { x: number; y: number; z: number; vx: number; vy: number; vz: number; nx: number; ny: number; nz: number; hx: number; hy: number; hz: number; mode: number }, dance?: V3) { i.x = b.x; i.y = b.y; i.z = b.z; i.vx = b.vx; i.vy = b.vy; i.vz = b.vz; if (dance) { i.vx = dance.x; i.vy = dance.y; i.vz = dance.z; } i.mode = b.mode; i.ux = b.nx; i.uy = b.ny; i.uz = b.nz; const d = b.hx * b.nx + b.hy * b.ny + b.hz * b.nz; let x = b.hx - b.nx * d, y = b.hy - b.ny * d, z = b.hz - b.nz * d; const l = Math.hypot(x, y, z) || 1; i.fx = x / l; i.fy = y / l; i.fz = z / l; void x; void y; void z; }
  private skin(i: AnimInput, look: number) { const l = unpackLook(look); i.pollen = l.pollen; i.nectar = l.nectar; i.age = l.age; i.wet = l.wet; i.heat = l.heat; i.dust = l.dust; i.wear = l.wear; i.pollenColor = FLOWERS[l.pollenSp]?.pc ?? [0.62, 0.33, 0.03]; }

  /** Kovanda ve yuvada bakış yürünen yüzeye dönük kalır; dik petekte arkaya dönünce kendi arın kadrajdan çıkmaz. */
  private steady(b: Body, dt: number) {
    if ((b.mode !== Mode.walk && b.mode !== Mode.dance) || Math.max(this.world.inHive(b.x, b.y, b.z), this.world.inNest(b.x, b.y, b.z)) < 0.5) return; const i = this.input, k = damp(9, dt);
    if (Math.abs(b.ny) < 0.6) { const d = wrapPi(i.yaw - Math.atan2(b.nx, b.nz)), over = Math.abs(d) - 1.62; if (over > 0) i.yaw -= Math.sign(d) * over * k; } else if (b.ny < 0 && i.pitch < -0.2) i.pitch += (-0.2 - i.pitch) * k;
  }

  frame(dt: number) {
    const { net, pred, input, crew, scene, world, cam, pipe } = this; this.time += dt; input.poll(dt); if (pred.ready) this.steady(pred.body, dt); net.stats(performance.now());
    if (this.joined) pred.update(dt, () => { const b = pred.body, up = (input.btn & Btn.up ? 1 : 0) - (input.btn & Btn.down ? 1 : 0); wishFrom(b, input.fwd, input.right, up, input.yaw, input.pitch, wish); return { wx: wish[0]!, wy: wish[1]!, wz: wish[2]!, yaw: input.yaw, pitch: input.pitch, btn: input.btn }; }, (i) => net.input(i));
    const v = pred.view, self = net.self, inside = Math.max(world.inHive(v.x, v.y, v.z), world.inNest(v.x, v.y, v.z)); this.vision += ((this.visionOn ? 1 : 0) - this.vision) * damp(6, dt); scene.tick(dt, net.now(), this.weather, inside);
    const cw = this.canvas.clientWidth || innerWidth, ch = this.canvas.clientHeight || innerHeight, r = Math.min(devicePixelRatio, this.q.dpr) * this.gov.scale * this.res, w = Math.round(cw * r), h = Math.round(ch * r); if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } pipe.resize(w, h);
    if (pred.ready && dt > 0) { const e = Math.hypot(v.x - this.pv.x - this.pvel.x * dt, v.y - this.pv.y - this.pvel.y * dt, v.z - this.pv.z - this.pvel.z * dt); if (e > 1.2 + 160 * dt * dt * 60) this.jumps++; this.pvel.set((v.x - this.pv.x) / dt, (v.y - this.pv.y) / dt, (v.z - this.pv.z) / dt); this.pv.set(v.x, v.y, v.z); }
    this.view.w = cw; this.view.h = ch; const spec = MOVE[v.kind] ?? MOVE[0]!, dead = v.mode === Mode.dead, low = self ? Math.max(0, 1 - self.hp / 28) : 0; if (dead) this.orbit += dt * 0.16; this.hurt = Math.max(low * 0.32 * (0.8 + 0.2 * Math.sin(this.time * 4)), this.hurt * Math.exp(-2.4 * dt));
    cam.zoom += ((v.mode === Mode.held ? 1.7 : dead ? 1.9 : v.mode === Mode.cling ? 1.8 : v.mode === Mode.dance ? 1.5 : 1) - cam.zoom) * damp(3, dt); cam.update(v, input.yaw + this.orbit, dead ? Math.min(input.pitch, -0.62) : input.pitch, dt, world, spec.scale, inside, w / h); cam.cam.aspect = w / h; cam.cam.update(); crew.begin(cam.cam, h); this.actT += dt; const C = scene.critters; C.begin(dt); this.prey = null;
    if (self) { this.guide.update(dt, v, inside > 0.5, self); scene.comb.sel = CELL_HINTS.has(self.hint) ? self.hintRef : -1; if (self.flags & Flag.web && v.mode === Mode.held) C.pull = [v.x, v.y, v.z, 1]; }
    // ---- kendi arın ----
    if (self && pred.ready) { if (!this.me || this.meKind !== self.kind) { this.me = crew.actor(self.kind === Kind.hornet ? SP.hornet : self.kind === Kind.queen ? SP.queen : SP.bee, self.id); this.meKind = self.kind; crew.hero = this.me; } const i = this.me.input; this.pose(i, v, v.mode === Mode.dance ? this.pvel : undefined); i.act = self.act; i.actT = this.actT; i.pollen = self.pollen; i.nectar = self.nectar; i.age = clamp(self.age / 42); i.wet = self.wet; i.heat = clamp((self.heat - 38) / 6); i.wear = self.wear; i.dust += (self.pollen * 0.7 - i.dust) * damp(1, dt); i.pollenColor = FLOWERS[self.pollenSp]?.pc ?? [0.62, 0.33, 0.03]; i.inside = inside > 0.5 ? 1 : 0; this.ttc(i, spec.stand); const hy = Math.atan2(-i.fx, -i.fz); i.lookYaw = clamp(wrapPi(input.yaw - hy), -0.9, 0.9); i.lookPitch = clamp(input.pitch, -0.7, 0.7) * 0.6; this.sway.apply(this, i, v.mode === Mode.walk && v.tag === Surf.flower ? v.ref : -1, dt); crew.add(this.me, dt, this.time, this.ground); }
    // ---- ötekiler: ara değerleme ----
    const T = net.serverT(), beasts: Remote3[] = []; let bd = 20 * 20; for (const [id, o] of net.remotes) {
      if (o.net.kind >= Kind.spider) { let a = this.others.get(id); if (!a) { a = { actor: null as unknown as Actor, s: { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, hx: 0, hy: 0, hz: -1, mode: 0, vx: 0, vy: 0, vz: 0 }, delay: 0.12, kind: o.net.kind, sway: new Sway() }; this.others.set(id, a); } if (sampleAt(o.buf, T - a.delay, a.s)) { beasts.push(a); a.id = id; a.act = o.net.act; a.actT = Math.max(0, T - a.delay - o.actT); } continue; }
      let a = this.others.get(id); if (!a || a.kind !== o.net.kind) { a = { actor: crew.actor(o.net.kind === Kind.hornet ? SP.hornet : o.net.kind === Kind.queen ? SP.queen : SP.bee, id), s: { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, hx: 0, hy: 0, hz: -1, mode: 0, vx: 0, vy: 0, vz: 0 }, delay: 0.12, kind: o.net.kind, sway: new Sway() }; this.others.set(id, a); }
      a.delay += (clamp(o.gap * 1.3 + 0.04, 0.1, 0.4) - a.delay) * damp(1.5, dt); if (!sampleAt(o.buf, T - a.delay, a.s)) continue; const i = a.actor.input, s = a.s, sp = MOVE[o.net.kind] ?? MOVE[0]!; this.pose(i, s); i.act = o.net.act; i.actT = Math.max(0, T - a.delay - o.actT); this.skin(i, o.net.look); i.inside = Math.max(world.inHive(s.x, s.y, s.z), world.inNest(s.x, s.y, s.z)) > 0.5 ? 1 : 0; const near = Math.abs(s.x - v.x) + Math.abs(s.y - v.y) + Math.abs(s.z - v.z) < 90; if (near) this.ttc(i, sp.stand); else i.ttc = 9; let fl = -1; if (near && s.mode === Mode.walk) { this.world.nearest(s.x, s.y, s.z, hit); if (hit.tag === Surf.flower && hit.d < 1.4) fl = hit.ref; } a.sway.apply(this, i, fl, dt); crew.add(a.actor, dt, this.time, near ? this.ground : null);
    }
    for (const a of beasts) { const s = a.s; if (a.kind === Kind.frog && a.act === Act.bite) { for (const p of [v, ...[...this.others.values()].filter((o) => o.kind < Kind.spider).map((o) => o.s)]) { const x = p.x - s.x, y = p.y - s.y, z = p.z - s.z, d = x * x + y * y + z * z; if (d < bd && x * s.hx + z * s.hz > 0) { bd = d; this.prey = p; } } } C.add({ id: a.id!, kind: a.kind, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, nx: s.nx, ny: s.ny, nz: s.nz, hx: s.hx, hy: s.hy, hz: s.hz, mode: s.mode, act: a.act!, actT: a.actT! }, cam.cam, dt, this.prey); } C.end();
    // ---- süs arıları ----
    const hornet = v.kind === Kind.hornet; if (inside > 0.3 && !hornet) { const near: Sample[] = []; for (const a of this.others.values()) if (a.kind < Kind.spider && Math.abs(a.s.x - v.x) + Math.abs(a.s.y - v.y) + Math.abs(a.s.z - v.z) < 60) near.push(a.s); this.ambient.inside(dt, this.time, v, near, scene.combBytes); } if (inside < 0.9) { const s = scene.cal.season; this.ambient.outside(dt, this.time, clamp((1 - scene.at.night * 1.6) * (1 - scene.wx.rain * 2) * (s < 0.15 || s > 2.85 ? 0 : 1)), cam.cam.pos); }
    if (inside > 0.02) { const B: number[] = [], c = cam.cam.pos, add = (p: { x: number; y: number; z: number }, k: number) => B.push(p.x - c.x, p.y - c.y, p.z - c.z, k); const big = (k: number) => (k === Kind.queen ? 0.8 : k === Kind.hornet ? 1.15 : 0.62); add(v, big(v.kind)); const l: [number, Remote3][] = []; for (const a of this.others.values()) { const d = Math.abs(a.s.x - v.x) + Math.abs(a.s.y - v.y) + Math.abs(a.s.z - v.z); if (d < 26 && a.s.mode !== Mode.fly && a.kind < Kind.spider) l.push([d, a]); } l.sort((p, q) => p[0] - q[0]); for (const [, a] of l.slice(0, 19)) add(a.s, big(a.kind)); scene.blobs = B; }
    for (const id of this.others.keys()) if (!net.remotes.has(id)) this.others.delete(id); crew.finish(); stats.calls = stats.tris = 0;
    { const k = (this.fx.interior = world.inHive(v.x, v.y, v.z)) * 0.85; this.fx.tint = [1 - 0.05 * k, 1 + 0.04 * k, 1 + 0.26 * k]; } /* göz karanlık ve amber kovana alışır */ this.fx.vision = this.vision; this.fx.hurt = this.hurt; const u = scene.u, focus = new V3(v.x, v.y, v.z); u.uShadowMap = pipe.shadowTex; const big = spec.scale / 0.4, lie = v.mode === Mode.down || dead; scene.prepare(cam.cam, focus, (v.mode === Mode.fly ? 3.4 : lie ? 4.9 : 1.1) * big, (v.mode === Mode.fly ? 1.5 : lie ? 3.2 : 1) * big, h, dt);
    pipe.render(cam.cam, scene.at, focus, this.time, scene.wind, { shadow: (m, i, c, R) => { crew.shadow(m, c, R); scene.shadow(m, i, c, R); }, opaque: () => { crew.opaque(u); scene.opaque(cam.cam); }, background: () => scene.background(cam.cam), transparent: () => { scene.transparent(cam.cam); crew.transparent(u); } }, this.fx, scene.wx.rain); this.onFrame(dt);
  }
  /** Kare süresi ölçümü: GPU işi okuma ile beklenir. */
  bench(n: number) { const g = gl, px = new Uint8Array(4), sync = () => { g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); }; sync(); const t = performance.now(); let cpu = 0; for (let i = 0; i < n; i++) { const a = performance.now(); this.frame(1 / 60); cpu += performance.now() - a; sync(); } return { ms: +((performance.now() - t) / n).toFixed(2), cpu: +(cpu / n).toFixed(2), calls: stats.calls, mtris: +(stats.tris / 1e6).toFixed(2), size: `${this.canvas.width}×${this.canvas.height}` }; }
  get count() { return this.others.size; }
  positions() { const o: Record<number, number[]> = {}; for (const [id, a] of this.others) o[id] = [a.s.x, a.s.y, a.s.z]; return o; }
}
