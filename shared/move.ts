// Hareket simülasyonu: sunucu ile istemci öngörüsü aynı kodu çalıştırır.
// Yürüyüş, SDF'nin "ayakta durma" yükseklik eğrisi üzerinde yapılır; kenar ve köşeler kendiliğinden dönülür.

import { Mode } from './actions.ts';
import { Btn, DASH, MOVE, WORLD_HALF } from './constants.ts';
import { clamp, lerp, smooth } from './rng.ts';
import { Hit, Surf, type World } from './world.ts';

export interface Body {
  kind: number;
  mode: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** yüzey normali (uçarken yukarı) */ nx: number;
  ny: number;
  nz: number /** bakış/yürüyüş yönü */;
  hx: number;
  hy: number;
  hz: number;
  /** kalkıştan beri süre */ air: number /** sudan kurtulma sayacı; 0 = kuru */;
  swim: number /** atılış: kalan bekleme; başta en yüksektir */;
  dash: number;
  prim: number;
  tag: number;
  ref: number;
}
export interface MoveInput {
  wx: number;
  wy: number;
  wz: number;
  yaw: number;
  pitch: number;
  btn: number;
}
export interface MoveEnv {
  world: World /** hız çarpanı (yük, yıpranma, ıslaklık) */;
  speed: number;
  windX: number;
  windZ: number;
  canFly: boolean /** atılışın bekleme süresi; 0 = atılamaz */;
  dash: number;
}

export const newBody = (kind = 0): Body => ({
  kind,
  mode: Mode.fly,
  x: 0,
  y: 60,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  nx: 0,
  ny: 1,
  nz: 0,
  hx: 0,
  hy: 0,
  hz: -1,
  air: 1,
  swim: 0,
  dash: 0,
  prim: -1,
  tag: 0,
  ref: -1,
});
export const copyBody = (a: Body, b: Body) => Object.assign(a, b);
/** Bakış yönü: yaw 0 kuzey (-z), pitch yukarı artı. */
export const lookDir = (yaw: number, pitch: number, o: number[] = []) => {
  const c = Math.cos(pitch);
  o[0] = -Math.sin(yaw) * c;
  o[1] = Math.sin(pitch);
  o[2] = -Math.cos(yaw) * c;
  return o;
};

const hit = new Hit();
const hit2 = new Hit();
const flies = (m: number) => m === Mode.fly;

export function takeoff(b: Body, k = 1) {
  b.mode = Mode.fly;
  b.vx = b.vx * 0.7 + b.nx * 20 * k;
  b.vy = b.vy * 0.7 + b.ny * 20 * k + 5 * k;
  b.vz = b.vz * 0.7 + b.nz * 20 * k;
  b.nx = 0;
  b.ny = 1;
  b.nz = 0;
  b.air = 0;
  b.prim = -1;
}

function land(b: Body, h: Hit, stand: number) {
  b.mode = Mode.walk;
  b.nx = h.nx;
  b.ny = h.ny;
  b.nz = h.nz;
  const e = h.d - stand;
  b.x -= h.nx * e;
  b.y -= h.ny * e;
  b.z -= h.nz * e;
  b.prim = h.prim;
  b.tag = h.tag;
  b.ref = h.ref;
  b.air = 0;
  const vn = b.vx * h.nx + b.vy * h.ny + b.vz * h.nz;
  b.vx = (b.vx - h.nx * vn) * 0.12;
  b.vy = (b.vy - h.ny * vn) * 0.12;
  b.vz = (b.vz - h.nz * vn) * 0.12;
  tangent(b);
}
/** Yönü yüzeye teğet tutar. */
function tangent(b: Body) {
  let d = b.hx * b.nx + b.hy * b.ny + b.hz * b.nz;
  let x = b.hx - b.nx * d;
  let y = b.hy - b.ny * d;
  let z = b.hz - b.nz * d;
  let l = Math.sqrt(x * x + y * y + z * z);
  if (l < 0.05) {
    d = b.ny;
    x = -b.nx * d;
    y = 1 - b.ny * d;
    z = -b.nz * d;
    l = Math.sqrt(x * x + y * y + z * z);
    if (l < 0.05) {
      x = 1 - b.nx * b.nx;
      y = -b.ny * b.nx;
      z = -b.nz * b.nx;
      l = Math.sqrt(x * x + y * y + z * z) || 1;
    }
  }
  b.hx = x / l;
  b.hy = y / l;
  b.hz = z / l;
}

