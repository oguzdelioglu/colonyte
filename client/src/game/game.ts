// İstemci oyunu: ağ, öngörü, kamera ve çizimi her karede bir araya getirir.

import { Act, Hint, Mode } from '../../../shared/actions.ts';
import { Btn, Kind, MOVE } from '../../../shared/constants.ts';
import { type Body, wishFrom } from '../../../shared/move.ts';
import { EntFlag, Flag, unpackLook } from '../../../shared/protocol.ts';
import { RINGS } from '../../../shared/rings.ts';
import { FLOWERS, Hit, Surf, type World } from '../../../shared/world.ts';
import type { AnimInput } from '../bee/animator.ts';
import { type Actor, type Crew, SP } from '../bee/crew.ts';
import { gl, stats } from '../engine/gl.ts';
import { clamp, damp, smooth, V3, wrapPi } from '../engine/math.ts';
import { Pipeline, type PostFx } from '../engine/pipeline.ts';
import { Governor, type Quality } from '../engine/quality.ts';
import { type Net, type Sample, sampleAt } from '../net/net.ts';
import { settings } from '../ui/store.ts';
import { CRUMB } from '../world/critters.ts';
import { BLUE, Effects, GOLD, Kick, RED } from '../world/effects.ts';
import { Scene, type Weather } from '../world/scene.ts';
import { Ambient } from './ambient.ts';
import { Assist } from './assist.ts';
import { ChaseCam } from './camera.ts';
import { Guide } from './guide.ts';
import { Input } from './input.ts';
import { Predictor } from './predict.ts';
import { Threats } from './threat.ts';

