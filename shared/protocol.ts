// İkili ağ protokolü. Sık giden her şey (girdi, anlık görüntü) ikilidir; seyrek olaylar JSON metin çerçevesidir.
import { Mode } from './actions.ts';

export const PROTOCOL = 6;
export const Msg = { input: 1, snapshot: 2, flowers: 3, flowerDelta: 4, comb: 5, combDelta: 6 } as const;

export class Writer {
  buf: Uint8Array;
  view: DataView;
  n = 0;
  constructor(size = 4096) {
    this.buf = new Uint8Array(size);
    this.view = new DataView(this.buf.buffer);
  }
  private need(k: number) {
    if (this.n + k <= this.buf.length) return;
    const b = new Uint8Array(Math.max(this.buf.length * 2, this.n + k));
    b.set(this.buf.subarray(0, this.n));
    this.buf = b;
    this.view = new DataView(b.buffer);
  }
  u8(v: number) {
    this.need(1);
    this.view.setUint8(this.n, v);
    this.n += 1;
    return this;
  }
  i8(v: number) {
    this.need(1);
    this.view.setInt8(this.n, v);
    this.n += 1;
    return this;
  }
  u16(v: number) {
    this.need(2);
    this.view.setUint16(this.n, v, true);
    this.n += 2;
    return this;
  }
  i16(v: number) {
    this.need(2);
    this.view.setInt16(this.n, v, true);
    this.n += 2;
    return this;
  }
  u24(v: number) {
    this.need(3);
    this.view.setUint16(this.n, v & 65535, true);
    this.view.setUint8(this.n + 2, v >>> 16);
    this.n += 3;
    return this;
  }
  u32(v: number) {
    this.need(4);
    this.view.setUint32(this.n, v, true);
    this.n += 4;
    return this;
  }
  f32(v: number) {
    this.need(4);
    this.view.setFloat32(this.n, v, true);
    this.n += 4;
    return this;
  }
  str(s: string) {
    const b = new TextEncoder().encode(s).subarray(0, 60);
    this.u8(b.length);
    this.need(b.length);
    this.buf.set(b, this.n);
    this.n += b.length;
    return this;
  }
  bytes(b: Uint8Array) {
    this.need(b.length);
    this.buf.set(b, this.n);
    this.n += b.length;
    return this;
  }
  reset() {
    this.n = 0;
    return this;
  }
  done() {
    return this.buf.slice(0, this.n);
  }
}
export class Reader {
  view: DataView;
  n = 0;
  private b: Uint8Array;
  constructor(b: ArrayBuffer | Uint8Array) {
    this.b = b instanceof Uint8Array ? b : new Uint8Array(b);
    this.view = new DataView(this.b.buffer, this.b.byteOffset, this.b.byteLength);
  }
  get left() {
    return this.view.byteLength - this.n;
  }
  u8() {
    return this.view.getUint8(this.n++);
  }
  i8() {
    return this.view.getInt8(this.n++);
  }
  u16() {
    const v = this.view.getUint16(this.n, true);
    this.n += 2;
    return v;
  }
  i16() {
    const v = this.view.getInt16(this.n, true);
    this.n += 2;
    return v;
  }
  u24() {
    const v = this.view.getUint16(this.n, true) | (this.view.getUint8(this.n + 2) << 16);
    this.n += 3;
    return v;
  }
  u32() {
    const v = this.view.getUint32(this.n, true);
    this.n += 4;
    return v;
  }
  f32() {
    const v = this.view.getFloat32(this.n, true);
    this.n += 4;
    return v;
  }
  str() {
    const l = this.u8();
    const s = new TextDecoder().decode(this.b.subarray(this.n, this.n + l));
    this.n += l;
    return s;
  }
  bytes(l: number) {
    const v = this.b.slice(this.n, this.n + l);
    this.n += l;
    return v;
  }
}

