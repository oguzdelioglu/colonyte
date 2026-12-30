// Katmanlı arı animasyonu: uçuş duruşu + kanat + bacak IK + anten/karın yayları + eylemler.
// Döngü yoktur; her şey hız, ivme, yüzey ve eylemden üretilir ve yaylarla birbirine geçer.

import { Act, Mode } from '../../../shared/actions.ts';
import { clamp, damp, lerp, type Quat, qBasis, qEuler, qMul, qRot, qSlerp, smooth, TAU } from '../engine/math.ts';
import { hoverRoot } from './hover.ts';
import { type LegRest, legRest, solveLeg } from './ik.ts';
import { BONE, legBone, PARAM, Pose, ROW, type Skeleton } from './rig.ts';

/** Dünya noktasını yürünen yüzeye izdüşürür: out = [px,py,pz,nx,ny,nz]. */
export type Ground = (x: number, y: number, z: number, out: number[]) => void;

export interface BodyPlan {
  scale: number;
  stand: number;
  homes: [number, number, number][];
  stride: number;
  wingHz: number;
  hoverPitch: number;
  cruise: number;
}
export const BEE_PLAN: BodyPlan = {
  scale: 0.4,
  stand: 0.95,
  homes: [
    [-0.8, -0.95, 0.66],
    [0.06, -0.95, 1.04],
    [1.0, -0.95, 0.9],
  ],
  stride: 0.33,
  wingHz: 29,
  hoverPitch: -0.27,
  cruise: 45,
};
export const HORNET_PLAN: BodyPlan = {
  scale: 0.74,
  stand: 0.92,
  homes: [
    [-0.92, -0.92, 0.78],
    [0.02, -0.92, 1.2],
    [1.12, -0.92, 1.04],
  ],
  stride: 0.4,
  wingHz: 21,
  hoverPitch: -0.3,
  cruise: 50,
};

/** Kareden kareye oyunun verdiği durum. */
export class AnimInput {
  x = 0;
  y = 0;
  z = 0;
  fx = -1;
  fy = 0;
  fz = 0;
  ux = 0;
  uy = 1;
  uz = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  mode: number = Mode.fly;
  act: number = Act.none;
  actT = 0;
  /** Bakış: gövdeye göre sapma ve eğim (radyan). */ lookYaw = 0;
  lookPitch = 0;
  nectar = 0;
  pollen = 0;
  pollenColor: [number, number, number] = [0.62, 0.33, 0.03];
  dust = 0;
  age = 0;
  wet = 0;
  hurt = 0;
  heat = 0;
  inside = 0;
  wear = 0;
  tint: [number, number, number] = [1, 1, 1]; /** yara 0..1; çevre ışıltısı ve rengi (0 tehlike, 1 dost) */
  wound = 0;
  rim = 0;
  rimK = 0;
  /** Çiçek sallanması gibi, yüzeyle birlikte taşınan kayma. */ sx = 0;
  sy = 0;
  sz = 0;
  /** Tahmini konma süresi (sn); uzaksa büyük. */ ttc = 9;
  id = 0;
}

const Ch = {
  pitch: 0,
  roll: 1,
  yaw: 2,
  lift: 3,
  side: 4,
  headP: 5,
  headY: 6,
  headR: 7,
  mand: 8,
  prob: 9,
  antE: 10,
  antS: 11,
  antC: 12,
  abdP: 13,
  abdC: 14,
  abdY: 15,
  abdX: 16,
  fold: 17,
  amp: 18,
  tilt: 19,
  ground: 20,
  reach: 21,
  tuck: 22,
  sting: 23,
  legF: 24,
  count: 25,
} as const;
const RATE = new Float32Array(Ch.count).fill(14);
RATE[Ch.fold] = 16;
RATE[Ch.ground] = 20;
RATE[Ch.headP] = RATE[Ch.headY] = RATE[Ch.headR] = 18;
RATE[Ch.mand] = 26;
RATE[Ch.prob] = 9;
RATE[Ch.abdP] = 9;
RATE[Ch.abdC] = 11;
RATE[Ch.pitch] = 9;
RATE[Ch.roll] = 10;
RATE[Ch.sting] = 40;
RATE[Ch.amp] = 30;
RATE[Ch.legF] = 12;

interface Foot {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  fx: number;
  fy: number;
  fz: number;
  tx: number;
  ty: number;
  tz: number;
  tnx: number;
  tny: number;
  tnz: number;
  t: number;
}
const vn = (t: number, s: number) =>
  Math.sin(t * 1.7 + s * 5.1) * 0.5 + Math.sin(t * 2.9 + s * 9.7) * 0.3 + Math.sin(t * 6.1 + s * 3.3) * 0.2;