const hit = new Hit();
const wish: number[] = [0, 0, 0];
/** Hedefi petek hücresi olan işler: seçili hücre parlar. */
const CELL_HINTS = new Set<number>([
  Hint.take,
  Hint.loot,
  Hint.eat,
  Hint.eatPollen,
  Hint.storeNectar,
  Hint.storePollen,
  Hint.clean,
  Hint.feedLarva,
  Hint.build,
  Hint.ripen,
  Hint.cool,
]);
/** Çiçeğe konmuş arı çiçekle birlikte sallanır; w kalkışta ve konuşta yumuşak geçer. */
class Sway {
  w = 0;
  id = -1;
  private o = [0, 0];
  apply(g: GameClient, i: AnimInput, id: number, dt: number) {
    if (id >= 0) this.id = id;
    this.w += ((id >= 0 ? 1 : 0) - this.w) * damp(id >= 0 ? 7 : 12, dt);
    if (this.w < 0.004 || this.id < 0) {
      i.sx = i.sy = i.sz = 0;
      return;
    }
    g.scene.flowers.sway(this.id, g.time, g.scene.wind, this.o);
    i.sx = this.o[0]! * this.w;
    i.sy = 0;
    i.sz = this.o[1]! * this.w;
  }
}
/** Yöne göre bir darbe taşımayan sebepler: görüntü savrulmaz. */
const QUIET = new Set(['cold', 'hunger', 'heat', 'age']);
/** Vuruşta iki bedenin canlandırması kısa süre donar: darbenin ağırlığı hissedilir. */
const STOP = 0.07;
interface Remote3 {
  id?: number;
  act?: number;
  actT?: number /** son bilinen can, darbe parlaması, savrulma, son vuruşun zamanı */;
  hp?: number;
  flash?: number;
  kick?: Kick;
  hitAt?: number;
  actor: Actor;
  s: Sample & { vx: number; vy: number; vz: number };
  delay: number;
  kind: number;
  sway: Sway;
}
export class GameClient {
  canvas: HTMLCanvasElement;
  q: Quality;
  crew: Crew;
  world: World;
  net: Net;
  pred: Predictor;
  input: Input;
  cam = new ChaseCam();
  pipe: Pipeline;
  scene: Scene;
  gov = new Governor();
  private others = new Map<number, Remote3>();
  private me: Actor | null = null;
  private meKind = -1;
  time = 0;
  joined = false;
  weather: Weather = { cloud: 0.2, rain: 0, fog: 0, windX: 4, windZ: 2, snow: 0 };
  vision = 0;
  hurt = 0;
  private actT = 0;
  private act = 0;
  private sway = new Sway();
  visionOn = false;
  res = 1; /** ölçüm */
  jumps = 0;
  private pv = new V3();
  private pvel = new V3();
  onFrame: (dt: number) => void = () => {};
  fx: PostFx = { vision: 0, hurt: 0, sat: 1.06, vignette: 0.5, tint: [1, 1, 1], interior: 0, bloom: 1 };
  guide: Guide;
  threats: Threats;
  assist: Assist;
  effects: Effects; /** arayüzün dinlediği an: nabız */
  onBeat: (k: number) => void = () => {};
  private ambient: Ambient;
  private prey: { x: number; y: number; z: number } | null = null;
  shakeOn = true; /** oyuncunun yetenekleri, seçilmeyi bekleyen sayısı ve görev serisi */
  perks: string[] = [];
  picks = 0;
  streak = 0; /** kendi atılışı başladı */
  onDash: () => void = () => {};
  private dashT = 0;
  private kick = new Kick();
  private flash = 0;
  private freeze = 0;
  private stopId = 0;
  private jolt = [0, 0, 0];
  private beatT = 0;
  private gain = 0;
  private was = { hp: 100, mode: -1, swim: 0, nx: 0, ny: 1, nz: 0 };
  private drip = 0; /** ekranda izdüşüm için son kare boyutu (css px) */
  view = { w: 1, h: 1 };
  constructor(canvas: HTMLCanvasElement, q: Quality, crew: Crew, world: World, net: Net) {
    this.canvas = canvas;
    this.q = q;
    this.crew = crew;
    this.world = world;
    this.net = net;
    this.pred = new Predictor(world);
    this.input = new Input(canvas);
    this.pipe = new Pipeline(q);
    this.scene = new Scene(world, q, Date.now() / 1000);
    this.guide = new Guide(world, net);
    this.threats = new Threats(this);
    this.assist = new Assist(this);
    this.effects = new Effects(q.heroLod > 1);
    const many = q.name === 'high' ? 60 : q.name === 'mid' ? 40 : 18;
    this.ambient = new Ambient(crew, world, many, Math.round(many / 4));
    net.onSelf = (s) => {
      if (s.act !== this.act) {
        this.act = s.act;
        this.actT = s.actAge;
      }
      this.pred.reconcile(s);
    };
    net.listen('me', (m) => {
      this.perks = [...(m.perks ?? []), ...(m.trait ? [m.trait] : [])];
      this.picks = m.picks ?? 0;
      this.streak = m.streak ?? 0;
    });
    net.onFlower = () => {
      this.scene.flowerBytes = net.flowers;
      this.scene.flowers.dirty = true;
    };
    net.listen('wx', (m) => {
      this.weather = m;
    });
    net.onComb = () => {
      this.scene.combBytes = net.comb;
      this.scene.comb.dirty = true;
    };
    const C = this.scene.critters;
    net.listen('hz', (m) => {
      C.webOn = (m.webs as number[]).slice();
      C.sprayOn = !!m.spray;
    });
    net.listen('web', (m) => {
      if (m.on < 2) C.webOn[m.i] = m.on;
      else this.bump(0.6);
    });
    net.listen('spray', (m) => {
      if (!m.on) C.sprayOn = false;
      else
        setTimeout(
          () => {
            C.sprayOn = true;
          },
          (m.s ?? 0) * 1000,
        );
    });
    net.listen('hurt', (m) => this.struck(m));
    net.listen('hit', (m) => this.strike(m));
    net.listen('grabbed', () => {
      this.bump(1.2);
      if (this.shakeOn) this.cam.punch(0, -2.2, 1.6);
    });
    net.listen('dodge', () => {
      this.bump(0.5);
      const v = this.pred.view;
      this.effects.burst('dust', v.x, v.y, v.z, -v.vx, 0.2 - v.vy, -v.vz, 1.3, this.bulk);
    });
    net.listen('aim', () => {
      if (this.shakeOn) this.cam.punch(0, 0, -0.5);
    });
    const own = (k: 'heal' | 'done' | 'level') => {
      const v = this.pred.view;
      if (this.pred.ready) this.effects.burst(k, v.x, v.y, v.z, 0, 1, 0, 1, this.bulk);
    };
    for (const k of ['fed', 'groomed', 'saved']) net.listen(k, () => own('heal'));
    net.listen('done', () => own('done'));
    net.listen('level', () => own('level'));
  }
  has(p: string) {
    return this.perks.includes(p);
  }
  private bump(k: number) {
    if (this.shakeOn) this.cam.shake = Math.min(2, this.cam.shake + k * settings.shakeK);
  }
  /** Bedenin efekt ölçeği. */
  private get bulk() {
    return (MOVE[this.pred.view.kind]?.scale ?? 0.4) / 0.4;
  }
  /** Dünya yönünün ekrandaki karşılığı: [sağ, yukarı]. Arkadan gelen aşağıda görünür. */
  private toScreen(x: number, y: number, z: number): [number, number] {
    const c = this.cam.cam;
    const V = c.view;
    const l = Math.hypot(x, y, z) || 1;
    const r = (V[0]! * x + V[4]! * y + V[8]! * z) / l;
    const u = (V[1]! * x + V[5]! * y + V[9]! * z) / l;
    const f = -(V[2]! * x + V[6]! * y + V[10]! * z) / l;
    const h = u * 0.5 + f * 0.75;
    const q = Math.hypot(r, h) || 1;
    return [r / q, h / q];
  }
  /** Oyuncu yaralandı: kan, savrulma, kameranın itilmesi ve o yönden kırılan görüş. */
  private struck(m: { d: number; c: string; x: number; y: number; z: number; id: number }) {
    const v = this.pred.view;
    const k = clamp(m.d / 34, 0.12, 1.5);
    const soft = this.shakeOn ? 1 : 0.45;
    this.hurt = Math.min(1, this.hurt + 0.22 + m.d / 55);
    this.flash = Math.max(this.flash, clamp(0.55 + m.d / 40));
    if (QUIET.has(m.c)) {
      this.bump(Math.min(0.5, 0.15 + m.d / 40));
      return;
    }
    let x = v.x - m.x;
    let y = v.y - m.y;
    let z = v.z - m.z;
    if (Math.hypot(x, y, z) < 0.05) {
      x = 0;
      y = 1;
      z = 0;
    }
    const [sx, sy] = this.toScreen(-x, -y, -z);
    const o = this.others.get(m.id);
    const l = Math.hypot(x, y, z) || 1;
    const near = l < 9;
    this.jolt = [sx, sy, Math.min(1, (this.jolt[2] ?? 0) * 0.5 + (0.35 + 0.55 * k) * soft)];
    this.bump(Math.min(1.7, 0.35 + m.d / 20));
    if (this.shakeOn) this.cam.punch(-sx * 2.6 * k, -sy * 2.2 * k + 0.5 * k, -0.9 * k);
    this.kick.push(x, y, z, 9 * k);
    this.effects.burst(
      m.c === 'poison' ? 'venom' : m.c === 'sting' || m.c === 'spider' ? 'hit' : 'bite',
      v.x - (x / l) * 0.35,
      v.y - (y / l) * 0.35,
      v.z - (z / l) * 0.35,
      x,
      y,
      z,
      0.6 + k,
      this.bulk,
    );
    if (m.c === 'sting') this.effects.burst('venom', v.x, v.y, v.z, x, y, z, 0.7, this.bulk);
    if (near && o) {
      this.freeze = STOP;
      this.stopId = m.id;
    }
  }
  /** Oyuncunun vuruşu tuttu: hedef parlar, savrulur, iki beden bir an donar. */
  private strike(m: { id: number; d: number; hp?: number; end?: number; crit?: number }) {
    const o = this.others.get(m.id);
    const v = this.pred.view;
    const k = clamp(m.d / 30, 0.2, 1.3) * (m.crit ? 1.35 : 1);
    this.freeze = STOP + 0.035 * k;
    this.stopId = m.id;
    if (this.shakeOn) {
      this.cam.punch(0, -0.5 * k, 1.2 * k + 0.5);
      this.bump(0.25 + 0.2 * k);
    }
    if (!o) return;
    const s = o.s;
    const x = s.x - v.x;
    const y = s.y - v.y;
    const z = s.z - v.z;
    const l = Math.hypot(x, y, z) || 1;
    const big = (MOVE[o.kind]?.scale ?? 0.5) / 0.4;
    const venom = v.kind !== Kind.hornet;
    o.hitAt = this.time;
    o.flash = 1;
    (o.kick ??= new Kick()).push(x, y, z, 7 + 6 * k);
    const r = Math.min(l * 0.5, 0.55 * big);
    this.effects.burst(
      'hit',
      s.x - (x / l) * r,
      s.y - (y / l) * r,
      s.z - (z / l) * r,
      x,
      y,
      z,
      0.7 + k * 0.6,
      Math.min(1.5, big),
    );
    if (venom) this.effects.burst('venom', s.x - (x / l) * r, s.y - (y / l) * r, s.z - (z / l) * r, x, y, z, 0.8, 1);
    if (m.crit) this.effects.burst('level', s.x, s.y, s.z, x, y + 0.4, z, 0.45, 1);
    if (m.end) this.effects.burst('fall', s.x, s.y, s.z, 0, 1, 0, 1.2, big);
  }
  /** Yeni bir bedene girilince: bakış yönü sunucudan gelir. */
  start(yaw = 0) {
    this.joined = true;
    this.pred.reset();
    this.cam.snap();
    this.others.clear();
    this.me = null;
    this.input.enabled = true;
    this.input.yaw = yaw;
    this.input.pitch = -0.12;
    this.hurt = this.flash = this.freeze = 0;
    this.jolt = [0, 0, 0];
    this.was.mode = -1;
  }
  stop() {
    this.joined = false;
    this.input.enabled = false;
    this.pred.reset();
  }
  /** Dünya noktasının ekrandaki yeri (css px) ya da null. */
  project(x: number, y: number, z: number) {
    return this.cam.cam.project(x, y, z, this.view.w, this.view.h);
  }
  /** Ötekilerin çizilen yeri. */
  seen(id: number) {
    return this.others.get(id)?.s ?? null;
  }
  get self() {
    return this.net.self;
  }