export function stepMove(b: Body, i: MoveInput, e: MoveEnv, dt: number) {
  const s = MOVE[b.kind]!;
  const W = e.world;
  let wx = i.wx;
  let wy = i.wy;
  let wz = i.wz;
  const wl = Math.sqrt(wx * wx + wy * wy + wz * wz);
  if (wl > 1) {
    wx /= wl;
    wy /= wl;
    wz /= wl;
  }
  if (b.mode === Mode.held || b.mode === Mode.cell || b.mode === Mode.cling) return;
  if (b.mode === Mode.dance) {
    stepDance(b, dt);
    return;
  }
  b.air = Math.min(b.air + dt, 9);
  b.dash = Math.max(0, b.dash - dt);
  if (b.mode === Mode.down || b.mode === Mode.dead) {
    stepLimp(b, wx, wy, wz, e, dt);
    return;
  }
  const inside = Math.max(W.inHive(b.x, b.y, b.z), W.inNest(b.x, b.y, b.z));

  // ---- atılış: istek yönüne, istek yoksa ileri; yürürken havalanarak ----
  if (i.btn & Btn.dash && b.dash <= 0 && e.dash > 0 && e.canFly && inside < 0.4 && b.swim <= 0) {
    if (b.mode === Mode.walk) takeoff(b, 0.5);
    b.dash = e.dash;
    let x = wx;
    let y = wy;
    let z = wz;
    if (wl < 0.15) {
      x = -Math.sin(i.yaw);
      y = 0.1;
      z = -Math.cos(i.yaw);
    }
    const l = Math.sqrt(x * x + y * y + z * z) || 1;
    const v = s.sprint * DASH.speed * e.speed;
    b.vx = (x / l) * v;
    b.vy = (y / l) * v * 0.8;
    b.vz = (z / l) * v;
    b.air = Math.max(b.air, 0.05);
  }
  const burst = e.dash > 0 && b.dash > e.dash - DASH.time;
  if (flies(b.mode)) {
    const fast = (i.btn & Btn.sprint) !== 0;
    const top = lerp(fast ? s.sprint : s.cruise, s.hop, inside) * e.speed;
    let tx = wx * top;
    let ty = wy * top * 0.8;
    let tz = wz * top;
    let k = s.accel * (wl > 0.05 ? 1 : 0.85) + inside * 4;
    const lift = smooth(2, 40, b.y - W.height(b.x, b.z)) * (1 - inside);
    tx += e.windX * lift;
    tz += e.windZ * lift;
    if (!e.canFly) {
      ty = -16;
      tx *= 0.5;
      tz *= 0.5;
      k = 2.4;
    }
    if (burst) {
      const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) || 1;
      const q = (s.sprint * DASH.speed * e.speed) / v;
      tx = b.vx * q;
      ty = b.vy * q;
      tz = b.vz * q;
      k = 10;
    }
    // dünyanın sınırı: rüzgâr içeri iter
    const lim = WORLD_HALF - 60;
    tx -= Math.sign(b.x) * Math.max(0, Math.abs(b.x) - lim) * 1.6;
    tz -= Math.sign(b.z) * Math.max(0, Math.abs(b.z) - lim) * 1.6;
    const roof = b.y - 640;
    if (roof > 0) ty -= roof;
    // "Kon": yakındaki yüzeye (öncelik çiçekte) kılavuzlu iniş
    if (i.btn & Btn.use && b.air > 0.35 && !burst) {
      W.nearest(b.x, b.y, b.z, hit2);
      if (hit2.d < 10 && hit2.d > s.radius * 0.6) {
        let gx = -hit2.nx;
        let gy = -hit2.ny;
        let gz = -hit2.nz;
        let d = hit2.d;
        if (hit2.tag === Surf.flower) {
          const f = W.flowers[hit2.ref]!;
          const px = f.x + f.nx * s.stand - b.x;
          const py = f.y + f.ny * s.stand - b.y;
          const pz = f.z + f.nz * s.stand - b.z;
          const up = b.x * f.nx + b.y * f.ny + b.z * f.nz - (f.x * f.nx + f.y * f.ny + f.z * f.nz);
          const lift2 = up < s.stand + 0.4 ? 3 : 0;
          gx = px + f.nx * lift2;
          gy = py + f.ny * lift2;
          gz = pz + f.nz * lift2;
          d = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1e-6;
          gx /= d;
          gy /= d;
          gz /= d;
        }
        const v = clamp(d * 5 + 4, 6, 34);
        tx = gx * v;
        ty = gy * v;
        tz = gz * v;
        k = 9;
      }
    }
    const q = 1 - Math.exp(-k * dt);
    b.vx += (tx - b.vx) * q;
    b.vy += (ty - b.vy) * q;
    b.vz += (tz - b.vz) * q;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    const cy = Math.cos(i.yaw);
    const sy = Math.sin(i.yaw);
    b.hx = -sy;
    b.hy = 0;
    b.hz = -cy;
    b.nx = 0;
    b.ny = 1;
    b.nz = 0;
    // su yüzeyi
    const wat = W.water(b.x, b.z);
    if (b.y < wat + 0.3 && W.height(b.x, b.z) < wat - 0.2) {
      b.y = wat + 0.3;
      if (b.swim <= 0) b.swim = 1.3;
    }
    if (b.swim > 0) {
      const c = Math.exp(-5 * dt);
      b.vx = b.vx * c + wx * 4 * (1 - c);
      b.vz = b.vz * c + wz * 4 * (1 - c);
      b.vy = 0;
      b.y = Math.max(b.y, wat + 0.3);
      if (b.y > wat + 1) b.swim = 0;
      else {
        b.y = wat + 0.3;
        if (i.btn & Btn.up || wy > 0.5) {
          b.swim -= dt;
          if (b.swim <= 0) {
            b.swim = 0;
            b.vy = 24;
            b.y += 0.4;
          }
        } else b.swim = Math.min(1.3, b.swim + dt * 0.5);
      }
    }
    for (let n = 0; n < 2; n++) {
      W.nearest(b.x, b.y, b.z, hit);
      if (hit.d >= s.radius) break;
      const vn = b.vx * hit.nx + b.vy * hit.ny + b.vz * hit.nz;
      const toward = -(wx * hit.nx + wy * hit.ny + wz * hit.nz);
      if (
        b.air > 0.3 &&
        !burst &&
        !(fast && vn < -58) &&
        (toward > 0.12 || wl < 0.1 || i.btn & (Btn.use | Btn.down | Btn.attack) || !e.canFly) &&
        !(i.btn & Btn.up)
      ) {
        b.swim = 0;
        land(b, hit, s.stand);
        return;
      }
      const push = s.radius - hit.d;
      b.x += hit.nx * push;
      b.y += hit.ny * push;
      b.z += hit.nz * push;
      if (vn < 0) {
        b.vx -= hit.nx * vn * 1.15;
        b.vy -= hit.ny * vn * 1.15;
        b.vz -= hit.nz * vn * 1.15;
      }
    }
    return;
  }

  // ---- yürüyüş ----
  if (i.btn & Btn.up && e.canFly && b.air > 0.12) {
    takeoff(b, inside > 0.5 ? 0.45 : 1);
    return;
  }
  const top = (i.btn & Btn.sprint ? s.run : s.walk) * e.speed;
  const wn = wx * b.nx + wy * b.ny + wz * b.nz;
  let tx = wx - b.nx * wn;
  let ty = wy - b.ny * wn;
  let tz = wz - b.nz * wn;
  const q = 1 - Math.exp(-13 * dt);
  b.vx += (tx * top - b.vx) * q;
  b.vy += (ty * top - b.vy) * q;
  b.vz += (tz * top - b.vz) * q;
  const vn = b.vx * b.nx + b.vy * b.ny + b.vz * b.nz;
  b.vx -= b.nx * vn;
  b.vy -= b.ny * vn;
  b.vz -= b.nz * vn;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  W.nearest(b.x, b.y, b.z, hit);
  if (hit.d > s.stand + 1.4) {
    if (e.canFly) {
      b.mode = Mode.fly;
      b.air = 0.2;
    } else {
      b.mode = Mode.down;
    }
    return;
  }
  const er = clamp(hit.d - s.stand, -0.6, 0.6);
  b.x -= hit.nx * er;
  b.y -= hit.ny * er;
  b.z -= hit.nz * er;
  const m = 1 - Math.exp(-15 * dt);
  b.nx += (hit.nx - b.nx) * m;
  b.ny += (hit.ny - b.ny) * m;
  b.nz += (hit.nz - b.nz) * m;
  const nl = Math.sqrt(b.nx * b.nx + b.ny * b.ny + b.nz * b.nz);
  if (nl < 0.05) {
    b.nx = hit.nx;
    b.ny = hit.ny;
    b.nz = hit.nz;
  } else {
    b.nx /= nl;
    b.ny /= nl;
    b.nz /= nl;
  }
  b.prim = hit.prim;
  b.tag = hit.tag;
  b.ref = hit.ref;
  const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (tl > 0.15) {
    tx /= tl;
    ty /= tl;
    tz /= tl;
    const c = b.hx * tx + b.hy * ty + b.hz * tz;
    const r = (1 - Math.exp(-11 * dt)) * (c < -0.6 ? 1.6 : 1);
    if (c < -0.94) {
      tx += (b.ny * b.hz - b.nz * b.hy) * 0.6;
      ty += (b.nz * b.hx - b.nx * b.hz) * 0.6;
      tz += (b.nx * b.hy - b.ny * b.hx) * 0.6;
    }
    b.hx += (tx - b.hx) * r;
    b.hy += (ty - b.hy) * r;
    b.hz += (tz - b.hz) * r;
  }
  tangent(b);
  const wat = W.water(b.x, b.z);
  if (b.y < wat + 0.05 && b.tag === Surf.ground) {
    b.mode = Mode.fly;
    b.y = wat + 0.3;
    b.swim = 1.3;
    b.air = 0;
  }
}

