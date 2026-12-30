// Takip kamerası. Nereye bakılacağı hep oyuncunundur; kamera yalnız kendi yerini seçer ve arıyı kadrajda tutar.
//  • Yürürken basılan yüzeyin dışında kalır. Bakış arıyı kadrajdan çıkaracak kadar dönerse yumuşakça geri itilir;
//    sınır girdinin kendisine yazılır, böylece ne ölü bölge kalır ne de W tuşu ekrandakinden başka yöne götürür.
//  • Arkada engel varsa önce kenara ya da yukarı kayar, sonra yaklaşır; hiç yer yoksa arının gözünden bakar.
//  • Çiçeğin üstünde tek tek yaprakların eğimine uymaz: arı kenardan dolaşırken görüntü savrulmaz.
//  • Bütün geçişler (konma, kalkış, köşe dönme, hücreden çıkış) süreklidir ve kare süresinden bağımsızdır.

import { Mode } from '../../../shared/actions.ts';
import type { Body } from '../../../shared/move.ts';
import { Hit, Surf, type World } from '../../../shared/world.ts';
import { clamp, damp, lerp, smooth, V3, wrapPi } from '../engine/math.ts';
import { Camera } from '../engine/pipeline.ts';

export interface Look {
  yaw: number;
  pitch: number;
}
/** Durumun uzaklık çarpanı: tutsakken, toptayken, dansta ve ölünce kamera açılır. */
const ROOM: Record<number, number> = { [Mode.held]: 1.4, [Mode.dead]: 1.4, [Mode.cling]: 1.45, [Mode.dance]: 1.5 };
/** Arkası kapalıyken denenen kaymalar (rad): yana, yukarı, tavan altında aşağı. */
const SWING: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.17, 0],
  [-0.17, 0],
  [0.36, 0],
  [-0.36, 0],
  [0, 0.17],
  [0, 0.32],
  [0.2, 0.17],
  [-0.2, 0.17],
  [0, -0.26],
  [0, -0.42],
  [0.24, -0.26],
  [-0.24, -0.26],
];
const RADIUS = 0.28;
const hit = new Hit();
const UP = new V3(0, 1, 0);

export class ChaseCam {
  cam = new Camera(); /** sarsıntı (0..2) */
  shake = 0; /** oyuncunun seçtiği uzaklık ve görüş açısı çarpanları */
  reach = 1;
  wide = 1; /** yükseklik ve omuz kayması (-1..1), takip yumuşaklığı (0..1) */
  high = 0;
  aside = 0;
  soft = 0.5; /** hızlanınca açılma, dönüşte yatma ve darbe payı; 0 kapatır */
  rush = 1;
  bank = 1;
  force = 1; /** kamera bedenin içinde: kendi arın çizilmez */
  hide = false;
  private first = true;
  private t = 0;
  private last = new V3();
  private lag = new V3();
  private n = new V3(0, 1, 0);
  private side = new V3(1, 0, 0);
  private psi = 0;
  private steep = 0;
  private walk = 0;
  private far = 6;
  private dist = 6;
  private room = 1;
  private zoom = 1;
  private fov = 1;
  private a = 0;
  private e = 0;
  private pick = 0;
  private hold = 0;
  private eye = 0;
  private roll = 0;
  private nest = 0;
  private yaw = 0;
  private rate = 0;
  private pitch = 0;
  private tip = 0; /** yerde yürürken bakışa eklenen eğim: çimenin üstünden görülür */
  private dip = 0;
  private back = new V3(0, 0, 1);
  private pivot = new V3();
  /** Arıdan kameraya açık uzaklık. İz arının yanında ince başlar: dar yerde yanındaki duvar engel sayılmaz. Çiçekler görüş hattında zaten açılır. */
  private trace(world: World, o: V3, d: V3, max: number) {
    let t = 0;
    for (let i = 0; i < 36 && t < max; i++) {
      const x = o.x + d.x * t;
      const y = o.y + d.y * t;
      const z = o.z + d.z * t;
      world.nearest(x, y, z, hit, Surf.flower);
      const free = Math.min(hit.d, y - world.water(x, z) + 0.3) - Math.min(RADIUS, 0.05 + t * 0.3);
      if (free < 0.015) return t;
      t += clamp(free * 0.77, 0.02, 7);
    }
    return Math.min(t, max);
  }
  private kick = [0, 0, 0];
  private kv = [0, 0, 0];
  /** Darbe: görüntü yana ve yukarı savrulur, z öne doğru dürter. Yayla geri döner. */
  punch(x: number, y: number, z = 0) {
    const k = this.force;
    this.kv[0]! += x * k;
    this.kv[1]! += y * k;
    this.kv[2]! += z * k;
  }
  /** Sonraki kare yeni bir yerden başlar (doğum, sıçrama). */
  snap() {
    this.first = true;
  }