  /** Ayak hedefini gerçek yüzeye izdüşürür. */
  ground = (x: number, y: number, z: number, o: number[]) => {
    this.world.nearest(x, y, z, hit);
    o[0] = x - hit.nx * hit.d;
    o[1] = y - hit.ny * hit.d;
    o[2] = z - hit.nz * hit.d;
    o[3] = hit.nx;
    o[4] = hit.ny;
    o[5] = hit.nz;
  };
  private ttc(i: AnimInput, stand: number) {
    if (i.mode !== Mode.fly) {
      i.ttc = 0;
      return;
    }
    this.world.nearest(i.x, i.y, i.z, hit);
    const v = -(i.vx * hit.nx + i.vy * hit.ny + i.vz * hit.nz);
    i.ttc = v > 0.6 ? Math.max(0, hit.d - stand) / v : 9;
  }
  private pose(
    i: AnimInput,
    b: {
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      nx: number;
      ny: number;
      nz: number;
      hx: number;
      hy: number;
      hz: number;
      mode: number;
    },
    dance?: V3,
  ) {
    i.x = b.x;
    i.y = b.y;
    i.z = b.z;
    i.vx = b.vx;
    i.vy = b.vy;
    i.vz = b.vz;
    if (dance) {
      i.vx = dance.x;
      i.vy = dance.y;
      i.vz = dance.z;
    }
    i.mode = b.mode;
    i.ux = b.nx;
    i.uy = b.ny;
    i.uz = b.nz;
    const d = b.hx * b.nx + b.hy * b.ny + b.hz * b.nz;
    const x = b.hx - b.nx * d;
    const y = b.hy - b.ny * d;
    const z = b.hz - b.nz * d;
    const l = Math.hypot(x, y, z) || 1;
    i.fx = x / l;
    i.fy = y / l;
    i.fz = z / l;
    void x;
    void y;
    void z;
  }
  private skin(i: AnimInput, look: number) {
    const l = unpackLook(look);
    i.pollen = l.pollen;
    i.nectar = l.nectar;
    i.age = l.age;
    i.wet = l.wet;
    i.heat = l.heat;
    i.dust = l.dust;
    i.wear = l.wear;
    i.pollenColor = FLOWERS[l.pollenSp]?.pc ?? [0.62, 0.33, 0.03];
  }

  /** Dokunmatikte tek başparmakla da oynanır: sağ parmak boştayken yana itilen çubuk bakışı o yöne çevirir. Dik yüzeyde bakışı yüzey belirler. */
  private lean(b: Body, dt: number) {
    const i = this.input;
    if (i.lean) i.yaw -= i.lean * dt * (b.mode === Mode.fly ? 1 : smooth(0.6, 0.92, b.ny));
    const f = settings.follow;
    const sp = Math.hypot(b.vx, b.vz); /* bakış kendiliğinden gidişe döner; geri geri uçarken dönmez */
    if (f > 0 && b.mode === Mode.fly && i.lookT > 0.5 && sp > 14) {
      const d = wrapPi(Math.atan2(-b.vx, -b.vz) - i.yaw);
      if (Math.abs(d) < 2)
        i.yaw = wrapPi(i.yaw + Math.sin(d) * f * 1.5 * dt * smooth(14, 40, sp) * smooth(0.5, 1.1, i.lookT));
    }
  }