export class Animator {
  pose = new Pose();
  sk: Skeleton;
  plan: BodyPlan;
  legs: LegRest[];
  c = new Float32Array(Ch.count);
  private v = new Float32Array(Ch.count);
  private tg = new Float32Array(Ch.count);
  private feet: Foot[] = [];
  private absLeg = new Float32Array(30 * 4);
  private fk = new Float32Array(20);
  private ikq = new Float32Array(20);
  private stretch = new Float32Array(6);
  private gait = 0;
  private phase = 0;
  private av = [0, 0, 0];
  private lv = [0, 0, 0];
  private yawRate = 0;
  private lastYaw = 0;
  private ant = new Float32Array(12);
  private abdLag = [0, 0, 0, 0];
  private legLag = [0, 0, 0, 0];
  private first = true;
  private planted = false;
  private idle = 0;
  private seed: number;
  root = new Float32Array(16); /** ayak kayması ölçümü (dünya birimi) */
  slip = 0;
  private g = [0, 0, 0, 0, 1, 0];
  constructor(sk: Skeleton, plan: BodyPlan, seed = 0) {
    this.sk = sk;
    this.plan = plan;
    this.legs = legRest(sk);
    this.seed = seed * 12.9898;
    this.phase = (seed * 2.399) % TAU;
    this.c[Ch.amp] = 1;
    for (let i = 0; i < 6; i++)
      this.feet.push({
        x: 0,
        y: 0,
        z: 0,
        nx: 0,
        ny: 1,
        nz: 0,
        fx: 0,
        fy: 0,
        fz: 0,
        tx: 0,
        ty: 0,
        tz: 0,
        tnx: 0,
        tny: 1,
        tnz: 0,
        t: 1,
      });
  }
  reset() {
    this.first = true;
    this.planted = false;
  }

