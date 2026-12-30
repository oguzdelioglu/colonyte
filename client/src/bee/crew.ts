// Oyundaki bütün arılar: modelleri yükler, her aktörü canlandırır, uzaklığa göre ayrıntı seçer ve çizer.

import type { UniVal } from '../engine/gl.ts';
import { clamp, damp, smooth } from '../engine/math.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import { Animator, AnimInput, BEE_PLAN, type BodyPlan, type Ground, HORNET_PLAN } from './animator.ts';
import { buildBump, buildModel, buildWing } from './assets.ts';
import { BeeRenderer } from './renderer.ts';
import { BONES, PARAM, ROW } from './rig.ts';

export const SP = { bee: 0, hornet: 1, queen: 2 } as const;
export const QUEEN_PLAN: BodyPlan = { ...BEE_PLAN, scale: 0.47, stride: 0.3 };
const PLANS = [BEE_PLAN, HORNET_PLAN, QUEEN_PLAN];
const FULL_HAIR = 57000;
const LODS = [1, 0.5, 0.2, 0.085];

export class Actor {
  anim: Animator;
  input = new AnimInput();
  sp: number;
  row = new Float32Array(ROW.width * 4);
  private acc = 0;
  px = 0;
  dist = 0;
  seen = false; /** görünürlük: kameranın dibinde ya da görüş hattındayken azalır */
  see = 1;
  private stale = 99;
  constructor(crew: Crew, sp: number, seed: number) {
    this.sp = sp;
    this.anim = new Animator(crew.r.species[sp]!.sk, PLANS[sp]!, seed);
  }
  /** Uzaktakiler seyrek güncellenir; konum yine her kare tazedir. */
  tick(dt: number, time: number, ground: Ground | null, every: number) {
    this.acc += dt;
    if (++this.stale < every) return;
    const i = this.input;
    this.anim.update(i, this.acc, time, i.x, i.y, i.z, this.row, 0, ground);
    this.acc = 0;
    this.stale = 0;
  }
}