  frame(dt: number) {
    const { net, pred, input, crew, scene, world, cam, pipe } = this;
    this.time += dt;
    input.poll(dt);
    if (pred.ready) this.lean(pred.body, dt);
    net.stats(performance.now());
    {
      const c = pred.ready ? pred.body.dash : 0;
      if (c > this.dashT + 0.4 && this.joined) {
        const b = pred.body;
        this.onDash();
        this.effects.burst('dust', b.x, b.y, b.z, -b.vx, -b.vy, -b.vz, 0.8, this.bulk);
        if (this.shakeOn) this.cam.punch(0, 0, -0.7);
      }
      this.dashT = c;
    }
    if (this.joined && pred.ready) this.assist.update(dt, pred.body);
    if (this.joined)
      pred.update(
        dt,
        () => {
          const b = pred.body;
          const up = (input.btn & Btn.up ? 1 : 0) - (input.btn & Btn.down ? 1 : 0);
          wishFrom(b, input.fwd, input.right, up, input.yaw, input.pitch, wish);
          const btn = this.assist.steer(wish, input.btn, b, dt);
          return { wx: wish[0]!, wy: wish[1]!, wz: wish[2]!, yaw: input.yaw, pitch: input.pitch, btn };
        },
        (i) => net.input(i),
      );
    const v = pred.view;
    const self = net.self;
    const inside = Math.max(world.inHive(v.x, v.y, v.z), world.inNest(v.x, v.y, v.z));
    this.vision += ((this.visionOn ? 1 : 0) - this.vision) * damp(6, dt);
    scene.tick(dt, net.now(), this.weather, inside);
    const cw = this.canvas.clientWidth || innerWidth;
    const ch = this.canvas.clientHeight || innerHeight;
    const r = Math.min(devicePixelRatio, this.q.dpr) * this.gov.scale * this.res;
    const w = Math.round(cw * r);
    const h = Math.round(ch * r);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    pipe.resize(w, h);
    if (pred.ready && dt > 0) {
      const e = Math.hypot(
        v.x - this.pv.x - this.pvel.x * dt,
        v.y - this.pv.y - this.pvel.y * dt,
        v.z - this.pv.z - this.pvel.z * dt,
      );
      if (e > 1.2 + 160 * dt * dt * 60) this.jumps++;
      this.pvel.set((v.x - this.pv.x) / dt, (v.y - this.pv.y) / dt, (v.z - this.pv.z) / dt);
      this.pv.set(v.x, v.y, v.z);
    }
    this.view.w = cw;
    this.view.h = ch;
    const spec = MOVE[v.kind] ?? MOVE[0]!;
    const dead = v.mode === Mode.dead;
    const low = self && !dead ? clamp((40 - self.hp) / 32) : 0;
    const beat = this.pulse(dt, low);
    this.hurt = Math.max(low * (0.2 + 0.22 * beat), this.hurt * Math.exp(-2.4 * dt));
    cam.update(v, input, dt, world, spec.scale, inside, w / h);
    crew.blind = cam.hide;
    cam.cam.aspect = w / h;
    cam.cam.update();
    crew.begin(cam.cam, h);
    this.actT += dt;
    const C = scene.critters;
    C.begin(dt);
    this.prey = null;
    if (self) {
      this.guide.update(dt, v, inside > 0.5, {
        kind: self.kind,
        nectar: self.nectar,
        pollen: self.pollen,
        water: self.water,
        resin: self.resin,
        jelly: self.jelly,
        energy: self.energy,
        mode: self.mode,
        prey: !!(self.flags & Flag.prey),
        canFly: !!(self.flags & Flag.canFly),
        cargo: !!(self.flags & Flag.cargo),
      });
      this.threats.update(dt);
      scene.comb.want = (inside > 0.5 && this.guide.step?.want) || [-1, 0, 0, -1];
      scene.comb.sel = CELL_HINTS.has(self.hint) ? self.hintRef : -1;
      if (self.flags & Flag.web && v.mode === Mode.held) C.pull = [v.x, v.y, v.z, 1];
    }
    // ---- kendi arın ----
    if (self && pred.ready) {
      if (!this.me || this.meKind !== self.kind) {
        this.me = crew.actor(
          self.kind === Kind.hornet ? SP.hornet : self.kind === Kind.queen ? SP.queen : SP.bee,
          self.id,
        );
        this.meKind = self.kind;
        crew.hero = this.me;
      }
      const i = this.me.input;
      this.pose(i, v, v.mode === Mode.dance ? this.pvel : undefined);
      i.act = self.act;
      i.actT = this.actT;
      i.pollen = self.pollen;
      i.nectar = self.nectar;
      i.age = clamp(self.age / 42);
      i.wet = self.wet;
      i.heat = clamp((self.heat - 38) / 6);
      i.wear = self.wear;
      i.dust += (self.pollen * 0.7 - i.dust) * damp(1, dt);
      i.pollenColor = FLOWERS[self.pollenSp]?.pc ?? [0.62, 0.33, 0.03];
      i.inside = inside > 0.5 ? 1 : 0;
      this.ttc(i, spec.stand);
      const hy = Math.atan2(-i.fx, -i.fz);
      i.lookYaw = clamp(wrapPi(input.yaw - hy), -0.9, 0.9);
      i.lookPitch = clamp(input.pitch, -0.7, 0.7) * 0.6;
      this.sway.apply(this, i, v.mode === Mode.walk && v.tag === Surf.flower ? v.ref : -1, dt);
      this.body(i, v, self.hp, dt, inside);
      crew.add(this.me, this.freeze > 0 ? dt * 0.06 : dt, this.time, this.ground);
    }
    this.effects.tick(dt, scene.wind, (x, z) => world.height(x, z));
    // ---- ötekiler: ara değerleme ----
    const T = net.serverT();
    const beasts: Remote3[] = [];
    let bd = 20 * 20;
    for (const [id, o] of net.remotes) {
      if (o.net.kind >= Kind.spider) {
        let a = this.others.get(id);
        if (!a) {
          a = {
            actor: null as unknown as Actor,
            s: { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, hx: 0, hy: 0, hz: -1, mode: 0, vx: 0, vy: 0, vz: 0 },
            delay: 0.12,
            kind: o.net.kind,
            sway: new Sway(),
          };
          this.others.set(id, a);
        }
        if (sampleAt(o.buf, T - a.delay, a.s)) {
          beasts.push(a);
          a.flash = (a.flash ?? 0) * Math.exp(-8 * dt);
          if (o.net.hp < (a.hp ?? 0) - 6 && this.time - (a.hitAt ?? -9) > 0.35 && a.kind >= Kind.crab) {
            a.hitAt = this.time;
            a.flash = 0.8;
            this.effects.burst('hit', a.s.x, a.s.y + 0.4, a.s.z, 0, 1, 0, 0.6, 1.1);
            if (!o.net.hp) this.effects.burst('fall', a.s.x, a.s.y, a.s.z, 0, 1, 0, 1, 1.2);
          }
          a.hp = o.net.hp;
          if (a.kick) {
            a.kick.step(dt);
            const w = a.kind === Kind.ant || a.kind === Kind.moth ? 1.2 : 0.55;
            a.s.x += a.kick.x * w;
            a.s.y += a.kick.y * w * 0.5;
            a.s.z += a.kick.z * w;
          }
          a.id = id;
          a.act = o.net.act;
          a.actT = Math.max(0, T - a.delay - o.actT);
        }
        continue;
      }
      let a = this.others.get(id);
      if (!a || a.kind !== o.net.kind) {
        a = {
          actor: crew.actor(o.net.kind === Kind.hornet ? SP.hornet : o.net.kind === Kind.queen ? SP.queen : SP.bee, id),
          s: { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, hx: 0, hy: 0, hz: -1, mode: 0, vx: 0, vy: 0, vz: 0 },
          delay: 0.12,
          kind: o.net.kind,
          sway: new Sway(),
        };
        this.others.set(id, a);
      }
      a.delay += (clamp(o.gap * 1.3 + 0.04, 0.1, 0.4) - a.delay) * damp(1.5, dt);
      if (!sampleAt(o.buf, T - a.delay, a.s)) continue;
      const i = a.actor.input;
      const s = a.s;
      const sp = MOVE[o.net.kind] ?? MOVE[0]!;
      this.pose(i, s);
      i.act = o.net.act;
      i.actT = Math.max(0, T - a.delay - o.actT);
      this.skin(i, o.net.look);
      i.inside = Math.max(world.inHive(s.x, s.y, s.z), world.inNest(s.x, s.y, s.z)) > 0.5 ? 1 : 0;
      const near = Math.abs(s.x - v.x) + Math.abs(s.y - v.y) + Math.abs(s.z - v.z) < 90;
      if (near) this.ttc(i, sp.stand);
      else i.ttc = 9;
      let fl = -1;
      if (near && s.mode === Mode.walk) {
        this.world.nearest(s.x, s.y, s.z, hit);
        if (hit.tag === Surf.flower && hit.d < 1.4) fl = hit.ref;
      }
      a.sway.apply(this, i, fl, dt);
      this.wounds(a, id, o.net.hp, i, near, dt);
      crew.add(a.actor, this.freeze > 0 && id === this.stopId ? dt * 0.06 : dt, this.time, near ? this.ground : null);
    }
    for (const a of beasts) {
      const s = a.s;
      if (a.kind === Kind.frog && a.act === Act.bite) {
        for (const p of [v, ...[...this.others.values()].filter((o) => o.kind < Kind.spider).map((o) => o.s)]) {
          const x = p.x - s.x;
          const y = p.y - s.y;
          const z = p.z - s.z;
          const d = x * x + y * y + z * z;
          if (d < bd && x * s.hx + z * s.hz > 0) {
            bd = d;
            this.prey = p;
          }
        }
      }
      C.add(
        {
          id: a.id!,
          kind: a.kind,
          x: s.x,
          y: s.y,
          z: s.z,
          vx: s.vx,
          vy: s.vy,
          vz: s.vz,
          nx: s.nx,
          ny: s.ny,
          nz: s.nz,
          hx: s.hx,
          hy: s.hy,
          hz: s.hz,
          mode: s.mode,
          act: a.act!,
          actT: a.actT!,
          hurt: a.flash,
          sp: unpackLook(net.remotes.get(a.id!)!.net.look).pollenSp,
          glow: this.rim(a, s),
        },
        cam.cam,
        dt,
        this.prey,
      );
    }
    {
      let n = 0;
      const crumb = (
        x: number,
        y: number,
        z: number,
        b: { nx: number; ny: number; nz: number; hx: number; hy: number; hz: number },
        k: number,
      ) =>
        C.add(
          {
            id: -100 - n++,
            kind: CRUMB,
            x: x - b.nx * 0.13 * k + b.hx * 0.8 * k,
            y: y - b.ny * 0.13 * k + b.hy * 0.8 * k,
            z: z - b.nz * 0.13 * k + b.hz * 0.8 * k,
            vx: 0,
            vy: 0,
            vz: 0,
            nx: b.nx,
            ny: b.ny,
            nz: b.nz,
            hx: b.hx,
            hy: b.hy,
            hz: b.hz,
            mode: 1,
            act: 0,
            actT: 0,
          },
          cam.cam,
          dt,
          null,
        );
      if (self && self.flags & Flag.cargo) crumb(v.x, v.y, v.z, v, this.bulk);
      for (const [id, o] of net.remotes)
        if (o.net.kind === Kind.bee && o.net.flags & EntFlag.cargo) {
          const p = this.others.get(id)?.s;
          if (p && Math.abs(p.x - v.x) + Math.abs(p.z - v.z) < 60) crumb(p.x, p.y, p.z, p, 1);
        }
    } /* taşınan çöp */
    C.end();
    // ---- süs arıları ----
    const hornet = v.kind === Kind.hornet;
    if (inside > 0.3 && !hornet) {
      const near: Sample[] = [];
      for (const a of this.others.values())
        if (a.kind < Kind.spider && Math.abs(a.s.x - v.x) + Math.abs(a.s.y - v.y) + Math.abs(a.s.z - v.z) < 60)
          near.push(a.s);
      this.ambient.inside(dt, this.time, v, near, scene.combBytes);
    }
    if (inside < 0.9) {
      const s = scene.cal.season;
      this.ambient.outside(
        dt,
        this.time,
        clamp((1 - scene.at.night * 1.6) * (1 - scene.wx.rain * 2) * (s < 0.15 || s > 2.85 ? 0 : 1)),
        cam.cam.pos,
      );
    }
    if (inside > 0.02) {
      const B: number[] = [];
      const c = cam.cam.pos;
      const add = (p: { x: number; y: number; z: number }, k: number) => B.push(p.x - c.x, p.y - c.y, p.z - c.z, k);
      const big = (k: number) => (k === Kind.queen ? 0.8 : k === Kind.hornet ? 1.15 : 0.62);
      add(v, big(v.kind));
      const l: [number, Remote3][] = [];
      for (const a of this.others.values()) {
        const d = Math.abs(a.s.x - v.x) + Math.abs(a.s.y - v.y) + Math.abs(a.s.z - v.z);
        if (d < 26 && a.s.mode !== Mode.fly && a.kind < Kind.spider) l.push([d, a]);
      }
      l.sort((p, q) => p[0] - q[0]);
      for (const [, a] of l.slice(0, 19)) add(a.s, big(a.kind));
      scene.blobs = B;
    }
    for (const id of this.others.keys()) if (!net.remotes.has(id)) this.others.delete(id);
    crew.finish();
    this.freeze = Math.max(0, this.freeze - dt);
    stats.calls = stats.tris = 0;
    this.signs(dt, inside);
    {
      const k = (this.fx.interior = world.inHive(v.x, v.y, v.z)) * 0.85;
      this.fx.tint = [1 - 0.05 * k, 1 + 0.04 * k, 1 + 0.26 * k];
    } /* göz karanlık ve amber kovana alışır */
    this.fx.vision = this.vision;
    this.fx.hurt = this.hurt;
    this.fx.sat = 1.06 - 0.42 * low;
    this.jolt[2] = this.jolt[2]! * Math.exp(-4.2 * dt);
    if (this.jolt[2]! < 0.004) this.jolt[2] = 0;
    this.fx.hit = [this.jolt[0]!, this.jolt[1]!, this.jolt[2]!, low * (0.12 + 0.6 * beat) * (this.shakeOn ? 1 : 0.5)];
    const u = scene.u;
    const focus = new V3(v.x, v.y, v.z);
    u.uShadowMap = pipe.shadowTex;
    const big = spec.scale / 0.4;
    const lie = v.mode === Mode.down || dead;
    scene.prepare(
      cam.cam,
      focus,
      big,
      (v.mode === Mode.fly ? 3.4 : lie ? 4.9 : 1.1) * big,
      (v.mode === Mode.fly ? 1.5 : lie ? 3.2 : 1) * big,
      h,
      dt,
    );
    pipe.render(
      cam.cam,
      scene.at,
      focus,
      this.time,
      scene.wind,
      {
        shadow: (m, i, c, R) => {
          crew.shadow(m, c, R);
          scene.shadow(m, i, c, R);
        },
        opaque: () => {
          crew.opaque(u);
          scene.opaque(cam.cam);
        },
        background: () => scene.background(cam.cam),
        transparent: () => {
          scene.transparent(cam.cam);
          crew.transparent(u);
          this.effects.draw(cam.cam);
        },
      },
      this.fx,
      scene.wx.rain,
    );
    this.onFrame(dt);
  }
  /** Can azaldıkça hızlanan çift vuruşlu nabız, 0..1. */
  private pulse(dt: number, low: number) {
    if (low <= 0) {
      this.beatT = 0;
      return 0;
    }
    const P = 1.05 - 0.38 * low;
    const was = this.beatT;
    this.beatT = (was + dt / P) % 1;
    if (this.beatT < was || was === 0) this.onBeat(low);
    const g = (a: number, w: number) => Math.exp(-(((this.beatT - a) / w) ** 2));
    return g(0.06, 0.05) + 0.7 * g(0.27, 0.07);
  }
  /** Kendi bedeninin yarası, savrulması, iyileşme ve konma efektleri. */
  private body(i: AnimInput, v: Body, hp: number, dt: number, inside: number) {
    const w = this.was;
    const K = this.kick;
    const E = this.effects;
    const k = this.bulk;
    this.flash *= Math.exp(-7.5 * dt);
    K.step(dt);
    i.sx += K.x;
    i.sy += K.y;
    i.sz += K.z;
    i.hurt = this.flash;
    i.wound = clamp((68 - hp) / 62);
    i.rim = 0;
    if (w.mode >= 0) {
      if (hp > w.hp && v.mode !== Mode.dead) {
        this.gain += hp - w.hp;
        if (this.gain > 5) {
          this.gain = 0;
          E.burst('heal', v.x, v.y, v.z, 0, 1, 0, 0.55, k);
        }
      }
      if (w.mode === Mode.fly && v.mode === Mode.walk)
        E.burst(
          'dust',
          v.x - v.nx * 0.35 * k,
          v.y - v.ny * 0.35 * k,
          v.z - v.nz * 0.35 * k,
          v.nx,
          v.ny,
          v.nz,
          inside > 0.5 ? 0.5 : 1,
          k,
        );
      else if (w.mode === Mode.walk && v.mode === Mode.fly)
        E.burst('dust', v.x - w.nx * 0.5 * k, v.y - w.ny * 0.5 * k, v.z - w.nz * 0.5 * k, w.nx, w.ny, w.nz, 0.5, k);
      if (v.swim > 0.05 && w.swim <= 0.05) E.burst('splash', v.x, v.y, v.z, 0, 1, 0, 1, k);
    }
    if (hp > 0 && hp < 36 && v.mode !== Mode.cell && (this.drip -= dt) < 0) {
      this.drip = 0.35 + hp * 0.03;
      E.bleed(v.x, v.y, v.z, v.vx, v.vy, v.vz, k);
    }
    w.hp = hp;
    w.mode = v.mode;
    w.swim = v.swim;
    if (v.mode === Mode.walk) {
      w.nx = v.nx;
      w.ny = v.ny;
      w.nz = v.nz;
    }
  }
  /** Hayvanın kenar ışığı: nişan alan kızıl çakar, av bal rengi parlar, arı görüşünde gizlenenler seçilir. */
  private rim(a: Remote3, s: Sample): number[] | undefined {
    const T = this.threats;
    const aim = T.aim;
    const q = T.list.find((t) => t.id === a.id);
    const d = Math.hypot(s.x - this.pred.view.x, s.y - this.pred.view.y, s.z - this.pred.view.z);
    if (aim && aim.id === a.id) {
      const u = clamp(aim.t / aim.s);
      return [2.2, 0.35 + 0.5 * u, 0.12, 0.22 + 0.5 * (0.5 + 0.5 * Math.sin(aim.t * (14 + 30 * u)))];
    }
    if (this.guide.step?.who === a.id)
      return [1.5, 0.85, 0.2, (0.55 + 0.35 * Math.sin(this.time * 4.2)) * smooth(4, 14, d) + 0.12];
    if (!q)
      return this.vision > 0.02 && a.kind >= Kind.crab
        ? [0.9, 0.5, 2.2, 0.7 * this.vision * smooth(160, 60, d)]
        : undefined;
    if (q.id === this.assist.foe?.id) return [2, 0.6, 0.2, 0.42];
    return q.meek
      ? [1.4, 0.9, 0.3, 0.2]
      : q.hot
        ? [2, 0.3, 0.1, 0.35 + 0.25 * Math.sin(this.time * 9)]
        : [1.6, 0.4, 0.16, 0.22 * smooth(3, 16, d) + this.vision * 0.4];
  }
  /** Ötekilerin yarası: canı düşen parlar ve savrulur. Hedef arı bal rengi, düşman kızıl ışır. */
  private wounds(a: Remote3, id: number, hp: number, i: AnimInput, near: boolean, dt: number) {
    const was = a.hp ?? hp;
    const s = a.s;
    const big = (MOVE[a.kind]?.scale ?? 0.4) / 0.4;
    a.hp = hp;
    a.flash = (a.flash ?? 0) * Math.exp(-8 * dt);
    if (near && hp < was - 6 && this.time - (a.hitAt ?? -9) > 0.35) {
      a.hitAt = this.time;
      a.flash = 0.9;
      const x = Math.random() - 0.5;
      const z = Math.random() - 0.5;
      (a.kick ??= new Kick()).push(x, 0.6, z, 8);
      this.effects.burst(a.kind === Kind.hornet ? 'hit' : 'bite', s.x, s.y + 0.1, s.z, x, 0.7, z, 0.7, big);
      if (hp === 0) this.effects.burst('fall', s.x, s.y, s.z, 0, 1, 0, 1, big);
    }
    if (a.kick) {
      a.kick.step(dt);
      i.sx += a.kick.x;
      i.sy += a.kick.y;
      i.sz += a.kick.z;
    }
    i.hurt = a.flash;
    i.wound = hp > 0 ? clamp((170 - hp) / 155) : s.mode === Mode.down ? 0.8 : 0.5;
    const st = this.guide.step;
    const mine = st?.who === id;
    const foe = this.threats.list.find((q) => q.id === id && q.kind === 'hornet');
    i.rim = 0;
    if (mine) {
      i.rim = 0.75 + 0.35 * Math.sin(this.time * 4.2);
      i.rimK = st!.tone === 1 && a.kind === Kind.hornet ? 0 : 1;
    } else if (foe) {
      i.rim =
        (foe.hot ? 0.8 + 0.4 * Math.sin(this.time * 9) : 0.5) *
        smooth(200, 60, foe.d) *
        (0.3 + 0.7 * smooth(3, 30, foe.d));
      i.rimK = 0;
    }
  }
  /** Dünyadaki ışıklı işaretler: yanıp sönen görev bölgesi, halkalar, ışık sütunu, yol okları, konma nişanı, düşman hâlesi. */
  private signs(_dt: number, inside: number) {
    const E = this.effects;
    const G = this.guide;
    const S = G.step;
    const v = this.pred.view;
    const self = this.net.self;
    const T = this.time;
    const W = this.world;
    const fx = this.fx;
    fx.goalC = undefined;
    if (!self || !this.pred.ready || self.hp <= 0 || self.mode === Mode.dead) return;
    const blink = 0.5 + 0.5 * Math.sin(T * 4.2);
    const out = inside < 0.5;
    const tone = S?.tone === 1 ? RED : S?.tone === 2 ? BLUE : GOLD;
    const busy = self.mode === Mode.held || self.mode === Mode.cling;
    if (S?.p && !busy) {
      const [x, y, z] = S.p;
      const far = G.far;
      const k = G.duty?.k ?? '';
      const rings = k in RINGS && out;
      if (out && S.r > 0 && !rings) {
        fx.goal = [x, y, z, S.r];
        fx.goalC = [
          tone[0],
          tone[1],
          tone[2],
          (S.tone === 1 ? 1.2 : 1) * (0.42 + 0.58 * smooth(S.r * 0.7, S.r * 1.7, far)),
        ];
      } /* bölgenin içindeyken zemin sakinleşir, hedefin kendi işareti yeter */
      if (rings) {
        const g = G.rings();
        g.forEach((q, i) => {
          const a = i === 0 ? 1.15 + 0.5 * blink : 0.32 / i;
          E.ring(
            q[0],
            q[1],
            q[2],
            q[4],
            q[5],
            q[6],
            q[3] * (i === 0 ? 1 + 0.04 * blink : 0.94),
            i === 0 ? GOLD : [1, 0.8, 0.5],
            a,
            T * 0.25,
          );
          if (i === 0) E.halo(q[0], q[1], q[2], q[3] * 0.55, GOLD, 0.28 * blink);
        });
      } else if (out && far > 22) {
        const g = Math.max(W.height(x, z), W.water(x, z));
        const top = S.flower !== undefined || S.who !== undefined ? y : g;
        const w = clamp(far * 0.04, 1.6, 44);
        const a = smooth(22, 48, far) * (0.62 + 0.38 * blink);
        E.beam(x, top, z, 46 + far * 0.4, w, tone, a);
      }
      if (S.who !== undefined)
        E.halo(x, y, z, S.tone === 1 ? 3.4 : 1.9, tone, (0.5 + 0.5 * blink) * smooth(140, 60, far));
      if (S.flower !== undefined && far < 120) {
        const f = W.flowers[S.flower];
        if (f)
          E.aim(
            f.x,
            f.y,
            f.z,
            f.nx,
            f.ny,
            f.nz,
            Math.max(1.6, f.r * 1.15),
            GOLD,
            (0.55 + 0.6 * blink) * smooth(120, 80, far),
          );
      }
      const a = new V3(v.x + v.nx * 0.5, v.y + v.ny * 0.5, v.z + v.nz * 0.5);
      const b = new V3(x, y, z);
      if (out)
        E.trail(a, b, clamp(far * 0.05, 3.2, 7), tone, 0.85, (px, py, pz) => Math.max(py, W.height(px, pz) + 2.4));
      else E.trail(a, b, v.mode === Mode.fly ? 2.4 : 1.15, tone, 0.8, (_x, py) => py);
    }
    const p = this.assist.spot;
    const foe = this.assist.foe;
    if (p && v.mode === Mode.fly && !busy) {
      const on = this.assist.busy === 'land';
      E.aim(
        p.x,
        p.y,
        p.z,
        p.nx,
        p.ny,
        p.nz,
        p.r * (on ? 1.05 : 1) * this.bulk,
        on || p.id === S?.flower ? GOLD : [1, 0.93, 0.76],
        (on ? 1.5 : 0.7) * smooth(52, 30, p.d),
      );
    }
    for (const q of this.threats.list) {
      const near = smooth(q.kind === 'hornet' ? 300 : 110, 40, q.d);
      const a =
        q.kind === 'web'
          ? 0.5
          : q.hot
            ? 0.95 + 0.4 * Math.sin(T * 9)
            : q.kind === 'bee'
              ? q.id === foe?.id
                ? 0.8
                : 0
              : 0.6;
      if (a > 0.01)
        E.halo(
          q.x,
          q.y,
          q.z,
          q.kind === 'web'
            ? 4
            : q.kind === 'frog'
              ? 9
              : q.kind === 'bird'
                ? 12
                : q.kind === 'lizard' || q.kind === 'mantis'
                  ? 7
                  : 2.6 + q.d * 0.012,
          q.kind === 'bee' || q.meek ? GOLD : RED,
          a * near * (0.2 + 0.8 * smooth(5, 26, q.d)),
        );
    } /* yakındaki düşman zaten görülür: hâle onu örtmesin */
    if (foe && !busy)
      E.aim(
        foe.x,
        foe.y,
        foe.z,
        this.cam.cam.pos.x - foe.x,
        this.cam.cam.pos.y - foe.y,
        this.cam.cam.pos.z - foe.z,
        foe.kind === 'bee' || foe.kind === 'ant' || foe.kind === 'moth'
          ? 1.5
          : foe.kind === 'mantis' || foe.kind === 'lizard'
            ? 3.6
            : 2.3,
        RED,
        this.assist.busy === 'foe' ? 1.5 : 0.85,
      );
  }
  /** Kare süresi ölçümü: GPU işi okuma ile beklenir. */
  bench(n: number) {
    const g = gl;
    const px = new Uint8Array(4);
    const sync = () => {
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
    };
    sync();
    const t = performance.now();
    let cpu = 0;
    for (let i = 0; i < n; i++) {
      const a = performance.now();
      this.frame(1 / 60);
      cpu += performance.now() - a;
      sync();
    }
    return {
      ms: +((performance.now() - t) / n).toFixed(2),
      cpu: +(cpu / n).toFixed(2),
      calls: stats.calls,
      mtris: +(stats.tris / 1e6).toFixed(2),
      size: `${this.canvas.width}×${this.canvas.height}`,
    };
  }
  get count() {
    return this.others.size;
  }
  positions() {
    const o: Record<number, number[]> = {};
    for (const [id, a] of this.others) o[id] = [a.s.x, a.s.y, a.s.z];
    return o;
  }
}