  /** Pozu hesaplar ve data içine (off satır başlangıcı) yazar. cam: çizim merkezi. */
  update(
    i: AnimInput,
    dt: number,
    time: number,
    cx: number,
    cy: number,
    cz: number,
    data: Float32Array,
    off: number,
    ground: Ground | null,
  ) {
    dt = Math.min(dt, 0.05);
    const { c, tg, plan } = this;
    const S = plan.scale;
    const T = time + this.seed;
    const A = i.act;
    const at = i.actT;
    const fly = i.mode === Mode.fly;
    const walk = i.mode === Mode.walk || i.mode === Mode.cell || i.mode === Mode.dance;
    // ---- hız ve ivme, gövde ekseninde ----
    const lx = i.uy * i.fz - i.uz * i.fy;
    const ly = i.uz * i.fx - i.ux * i.fz;
    const lz = i.ux * i.fy - i.uy * i.fx; // sol = yukarı × ileri
    const vf = i.vx * i.fx + i.vy * i.fy + i.vz * i.fz;
    const vl = i.vx * lx + i.vy * ly + i.vz * lz;
    const vu = i.vx * i.ux + i.vy * i.uy + i.vz * i.uz;
    const speed = Math.hypot(i.vx, i.vy, i.vz);
    if (this.first) {
      this.lv = [vf, vl, vu];
      this.lastYaw = Math.atan2(-i.fx, -i.fz);
    }
    if (dt > 0) {
      const k = damp(12, dt);
      this.av[0]! += ((vf - this.lv[0]!) / dt - this.av[0]!) * k;
      this.av[1]! += ((vl - this.lv[1]!) / dt - this.av[1]!) * k;
      this.av[2]! += ((vu - this.lv[2]!) / dt - this.av[2]!) * k;
      this.lv = [vf, vl, vu];
      const yaw = Math.atan2(-i.fx, -i.fz);
      let dy = yaw - this.lastYaw;
      dy -= Math.round(dy / TAU) * TAU;
      this.lastYaw = yaw;
      this.yawRate += (clamp(dy / dt, -9, 9) - this.yawRate) * damp(14, dt);
    }
    const af = clamp(this.av[0]! / 260, -1, 1);
    const al = clamp(this.av[1]! / 260, -1, 1);
    const run = clamp(vf / plan.cruise, -0.6, 1.7);
    const sp = clamp(speed / plan.cruise, 0, 1.6);

    // ---- hedef kanallar ----
    tg.fill(0);
    let shake = 0;
    let pump = 0.35;
    let pumpHz = 1.1;
    let antBusy = 0.5;
    let buzz = 0;
    let waggle = 0;
    let scrab = 0;
    let waveL = 0;
    let rub = 0;
    let curlLegs = 0;
    let raiseFront = 0;
    let flail = 0;
    tg[Ch.antE] = 0;
    tg[Ch.antS] = 0;
    if (fly) {
      const land = smooth(0.42, 0.06, i.ttc);
      tg[Ch.pitch] =
        plan.hoverPitch +
        0.31 * smooth(0, 1, run) +
        0.1 * smooth(1, 1.7, run) -
        0.16 * smooth(0, -0.5, run) +
        0.4 * Math.max(0, af) -
        0.55 * Math.max(0, -af) -
        clamp(vu / 90, -0.35, 0.35) * 0.45 -
        0.34 * land;
      tg[Ch.roll] = clamp(al * 0.95 + this.yawRate * 0.17 * (0.35 + sp), -1.05, 1.05) + clamp(vl / 60, -0.4, 0.4) * 0.5;
      tg[Ch.amp] = clamp(1 + 0.12 * Math.abs(af) + 0.1 * clamp(vu / 40, -1, 1), 0.8, 1.25);
      tg[Ch.tilt] = clamp(run * 0.42, -0.35, 0.6);
      tg[Ch.tuck] = smooth(0.1, 0.9, sp) * (1 - land);
      tg[Ch.reach] = land;
      tg[Ch.antE] = 0.12 * sp - 0.25 * land;
      tg[Ch.antS] = -0.1 * sp;
      tg[Ch.abdP] = 0.1 * smooth(0.2, 1, run) - 0.05;
      tg[Ch.abdC] = -0.02 - 0.03 * land;
      antBusy = 0.25;
      pump = 0.5;
      pumpHz = 2.6;
    } else if (walk) {
      tg[Ch.fold] = 1;
      tg[Ch.ground] = 1;
      tg[Ch.pitch] = -0.05;
      tg[Ch.abdP] = 0.03;
      tg[Ch.abdC] = -0.015;
      antBusy = 1 + 0.6 * smooth(0.5, 4, speed);
      tg[Ch.antE] = 0.3;
      pump = 0.45;
      pumpHz = 1.5;
      tg[Ch.headP] = -0.05;
    } else if (i.mode === Mode.held) {
      tg[Ch.fold] = 0.3;
      tg[Ch.pitch] = -0.2;
      flail = 1;
      buzz = 0.6;
    } else if (i.mode === Mode.down) {
      tg[Ch.roll] = 1.9 * (this.seed % 2 > 1 ? 1 : -1);
      tg[Ch.fold] = 0.62;
      tg[Ch.lift] = -0.42;
      curlLegs = 0.55;
      flail = 0.28 * smooth(0.2, 0.7, vn(T * 0.9, 1));
      tg[Ch.antE] = 0.5;
      pump = 1;
      pumpHz = 0.9;
    } else if (i.mode === Mode.dead) {
      tg[Ch.roll] = 2.9;
      tg[Ch.fold] = 0.8;
      tg[Ch.lift] = -0.5;
      curlLegs = 1;
      tg[Ch.antE] = 0.7;
      tg[Ch.antS] = 0.3;
      pump = 0;
      tg[Ch.abdC] = -0.13;
      tg[Ch.prob] = 0.35;
      antBusy = 0;
    } else if (i.mode === Mode.cling) {
      tg[Ch.fold] = 1;
      tg[Ch.ground] = 1;
      tg[Ch.pitch] = 0.05;
      shake = 0.012;
      pump = 1.4;
      pumpHz = 7;
      tg[Ch.lift] = -0.34;
      tg[Ch.mand] = 0.6;
      tg[Ch.headP] = 0.3;
      tg[Ch.abdC] = -0.08;
    }

    // ağır yaralı: baş ve anten düşer, karın sarkar, soluk hızlanır; uçarken yalpalar
    const wd = smooth(0.45, 0.95, i.wound);
    if (wd > 0 && (fly || walk)) {
      tg[Ch.antE]! += 0.4 * wd;
      tg[Ch.headP]! += 0.16 * wd;
      tg[Ch.abdP]! -= 0.1 * wd;
      pump += 0.7 * wd;
      pumpHz += 1.6 * wd;
      tg[Ch.fold]! *= 1 - 0.22 * wd;
      if (fly) {
        tg[Ch.roll]! += 0.17 * wd * vn(T * 1.5, 3);
        tg[Ch.pitch]! -= 0.07 * wd;
      } else tg[Ch.lift]! -= 0.1 * wd;
    }

    // ---- eylemler ----
    switch (A) {
      case Act.drink:
      case Act.nurse:
        tg[Ch.pitch] += 0.2;
        tg[Ch.headP] = 0.42 + 0.05 * Math.sin(T * 17);
        tg[Ch.prob] = 1;
        tg[Ch.antE] = 0.75;
        tg[Ch.antS] = 0.25;
        pump = 1.5;
        pumpHz = 2.7;
        tg[Ch.lift] = -0.06;
        antBusy = 0.6;
        break;
      case Act.pollen:
        tg[Ch.pitch] += 0.16 + 0.1 * Math.sin(T * 3.1);
        tg[Ch.yaw] = 0.35 * Math.sin(T * 2.3);
        tg[Ch.headP] = 0.3;
        tg[Ch.mand] = 0.5;
        scrab = 1;
        tg[Ch.lift] = -0.16;
        buzz = smooth(0.1, 0.6, Math.sin(T * 1.9));
        shake = 0.02 * buzz;
        tg[Ch.fold] = 1 - 0.35 * buzz;
        antBusy = 1.4;
        break;
      case Act.pack:
        rub = 1;
        tg[Ch.headP] = 0.25 * Math.sin(T * 6);
        tg[Ch.tuck] = 0;
        break;
      case Act.groom:
        waveL = 1;
        tg[Ch.pitch] = -0.13;
        tg[Ch.headP] = 0.3;
        antBusy = 0.2;
        break;
      case Act.sting: {
        const w = smooth(0, 0.12, at) * smooth(0.62, 0.36, at);
        const hit = smooth(0.1, 0.2, at) * smooth(0.5, 0.32, at);
        tg[Ch.abdC] = -0.4 * w;
        tg[Ch.abdP] = -0.42 * w;
        tg[Ch.pitch] = lerp(tg[Ch.pitch]!, -0.62, w);
        tg[Ch.sting] = hit;
        tg[Ch.reach] = w;
        tg[Ch.mand] = w;
        break;
      }
      case Act.bite: {
        const w = Math.sin(clamp(at / 0.34) * Math.PI);
        tg[Ch.mand] = at < 0.16 ? 1.4 : 0;
        tg[Ch.headP] = -0.2 + 0.5 * w;
        tg[Ch.pitch] += 0.2 * w;
        tg[Ch.reach] = w;
        break;
      }
      case Act.waggle:
        waggle = 1;
        buzz = 0.75;
        tg[Ch.fold] = 0.72;
        tg[Ch.abdP] = 0.1;
        tg[Ch.pitch] = 0.02;
        tg[Ch.lift] = -0.06;
        tg[Ch.antE] = 0.05;
        break;
      case Act.fan:
        tg[Ch.fold] = 0;
        tg[Ch.amp] = 0.86;
        tg[Ch.pitch] = 0.13;
        tg[Ch.tilt] = 0.5;
        tg[Ch.abdP] = 0.14;
        tg[Ch.abdC] = 0.02;
        shake = 0.006;
        tg[Ch.lift] = -0.1;
        tg[Ch.antE] = 0.25;
        pump = 1.2;
        pumpHz = 4;
        antBusy = 0.2;
        break;
      case Act.shiver:
        shake = 0.011;
        pump = 1.6;
        pumpHz = 5.5;
        tg[Ch.lift] = -0.14;
        tg[Ch.antE] = 0.55;
        antBusy = 0.2;
        buzz = 0.12;
        break;
      case Act.feed:
        tg[Ch.pitch] = -0.16;
        tg[Ch.headP] = -0.12;
        tg[Ch.prob] = 0.72;
        tg[Ch.mand] = 0.75;
        tg[Ch.antE] = 0.12;
        antBusy = 2.4;
        pump = 1;
        pumpHz = 2.2;
        break;
      case Act.build:
        tg[Ch.headP] = 0.34 + 0.1 * Math.sin(T * 8.3);
        tg[Ch.mand] = 0.55 + 0.55 * Math.sin(T * 21);
        tg[Ch.headR] = 0.14 * Math.sin(T * 3.7);
        tg[Ch.pitch] = 0.1;
        waveL = 0.55;
        break;
      case Act.clean:
        tg[Ch.pitch] = 0.34;
        tg[Ch.headP] = 0.45 + 0.12 * Math.sin(T * 9);
        tg[Ch.headY] = 0.3 * Math.sin(T * 5.1);
        tg[Ch.mand] = 0.4 + 0.4 * Math.sin(T * 16);
        tg[Ch.lift] = -0.1;
        scrab = 0.45;
        break;
      case Act.emerge:
        tg[Ch.headP] = 0.1 * Math.sin(T * 5);
        tg[Ch.headY] = 0.35 * Math.sin(T * 3.3);
        tg[Ch.mand] = 0.5 + 0.5 * Math.sin(T * 13);
        tg[Ch.yaw] = 0.16 * Math.sin(T * 4.1);
        scrab = 0.6;
        break;
      case Act.guard:
        tg[Ch.pitch] = -0.44;
        raiseFront = 1;
        tg[Ch.mand] = 0.95;
        tg[Ch.antE] = -0.15;
        tg[Ch.antS] = 0.1;
        antBusy = 0.7;
        tg[Ch.fold] = 0.86;
        tg[Ch.headP] = 0.2;
        buzz = 0.1;
        break;
      case Act.struggle:
        flail = 1.15;
        buzz = 0.9;
        tg[Ch.abdC] = -0.22 * Math.max(0, Math.sin(T * 5));
        break;
      case Act.sleep:
        tg[Ch.lift] = -0.3;
        tg[Ch.headP] = 0.34;
        tg[Ch.antE] = 1.05;
        tg[Ch.antS] = 0.15;
        antBusy = 0.04;
        pump = 0.9;
        pumpHz = 0.45;
        tg[Ch.abdP] = -0.06;
        tg[Ch.pitch] = 0.02;
        break;
      case Act.sniff:
        tg[Ch.antE] = 0.22;
        antBusy = 2.6;
        tg[Ch.headP] = 0.12 * Math.sin(T * 4);
        tg[Ch.pitch] = -0.1;
        break;
      case Act.hawk:
        tg[Ch.pitch] = plan.hoverPitch - 0.08;
        tg[Ch.mand] = 0.7;
        tg[Ch.reach] = 0.55;
        break;
      case Act.lay: {
        const w = smooth(0.2, 1, at) * smooth(3.4, 2.7, at);
        tg[Ch.pitch] = -0.34 * w;
        tg[Ch.lift] = 0.1 * w;
        tg[Ch.abdP] = -0.75 * w;
        tg[Ch.abdC] = -0.24 * w;
        antBusy = 0.3;
        pump = 1;
        pumpHz = 1.6;
        break;
      }
      case Act.carry:
        tg[Ch.mand] = 0.35;
        tg[Ch.headP] += 0.12;
        break;
      default:
        if (walk && speed < 0.25) {
          this.idle += dt;
          const k = (this.idle + this.seed) % 11;
          if (this.idle > 3 && k > 7.6 && k < 10.4) {
            waveL = 1;
            tg[Ch.headP] = 0.28;
            tg[Ch.pitch] = -0.1;
            antBusy = 0.3;
          }
        } else this.idle = 0;
    }
    tg[Ch.headY]! += clamp(i.lookYaw, -0.6, 0.6);
    tg[Ch.headP]! -= clamp(i.lookPitch, -0.5, 0.5) * 0.7;

    // ---- yaylar (kritik sönümlü) ----
    if (this.first) {
      c.set(tg);
      this.v.fill(0);
      this.first = false;
    } else
      for (let k = 0; k < Ch.count; k++) {
        const w = RATE[k]!;
        const e = c[k]! - tg[k]!;
        const d = Math.exp(-w * dt);
        const j = (this.v[k]! + w * e) * dt;
        this.v[k] = (this.v[k]! - w * j) * d;
        c[k] = tg[k]! + (e + j) * d;
      }

    // ---- kök duruşu ----
    const hov = fly ? 1 - smooth(0.05, 0.5, sp) : 0;
    const h = hoverRoot(T);
    const wg = waggle * Math.sin(T * TAU * 13);
    const jit = shake ? Math.sin(T * 211) * shake : 0;
    const rx = c[Ch.roll]! + hov * h[3] + (flail ? flail * 0.5 * vn(T * 5, 2) : 0);
    const ry = c[Ch.yaw]! + hov * h[4] + wg * 0.17 + (flail ? flail * 0.6 * vn(T * 4.3, 5) : 0);
    const rz = c[Ch.pitch]! + hov * (h[5] + 0.27) + (flail ? flail * 0.45 * vn(T * 5.7, 8) : 0) + jit * 0.5;
    const gs = walk ? smooth(0.2, 1.5, speed) : 0;
    const ph = this.gait * TAU;
    const ox = hov * h[0];
    const oy =
      hov * h[1] +
      c[Ch.lift]! * (walk || i.mode === Mode.cling || i.mode === Mode.down || i.mode === Mode.dead ? 1 : 0) +
      gs * 0.018 * Math.sin(2 * ph) +
      jit;
    const oz = hov * h[2] + c[Ch.side]! + wg * 0.07 + gs * 0.03 * Math.sin(ph);
    const q0 = qBasis(-i.fx, -i.fy, -i.fz, i.ux, i.uy, i.uz, lx, ly, lz);
    const qr = qMul(q0, qEuler(rx, ry + gs * 0.05 * Math.sin(ph + 0.6), rz));
    const o3 = qRot(q0, ox * S, oy * S, oz * S);
    const px = i.x + i.sx + o3[0]!;
    const py = i.y + i.sy + o3[1]!;
    const pz = i.z + i.sz + o3[2]!;
    this.rootMat(qr, px - cx, py - cy, pz - cz);

    // ---- gövde kemikleri ----
    const P = this.pose;
    P.reset();
    const abd = this.abdLag;
    const k1 = damp(10, dt);
    abd[0]! += (clamp(-this.yawRate * 0.055, -0.3, 0.3) - abd[0]!) * k1;
    abd[1]! += (clamp(this.av[2]! / 1500, -0.16, 0.16) + clamp(af * 0.1, -0.1, 0.1) - abd[1]!) * k1;
    const br = Math.sin(T * TAU * pumpHz) * pump;
    P.rot(
      BONE.abd,
      qEuler(
        0,
        c[Ch.abdY]! + abd[0]! * 0.5 + wg * 0.12,
        c[Ch.abdP]! - (fly ? 0 : 0.02) + abd[1]! + hov * 0.03 * Math.sin(T * 2.6 + 0.2),
      ),
    );
    for (let k = 1; k < 6; k++) {
      P.rot(
        BONE.abd + k,
        qEuler(0, abd[0]! * 0.16 + waggle * 0.085 * Math.sin(T * TAU * 13 - k * 0.5), c[Ch.abdC]! + abd[1]! * 0.12),
      );
      P.move(BONE.abd + k, br * 0.0065 + c[Ch.abdX]! * 0.01, 0, 0);
    }
    P.move(BONE.sting, c[Ch.sting]! * 0.2, -c[Ch.sting]! * 0.07, 0);
    const hs = fly ? 0.55 : 0.15; // baş bakışı sabitler: gövde yatışını kısmen geri alır
    P.rot(
      BONE.head,
      qEuler(
        -rx * hs + c[Ch.headR]! + 0.03 * vn(T * 0.7, 4),
        c[Ch.headY]! + 0.07 * vn(T * 0.8, 1) * (1 + gs),
        0.05 + (fly ? -rz * 0.62 : 0) + c[Ch.headP]! + 0.03 * vn(T * 0.9, 2),
      ),
    );
    P.rot(BONE.mandL, qEuler(-0.42 * c[Ch.mand]!, 0, 0));
    P.rot(BONE.mandR, qEuler(0.42 * c[Ch.mand]!, 0, 0));
    const pb = c[Ch.prob]!;
    const lick = pb * 0.09 * Math.sin(T * 15);
    P.rot(BONE.prob, qEuler(0, 0, -0.5 * pb));
    P.rot(BONE.prob + 1, qEuler(0, 0, -0.72 * pb + lick));
    P.rot(BONE.prob + 2, qEuler(0, 0, -0.5 * pb - lick));
    P.move(BONE.prob, 0, -0.06 * pb, 0);
    this.antennae(P, T, dt, antBusy, waveL, af, sp);
    const load = 0.35 + 0.95 * Math.cbrt(clamp(i.pollen));
    for (const b of [BONE.pollenL, BONE.pollenR]) P.s[b] = i.pollen > 0.01 ? load : 0.001;

    // ---- bacaklar ----
    this.legsUpdate(i, dt, T, ground, qr, px, py, pz, {
      speed,
      vf,
      vl,
      scrab,
      waveL,
      rub,
      curl: curlLegs,
      raiseFront,
      flail,
      walk: walk || i.mode === Mode.cling,
      sp,
    });
    P.solve(this.sk, this.root, S, data, off, this.absLeg);
    if (this.planted && walk && ground) this.measureSlip(data, off, cx, cy, cz);

    // ---- kanatlar ve parametreler ----
    const hz = plan.wingHz * (fly ? 0.92 + 0.16 * sp + 0.1 * Math.max(0, af) : A === Act.fan ? 1.15 : 1.4);
    const wingOn = fly || A === Act.fan ? 1 : buzz;
    this.phase = (this.phase + TAU * hz * dt) % TAU;
    const asym = clamp(-this.yawRate * 0.05 - c[Ch.roll]! * 0.05, -0.22, 0.22);
    const prm = off + ROW.params * 4;
    const set = (k: number, a: number, b: number, d: number, e: number) => {
      const o = prm + k * 4;
      data[o] = a;
      data[o + 1] = b;
      data[o + 2] = d;
      data[o + 3] = e;
    };
    set(PARAM.body, S, 1, clamp(i.age), clamp(i.wet));
    // hava akımı: gövde uzayında, hızın tersi yönünde
    const k2 = 0.62 / plan.cruise;
    set(PARAM.air, clamp(vf * k2, -0.4, 1.1), clamp(-vu * k2, -0.6, 0.6), clamp(-vl * k2, -0.6, 0.6), i.inside);
    set(PARAM.dust, i.pollenColor[0], i.pollenColor[1], i.pollenColor[2], clamp(i.dust));
    set(PARAM.tint, i.tint[0], i.tint[1], i.tint[2], i.hurt);
    const fold = clamp(c[Ch.fold]! + (buzz && !fly ? 0.05 * Math.sin(T * 9) * buzz : 0));
    const amp = fly || A === Act.fan ? c[Ch.amp]! : 0.2 + 0.4 * wingOn;
    set(
      PARAM.wing,
      this.phase,
      fold > 0.97 && buzz < 0.05 ? 0 : lerp(2.6, 1.2, fold),
      fold * (1 - 0.28 * buzz * (fly ? 0 : 1)),
      amp,
    );
    set(PARAM.wing2, 1 + asym, 1 - asym, c[Ch.tilt]!, clamp(i.wear));
    const m = Math.max(...i.pollenColor);
    set(PARAM.basket, m > 0 ? 1 : 0, i.pollenColor[0], i.pollenColor[1], i.pollenColor[2]);
    set(PARAM.misc, clamp(i.nectar), clamp(i.heat), i.id, 1);
    set(PARAM.ext, clamp(i.wound), i.rim, i.rimK, 0);
  }

