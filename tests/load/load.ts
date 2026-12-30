// Yük: 80 sahte istemci gerçek soketle bağlanır, 30 Hz girdi yollar. Tik p99 < 15 ms ve istemci başına ≤ 12 KB/sn olmalı.
// Kalabalık en kötü duruma göre dağıtılır: üçte biri petekte, üçte biri girişte, üçte biri çayırda.
import { WebSocket } from 'ws';
import { offsetFor, server } from '../../scripts/stage.ts';
import { Btn } from '../../shared/constants.ts';
import {
  INPUT_BYTES,
  Msg,
  type NetInput,
  PROTOCOL,
  Reader,
  readSelf,
  type SelfState,
  Writer,
  writeInput,
} from '../../shared/protocol.ts';
import { World } from '../../shared/world.ts';

const N = Number(process.env.N ?? 80);
const WARM = 8;
const RUN = Number(process.env.SEC ?? 30);
const S = await server({ MAX_PER_IP: '200', TIME_OFFSET: String(offsetFor(1.35, 0.42)) });
const W = new World();
const gate = W.gate(24);
class Fake {
  ws: WebSocket;
  bytes = 0;
  snaps = 0;
  gaps: number[] = [];
  last = 0;
  self: SelfState | null = null;
  seq = 0;
  k: number;
  joined = false;
  t = Math.random() * 9;
  closed = 0;
  constructor(k: number) {
    this.k = k;
    this.ws = new WebSocket(S.ws);
    this.ws.binaryType = 'nodebuffer';
    this.ws.on('open', () =>
      this.ws.send(JSON.stringify({ t: 'join', name: `Yük${k}`, kind: k % 9 === 8 ? 1 : 0, lang: 'tr', v: PROTOCOL })),
    );
    this.ws.on('close', (c) => {
      this.closed = c || 1;
    });
    this.ws.on('error', () => {});
    this.ws.on('message', (d: Buffer, bin: boolean) => {
      this.bytes += d.length;
      if (!bin) {
        if (!this.joined && String(d).includes('"welcome"')) {
          this.joined = true;
          this.place();
        }
        return;
      }
      const r = new Reader(d);
      if (r.u8() !== Msg.snapshot) return;
      r.u32();
      this.self = readSelf(r);
      const n = performance.now();
      if (this.last) this.gaps.push(n - this.last);
      this.last = n;
      this.snaps++;
    });
  }
  place() {
    const k = this.k % 3;
    const a = Math.random() * 6.28;
    const r = Math.random() * 60;
    this.ws.send(
      JSON.stringify({
        t: 'dev',
        set: { energy: 100, heat: 36 },
        ...(k === 0
          ? { cell: 14400 + Math.floor(Math.random() * 4800) }
          : {
              tp:
                k === 1
                  ? [gate[0] + Math.cos(a) * r, gate[1] + 10 + Math.random() * 20, gate[2] + 30 + Math.sin(a) * r]
                  : [Math.cos(a) * r * 9, 60, -300 + Math.sin(a) * r * 9],
            }),
      }),
    );
  }
  step(dt: number, w: Writer) {
    if (this.ws.readyState !== 1 || !this.joined) return;
    this.t += dt;
    const a = Math.sin(this.t * 0.7) * 2 + this.k;
    const up = this.self ? (this.self.y < 45 ? 0.5 : -0.2) : 0;
    const i: NetInput = {
      seq: (this.seq = (this.seq + 1) & 65535),
      wx: Math.sin(a) * 0.8,
      wy: this.k % 3 === 0 ? 0 : up,
      wz: -Math.cos(a) * 0.8,
      yaw: ((a + Math.PI) % (2 * Math.PI)) - Math.PI,
      pitch: 0,
      btn: (Math.sin(this.t * 1.3) > 0.7 ? Btn.sprint : 0) | (Math.sin(this.t * 0.9) > 0.4 ? Btn.use : 0),
    };
    w.reset();
    writeInput(w, i);
    this.ws.send(w.done().slice());
  }
}
const all: Fake[] = [];
for (let i = 0; i < N; i++) {
  all.push(new Fake(i));
  if (i % 10 === 9) await new Promise((r) => setTimeout(r, 60));
}
const w = new Writer(64);
const t0 = performance.now();
let n = 0;
const timer = setInterval(() => {
  const want = Math.floor((performance.now() - t0) / (1000 / 30));
  while (n < want) {
    for (const f of all) f.step(1 / 30, w);
    n++;
  }
}, 8);
await new Promise((r) => setTimeout(r, WARM * 1000));
for (const f of all) {
  f.bytes = 0;
  f.snaps = 0;
  f.gaps = [];
}
const m0 = performance.now();
const worst: number[] = [];
const avg: number[] = [];
const poll = setInterval(
  () =>
    void fetch(`${S.api}/health`)
      .then((r) => r.json())
      .then((h: any) => {
        worst.push(h.tickP99);
        avg.push(h.tickAvg);
      })
      .catch(() => {}),
  2000,
);
await new Promise((r) => setTimeout(r, RUN * 1000));
clearInterval(poll);
clearInterval(timer);
const sec = (performance.now() - m0) / 1000;
const h = (await (await fetch(`${S.api}/health`)).json()) as any;
const live = all.filter((f) => f.ws.readyState === 1 && f.joined);
const kb = live.map((f) => f.bytes / 1024 / sec).sort((a, b) => a - b);
const gaps = live.flatMap((f) => f.gaps).sort((a, b) => a - b);
const q = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? NaN;
let bad = 0;
const check = (name: string, ok: boolean, d: string) => {
  console.log(ok ? '✔' : '✖', name, d);
  if (!ok) bad++;
};
check('bağlı istemci', live.length === N, `${live.length}/${N}, sunucuda oyuncu ${h.players}, varlık ${h.ents}`);
check(
  'tik p99 < 15 ms',
  Math.max(...worst, h.tickP99) < 15,
  `ortalama ${q(avg, 0.5).toFixed(2)} ms, p99 (en kötü ölçüm) ${Math.max(...worst, h.tickP99).toFixed(2)} ms`,
);
const mean = kb.reduce((a, b) => a + b, 0) / kb.length;
check(
  'istemci başına ≤ 12 KB/sn',
  mean <= 12,
  `ortalama ${mean.toFixed(1)}, medyan ${q(kb, 0.5).toFixed(1)}, en çok ${q(kb, 1).toFixed(1)} KB/sn`,
);
check(
  'anlık görüntü akışı',
  q(gaps, 0.99) < 140,
  `${(live.reduce((a, f) => a + f.snaps, 0) / live.length / sec).toFixed(1)} Hz, aralık p99 ${q(gaps, 0.99).toFixed(0)} ms`,
);
console.log(`   gruplar KB/sn: petek ${grp(0)}, giriş ${grp(1)}, çayır ${grp(2)}; girdi ${INPUT_BYTES} bayt × 30`);
function grp(k: number) {
  const a = live.filter((f) => f.k % 3 === k).map((f) => f.bytes / 1024 / sec);
  return (a.reduce((p, c) => p + c, 0) / a.length).toFixed(1);
}
for (const f of all) f.ws.terminate();
await S.close();
process.exit(bad ? 1 : 0);