  update(b: Body, look: Look, dt: number, world: World, scale: number, inside: number, aspect: number) {
    const c = this.cam;
    const k = scale / 0.4;
    /* taşınırken ve topta da havadaymış gibi: basılan yüzey yok */
    const fly = b.mode === Mode.fly || b.mode === Mode.held || b.mode === Mode.cling;
    const cell = b.mode === Mode.cell;
    const still = b.mode === Mode.dead || b.mode === Mode.down;
    const out = cell ? (b.hx < 0 ? -1 : 1) : 0;
    const sp = Math.hypot(b.vx, b.vy, b.vz);
    const P = new V3(b.x + out * 0.9, b.y, b.z);
    const n = this.n;
    /* dik ekran */
    const tall = Math.max(0, 1 - aspect);
    this.t += dt;
    const petal = !fly && !cell && b.tag === Surf.flower;
    const to = fly
      ? UP
      : cell
        ? new V3(out, 0, 0)
        : new V3(b.nx, b.ny + (petal ? 1.2 * smooth(-0.5, 0, b.ny) : 0), b.nz).normalize();
    const fresh = this.first || P.clone().sub(this.last).length() > 10 + 3 * sp * dt;
    if (fresh) {
      this.first = false;
      this.last.copy(P);
      this.lag.set(0, 0, 0);
      n.copy(to);
      this.walk = fly ? 0 : 1;
      this.nest = cell ? 1 : 0;
      this.a = this.e = this.eye = this.rate = this.roll = 0;
      this.yaw = look.yaw;
      this.pitch = look.pitch;
      this.tip = this.dip = 0;
      this.psi = Math.atan2(n.x, n.z);
      this.steep = Math.hypot(n.x, n.z);
    }

    // ---- takip: hedef kare boyunca düz gidiyor sayılır; gecikme kare süresi oynayınca titremez ----
    const r = b.mode === Mode.dance ? 2.2 : lerp(30, 18, this.walk) * 2.6 ** (1 - 2 * this.soft);
    const q = Math.exp(-r * dt);
    const g = dt > 1e-5 ? (1 - q) / (r * dt) : 1;
    this.lag.scale(q).addScaled(P.clone().sub(this.last), -g);
    this.last.copy(P);
    this.walk += ((fly ? 0 : 1) - this.walk) * damp(8, dt);
    this.nest += ((cell ? 1 : 0) - this.nest) * damp(cell ? 12 : 4, dt);
    const m0 = this.nest;
    if (n.dot(to) < -0.9) n.addScaled(this.side, 0.35);
    {
      const ang = Math.acos(clamp(n.dot(to), -1, 1));
      n.lerp(to, Math.min(damp(cell ? 20 : 9, dt), petal && ang > 1e-3 ? (2.4 * dt) / ang : 1)).normalize();
    }
    const w = smooth(0, 1, this.walk);
    const steep = Math.hypot(n.x, n.z);

    // ---- dik yüzeyin çevresinde yürürken bakış yüzeyle birlikte döner ----
    const psi = Math.atan2(n.x, n.z);
    if (!cell) look.yaw += wrapPi(psi - this.psi) * smooth(0.35, 0.8, Math.min(steep, this.steep)) * w;
    this.psi = psi;
    this.steep = steep; /* tepeden ters yüze geçerken (yön bir anda döner) bakış yerinde kalır */
    if (still) {
      const top = b.mode === Mode.dead ? -0.62 : -0.72;
      if (look.pitch > top) look.pitch += (top - look.pitch) * damp(5, dt);
      if (b.mode === Mode.dead) look.yaw += dt * 0.16;
    }

    // ---- bakışın sınırı: arı kadrajın içinde kalsın ----
    const grass = b.mode === Mode.walk && b.tag === Surf.ground ? 0.6 * smooth(0.6, 0.9, b.ny) : 0;
    this.dip += (grass - this.dip) * damp(3.5, dt);
    const pit = () => look.pitch - this.dip * smooth(-1.25, -0.25, look.pitch);
    const f = c.fwd;
    const R = this.side;
    const U = new V3();
    const axes = () => {
      const s = Math.sin(look.yaw);
      const o = Math.cos(look.yaw);
      const p = pit();
      const y = Math.sin(p);
      const z = Math.cos(p);
      f.set(-s * z, y, -o * z);
      R.set(o, 0, -s);
      U.set(s * y, z, o * y);
    };
    axes();
    const halfV = c.fov / 2;
    const halfH = Math.atan(Math.tan(halfV) * aspect);
    const low = lerp(-1.65, lerp(0.06, 0.62, m0), w);
    const nx = n.dot(R);
    const ny = n.dot(U);
    const nl = Math.hypot(nx, ny) || 1;
    const gap = Math.min(this.far, Math.max(this.dist, 1.8 * k));
    const body = (0.58 * k) / gap;
    const mh = clamp(halfH - body, 0.36 * halfH, 0.76 * halfH);
    const mv = clamp(halfV - body, 0.45 * halfV, 0.72 * halfV);
    const most = lerp(1 / Math.hypot(nx / nl / mh, ny / nl / mv) - (0.3 * k * w) / gap, 0.04, m0);
    if (low - Math.asin(clamp(-f.dot(n), -1, 1)) > most) {
      // f·n ≤ -sin(low - most): dik yüzeyde yana, düzde aşağı döndürerek
      const need = Math.sin(low - most);
      const sy = f.y;
      const pt = pit();
      const cy = Math.max(0.05, Math.cos(pt));
      const d = wrapPi(look.yaw - psi);
      const z = (need + n.y * sy) / (Math.max(steep, 1e-3) * cy);
      const over = Math.max(0, Math.abs(d) - Math.acos(clamp(z, -1, 1)));
      const sw = smooth(0.3, 0.8, steep);
      const B = steep * Math.cos(d);
      const p0 = Math.atan2(B, n.y);
      const phi = p0 < -Math.PI / 2 ? p0 + 2 * Math.PI : p0;
      const al = Math.asin(clamp(need / (Math.hypot(n.y, B) || 1), -1, 1));
      const hi = pt - (phi - al);
      const lo2 = phi - Math.PI + al - pt;
      const pw = z > 1 ? 1 : 1 - sw;
      const turn = (x: number) => Math.min(x * damp(12 * clamp(0.45 / halfH, 1, 2.6), dt), 7 * dt);
      look.yaw -= Math.sign(d) * turn(over * sw);
      if (hi > 0) look.pitch -= turn(hi * pw);
      else if (lo2 > 0) look.pitch += turn(lo2 * pw);
      axes();
    }
    look.yaw = wrapPi(look.yaw);
    look.pitch = clamp(look.pitch, -1.5, 1.45);

    // ---- istenen yer: arkada ve biraz yukarıda; yüzeyde alçalınca yüzey boyunca kayar ----
    const s = -f.dot(n);
    const el = Math.asin(clamp(s, -1, 1));
    const ez = (el - low) / 0.07;
    const up = ez > 20 ? el : low + 0.07 * Math.log1p(Math.exp(ez));
    const lift = Math.max(0, up - el) * Math.max(0, n.dot(U));
    const T = new V3(-f.x - n.x * s, -f.y - n.y * s, -f.z - n.z * s);
    const tl = T.length();
    if (tl > 0.06) T.scale(1 / tl);
    else {
      T.copy(this.back).addScaled(n, -this.back.dot(n));
      T.normalize();
    }
    const back = new V3().addScaled(T, Math.cos(up)).addScaled(n, Math.sin(up)).normalize();
    const tilt =
      lerp(lerp(0.15 + 0.03 * smooth(30, 80, sp), 0.12, w) + 0.11 * this.high * clamp(halfV / 0.5, 0.6, 1.2), 0, m0) *
      (1 - smooth(0, 0.28, lift));
    this.room += ((ROOM[b.mode] ?? 1) - this.room) * damp(3, dt);
    this.zoom += (this.reach - this.zoom) * damp(10, dt);
    const want =
      lerp(lerp(lerp(8.3 + 0.8 * this.rush * smooth(20, 85, sp), still ? 8 : 7.6, w), 6.8, inside), 5.2, m0) *
      k *
      this.room *
      this.zoom *
      (1 + tall * lerp(0.2, 0.4, w));
    this.far = fresh ? want : this.far + (want - this.far) * damp(5, dt);
    // yana doğru gecikme kadrajın kenarına yaklaştıkça sıkışır
    const lg = this.lag.clone();
    const lf = lg.dot(f);
    lg.addScaled(f, -lf);
    const ll = lg.length();
    const lm = Math.min(0.17, 0.3 * Math.tan(halfH)) * this.far;
    if (ll > 1e-4) lg.scale((lm * Math.tanh(ll / lm)) / ll);
    lg.addScaled(f, k * Math.tanh(lf / k));
    const A = P.clone().add(lg);
    const V = this.pivot.copy(A).addScaled(n, 0.3 * k * w);
    {
      const v = V.clone().sub(P);
      const l = v.length();
      if (l > 1e-3) {
        const free = this.trace(world, P, v.scale(1 / l), l);
        if (free < l) V.copy(P).addScaled(v, free);
      }
    }

    // ---- engeller ----
    const shoulder = -this.aside * 0.34 * halfH * (1 - m0) * (1 - this.eye);
    const dir = (x: number, y: number) =>
      back
        .clone()
        .addScaled(U, Math.tan(tilt) + Math.tan(y))
        .addScaled(R, Math.tan(x + shoulder))
        .normalize();
    const probe = (d: V3) => this.trace(world, V, d, this.far);
    let ax = 0;
    let ay = 0;
    if (Math.abs(this.a) + Math.abs(this.e) > 0.004 || probe(dir(0, 0)) < this.far * 0.9) {
      // arkası kapalı: en az saparak en çok açılan yön
      let best = -9;
      let at = 0;
      SWING.forEach(([x, y], i) => {
        const g = dir(x, y);
        const z = -g.dot(f);
        if (
          i &&
          (z < 0.2 ||
            Math.abs(Math.atan(g.dot(R) / z)) > 0.72 * halfH ||
            Math.abs(Math.atan(g.dot(U) / z)) > 0.78 * halfV)
        )
          return;
        const u = probe(g) / this.far - 1.9 * (x * x + y * y) + (i === this.pick ? 0.07 : 0);
        if (u > best) {
          best = u;
          at = i;
          ax = x;
          ay = y;
        }
      });
      this.pick = at;
    } else this.pick = 0;
    this.a += (ax - this.a) * damp(6, dt);
    this.e += (ay - this.e) * damp(6, dt);
    const d = dir(this.a, this.e);
    const clear = probe(d);
    // Az sonrası: hareket ve dönüş yönünde hat kapanacaksa kamera şimdiden yaklaşmaya başlar, tek karede sıçramaz.
    const near = Math.min(0.22, (2.5 * k) / (sp + 0.1));
    const O = V.clone();
    O.x += b.vx * near;
    O.y += b.vy * near;
    O.z += b.vz * near;
    const soon =
      !fresh && clear >= this.dist && world.nearest(O.x, O.y, O.z, hit, Surf.flower).d > 0.15
        ? this.trace(
            world,
            O,
            d
              .clone()
              .addScaled(R, clamp(this.rate, -4, 4) * 0.2)
              .addScaled(U, -clamp(this.tip, -4, 4) * 0.2)
              .normalize(),
            this.dist,
          )
        : 1e9;
    // Görüş hattı kapandıysa hızla ama kayarak yaklaşır; kamera cismin içinde kalacaksa beklemez. Açılınca acele etmeden uzaklaşır.
    if (fresh) this.dist = clear;
    else if (clear < this.dist) {
      this.hold = 0.18;
      world.nearest(V.x + d.x * this.dist, V.y + d.y * this.dist, V.z + d.z * this.dist, hit, Surf.flower);
      this.dist = hit.d < RADIUS * 0.8 ? clear : this.dist + (clear - this.dist) * damp(20, dt);
    } else if (soon < this.dist - 0.05) {
      this.hold = 0.18;
      this.dist += (soon - this.dist) * damp(7, dt);
    } else if ((this.hold -= dt) < 0) this.dist += (clear - this.dist) * damp(this.dist < want * 0.75 ? 3 : 6, dt);
    const tight = clear < 1.1 * k ? 1 : clear > 1.45 * k ? 0 : this.eye > 0.5 ? 1 : 0;
    this.eye += (tight - this.eye) * damp(9, dt);
    const D = Math.max(this.dist, 1.05 * k * (1 - this.eye));
    this.back.copy(d);
    c.pos.copy(V).addScaled(d, D);
    if (this.eye > 0.01) c.pos.lerp(A.addScaled(f, 0.6 * k).addScaled(U, 0.16 * k), smooth(0, 1, this.eye));
    c.pos.y = Math.max(c.pos.y, world.height(c.pos.x, c.pos.z) + 0.25, world.water(c.pos.x, c.pos.z) + 0.25);
    world.nearest(c.pos.x, c.pos.y, c.pos.z, hit, Surf.flower);
    if (hit.d < 0.25) {
      const m = 0.25 - hit.d;
      c.pos.x += hit.nx * m;
      c.pos.y += hit.ny * m;
      c.pos.z += hit.nz * m;
    }
    const gx = P.x - c.pos.x;
    const gy = P.y - c.pos.y;
    const gz = P.z - c.pos.z;
    const gd = Math.hypot(gx, gy, gz);
    this.hide = !cell && gd < (this.hide ? 1.05 : 0.9) * k;

    // ---- mercek, yana yatma, sarsıntı ----
    const fov =
      lerp(0.98 + 0.18 * this.rush * smooth(46, 82, sp), lerp(0.86, 0.78, m0) + 0.42 * smooth(0, 0.28, lift), w) *
      this.wide;
    this.fov = fresh ? fov : this.fov + (fov - this.fov) * damp(5, dt);
    c.fov = clamp(this.fov * (1 + tall * lerp(0.32, 0.5, w)), 0.4, 1.9);
    c.near = 0.06;
    c.focus = Math.max(0.5 * k, gx * f.x + gy * f.y + gz * f.z + 0.25 * k);
    c.aperture =
      lerp(lerp(lerp(0.24, 0.12, smooth(5, 45, sp)), 0.42, w), 0.4, inside) *
      clamp((gd / k - 0.6) / 2.6, 0.12, 1); /* burnunun dibindeyken gövde bulanmasın */
    const turn = dt > 1e-5 ? clamp(wrapPi(look.yaw - this.yaw) / dt, -6, 6) : 0;
    this.yaw = look.yaw;
    this.rate += (turn - this.rate) * damp(6, dt);
    this.tip += ((dt > 1e-5 ? clamp((look.pitch - this.pitch) / dt, -6, 6) : 0) - this.tip) * damp(6, dt);
    this.pitch = look.pitch;
    const bank =
      this.bank && fly
        ? this.bank *
          clamp(((b.vx * R.x + b.vz * R.z) / 80) * 0.028 - this.rate * 0.01 * smooth(12, 60, sp), -0.04, 0.04) *
          (1 - inside)
        : 0;
    this.roll += (bank - this.roll) * damp(4, dt);
    c.up.set(0, 1, 0).addScaled(R, this.roll);
    const K = this.kick;
    const V2 = this.kv;
    if (
      Math.abs(K[0]!) + Math.abs(K[1]!) + Math.abs(K[2]!) + Math.abs(V2[0]!) + Math.abs(V2[1]!) + Math.abs(V2[2]!) >
      1e-3
    ) {
      const n = Math.max(1, Math.ceil(dt / 0.012));
      const h = dt / n;
      for (let i = 0; i < n; i++)
        for (let a = 0; a < 3; a++) {
          V2[a]! += (-210 * K[a]! - 19 * V2[a]!) * h;
          K[a]! += V2[a]! * h;
        }
      f.addScaled(R, K[0]!).addScaled(U, K[1]!).normalize();
      c.fov *= 1 - clamp(K[2]!, -0.12, 0.12);
      c.up.addScaled(R, K[0]! * 0.55);
    }
    if (this.shake > 0.001) {
      const s = this.shake;
      const m = s * s * 0.011 + s * 0.007;
      const w = (a: number, b: number) => Math.sin(this.t * a + b) * 0.6 + Math.sin(this.t * a * 1.73 + b * 2.1) * 0.4;
      f.addScaled(R, w(61, 0) * m)
        .addScaled(U, w(73, 1) * m)
        .normalize();
      c.up.addScaled(R, w(49, 4) * m * 1.4);
      c.pos.addScaled(U, w(57, 2) * s * 0.05 * k);
      this.shake *= Math.exp(-6.2 * dt);
    }
  }
}