/** Sallanma dansı: düz koşu (yukarıya göre açı = güneşe göre yön, süre = uzaklık), sonra sırayla sağdan ve soldan dönüş. */
export const DANCE = {
  speed: 1.5,
  back: 1.5,
  dur: (dist: number) => clamp(0.7 + dist / 820, 0.7, 3.4),
  dist: (sec: number) => (sec - 0.7) * 820,
} as const;
/** Yüzeyde "yukarıya göre saat yönünde açı" için birim yön (yüze dışarıdan bakan göre). */
export function danceDir(nx: number, nz: number, a: number, o: number[] = []) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const l = Math.sqrt(nx * nx + nz * nz) || 1;
  const rx = nz / l;
  const rz = -nx / l;
  o[0] = rx * s;
  o[1] = c;
  o[2] = rz * s;
  return o;
}
export const danceRun = (phase: number, T: number) => phase % (T + DANCE.back) < T;
const dd = [0, 0, 0];
const de = [0, 0, 0];
function stepDance(b: Body, dt: number) {
  const a = b.vx;
  const T = b.vz;
  const P = T + DANCE.back;
  b.vy += dt;
  const k = Math.floor(b.vy / P);
  const u = b.vy - k * P;
  const L = T * DANCE.speed;
  danceDir(b.nx, b.nz, a, dd);
  danceDir(b.nx, b.nz, a + Math.PI / 2, de);
  const sg = k & 1 ? 1 : -1;
  if (u < T) {
    const v = DANCE.speed * dt;
    b.x += dd[0]! * v;
    b.y += dd[1]! * v;
    b.z += dd[2]! * v;
    b.hx = dd[0]!;
    b.hy = dd[1]!;
    b.hz = dd[2]!;
  } else {
    const w = Math.PI / DANCE.back;
    const q = (u - T) * w;
    const W = 0.85;
    const fv = (-L / 2) * w * Math.sin(q) * dt;
    const sv = sg * W * w * Math.cos(q) * dt;
    b.x += dd[0]! * fv + de[0]! * sv;
    b.y += dd[1]! * fv + de[1]! * sv;
    b.z += dd[2]! * fv + de[2]! * sv;
    const c2 = Math.cos(2 * q);
    const s2 = sg * Math.sin(2 * q);
    const hx = dd[0]! * c2 + de[0]! * s2;
    const hy = dd[1]! * c2 + de[1]! * s2;
    const hz = dd[2]! * c2 + de[2]! * s2;
    const l = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1;
    b.hx = hx / l;
    b.hy = hy / l;
    b.hz = hz / l;
  }
}