  private rootMat(q: ArrayLike<number>, x: number, y: number, z: number) {
    const m = this.root;
    const [a, b, c, d] = [q[0]!, q[1]!, q[2]!, q[3]!];
    m[0] = 1 - 2 * (b * b + c * c);
    m[1] = 2 * (a * b + c * d);
    m[2] = 2 * (a * c - b * d);
    m[4] = 2 * (a * b - c * d);
    m[5] = 1 - 2 * (a * a + c * c);
    m[6] = 2 * (b * c + a * d);
    m[8] = 2 * (a * c + b * d);
    m[9] = 2 * (b * c - a * d);
    m[10] = 1 - 2 * (a * a + b * b);
    m[3] = m[7] = m[11] = 0;
    m[12] = x;
    m[13] = y;
    m[14] = z;
    m[15] = 1;
  }

  /** Yaylı antenler: baş ivmesiyle savrulur, yürürken yeri yoklar. */
  private antennae(P: Pose, T: number, dt: number, busy: number, wave: number, af: number, sp: number) {
    const a = this.ant;
    const c = this.c;
    for (let k = 0; k < 2; k++) {
      const s = k ? -1 : 1;
      const o = k * 6;
      const tap = busy * 0.2;
      const grab = wave * smooth(0.1, 0.5, Math.sin(T * 2.6 + k * Math.PI));
      const e = c[Ch.antE]! + tap * vn(T * (1.3 + busy * 0.9), k * 7 + 1) + 0.7 * grab;
      const w = c[Ch.antS]! + 0.08 + tap * 0.9 * vn(T * (1.1 + busy * 0.7), k * 7 + 3) - 0.15 * grab;
      const u = c[Ch.antC]! + tap * 1.3 * vn(T * (1.9 + busy), k * 7 + 5) + 0.35 * grab + 0.1 * sp;
      const push = [-af * 0.5, 0, -af * 0.7];
      [e + push[0]!, w, u + push[2]!].forEach((t, j) => {
        const x = o + j;
        const v = o + j + 3;
        if (j < 3) {
          a[v]! += ((t - a[x]!) * 520 - a[v]! * 24) * dt;
          a[x]! += a[v]! * dt;
        }
      });
      const b = k ? BONE.antR : BONE.antL;
      P.rot(b, qEuler(0, s * a[o + 1]!, a[o]!));
      P.rot(b + 1, qEuler(0, s * a[o + 1]! * 0.5, a[o + 2]! * 0.6));
      P.rot(b + 2, qEuler(0, s * a[o + 1]! * 0.3, a[o + 2]! * 0.75));
    }
  }

