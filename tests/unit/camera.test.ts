// Takip kamerası gerçek dünyada, gerçek hareketle sürülür: arı kadrajda kalır, kamera cisimlerin içine girmez, sıçramaz, titremez.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wrapPi } from '../../client/src/engine/math.ts';
import { ChaseCam } from '../../client/src/game/camera.ts';
import { Predictor } from '../../client/src/game/predict.ts';
import { Mode } from '../../shared/actions.ts';
import { Btn, MOVE } from '../../shared/constants.ts';
import { type Body, wishFrom } from '../../shared/move.ts';
import type { SelfState } from '../../shared/protocol.ts';
import { HIVE, Hit, NEST, oakRadius, Surf, treeRadius, World } from '../../shared/world.ts';

const W = new World();
const hit = new Hit();
W.setSeason(1.35);
interface Setup {
  aspect?: number;
  reach?: number;
  fps?: number;
  kind?: number;
}
/** Oyuncu gibi bakan ve yürüyen düzenek: her karede istemcinin yaptığını yapar ve görüntüyü ölçer. */
class Rig {
  pred = new Predictor(W);
  cam = new ChaseCam();
  in = { yaw: 0, pitch: -0.12, fwd: 0, right: 0, btn: 0 };
  o: Required<Setup>;
  private seed = 7;
  private t = 0;
  private was = { yaw: 0, pitch: 0 };
  private rel = [0, 0, 0];
  private at = [0, 0, 0];
  private first = true;
  n = 0;
  out = 0;
  hid = 0;
  inside = 0;
  jump = 0;
  close = 0;
  worst = 0;
  path: number[][] = [];
  constructor(o: Setup) {
    this.o = { aspect: 16 / 9, reach: 1, fps: 60, kind: 0, ...o };
    this.cam.reach = this.o.reach;
    this.pred.ready = true;
    this.b.kind = this.o.kind;
  }
  get b(): Body {
    return this.pred.body;
  }
  private rnd() {
    return (this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  }
  put(x: number, y: number, z: number, mode: number = Mode.fly) {
    const b = this.b;
    const st = MOVE[b.kind]!.stand;
    Object.assign(b, { x, y, z, mode, vx: 0, vy: 0, vz: 0, air: 1, nx: 0, ny: 1, nz: 0 });
    if (mode === Mode.walk) {
      W.nearest(x, y, z, hit);
      const e = hit.d - st;
      Object.assign(b, {
        x: x - hit.nx * e,
        y: y - hit.ny * e,
        z: z - hit.nz * e,
        nx: hit.nx,
        ny: hit.ny,
        nz: hit.nz,
        prim: hit.prim,
        tag: hit.tag,
        ref: hit.ref,
      });
    }
    return this;
  }
  /** Yönü verilmezse yüzeye dönük. */
  look(yaw = Math.atan2(this.b.nx, this.b.nz), pitch = -0.12) {
    this.was = { yaw, pitch };
    this.in.yaw = yaw;
    this.in.pitch = pitch;
    return this;
  }
  move(fwd: number, right = 0, btn = 0) {
    Object.assign(this.in, { fwd, right, btn });
    return this;
  }
  private frame(dt: number) {
    const i = this.in;
    const turned = Math.hypot(wrapPi(i.yaw - this.was.yaw) * Math.cos(i.pitch), i.pitch - this.was.pitch);
    const w = [0, 0, 0];
    this.t += dt;
    this.pred.update(
      dt,
      () => {
        wishFrom(this.b, i.fwd, i.right, (i.btn & Btn.up ? 1 : 0) - (i.btn & Btn.down ? 1 : 0), i.yaw, i.pitch, w);
        return { wx: w[0]!, wy: w[1]!, wz: w[2]!, yaw: i.yaw, pitch: i.pitch, btn: i.btn };
      },
      () => {},
    );
    this.pred.pending.length = 0;
    const v = this.pred.view;
    const c = this.cam.cam;
    const S = MOVE[v.kind]!.scale;
    const k = S / 0.4;
    c.aspect = this.o.aspect;
    this.cam.update(v, i, dt, W, S, Math.max(W.inHive(v.x, v.y, v.z), W.inNest(v.x, v.y, v.z)), c.aspect);
    c.update();
    this.was = { yaw: i.yaw, pitch: i.pitch };
    const bx = v.x + (v.mode === Mode.cell ? Math.sign(v.hx) * 0.9 : 0);
    const p = c.pos;
    const r = [p.x - bx, p.y - v.y, p.z - v.z];
    const far = Math.hypot(...r);
    const step = Math.min(
      Math.hypot(...r.map((q, a) => q - this.rel[a]!)),
      Math.max(
        0,
        Math.hypot(p.x - this.at[0]!, p.y - this.at[1]!, p.z - this.at[2]!) - Math.hypot(v.vx, v.vy, v.vz) * dt,
      ),
    );
    this.rel = r;
    this.at = [p.x, p.y, p.z];
    if (this.first || this.t < 0.6) {
      this.first = false;
      return;
    }
    this.n++;
    const s = c.project(bx, v.y, v.z, 2, 2);
    const nx = s ? s[0] - 1 : 9;
    const ny = s ? 1 - s[1] : 9;
    this.path.push([nx, ny]);
    if (!this.cam.hide && Math.max(Math.abs(nx), Math.abs(ny)) > 0.95) this.out++;
    if (far < 1.4 * k) this.close++;
    const o = [bx + v.nx * 0.3 * k, v.y + v.ny * 0.3 * k, v.z + v.nz * 0.3 * k];
    const e = [p.x - o[0]!, p.y - o[1]!, p.z - o[2]!];
    const L = Math.hypot(...e) || 1;
    if (W.march(o[0]!, o[1]!, o[2]!, e[0]! / L, e[1]! / L, e[2]! / L, L, 0.03, undefined, Surf.flower) < L - 0.2)
      this.hid++;
    W.nearest(p.x, p.y, p.z, hit, Surf.flower);
    if (hit.d < 0.08 || p.y < W.water(p.x, p.z) + 0.1) this.inside++;
    const /* göze görünen, sıçramanın uzaklığa oranıdır */ max =
        (0.085 * Math.max(far / k, 3.5) + 14 * dt) * k * Math.max(1, this.o.reach * 0.8) + turned * far * 1.3;
    this.worst = Math.max(this.worst, step / max);
    if (step > max) this.jump++;
  }
  /** Kare süresi gerçekte olduğu gibi oynar, arada bir kare atlanır. */
  run(sec: number, f: (t: number, dt: number) => void = () => {}) {
    const t0 = this.t;
    while (this.t < t0 + sec) {
      const dt = ((0.75 + 0.5 * this.rnd()) * (this.rnd() < 0.02 ? 2 : 1)) / this.o.fps;
      f(this.t - t0, dt);
      this.frame(dt);
    }
    return this;
  }
  /** Oyuncu çevresine ve yukarı aşağı bakar. */
  gaze(sec: number, rate = 1.2, amp = 1.4) {
    let q = 0;
    return this.run(sec, (t, dt) => {
      const p = amp * Math.sin((t / sec) * Math.PI * 2);
      const i = this.in;
      i.yaw = wrapPi(i.yaw + rate * dt);
      i.pitch = Math.max(-1.5, Math.min(1.45, i.pitch + p - q));
      q = p;
    });
  }
  /** Ardışık karelerde arının ekrandaki ivmesi: 1080p'de piksel. */
  jitter() {
    const p = this.path;
    const a = p
      .slice(2)
      .map((q, i) => Math.hypot(q[0]! - 2 * p[i + 1]![0]! + p[i]![0]!, q[1]! - 2 * p[i + 1]![1]! + p[i]![1]!));
    return Math.sqrt(a.reduce((s, q) => s + q * q, 0) / a.length) * 540;
  }
}

const tree = W.trees.find((t) => !t.pine && t.r > 14 && Math.abs(t.x) < 1700 && Math.abs(t.z) < 1700)!;
const box = (tag: number, i = 0) => W.prims.filter((p) => p.tag === tag)[i]!;
const air = (x: number, z: number, h: number) => [x, W.height(x, z) + h, z] as const;
const trunk = (y: number, a: number, off: number) => {
  const R = treeRadius(tree.r, tree.h, y) + off;
  return [tree.x + Math.cos(a) * R, tree.y + y, tree.z + Math.sin(a) * R] as const;
};
const oak = (y: number, a: number) => {
  const R = oakRadius(y) + 1;
  return [HIVE.x + Math.cos(a) * R, W.hiveY - HIVE.chamberY + y, HIVE.z + Math.sin(a) * R] as const;
};
const comb = (i: number) => {
  const c = W.cell(i);
  return [c[0]! + c[3]! * 0.5, c[1]!, c[2]!] as const;
};
const beside =
  (tag: number, i = 0) =>
  (r: Rig) => {
    const p = box(tag, i);
    const x = p.x1 + 1.5;
    const z = (p.z0 + p.z1) / 2;
    r.put(x, W.height(x, z) + 0.4, z, Mode.walk)
      .look(Math.PI / 2, -0.2)
      .move(1)
      .run(3)
      .gaze(6, 1.2, 0.8);
  };
const land = (r: Rig) => {
  const f = W.flowers.find((q) => q.sp === 3 && !W.prims.find((p) => p.tag === Surf.flower && p.ref === q.id)?.off)!;
  r.put(f.x + 14, f.y + 7, f.z + 14)
    .look(Math.PI / 4, -0.4)
    .move(1)
    .run(0.5)
    .move(1, 0, Btn.use)
    .run(2.2)
    .move(0)
    .gaze(5, 1)
    .move(0, 0, Btn.up)
    .run(0.4)
    .move(0)
    .run(1.2);
};
const SCENES: Record<string, (r: Rig) => void> = {
  'yerde bakış': (r) =>
    r
      .put(210, W.height(210, 120) + 0.4, 120, Mode.walk)
      .look(0.4)
      .move(1)
      .gaze(9),
  'gövdede bakış': (r) =>
    r
      .put(...oak(150, 0.6), Mode.walk)
      .look()
      .move(1)
      .gaze(9),
  'gövde çevresi': (r) =>
    r
      .put(...trunk(60, 0.2, 0.5), Mode.walk)
      .look()
      .move(0, 1, Btn.sprint)
      .run(8),
  'petekte bakış': (r) =>
    r
      .put(...comb(2400), Mode.walk)
      .look()
      .move(0.5)
      .gaze(9),
  'petek kenarı': (r) =>
    r
      .put(...comb(30), Mode.walk)
      .look()
      .move(-1, 0, Btn.sprint)
      .run(5),
  'kovan tavanı': (r) =>
    r
      .put(HIVE.x + 10, W.hiveY + HIVE.hy - 1, HIVE.z + 10, Mode.walk)
      .look(0.3, 0.5)
      .move(0.6)
      .gaze(9),
  'çiçeğe konuş': land,
  'yere kon, kalk': (r) => {
    r.put(...air(210, 120, 12)).look(0.4, -0.5);
    for (let k = 0; k < 3; k++) r.move(1).run(1.4).move(1, 0, Btn.up).run(0.35);
  },
  'gövdeye sırt dönük konuş': (r) =>
    r
      .put(...trunk(50, 1.1, 6))
      .look(Math.atan2(-Math.cos(1.1), -Math.sin(1.1)), -0.1)
      .run(0.8)
      .move(0, 0, Btn.use)
      .run(2)
      .move(0)
      .run(1.2),
  'gövde dibinde dönüş': (r) =>
    r.put(...trunk(40, 2, 2.2)).run(8, (t, dt) => {
      r.in.yaw = wrapPi(r.in.yaw + 1.6 * dt);
      r.in.pitch = 0.25 * Math.sin(t);
      r.in.btn = r.b.mode === Mode.fly ? 0 : Btn.up;
    }),
  'dönerken arkadan gövde': (r) =>
    r.put(...trunk(45, 0.7, 5)).run(8, (t, dt) => {
      r.in.yaw = wrapPi(r.in.yaw + 3.4 * dt);
      r.in.pitch = 0.3 * Math.sin(t * 0.9);
    }),
  'havada bakış': (r) =>
    r
      .put(...air(300, 100, 60))
      .look(0.4, 0)
      .gaze(9),
  'uçarken bakış': (r) =>
    r
      .put(...air(300, 100, 160))
      .look(0.4, 0)
      .move(1)
      .gaze(9, 0.9),
  'hızlı dönüş': (r) =>
    r
      .put(...air(300, 100, 90))
      .look(0, 0)
      .move(1, 0, Btn.sprint)
      .run(6, (t, dt) => {
        if (t % 3 > 1.6 && t % 3 < 2) r.in.yaw = wrapPi(r.in.yaw + 4 * dt);
      }),
  'yana uçuş': (r) =>
    r
      .put(...air(300, 100, 90))
      .look(0, 0)
      .run(4, (t) => {
        r.move(0, t % 2 < 1 ? 1 : -1, Btn.sprint);
      }),
  'gölet üstünde': (r) =>
    r
      .put(950, W.water(950, 800) + 1, 800)
      .look(0, 0)
      .move(0.4)
      .gaze(9, 1.2, 1.1),
  'kovana giriş': (r) => {
    const g = W.gate(40);
    r.put(g[0], g[1] + 1, g[2])
      .look(0, 0)
      .move(0.8)
      .run(2.4, (_t, dt) => {
        r.in.pitch += ((g[1] - r.b.y) * 0.05 - r.in.pitch) * Math.min(1, 4 * dt);
        r.in.yaw += ((r.b.x - g[0]) * 0.08 - r.in.yaw) * Math.min(1, 4 * dt);
      })
      .move(0)
      .run(0.6)
      .run(4, (t, dt) => {
        r.in.yaw = wrapPi(r.in.yaw + (t < 1.6 ? 2 : 0) * dt);
        r.in.fwd = t > 1.7 ? 0.8 : 0;
      });
  },
  'tünelde yürüyüş': (r) => {
    const g = W.gate(-6);
    r.put(g[0], g[1] - 3, g[2], Mode.walk)
      .look(Math.PI, 0)
      .move(0.6)
      .run(3)
      .gaze(5, 1.2, 0.8);
  },
  'kovanda uçuş': (r) =>
    r
      .put(HIVE.x + 12, W.hiveY + 4, HIVE.z + 26)
      .look(0.2, 0)
      .move(0.35)
      .run(8, (t, dt) => {
        r.in.yaw = wrapPi(r.in.yaw + 1.3 * dt);
        r.in.pitch = 0.7 * Math.sin(t * 0.8);
        r.in.btn = r.b.mode === Mode.fly ? 0 : Btn.up;
      }),
  'hücreden çıkış': (r) => {
    const c = W.cell(2400);
    const d = c[3]!;
    r.put(c[0]! - d * 0.5, c[1]!, c[2]!, Mode.cell);
    Object.assign(r.b, { nx: d, ny: 0, hx: d, hy: 0, hz: 0 });
    r.look((d * Math.PI) / 2)
      .run(1.2)
      .put(c[0]! + d * 0.6, c[1]!, c[2]!, Mode.walk)
      .run(2);
  },
  'mantar altı': beside(Surf.shroom),
  'saksı yanı': beside(Surf.pot),
  'taş yanı': beside(Surf.stone, 3),
  'yuva içi': (r) =>
    r
      .put(NEST.x, W.nestY - 12, NEST.z, Mode.walk)
      .look(0.5, -0.2)
      .move(1)
      .gaze(9),
};
/** Sırtını dayayacak yer kalmayınca kamera kaçınılmaz olarak yaklaşır. */
const TIGHT = new Set(['gövdeye sırt dönük konuş', 'gövde dibinde dönüş', 'mantar altı']);
for (const [name, setup] of Object.entries<Setup>({
  masaüstü: {},
  'dik telefon': { aspect: 0.46 },
  'en uzak kamera': { reach: 1.9 },
  'en yakın kamera': { reach: 0.55 },
  'eşek arısı': { kind: 1 },
  '30 kare/sn': { fps: 30 },
})) {
  test(`kamera (${name}): arı kadrajda, görüş açık, sıçrama yok`, () => {
    const bad: string[] = [];
    const pc = (a: number, n: number) => (100 * a) / n;
    for (const [s, f] of Object.entries(SCENES)) {
      const r = new Rig(setup);
      f(r);
      const o = pc(r.out, r.n);
      const h = pc(r.hid, r.n);
      const c = pc(r.close, r.n);
      if (o > 2.5 || h > 0.5 || r.inside || r.jump || c > (TIGHT.has(s) ? 30 : 1))
        bad.push(
          `${s}: kadraj dışı %${o.toFixed(1)}, örtülü %${h.toFixed(1)}, cismin içinde ${r.inside} kare, sıçrama ${r.jump} (en büyük ${r.worst.toFixed(2)}×), yapışık %${c.toFixed(1)}`,
        );
    }
    assert.deepEqual(bad, []);
  });
}
test('kamera: kare süresi oynasa da düz uçuşta arı ekranda titremez', () => {
  const r = new Rig({})
    .put(...air(300, 1200, 120))
    .look(0, 0)
    .move(1, 0, Btn.sprint)
    .run(3);
  r.path.length = 0;
  r.run(4);
  assert.ok(r.jitter() < 0.05, `${r.jitter().toFixed(3)} piksel`);
});
test('kamera: havada bakışa karışmaz, yürürken sınırı girdiye yazar', () => {
  const f = new Rig({}).put(...air(300, 100, 60));
  for (const p of [-1.5, -0.7, 0, 0.8, 1.45]) {
    f.look(1, p).run(0.4);
    assert.ok(Math.abs(f.in.pitch - p) < 1e-9 && Math.abs(f.in.yaw - 1) < 1e-9, `havada ${p} → ${f.in.pitch}`);
  }
  const g = new Rig({})
    .put(210, W.height(210, 120) + 0.4, 120, Mode.walk)
    .look(0.4, 1.45)
    .run(1.5);
  assert.ok(g.in.pitch < 1.2 && g.in.pitch > 0.2, `yerde yukarı bakış ${g.in.pitch}`);
  const y = g.in.yaw;
  g.run(0.5);
  assert.ok(Math.abs(wrapPi(g.in.yaw - y)) < 1e-6);
});
test('kamera: 30 ve 120 karede aynı yerde durur', () => {
  const at = [30, 120].map((fps) => {
    const r = new Rig({ fps })
      .put(...oak(150, 0.6), Mode.walk)
      .look()
      .move(1)
      .run(1.5)
      .move(0)
      .run(1.5);
    const p = r.cam.cam.pos;
    const v = r.pred.view;
    return [p.x - v.x, p.y - v.y, p.z - v.z];
  });
  assert.ok(Math.hypot(...at[0]!.map((q, i) => q - at[1]![i]!)) < 0.25, JSON.stringify(at));
});
test('kamera: taşınırken sunucunun seyrek konumları görüntüyü titretmez', () => {
  const pred = new Predictor(W);
  const cam = new ChaseCam();
  const look = { yaw: 0.3, pitch: -0.2 };
  const at = (t: number) => ({ x: 200 + 45 * t, y: 130 + 4 * Math.sin(t), z: 300 + 14 * Math.sin(t * 0.8) });
  const px: number[] = [];
  let t = 0;
  let next = 0;
  while (t < 5) {
    const dt = (0.8 + 0.4 * ((px.length * 0.618) % 1)) / 60;
    t += dt;
    if (t >= next) {
      pred.reconcile({
        ...at(next),
        vx: 0,
        vy: 0,
        vz: 0,
        kind: 0,
        mode: Mode.held,
        nx: 0,
        ny: 1,
        nz: 0,
        hx: 0,
        hy: 0,
        hz: 1,
        air: 1,
        swim: 0,
        speed: 1,
        windX: 0,
        windZ: 0,
        flags: 1,
        ack: 0,
      } as SelfState);
      next += 1 / 15;
    }
    pred.update(
      dt,
      () => ({ wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 }),
      () => {},
    );
    const v = pred.view;
    cam.update(v, look, dt, W, 0.4, 0, 16 / 9);
    cam.cam.aspect = 16 / 9;
    cam.cam.update();
    px.push(cam.cam.project(v.x, v.y, v.z, 1920, 1080)![0]);
  }
  const q = px.slice(120);
  const a = q.slice(2).map((x, i) => Math.abs(x - 2 * q[i + 1]! + q[i]!));
  const rms = Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
  assert.ok(rms < 3, `${rms.toFixed(1)} piksel`);
});
test('kamera: açılıştaki uzaklık çevreyi gösterir; çimende yukarıdan bakar', () => {
  const far = (r: Rig) => {
    const p = r.cam.cam.pos;
    const v = r.pred.view;
    return Math.hypot(p.x - v.x, p.y - v.y, p.z - v.z);
  };
  const fly = new Rig({})
    .put(...air(300, 100, 90))
    .look(0.4)
    .run(2);
  const comb0 = new Rig({})
    .put(...comb(2400), Mode.walk)
    .look()
    .run(2);
  const ground = new Rig({})
    .put(210, W.height(210, 120) + 0.4, 120, Mode.walk)
    .look(0.4)
    .run(3);
  assert.ok(far(fly) > 7.5 && far(fly) < 10, `uçuş ${far(fly)}`);
  assert.ok(far(comb0) > 6 && far(comb0) < 9, `petek ${far(comb0)}`);
  assert.ok(
    ground.cam.cam.pos.y - ground.pred.view.y > 3.4,
    `yerde yükseklik ${ground.cam.cam.pos.y - ground.pred.view.y}`,
  );
  assert.ok(Math.abs(ground.in.pitch + 0.12) < 0.02, 'yerdeki eğim oyuncunun bakışını değiştirmez');
});