/** Yaralı ya da ölü: düşer, yüzeye oturur, yaralı çok yavaş sürünür. */
function stepLimp(b: Body, wx: number, wy: number, wz: number, e: MoveEnv, dt: number) {
  const s = MOVE[b.kind]!;
  const W = e.world;
  W.nearest(b.x, b.y, b.z, hit);
  const wat = W.water(b.x, b.z);
  if (hit.d > s.stand + 0.25 && b.y > wat + 0.3) {
    b.vy -= 110 * dt;
    const c = Math.exp(-1.2 * dt);
    b.vx *= c;
    b.vz *= c;
    b.vy = Math.max(b.vy * Math.exp(-0.6 * dt), -75);
    b.x += b.vx * dt;
    b.y = Math.max(b.y + b.vy * dt, wat + 0.25);
    b.z += b.vz * dt;
    W.nearest(b.x, b.y, b.z, hit);
    if (hit.d < s.stand) {
      const p = s.stand - hit.d;
      b.x += hit.nx * p;
      b.y += hit.ny * p;
      b.z += hit.nz * p;
      b.vx *= 0.3;
      b.vz *= 0.3;
      b.vy = 0;
    }
    return;
  }
  const k = b.mode === Mode.down ? 0.9 : 0;
  const wn = wx * hit.nx + wy * hit.ny + wz * hit.nz;
  b.vx = (wx - hit.nx * wn) * k;
  b.vy = (wy - hit.ny * wn) * k;
  b.vz = (wz - hit.nz * wn) * k;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  const m = 1 - Math.exp(-8 * dt);
  if (hit.d < s.stand + 0.3) {
    const er = hit.d - s.stand;
    b.x -= hit.nx * er * m;
    b.y -= hit.ny * er * m;
    b.z -= hit.nz * er * m;
  }
  b.nx = lerp(b.nx, hit.nx, m);
  b.ny = lerp(b.ny, hit.ny, m);
  b.nz = lerp(b.nz, hit.nz, m);
  const l = Math.sqrt(b.nx * b.nx + b.ny * b.ny + b.nz * b.nz) || 1;
  b.nx /= l;
  b.ny /= l;
  b.nz /= l;
  b.prim = hit.prim;
  b.tag = hit.tag;
  b.ref = hit.ref;
  tangent(b);
}