export class Crew {
  r: BeeRenderer;
  q: Quality; /** açılış sahnesinin çizicisi de aynı pütür dokusunu kullanır */
  bump: Uint8Array[]; /** kamera kendi arının içinde: çizilmez ama canlı kalır */
  blind = false;
  private n = 0;
  private cam!: Camera;
  private h = 1080;
  private hairWanted = 0;
  hero: Actor | null = null;
  private constructor(r: BeeRenderer, q: Quality, bump: Uint8Array[]) {
    this.r = r;
    this.q = q;
    this.bump = bump;
  }
  static async load(q: Quality, onStep: (done: number, total: number) => void = () => {}, max = 256): Promise<Crew> {
    let done = 0;
    const total = 13;
    const t = <T>(p: Promise<T>) =>
      p.then((v) => {
        onStep(++done, total);
        return v;
      });
    const [w, h] = q.wingTex;
    const low = q.heroLod > 1;
    const hero = Math.min(1, (q.heroHair / FULL_HAIR) * 1.0001);
    const bee = LODS.map((k, i) =>
      low && i < 2
        ? null
        : t(buildModel('bee', { q: low && i === 2 ? 0.26 : k, hair: i === (low ? 2 : 0) ? hero : 0 })),
    );
    const [bump, wf, wh, ...m] = await Promise.all([
      t(buildBump()),
      t(buildWing(false, w, h)),
      t(buildWing(true, w, h)),
      ...bee.map((x) => x ?? Promise.resolve(null)),
      t(buildModel('hornet', { q: low ? 0.26 : 0.5, hair: low ? 0.4 : 1 })),
      t(buildModel('hornet', { q: 0.2, hair: 0 })),
      t(buildModel('hornet', { q: 0.09, hair: 0 })),
      t(buildModel('queen', { q: low ? 0.2 : 0.4, hair: low ? 0.12 : 0.5 })),
      t(buildModel('queen', { q: 0.1, hair: 0 })),
    ]);
    const r = new BeeRenderer(max, bump, false, !q.bump);
    const pad = <T>(a: (T | null)[]) => {
      let last = a.find((x) => x)!;
      return a.map((x) => (last = x ?? last)) as T[];
    };
    r.addSpecies(pad(m.slice(0, 4)), [wf, wh], [w, h], 8, [1, 1, 1]);
    r.addSpecies(
      [m[4]!, m[4]!, m[5]!, m[6]!],
      [wf, wh],
      [w, h],
      99,
      [1.3, 0.62, 0.22],
      [1.16, 0.96, 0.5],
      [0.12, 0.028, 0.008],
    );
    r.addSpecies([m[7]!, m[7]!, m[7]!, m[8]!], [wf, wh], [w, h], 8, [1, 0.95, 0.85], [0.92, 0.95, 0.95]);
    return new Crew(r, q, bump);
  }
  actor(sp: number, seed: number) {
    return new Actor(this, sp, seed);
  }
  begin(cam: Camera, pixelH: number) {
    this.cam = cam;
    this.h = pixelH;
    this.n = 0;
    this.hairWanted = 0;
    this.r.begin();
  }
  /** Aktörü canlandırır; görünüyorsa bu karenin çizim listesine ekler. */
  add(a: Actor, dt: number, time: number, ground: Ground | null) {
    const { cam, r, q } = this;
    const i = a.input;
    const S = PLANS[a.sp]!.scale;
    const x = i.x + i.sx - cam.pos.x;
    const y = i.y + i.sy - cam.pos.y;
    const z = i.z + i.sz - cam.pos.z;
    const d = Math.max(0.3, Math.hypot(x, y, z));
    const px = ((3.6 * S) / d) * (this.h / (2 * Math.tan(cam.fov / 2)));
    a.dist = d;
    a.px = px;
    const clear = a === this.hero ? 1 : this.clear(x, y, z, d, S / 0.4);
    a.see += (clear - a.see) * damp(11, dt);
    if (a.see < 0.03) {
      a.tick(dt, time, ground, 2);
      return;
    }
    a.seen = cam.sees(x, y, z, 3 * S);
    const hero = a === this.hero;
    const shadow = d < 90;
    if (!a.seen && !(shadow && d < 25)) {
      if (hero) a.tick(dt, time, ground, 1);
      return;
    }
    if (hero && this.blind) {
      a.tick(dt, time, ground, 1);
      return;
    }
    if (px < 2.2 || this.n >= r.max) return;
    a.tick(dt, time, ground, hero || px > 70 ? 1 : px > 24 ? 2 : 3);
    const o = this.n * ROW.width * 4;
    const D = r.data;
    D.set(a.row, o);
    for (let b = 0; b < BONES; b++) {
      const k = o + b * 12;
      D[k + 3]! += i.x - cam.pos.x;
      D[k + 7]! += i.y - cam.pos.y;
      D[k + 11]! += i.z - cam.pos.z;
    }
    const alpha = a.see > 0.97 ? 1 : a.see;
    D[o + (ROW.params + PARAM.misc) * 4 + 3] = alpha;
    const lod = px > 430 ? q.heroLod : px > 105 ? 2 : 3;
    const wantHair =
      a.seen && d < q.hairDist * (hero ? 9 : 2.2)
        ? Math.min(
            hero ? q.heroHair : Math.max(q.nearHair, px > 300 ? q.heroHair * 0.5 : 0),
            Math.round(FULL_HAIR * (px / 620) ** 1.7),
          )
        : 0;
    this.hairWanted += wantHair;
    const lx = i.uy * i.fz - i.uz * i.fy;
    const ly = i.uz * i.fx - i.ux * i.fz;
    const lz = i.ux * i.fy - i.uy * i.fx;
    const side = -(x * lx + y * ly + z * lz);
    r.submit({
      row: this.n++,
      sp: a.sp,
      lod,
      hairs: wantHair,
      hairW: 1,
      wings: a.seen ? (px > 330 ? q.wings : px > 120 ? Math.ceil(q.wings * 0.45) : px > 40 ? 3 : 2) : 0,
      side,
      dist: d,
      shadow,
      x,
      y,
      z,
      alpha,
    });
  }
  /** Merceğe değecek kadar yakın arı ve kamerayla kendi arının arasına giren arı görüşü kapatmaz; hayal gibi solar. */
  private clear(x: number, y: number, z: number, d: number, k: number) {
    const near = smooth(1.3 * k, 2.9 * k, d);
    const h = this.hero?.input;
    if (!h || this.blind) return near;
    const c = this.cam.pos;
    const hx = h.x - c.x;
    const hy = h.y - c.y;
    const hz = h.z - c.z;
    const t = (x * hx + y * hy + z * hz) / Math.max(1e-3, hx * hx + hy * hy + hz * hz);
    if (t <= 0 || t > 0.9) return near;
    return (
      near *
      (1 -
        0.88 *
          (1 - smooth(0.5 * k, 1.1 * k, Math.hypot(x - hx * t, y - hy * t, z - hz * t))) *
          (1 - smooth(0.62, 0.88, t)))
    );
  }
  finish() {
    const cap = this.q.heroHair * 2.4;
    const k = Math.min(1, cap / Math.max(1, this.hairWanted));
    for (const d of this.r.draws) {
      const sp = this.r.species[d.sp]!;
      const full = sp.hair?.count ?? 0;
      d.hairs = Math.min(full, Math.floor(d.hairs * k * (full / FULL_HAIR > 0.5 ? 1 : (full / FULL_HAIR) * 1.6)));
      if (d.hairs) d.hairW = clamp(Math.sqrt((d.sp === SP.bee ? FULL_HAIR : full) / d.hairs), 1, 5.5);
    }
    this.r.upload();
  }
  shadow(light: ArrayLike<number>, c: { x: number; y: number; z: number }, radius: number) {
    if (radius > 100) return; /* uzak kademe yalnız büyük cisimler için */
    this.r.drawDepth(light, {
      x: c.x - this.cam.pos.x,
      y: c.y - this.cam.pos.y,
      z: c.z - this.cam.pos.z,
      r: radius * 1.5 + 3,
      min: radius < 10 ? this.q.heroLod : 2,
    });
  }
  opaque(u: Record<string, UniVal>) {
    this.r.drawBodies(u);
    this.r.drawHairs(u);
  }
  transparent(u: Record<string, UniVal>, jitter = 0) {
    this.r.drawFaded(u);
    this.r.drawWings(u, jitter);
  }
}