// ---- girdi ----
export interface NetInput {
  seq: number;
  wx: number;
  wy: number;
  wz: number;
  yaw: number;
  pitch: number;
  btn: number;
}
/** Öngörü ile sunucu aynı değeri kullansın diye girdi gönderilmeden önce nicemlenir. */
export function quantInput(i: NetInput): NetInput {
  const w = (v: number) => (Math.round(Math.max(-1, Math.min(1, v)) * 127) + 0) / 127;
  const a = (v: number) => ((Math.round((v / Math.PI) * 32767) + 0) / 32767) * Math.PI;
  return {
    seq: i.seq & 65535,
    wx: w(i.wx),
    wy: w(i.wy),
    wz: w(i.wz),
    yaw: a(i.yaw),
    pitch: a(i.pitch),
    btn: i.btn & 65535,
  };
}
export function writeInput(w: Writer, i: NetInput) {
  w.u8(Msg.input)
    .u16(i.seq)
    .i8(Math.round(i.wx * 127))
    .i8(Math.round(i.wy * 127))
    .i8(Math.round(i.wz * 127))
    .i16(Math.round((i.yaw / Math.PI) * 32767))
    .i16(Math.round((i.pitch / Math.PI) * 32767))
    .u16(i.btn);
}
export function readInput(r: Reader): NetInput {
  return {
    seq: r.u16(),
    wx: r.i8() / 127,
    wy: r.i8() / 127,
    wz: r.i8() / 127,
    yaw: (r.i16() / 32767) * Math.PI,
    pitch: (r.i16() / 32767) * Math.PI,
    btn: r.u16(),
  };
}
export const INPUT_BYTES = 12;

// ---- kendi durumun ----
type T = 'u8' | 'i8' | 'u16' | 'f32';
/** [alan, tür, ölçek] */
const SELF: [string, T, number][] = [
  ['ack', 'u16', 1],
  ['id', 'u16', 1],
  ['kind', 'u8', 1],
  ['mode', 'u8', 1],
  ['act', 'u8', 1],
  ['actAge', 'u8', 15],
  ['x', 'f32', 1],
  ['y', 'f32', 1],
  ['z', 'f32', 1],
  ['vx', 'f32', 1],
  ['vy', 'f32', 1],
  ['vz', 'f32', 1],
  ['nx', 'f32', 1],
  ['ny', 'f32', 1],
  ['nz', 'f32', 1],
  ['hx', 'f32', 1],
  ['hy', 'f32', 1],
  ['hz', 'f32', 1],
  ['air', 'f32', 1],
  ['swim', 'f32', 1],
  ['dash', 'f32', 1],
  ['speed', 'u8', 160],
  ['windX', 'i8', 4],
  ['windZ', 'i8', 4],
  ['flags', 'u16', 1],
  ['energy', 'u8', 2.5],
  ['heat', 'u8', 4],
  ['hp', 'u8', 2.5],
  ['wear', 'u8', 250],
  ['nectar', 'u8', 250],
  ['pollen', 'u8', 250],
  ['pollenSp', 'u8', 1],
  ['water', 'u8', 250],
  ['resin', 'u8', 250],
  ['wax', 'u8', 250],
  ['jelly', 'u8', 250],
  ['wet', 'u8', 250],
  ['age', 'u16', 1000],
  ['hint', 'u8', 1],
  ['hintRef', 'u16', 1],
  ['prog', 'u8', 250],
  ['sweet', 'u8', 250],
  ['wide', 'u8', 250],
  ['pace', 'u8', 200],
  ['spent', 'u8', 1],
  ['meter', 'u8', 250],
  ['clingers', 'u8', 1],
];
export interface SelfState {
  ack: number;
  id: number;
  kind: number;
  mode: number;
  act: number;
  actAge: number;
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
  air: number;
  swim: number;
  dash: number;
  speed: number;
  windX: number;
  windZ: number;
  flags: number;
  energy: number;
  heat: number;
  hp: number;
  wear: number;
  nectar: number;
  pollen: number;
  pollenSp: number;
  water: number;
  resin: number;
  wax: number;
  jelly: number;
  wet: number;
  age: number;
  hint: number;
  hintRef: number;
  prog: number /** bright zone of timed work: start and width (0: none), ring speed per second, 1 when the key must be released first */;
  sweet: number;
  wide: number;
  pace: number;
  spent: number;
  meter: number;
  clingers: number;
}
export const Flag = {
  canFly: 1,
  inside: 2,
  sheltered: 4,
  cold: 8,
  tired: 16,
  alarm: 32,
  oldAge: 64,
  guard: 128,
  danceReady: 256,
  prey: 512,
  holding: 1024,
  held: 2048,
  web: 4096,
  /** atılabilir */ dash: 8192,
  quick: 16384,
  cargo: 32768,
} as const;
const LIM: Record<T, [number, number]> = { u8: [0, 255], i8: [-128, 127], u16: [0, 65535], f32: [-1e9, 1e9] };
export function writeSelf(w: Writer, s: SelfState) {
  for (const [k, t, m] of SELF) {
    const v = (s as any)[k] * m;
    if (t === 'f32') w.f32(v);
    else {
      const l = LIM[t];
      w[t](Math.max(l[0], Math.min(l[1], Math.round(v))));
    }
  }
}
export function readSelf(r: Reader): SelfState {
  const o: any = {};
  for (const [k, t, m] of SELF) o[k] = r[t]() / m;
  return o;
}