/** Kameraya göre çubuk girdisini dünya yönüne çevirir (istemci ve botlar için). */
export function wishFrom(
  b: Body,
  fwd: number,
  right: number,
  up: number,
  yaw: number,
  pitch: number,
  o: number[] = [],
): number[] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const fx = -s * cp;
  const fy = sp;
  const fz = -c * cp;
  const rx = c;
  const rz = -s;
  if (b.mode === Mode.fly) {
    o[0] = fx * fwd + rx * right;
    o[1] = fy * fwd + up;
    o[2] = fz * fwd + rz * right;
  } else {
    // yüzeyde: ileri = bakışın teğet bileşeni; yüzeye bakılıyorsa kameranın yukarısı
    const d = fx * b.nx + fy * b.ny + fz * b.nz;
    const ux = s * sp;
    const uy = cp;
    const uz = c * sp;
    const ud = ux * b.nx + uy * b.ny + uz * b.nz;
    const k = Math.max(0, -d);
    let ax = fx - b.nx * d + (ux - b.nx * ud) * k;
    let ay = fy - b.ny * d + (uy - b.ny * ud) * k;
    let az = fz - b.nz * d + (uz - b.nz * ud) * k;
    let l = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
    ax /= l;
    ay /= l;
    az /= l;
    const rd = rx * b.nx + rz * b.nz;
    let ex = rx - b.nx * rd;
    let ey = -b.ny * rd;
    let ez = rz - b.nz * rd;
    const el = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (el < 0.2) {
      ex = ay * b.nz - az * b.ny;
      ey = az * b.nx - ax * b.nz;
      ez = ax * b.ny - ay * b.nx;
      l = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
    } else l = el;
    ex /= l;
    ey /= l;
    ez /= l;
    o[0] = ax * fwd + ex * right;
    o[1] = ay * fwd + ey * right;
    o[2] = az * fwd + ez * right;
  }
  const l = Math.sqrt(o[0]! * o[0]! + o[1]! * o[1]! + o[2]! * o[2]!);
  if (l > 1) {
    o[0]! /= l;
    o[1]! /= l;
    o[2]! /= l;
  }
  return o;
}
