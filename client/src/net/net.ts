// Sunucu bağlantısı: saat eşleme, anlık görüntü çözme, varlık örnekleri. ?lag=120 yapay gecikme ekler.

import { Mode } from '../../../shared/actions.ts';
import { DT } from '../../../shared/constants.ts';
import {
  angD,
  Msg,
  type NetEnt,
  type NetInput,
  octDec,
  posD,
  Reader,
  readEnt,
  readSelf,
  type SelfState,
  surfBasis,
  unrle,
  Writer,
  writeInput,
} from '../../../shared/protocol.ts';
import { CELLS } from '../../../shared/world.ts';

export interface Sample {
  t: number;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  hx: number;
  hy: number;
  hz: number;
  mode: number;
}
export interface Remote {
  net: NetEnt;
  buf: Sample[];
  gap: number;
  actT: number;
  act: number;
  bornAt: number;
}
type Handler = (m: any) => void;

export class Net {
  ws!: WebSocket;
  self: SelfState | null = null;
  known = new Map<number, NetEnt>();
  remotes = new Map<number, Remote>();
  tick = 0;
  private clock = -Infinity;
  rtt = 0;
  bytes = 0;
  rate = 0;
  private mark = 0;
  private markAt = 0;
  private on = new Map<string, Handler[]>();
  epoch = 0;
  flowers: Uint8Array | null = null;
  comb: Uint8Array = new Uint8Array(CELLS);
  combReady = false;
  open = false;
  lag = 0;
  onSelf: (s: SelfState) => void = () => {};
  onFlower: (id: number) => void = () => {};
  onComb: (id: number) => void = () => {};
  private w = new Writer(64);
  private pingT = 0;
  constructor(lag = 0) {
    this.lag = lag;
  }
  listen(t: string, f: Handler) {
    const a = this.on.get(t) ?? [];
    a.push(f);
    this.on.set(t, a);
  }
  private emit(t: string, m: any) {
    for (const f of this.on.get(t) ?? []) f(m);
  }
  connect(url: string) {
    const ws = (this.ws = new WebSocket(url));
    ws.binaryType = 'arraybuffer';
    const half = this.lag / 2;
    const later = (f: () => void) => (half ? setTimeout(f, half) : f());
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.open = true;
      this.emit('open', null);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.open = false;
      this.rtt = 0;
      this.emit('close', e);
    };
    ws.onmessage = (e) =>
      later(() => {
        if (this.ws !== ws) return; /* eski bağlantının artığı */
        if (typeof e.data === 'string') {
          this.bytes += e.data.length;
          this.text(JSON.parse(e.data));
        } else {
          this.bytes += e.data.byteLength;
          this.binary(new Reader(e.data));
        }
      });
  }
  close() {
    this.ws?.close();
  }
  /** Bağlantıyı bilerek bırakır: kapanış olayı yayılmaz. */
  drop() {
    const ws = this.ws;
    if (!ws) return;
    ws.onclose = ws.onmessage = ws.onopen = null;
    ws.close();
    this.open = false;
    this.self = null;
    this.known.clear();
    this.remotes.clear();
  }
  send(o: unknown) {
    const s = JSON.stringify(o);
    const f = () => {
      if (this.ws.readyState === 1) this.ws.send(s);
    };
    if (this.lag) setTimeout(f, this.lag / 2);
    else f();
  }
  input(i: NetInput) {
    writeInput(this.w.reset(), i);
    const b = this.w.done();
    const f = () => {
      if (this.ws.readyState === 1) this.ws.send(b);
    };
    if (this.lag) setTimeout(f, this.lag / 2);
    else f();
  }
  private text(m: any) {
    if (m.t === 'pong') {
      const now = performance.now();
      const r = now - m.c;
      this.rtt = this.rtt ? this.rtt * 0.8 + r * 0.2 : r;
      this.epoch = m.s - (now - r / 2) / 1000;
      return;
    }
    if (m.t === 'welcome') {
      this.epoch = m.now - performance.now() / 1000;
      this.known.clear();
      this.remotes.clear();
      this.clock = -Infinity;
    }
    if (m.t === 'ev') for (const e of m.l) this.emit(e.t, e);
    else this.emit(m.t, m);
  }
  /** Sunucu saatinin (epoch sn) tahmini. */
  now() {
    return performance.now() / 1000 + this.epoch;
  }
  /** Sunucu tik saati (sn): en az gecikmeli paketlere göre, yavaşça düzelen tahmin. */
  serverT() {
    return performance.now() / 1000 + this.clock;
  }
  private binary(r: Reader) {
    const kind = r.u8();
    if (kind === Msg.snapshot) {
      this.tick = r.u32();
      const t = this.tick * DT;
      const off = t - performance.now() / 1000;
      this.clock =
        off > this.clock || this.clock === -Infinity || off < this.clock - 1
          ? off
          : this.clock + (off - this.clock) * 0.02;
      const s = readSelf(r);
      this.self = s;
      const n = r.u8();
      const g = r.u8();
      for (let i = 0; i < n; i++) {
        const e = readEnt(r, this.known);
        if (e) this.push(e, t);
      }
      for (let i = 0; i < g; i++) {
        const id = r.u16();
        this.known.delete(id);
        this.remotes.delete(id);
      }
      this.onSelf(s);
    } else if (kind === Msg.flowers) {
      const n = r.u16();
      this.flowers = unrle(r.bytes(r.left), n);
      this.onFlower(-1);
    } else if (kind === Msg.flowerDelta) {
      while (r.left >= 3) {
        const id = r.u16();
        const v = r.u8();
        if (this.flowers) this.flowers[id] = v;
        this.onFlower(id);
      }
    } else if (kind === Msg.comb) {
      this.comb = unrle(r.bytes(r.left), CELLS);
      this.combReady = true;
      this.onComb(-1);
    } else if (kind === Msg.combDelta) {
      while (r.left >= 3) {
        const id = r.u16();
        const v = r.u8();
        this.comb[id] = v;
        this.onComb(id);
      }
    }
  }
  private push(e: NetEnt, t: number) {
    let o = this.remotes.get(e.id);
    if (!o || o.net !== e) {
      o = { net: e, buf: [], gap: 0.067, actT: t, act: e.act, bornAt: t };
      this.remotes.set(e.id, o);
    }
    let nx = 0;
    let ny = 1;
    let nz = 0;
    let hx: number;
    let hy = 0;
    let hz: number;
    if (e.mode === Mode.fly) {
      const a = angD(e.o0);
      hx = -Math.sin(a);
      hz = -Math.cos(a);
    } else {
      const i8 = (v: number) => (v > 127 ? v - 256 : v);
      [nx, ny, nz] = octDec(i8(e.o1), i8(e.o2));
      const b = surfBasis(nx, ny, nz);
      const a = angD(e.o0);
      const c = Math.cos(a);
      const s = Math.sin(a);
      hx = b[0] * c + b[3] * s;
      hy = b[1] * c + b[4] * s;
      hz = b[2] * c + b[5] * s;
    }
    if (o.act !== e.act || e.actAge / 15 < 0.2) {
      o.act = e.act;
      o.actT = t - e.actAge / 15;
    }
    const last = o.buf[o.buf.length - 1];
    const s: Sample = { t, x: posD(e.px), y: posD(e.py), z: posD(e.pz), nx, ny, nz, hx, hy, hz, mode: e.mode };
    if (last) {
      const g = t - last.t;
      if (g > 0.4) o.buf.push({ ...last, t: t - 0.067 });
      else if (g > 0) o.gap = o.gap * 0.8 + g * 0.2;
    }
    o.buf.push(s);
    if (o.buf.length > 12) o.buf.shift();
  }
  stats(now: number) {
    if (now - this.pingT > 1500 && this.open) {
      this.pingT = now;
      this.send({ t: 'ping', c: performance.now(), rtt: Math.round(this.rtt) });
    }
    if (now - this.markAt > 1000) {
      this.rate = (this.bytes - this.mark) / ((now - this.markAt) / 1000);
      this.mark = this.bytes;
      this.markAt = now;
    }
  }
}