  private legsUpdate(
    i: AnimInput,
    dt: number,
    T: number,
    ground: Ground | null,
    qr: Quat,
    px: number,
    py: number,
    pz: number,
    o: {
      speed: number;
      vf: number;
      vl: number;
      scrab: number;
      waveL: number;
      rub: number;
      curl: number;
      raiseFront: number;
      flail: number;
      walk: boolean;
      sp: number;
    },
  ) {
    const { c, plan, feet } = this;
    const S = plan.scale;
    const inv: Quat = [-qr[0], -qr[1], -qr[2], qr[3]];
    const g = this.g;
    const lag = this.legLag;
    const reach = c[Ch.reach]!;
    const tuck = c[Ch.tuck]!;
    // Havada bacaklar hava direnciyle geriye savrulur (az sönümlü yay).
    const tz = clamp(o.vf / plan.cruise, -0.5, 1.5) * 0.36;
    const tx = clamp(o.vl / plan.cruise, -1, 1) * 0.3;
    lag[2]! += ((tz - lag[0]!) * 150 - lag[2]! * 13) * dt;
    lag[0]! += lag[2]! * dt;
    lag[3]! += ((tx - lag[1]!) * 150 - lag[3]! * 13) * dt;
    lag[1]! += lag[3]! * dt;
    const onGround = o.walk && ground;
    const gw = onGround ? c[Ch.ground]! : c[Ch.ground]! * 0.6;
    if (!onGround) this.planted = false;
    else if (!this.planted) {
      this.planted = true;
      for (let l = 0; l < 6; l++) {
        const f = feet[l]!;
        this.home(i, l, 0, 0, ground!);
        f.x = f.fx = g[0]! - i.sx;
        f.y = f.fy = g[1]! - i.sy;
        f.z = f.fz = g[2]! - i.sz;
        f.nx = g[3]!;
        f.ny = g[4]!;
        f.nz = g[5]!;
        f.t = 1;
      }
    }
    // Üçlü yürüyüş: A = sol ön, sağ orta, sol arka; B = diğerleri.
    const stance = plan.stride * 2 * S;
    const moving = o.speed > 0.15;
    const dpos = o.speed * dt;
    if (onGround) this.gait = (this.gait + dpos / (stance * 2)) % 1;
    for (let l = 0; l < 6; l++) {
      const f = feet[l]!;
      const side = l < 3 ? 1 : -1;
      const pair = l % 3;
      const grpA = l === 0 || l === 4 || l === 2;
      let w = gw;
      if (onGround) {
        const u = (this.gait + (grpA ? 0 : 0.5)) % 1;
        const swing = moving && u < 0.5;
        if (f.t >= 1) {
          // yerde: ne zaman kalkacak?
          this.home(i, l, 0, 0, null);
          const e = Math.hypot(g[0]! - f.x - i.sx, g[1]! - f.y - i.sy, g[2]! - f.z - i.sz);
          const others = feet.some((q, k) => k !== l && q.t < 1 && (k === 0 || k === 4 || k === 2) !== grpA);
          if (
            this.stretch[l]! > 0.945 ||
            (swing && e > stance * 0.18 && u < 0.3) ||
            (e > stance * (moving ? 0.95 : 0.4) && !others)
          ) {
            f.t = 0;
            f.fx = f.x;
            f.fy = f.y;
            f.fz = f.z;
          }
        }
        if (f.t < 1) {
          const dur = moving ? clamp(stance / Math.max(o.speed, 0.5), 0.045, 0.16) : 0.14;
          f.t = Math.min(1, f.t + dt / dur);
          const lead = moving ? (stance * [0.24, 0.42, 0.6][pair]!) / Math.max(o.speed, 0.01) : 0;
          this.home(i, l, i.vx * lead, i.vz * lead, ground!, i.vy * lead);
          f.tx = g[0]! - i.sx;
          f.ty = g[1]! - i.sy;
          f.tz = g[2]! - i.sz;
          f.tnx = g[3]!;
          f.tny = g[4]!;
          f.tnz = g[5]!;
          const e = f.t * f.t * (3 - 2 * f.t);
          const hgt = Math.sin(f.t * Math.PI) * 0.3 * S;
          f.x = lerp(f.fx, f.tx, e) + i.ux * hgt;
          f.y = lerp(f.fy, f.ty, e) + i.uy * hgt;
          f.z = lerp(f.fz, f.tz, e) + i.uz * hgt;
          if (f.t >= 1) {
            f.x = f.tx;
            f.y = f.ty;
            f.z = f.tz;
            f.nx = f.tnx;
            f.ny = f.tny;
            f.nz = f.tnz;
          }
        }
      }
      // ---- FK duruşu: asılı kalma, seyir, konma, savrulma ----
      const tr = lag[0]! + 0.04 * vn(T * 1.3, l);
      const sx = -side * (0.05 * vn(T * 1.1, l + 9)) + lag[1]!;
      const F = o.flail;
      const n = (k: number) => F * vn(T * 5.5, l * 3 + k);
      const R = o.rub * Math.sin(T * 16 + (side > 0 ? 0 : Math.PI));
      const curl = o.curl;
      let cz = tr * [1.15, 1.0, 0.85][pair]! - reach * [0.95, 0.42, 0.1][pair]! + n(0) * 0.9;
      let cxr = sx - side * (reach * 0.35 + F * 0.3 * n(4));
      let fz = tuck * [0.3, 0.16, 0.1][pair]! + n(1) * 0.7;
      let bz = tuck * [0.85, 0.42, 0.22][pair]! - reach * [0.7, 0.25, 0.1][pair]! + n(2) * 0.8;
      let sz = tuck * [0.5, 0.3, 0.2][pair]! + reach * -0.25;
      let uz = tuck * 0.2;
      if (o.rub) {
        if (pair === 2) {
          cxr += side * 0.32 * o.rub;
          cz += R * 0.24;
          bz += R * 0.2;
        } else if (pair === 1) {
          cz += 0.5 * o.rub + R * 0.3;
          cxr += side * 0.12;
        } else {
          cz += -0.35 * o.rub + 0.4 * R;
          bz += 0.6 * o.rub + 0.3 * R;
        }
      }
      if (curl) {
        cz += curl * [0.1, -0.1, -0.5][pair]!;
        fz += curl * [0.6, 0.4, -0.2][pair]!;
        bz += curl * [1.3, 1.2, 1.5][pair]!;
        sz += curl * 1.2;
        uz += curl * 0.9;
        cxr += side * 0.35 * curl;
      }
      if (o.raiseFront && pair === 0) {
        w *= 1 - o.raiseFront;
        cz -= 0.95;
        bz -= 0.55 + 0.12 * Math.sin(T * 6 + l);
        sz -= 0.2;
      }
      const qa: Quat[] = [qEuler(cxr, 0, cz), qEuler(0, 0, fz), qEuler(0, 0, bz), qEuler(0, 0, sz), qEuler(0, 0, uz)];
      let ac = qa[0]!;
      for (let k = 0; k < 5; k++) {
        if (k) ac = qMul(ac, qa[k]!);
        this.fk.set(ac, k * 4);
      }
      // ---- IK ----
      if (w > 0.001) {
        let wx = f.x + i.sx;
        let wy = f.y + i.sy;
        let wz = f.z + i.sz;
        let flat = f.t < 1 ? 0.4 : 1;
        if (o.scrab && pair < 2) {
          const s1 = Math.sin(T * 19 + l * 2.1) * o.scrab;
          const s2 = Math.max(0, Math.cos(T * 19 + l * 2.1)) * o.scrab;
          wx += (i.fx * s1 * 0.22 + i.ux * s2 * 0.14) * S;
          wy += (i.fy * s1 * 0.22 + i.uy * s2 * 0.14) * S;
          wz += (i.fz * s1 * 0.22 + i.uz * s2 * 0.14) * S;
        }
        let b = qRot(inv, wx - px, wy - py, wz - pz);
        b = [b[0]! / S, b[1]! / S, b[2]! / S];
        const nn = qRot(inv, f.nx, f.ny, f.nz);
        if (o.waveL && pair === 0) {
          // ön bacakla anten temizliği: antenin kökünden ucuna süpürür
          const cyc = Math.sin(T * 2.6 + (side > 0 ? 0 : Math.PI));
          const k = o.waveL * smooth(0.05, 0.45, cyc);
          const st = 0.5 + 0.5 * Math.sin(T * 9);
          b = [
            lerp(b[0]!, -1.12 - 0.42 * st, k),
            lerp(b[1]!, 0.1 - 0.3 * st, k),
            lerp(b[2]!, side * (0.13 + 0.07 * st), k),
          ];
          flat *= 1 - k;
        }
        this.stretch[l] = solveLeg(this.legs[l]!, b, nn, flat, this.ikq, 0);
        for (let k = 0; k < 5; k++) {
          const q = qSlerp(this.fk.subarray(k * 4, k * 4 + 4), this.ikq.subarray(k * 4, k * 4 + 4), clamp(w));
          this.absLeg.set(q, (l * 5 + k) * 4);
        }
      } else this.absLeg.set(this.fk, l * 20);
    }
  }
  /** Ayağın ev konumunu (isteğe bağlı kaydırmayla) hesaplar; ground verilirse yüzeye izdüşürür. Sonuç g'de. */
  private home(i: AnimInput, l: number, dx: number, dz: number, ground: Ground | null, dy = 0) {
    const h = this.plan.homes[l % 3]!;
    const S = this.plan.scale;
    const s = l < 3 ? 1 : -1;
    const lx = i.uy * i.fz - i.uz * i.fy;
    const ly = i.uz * i.fx - i.ux * i.fz;
    const lz = i.ux * i.fy - i.uy * i.fx;
    const a = -h[0] * S;
    const b = h[1] * S;
    const c = h[2] * s * S;
    const g = this.g;
    const x = i.x + i.sx + i.fx * a + i.ux * b + lx * c + dx;
    const y = i.y + i.sy + i.fy * a + i.uy * b + ly * c + dy;
    const z = i.z + i.sz + i.fz * a + i.uz * b + lz * c + dz;
    if (ground) ground(x, y, z, g);
    else {
      g[0] = x;
      g[1] = y;
      g[2] = z;
      g[3] = i.ux;
      g[4] = i.uy;
      g[5] = i.uz;
    }
  }
  private measureSlip(d: Float32Array, off: number, cx: number, cy: number, cz: number) {
    for (let l = 0; l < 6; l++) {
      const f = this.feet[l]!;
      if (f.t < 1) continue;
      const J = this.sk.legs[l]![5]!;
      const o = off + legBone(l, 4) * 12;
      const p = [0, 0, 0];
      for (let r = 0; r < 3; r++)
        p[r] = d[o + r * 4]! * J[0]! + d[o + r * 4 + 1]! * J[1]! + d[o + r * 4 + 2]! * J[2]! + d[o + r * 4 + 3]!;
      this.slip = Math.max(this.slip, Math.hypot(p[0]! + cx - f.x, p[1]! + cy - f.y, p[2]! + cz - f.z));
    }
  }
}
