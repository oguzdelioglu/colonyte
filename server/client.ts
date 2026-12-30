// Bağlı bir oyuncu: ileti çözme, hız sınırı ve kişiye özel anlık görüntü.
import type { WebSocket } from 'ws';
import {
  INPUT_BYTES,
  Msg,
  type NetEnt,
  Reader,
  readInput,
  type SelfState,
  Writer,
  writeEnt,
  writeSelf,
} from '../shared/protocol.ts';
import { HIVE } from '../shared/world.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

let joined = 0;
const NEAR2 = 70 * 70;
const MID2 = 170 * 170;
const FAR2 = 430 * 430;
const MAX_ENTS = 72;
export class Client {
  ws: WebSocket;
  game: Game;
  ent: Ent | null = null;
  known = new Map<number, NetEnt>();
  lang: 'tr' | 'en' = 'tr';
  token = '';
  ip: string;
  rtt = 60;
  private tokens = 80;
  private last = Date.now();
  private w = new Writer(8192);
  private snapN = 0;
  sent = 0;
  private outbox: unknown[] = [];
  sigAt = 0;
  codeAt = -99;
  recoverAt = 0;
  helpAt = -99;
  skipAt = -99;
  alive = true;
  mutedUntil = 0;
  strikes = 0; /** anlık görüntünün hangi tikte yazılacağı */
  phase = joined++;
  constructor(ws: WebSocket, game: Game, ip: string) {
    this.ws = ws;
    this.game = game;
    this.ip = ip;
    ws.binaryType = 'nodebuffer';
    ws.on('message', (d: Buffer, bin: boolean) => {
      if (!this.take(bin ? 1 : 3)) {
        if (++this.strikes > 200) ws.close(1008, 'hız sınırı');
        return;
      }
      try {
        if (bin) this.binary(d);
        else this.text(d);
      } catch {
        if (++this.strikes > 20) ws.close(1007, 'bozuk ileti');
      }
    });
    ws.on('close', () => {
      this.alive = false;
      game.leave(this);
    });
    ws.on('error', () => ws.terminate());
    ws.on('pong', () => {
      this.alive = true;
    });
  }
  /** Jeton kovası: saniyede 45 girdi, kısa patlamalara izin. */
  private take(n: number) {
    const now = Date.now();
    this.tokens = Math.min(90, this.tokens + ((now - this.last) / 1000) * 45);
    this.last = now;
    if (this.tokens < n) return false;
    this.tokens -= n;
    return true;
  }
  private binary(d: Buffer) {
    if (d.length % INPUT_BYTES !== 0 || d.length > INPUT_BYTES * 8) throw new Error('boyut');
    const r = new Reader(d);
    while (r.left) {
      if (r.u8() !== Msg.input) throw new Error('tür');
      const i = readInput(r);
      const e = this.ent;
      if (!e) continue;
      if (e.queue.length < 24) e.queue.push(i);
    }
  }
  private text(d: Buffer) {
    if (d.length > 1024) throw new Error('uzun');
    const m = JSON.parse(d.toString()) as Record<string, unknown>;
    if (m.t === 'ping') {
      this.rtt = Math.min(500, Math.max(0, Number(m.rtt) || 0));
      this.raw({ t: 'pong', c: m.c, s: this.game.now() });
      return;
    }
    this.game.message(this, m);
  }
  raw(o: unknown) {
    if (this.ws.readyState !== 1) return;
    const s = JSON.stringify(o);
    this.sent += s.length;
    this.ws.send(s);
  }
  /** Olaylar bir sonraki anlık görüntüyle toplu gider. */
  event(o: unknown) {
    if (this.outbox.length < 80) this.outbox.push(o);
  }
  private noted = new Map<string, number>();
  /** Aynı türden bildirimi en çok 6 saniyede bir gönderir. */
  notify(k: string, by: Ent) {
    const now = Date.now();
    if (now - (this.noted.get(k) ?? 0) < 6000) return;
    this.noted.set(k, now);
    this.event({ t: k, id: by.id, by: by.name });
  }
  bin(b: Uint8Array) {
    if (this.ws.readyState !== 1) return;
    this.sent += b.length;
    this.ws.send(b);
  }

  snapshot(ents: Ent[]) {
    const e = this.ent;
    if (this.outbox.length) {
      this.raw({ t: 'ev', l: this.outbox });
      this.outbox = [];
    }
    if (!e || this.ws.readyState !== 1) return;
    if (this.ws.bufferedAmount > 200_000) return; // geride kalan istemciye yığma
    const k = this.snapN++;
    const w = this.w.reset();
    const g = this.game;
    const b = e.body;
    w.u8(Msg.snapshot).u32(g.tick);
    writeSelf(w, g.selfState(e) as SelfState);
    const at = w.n;
    w.u8(0).u8(0);
    let n = 0;
    let gone = 0;
    const inside = e.inside > 0.5;
    const near: [number, Ent][] = [];
    for (const o of ents) {
      if (o === e) continue;
      const d = o.dist2(b);
      let see = d < FAR2;
      if (see && o.inside > 0.5 !== inside && !(o.holder === e || o === e.holder)) {
        const q = inside ? o.body : b;
        see = d < 90 * 90 && q.z > HIVE.z + 20;
      }
      if (see) near.push([d, o]);
    }
    if (near.length > MAX_ENTS) {
      near.sort((p, q) => p[0] - q[0]);
      near.length = MAX_ENTS;
    }
    const seen = new Set<number>();
    for (const [d, o] of near) {
      seen.add(o.id);
      const base = this.known.get(o.id);
      if (base && d > NEAR2 && (d > MID2 ? (k + o.id) % 4 : (k + o.id) % 2) !== 0) continue;
      if (writeEnt(w, o.net, base)) n++;
      if (!base) this.known.set(o.id, { ...o.net });
    }
    for (const id of this.known.keys())
      if (!seen.has(id)) {
        this.known.delete(id);
        if (gone < 255) {
          w.u16(id);
          gone++;
        }
      }
    w.view.setUint8(at, n);
    w.view.setUint8(at + 1, gone);
    this.bin(w.done());
  }
}