// ---- öteki varlıklar (fark kodlaması) ----
export interface NetEnt {
  id: number;
  kind: number;
  name: string;
  look2: number /** 1/256 birim, kaydırılmış tamsayı */;
  px: number;
  py: number;
  pz: number;
  mode: number;
  act: number;
  actAge: number /** uçuş: yaw; yürüyüş: normal + yön */;
  o0: number;
  o1: number;
  o2: number;
  look: number;
  hp: number;
  flags: number;
}
export const EntFlag = { bot: 1, alarm: 2, friend: 4, carrying: 8, king: 16, hungry: 32, cargo: 64 } as const;
export const posQ = (v: number) => Math.max(0, Math.min(0xffffff, Math.round((v + 2048) * 256))),
  posD = (q: number) => q / 256 - 2048;
export const octEnc = (x: number, y: number, z: number): [number, number] => {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let a = x / s;
  let b = z / s;
  if (y < 0) {
    const t = a;
    a = (1 - Math.abs(b)) * (a < 0 ? -1 : 1);
    b = (1 - Math.abs(t)) * (b < 0 ? -1 : 1);
  }
  return [Math.round(a * 127), Math.round(b * 127)];
};
export const octDec = (p: number, q: number): [number, number, number] => {
  let a = p / 127;
  let b = q / 127;
  const y = 1 - Math.abs(a) - Math.abs(b);
  if (y < 0) {
    const t = a;
    a = (1 - Math.abs(b)) * (a < 0 ? -1 : 1);
    b = (1 - Math.abs(t)) * (b < 0 ? -1 : 1);
  }
  const l = Math.sqrt(a * a + y * y + b * b) || 1;
  return [a / l, y / l, b / l];
};
/** Yüzeydeki yönü, normale göre kararlı bir taban üzerinde tek açıya indirger. */
export function surfBasis(nx: number, ny: number, nz: number): [number, number, number, number, number, number] {
  let tx = 0;
  let ty = 1;
  let tz = 0;
  if (Math.abs(ny) > 0.9) {
    tx = 0;
    ty = 0;
    tz = -1;
  }
  const d = tx * nx + ty * ny + tz * nz;
  tx -= nx * d;
  ty -= ny * d;
  tz -= nz * d;
  const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
  tx /= l;
  ty /= l;
  tz /= l;
  return [tx, ty, tz, ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx];
}
export const angQ = (a: number) => Math.round((a / (Math.PI * 2)) * 256) & 255,
  angD = (q: number) => (q / 256) * Math.PI * 2;

