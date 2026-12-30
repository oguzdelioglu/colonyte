// Testler için sahte soket ve hızlandırılmış dünya yardımcıları.
import { Game, type GameOptions } from '../../server/game.ts';
import { Client } from '../../server/client.ts';
import { Brain, type Role } from '../../server/bots.ts';
import type { Ent } from '../../server/ent.ts';
import type { NetInput } from '../../shared/protocol.ts';
import { AUTUMN_S, DAY_S, DT, SPRING_S, SUMMER_S, WINTER_S } from '../../shared/constants.ts';

/** Mevsim (0..4) ve gün saati (0..1) için epoch saniyesi. */
export function epochFor(season: number, day: number) { const len = [SPRING_S, SUMMER_S, AUTUMN_S, WINTER_S], start = [WINTER_S, WINTER_S + SPRING_S, WINTER_S + SPRING_S + SUMMER_S, 0], s = Math.floor(season); let t = 7200 + 14400 * 1000 + start[s]! + (season - s) * len[s]!; t += ((((day - ((t / DAY_S) % 1)) % 1) + 1) % 1) * DAY_S; return t; }
export class Player {
  got: any[] = []; bytes = 0; c: Client; g: Game; seq = 0; brain: Brain | null = null; input: Omit<NetInput, 'seq'> = { wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 }; private h: Record<string, (...a: any[]) => void> = {}; closed = false; token = '';
  constructor(g: Game) { this.g = g; const ws: any = { readyState: 1, bufferedAmount: 0, on: (k: string, f: any) => { this.h[k] = f; }, send: (d: any) => { if (typeof d === 'string') { this.bytes += d.length; const m = JSON.parse(d); if (m.t === 'ev') this.got.push(...m.l); else this.got.push(m); if (m.t === 'welcome') this.token = m.token; } else this.bytes += d.length; }, close: () => { this.closed = true; ws.readyState = 3; this.h.close?.(); }, terminate: () => {} }; this.c = new Client(ws, g, '1'); g.clients.add(this.c); }
  get ent(): Ent { return this.c.ent!; }
  join(o: Record<string, unknown> = {}) { this.g.message(this.c, { t: 'join', name: 'Test', kind: 0, ...o }); return this; }
  last(t: string) { return this.got.filter((m) => m.t === t).pop(); }
  all(t: string) { return this.got.filter((m) => m.t === t); }
  leave() { this.h.close?.(); }
  auto(role: Role) { this.brain = new Brain(this.g, this.ent, role); return this; }
  /** Bir tiklik girdi: özdevinim ya da elle ayarlanan girdi. */
  feed(tick: number) { const e = this.c.ent; if (!e || !e.alive) return; if (this.brain) { const real = e.input; e.input = { seq: 0, ...this.input }; if (tick % 4 === 0) this.brain.think(DT * 4); this.input = { ...e.input }; e.input = real; } e.queue.push({ ...this.input, seq: (this.seq = (this.seq + 1) & 65535) }); }
}
export function world(o: GameOptions & { season?: number; day?: number } = {}) { const g = new Game({ seed: 7, bees: 6, hornets: false, epoch: epochFor(o.season ?? 1.2, o.day ?? 0.4), ...o }); g.sky.force = 'clear'; return g; }
export function run(g: Game, sec: number, players: Player[] = [], each?: (t: number) => boolean | void) { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) { for (const p of players) p.feed(i); g.step(); if (each?.(i / 30)) return i / 30; } return sec; }