/** Örnek tamponundan t anındaki hâl (Hermite). Hız da döner. */
export function sampleAt(b: Sample[], t: number, o: Sample & { vx: number; vy: number; vz: number }): boolean {
  const n = b.length;
  if (!n) return false;
  let k = n - 1;
  while (k > 0 && b[k]!.t > t) k--;
  const a = b[k]!;
  const c = b[Math.min(k + 1, n - 1)]!;
  if (a === c || t <= a.t) {
    const dt = Math.min(Math.max(t - a.t, 0), 0.12);
    const p = b[k - 1];
    let vx = 0;
    let vy = 0;
    let vz = 0;
    if (p && a.t > p.t && t > a.t && t - a.t < 0.25) {
      const q = 1 / (a.t - p.t);
      vx = (a.x - p.x) * q;
      vy = (a.y - p.y) * q;
      vz = (a.z - p.z) * q;
    }
    Object.assign(o, a);
    o.x += vx * dt;
    o.y += vy * dt;
    o.z += vz * dt;
    o.vx = vx;
    o.vy = vy;
    o.vz = vz;
    return true;
  }
  const h = c.t - a.t;
  const u = (t - a.t) / h;
  const p = b[k - 1];
  const q = b[k + 2];
  const i0 = 1 / h;
  const ma = p && a.t - p.t < 0.5 ? 1 / (c.t - p.t) : 0;
  const mb = q ? 1 / (q.t - a.t) : 0;
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = 1 - h00;
  const h11 = u3 - u2;
  const d00 = (6 * u2 - 6 * u) / h;
  const d10 = 3 * u2 - 4 * u + 1;
  const d11 = 3 * u2 - 2 * u;
  for (const [ax, vx] of [
    ['x', 'vx'],
    ['y', 'vy'],
    ['z', 'vz'],
  ] as const) {
    const s = (c[ax] - a[ax]) * i0;
    const va = ma ? (c[ax] - p![ax]) * ma : s;
    const vb = mb ? (q![ax] - a[ax]) * mb : s;
    o[ax] = a[ax] * h00 + va * h * h10 + c[ax] * h01 + vb * h * h11;
    o[vx] = d00 * (a[ax] - c[ax]) + va * d10 + vb * d11;
  }
  const mix = (f: 'nx' | 'ny' | 'nz' | 'hx' | 'hy' | 'hz') => {
    o[f] = a[f] + (c[f] - a[f]) * u;
  };
  mix('nx');
  mix('ny');
  mix('nz');
  mix('hx');
  mix('hy');
  mix('hz');
  const l = Math.hypot(o.nx, o.ny, o.nz) || 1;
  const m = Math.hypot(o.hx, o.hy, o.hz) || 1;
  o.nx /= l;
  o.ny /= l;
  o.nz /= l;
  o.hx /= m;
  o.hy /= m;
  o.hz /= m;
  o.mode = u > 0.5 ? c.mode : a.mode;
  o.t = t;
  return true;
}