const M = { p0: 1, p1: 2, orient: 4, mode: 8, look: 16, stat: 32, fresh: 64 } as const;
/** base: istemcinin en son bildiği hâl (yoksa yeni varlık). base güncellenir; hiç fark yoksa false döner. */
export function writeEnt(w: Writer, e: NetEnt, base: NetEnt | undefined): boolean {
  const fresh = !base;
  let m = 0;
  const b = base ?? e;
  const dx = e.px - b.px;
  const dy = e.py - b.py;
  const dz = e.pz - b.pz;
  let enc = 0;
  if (fresh) enc = 3;
  else if (dx || dy || dz) {
    const a = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
    enc = a <= 127 ? 1 : a <= 127 * 8 ? 2 : 3;
  }
  const cx = Math.round(dx / 8);
  const cy = Math.round(dy / 8);
  const cz = Math.round(dz / 8);
  const md = fresh || e.mode !== b.mode || e.act !== b.act || (e.act !== 0 && e.actAge < b.actAge);
  m |= enc;
  if (md) m |= M.mode;
  if (fresh || md || e.o0 !== b.o0 || e.o1 !== b.o1 || e.o2 !== b.o2) m |= M.orient;
  if (fresh || e.look !== b.look) m |= M.look;
  if (fresh || e.hp !== b.hp || e.flags !== b.flags) m |= M.stat;
  if (fresh) m |= M.fresh;
  if (!m) return false;
  w.u16(e.id).u8(m);
  if (fresh) w.u8(e.kind).u8(e.look2).str(e.name);
  if (enc === 1) w.i8(dx).i8(dy).i8(dz);
  else if (enc === 2) w.i8(cx).i8(cy).i8(cz);
  else if (enc === 3) w.u24(e.px).u24(e.py).u24(e.pz);
  if (m & M.mode) w.u8(e.mode).u8(e.act).u8(e.actAge);
  if (m & M.orient) {
    w.u8(e.o0);
    if (e.mode !== Mode.fly) w.u8(e.o1).u8(e.o2);
  }
  if (m & M.look) w.u32(e.look);
  if (m & M.stat) w.u8(e.hp).u8(e.flags);
  if (base) {
    if (enc === 2) {
      base.px += cx * 8;
      base.py += cy * 8;
      base.pz += cz * 8;
    } else if (enc) {
      base.px = e.px;
      base.py = e.py;
      base.pz = e.pz;
    }
    base.mode = e.mode;
    base.act = e.act;
    base.actAge = e.actAge;
    base.o0 = e.o0;
    base.o1 = e.o1;
    base.o2 = e.o2;
    base.look = e.look;
    base.hp = e.hp;
    base.flags = e.flags;
  }
  return true;
}
/** known: kimlikten varlığa istemci tarafı tablo. Güncellenen varlığı döndürür. */
export function readEnt(r: Reader, known: Map<number, NetEnt>): NetEnt | null {
  const id = r.u16();
  const m = r.u8();
  let e = known.get(id);
  if (m & M.fresh) {
    e = {
      id,
      kind: r.u8(),
      look2: r.u8(),
      name: r.str(),
      px: 0,
      py: 0,
      pz: 0,
      mode: 0,
      act: 0,
      actAge: 0,
      o0: 0,
      o1: 0,
      o2: 0,
      look: 0,
      hp: 0,
      flags: 0,
    };
    known.set(id, e);
  }
  const t = e ?? {
    id,
    kind: 0,
    name: '',
    look2: 0,
    px: 0,
    py: 0,
    pz: 0,
    mode: 0,
    act: 0,
    actAge: 0,
    o0: 0,
    o1: 0,
    o2: 0,
    look: 0,
    hp: 0,
    flags: 0,
  };
  const enc = m & 3;
  if (enc === 1) {
    t.px += r.i8();
    t.py += r.i8();
    t.pz += r.i8();
  } else if (enc === 2) {
    t.px += r.i8() * 8;
    t.py += r.i8() * 8;
    t.pz += r.i8() * 8;
  } else if (enc === 3) {
    t.px = r.u24();
    t.py = r.u24();
    t.pz = r.u24();
  }
  if (m & M.mode) {
    t.mode = r.u8();
    t.act = r.u8();
    t.actAge = r.u8();
  }
  if (m & M.orient) {
    t.o0 = r.u8();
    if (t.mode !== Mode.fly) {
      t.o1 = r.u8();
      t.o2 = r.u8();
    }
  }
  if (m & M.look) t.look = r.u32();
  if (m & M.stat) {
    t.hp = r.u8();
    t.flags = r.u8();
  }
  return e ?? null;
}
/** Görünüm paketi: 8 alan × 4 bit. */
export const packLook = (
  pollen: number,
  pollenSp: number,
  nectar: number,
  age: number,
  wet: number,
  heat: number,
  dust: number,
  wear: number,
) => {
  const q = (v: number) => Math.max(0, Math.min(15, Math.round(v * 15)));
  return (
    (q(pollen) |
      (Math.min(15, pollenSp) << 4) |
      (q(nectar) << 8) |
      (q(age) << 12) |
      (q(wet) << 16) |
      (q(heat) << 20) |
      (q(dust) << 24) |
      (q(wear) << 28)) >>>
    0
  );
};
export const unpackLook = (l: number) => {
  const g = (s: number) => ((l >>> s) & 15) / 15;
  return {
    pollen: g(0),
    pollenSp: (l >>> 4) & 15,
    nectar: g(8),
    age: g(12),
    wet: g(16),
    heat: g(20),
    dust: g(24),
    wear: g(28),
  };
};

/** Basit tekrar kodlaması: petek ve çiçek dizilerinin ilk gönderimi. */
export function rle(a: Uint8Array): Uint8Array {
  const o: number[] = [];
  for (let i = 0; i < a.length; ) {
    const v = a[i]!;
    let n = 1;
    while (n < 255 && i + n < a.length && a[i + n] === v) n++;
    o.push(n, v);
    i += n;
  }
  return new Uint8Array(o);
}
export function unrle(a: Uint8Array, len: number): Uint8Array {
  const o = new Uint8Array(len);
  let n = 0;
  for (let i = 0; i + 1 < a.length; i += 2) {
    o.fill(a[i + 1]!, n, n + a[i]!);
    n += a[i]!;
  }
  return o;
}
