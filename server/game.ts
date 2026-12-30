// Oyunun yetkili dünyası: 30 Hz tik, girdiler, varlıklar ve anlık görüntüler.
import { Btn, DT, Kind, MAX_PLAYERS, MIN_BEES, SNAP_EVERY, TICK, type Job } from '../shared/constants.ts';
import { World } from '../shared/world.ts';
import { stepMove, type MoveEnv } from '../shared/move.ts';
import { calendar } from '../shared/seasons.ts';
import { Flag, PROTOCOL, type NetInput, type SelfState } from '../shared/protocol.ts';
import { Mode } from '../shared/actions.ts';
import { Rng } from '../shared/rng.ts';
import { Ent } from './ent.ts';
import { Client } from './client.ts';
import { Brain } from './bots.ts';
import { Flora } from './flora.ts';
import { Sky } from './weather.ts';
import { Acts } from './acts.ts';
import { live } from './life.ts';

export class Game {
  world = new World(); tick = 0; ents: Ent[] = []; byId = new Map<number, Ent>(); clients = new Set<Client>(); rng = new Rng(Date.now()); private nextId = 1; private env: MoveEnv = { world: this.world, speed: 1, windX: 0, windZ: 0, canFly: true }; tickMs = new Float32Array(600); private timer: NodeJS.Timeout | null = null;
  /** Epoch saniyesi. Testlerde ileri alınabilir. */
  offset = Number(process.env.TIME_OFFSET ?? 0); now() { return Date.now() / 1000 + this.offset; }
  flora = new Flora(this.world); sky = new Sky(this.rng, this.now()); acts = new Acts(this); time = 0;
  constructor() { this.world.setSeason(this.sky.cal.season); while (this.ents.length < MIN_BEES) this.spawnBot(Kind.bee); }

  start() { let next = performance.now(); const loop = () => { const t = performance.now(); let n = 0; while (next <= t && n++ < 5) { const a = performance.now(); this.step(); this.tickMs[this.tick % 600] = performance.now() - a; next += 1000 / TICK; } if (next < t - 500) next = t; this.timer = setTimeout(loop, Math.max(0, next - performance.now())); }; loop(); }
  stop() { if (this.timer) clearTimeout(this.timer); }

  spawn(kind: number): Ent { let id = this.nextId; while (this.byId.has(id) || id === 0) id = (id + 1) & 65535; this.nextId = (id + 1) & 65535; const e = new Ent(id, kind); this.ents.push(e); this.byId.set(id, e); return e; }
  remove(e: Ent) { e.gone = true; this.byId.delete(e.id); const i = this.ents.indexOf(e); if (i >= 0) this.ents.splice(i, 1); }
  spawnBot(kind: number) { const e = this.spawn(kind), r = this.rng, a = r.range(0, 6.28), d = r.range(90, 400); e.body.x = Math.cos(a) * d; e.body.z = -700 + Math.abs(Math.sin(a)) * d + 80; e.body.y = this.world.height(e.body.x, e.body.z) + r.range(20, 50); e.bot = new Brain(this, e); e.age = r.range(4, 34); e.name = ''; return e; }

  join(c: Client, m: Record<string, unknown>) {
    if (c.ent) return; if ([...this.clients].filter((x) => x.ent).length >= MAX_PLAYERS) { c.raw({ t: 'full' }); return; }
    const e = this.spawn(m.kind === 1 ? Kind.hornet : Kind.bee), g = this.world.gate(26); e.body.x = g[0] + this.rng.range(-8, 8); e.body.y = g[1] + this.rng.range(0, 8); e.body.z = g[2] + this.rng.range(0, 10); e.body.hz = 1; e.name = String(m.name ?? '').slice(0, 16); e.client = c; c.ent = e;
    const bot = this.ents.find((x) => x.bot && x.kind === e.kind); if (bot) this.remove(bot);
    c.raw({ t: 'welcome', id: e.id, protocol: PROTOCOL, digest: this.world.digest, tick: this.tick, now: this.now() }); c.raw(this.sky.message()); c.bin(this.flora.all());
  }
  leave(c: Client) { this.clients.delete(c); if (c.ent) { this.remove(c.ent); if (c.ent.isBee) this.spawnBot(Kind.bee); c.ent = null; } }
  message(c: Client, m: Record<string, unknown>) { if (m.t === 'join') this.join(c, m); else if (m.t === 'dev' && process.env.DEV === '1' && c.ent) this.dev(c.ent, m); }
  /** Yalnız DEV=1 iken: testler için ışınlanma ve durum değiştirme. */
  private dev(e: Ent, m: Record<string, any>) { if (m.tp) { Object.assign(e.body, { x: m.tp[0], y: m.tp[1], z: m.tp[2], vx: 0, vy: 0, vz: 0, mode: m.mode ?? Mode.fly, air: 1, swim: 0 }); } if (m.set) Object.assign(e, m.set); if (m.offset !== undefined) this.offset = Number(m.offset); if (m.wx !== undefined) this.sky.force = m.wx as string; }
  /** Yağmurdan korunaklı mı: ağaç tacının altı. */
  sheltered(x: number, y: number, z: number) { for (const t of this.world.trees) if ((t.x - x) ** 2 + (t.z - z) ** 2 < (t.pine ? 70 : 120) ** 2 && y < t.y + t.h * 0.5) return true; const dx = x, dz = z + 700; return dx * dx + dz * dz < 190 * 190; }
  homeTemp(_e: Ent) { return 33.5; }
  gain(e: Ent, j: Job, v: number) { e.xp[j] += v; }
  broadcast(o: unknown) { for (const c of this.clients) if (c.ent) c.event(o); }

  private move(e: Ent, i: NetInput) { e.prevBtn = e.input.btn; e.input = i; const v = this.env; v.speed = e.speed; v.canFly = e.canFly; v.windX = this.sky.windX; v.windZ = this.sky.windZ; stepMove(e.body, i, v, DT); }
  step() {
    this.tick++; this.time += DT; const t = this.now(), S = this.sky; S.step(DT, t); if (this.tick % 30 === 1) this.world.setSeason(S.cal.season); this.flora.step(S.cal.season, S.night, S.rain);
    for (const e of this.ents) {
      if (e.bot) { if ((this.tick + e.id) % 4 === 0) e.bot.think(DT * 4); this.move(e, e.input); }
      else { // oyuncu kendi girdi akışıyla ilerler; bütçe hız hilesini önler
        e.budget = Math.min(e.budget + 1, 10); let n = 0; while (e.queue.length && e.budget >= 1) { const i = e.queue.shift()!; this.move(e, i); e.ack = i.seq; e.budget--; n++; } e.idle = n ? 0 : e.idle + DT; if (e.idle > 0.6) this.move(e, { ...e.input, wx: 0, wy: 0, wz: 0, btn: 0 });
      }
      live(this, e, DT); if ((this.tick + e.id) % 3 === 0) this.acts.resolve(e); this.acts.run(e, DT); e.actT += DT; e.inside = Math.max(this.world.inHive(e.body.x, e.body.y, e.body.z), this.world.inNest(e.body.x, e.body.y, e.body.z)); e.record(this.tick);
    }
    if (S.changed || this.tick % 240 === 0) { S.changed = false; this.broadcast(S.message()); } if (this.tick % 10 === 0) { const d = this.flora.delta(); if (d) for (const c of this.clients) if (c.ent) c.bin(d); }
    if (this.tick % SNAP_EVERY === 0) { for (const e of this.ents) e.refresh(); for (const c of this.clients) c.snapshot(this.ents); }
  }
  selfState(e: Ent): SelfState { const b = e.body; return { ...b, ack: e.ack, id: e.id, act: e.act, actAge: Math.min(e.actT, 16), speed: e.speed, windX: this.sky.windX, windZ: this.sky.windZ, flags: (e.canFly ? Flag.canFly : 0) | (e.inside > 0.5 ? Flag.inside : 0), energy: e.energy, heat: e.heat, hp: e.hp, wear: e.wear, nectar: e.nectar, pollen: e.pollen, pollenSp: e.pollenSp, water: e.water, resin: e.resin, wax: e.wax, jelly: e.jelly, wet: e.wet, age: e.age, hint: e.hint, hintRef: e.hintRef, prog: e.prog, meter: e.meter } as SelfState; }
  stats() { const a = [...this.tickMs].sort((p, q) => p - q); return { players: [...this.clients].filter((c) => c.ent).length, ents: this.ents.length, tickAvg: a.reduce((p, q) => p + q, 0) / a.length, tickP99: a[Math.floor(a.length * 0.99)]!, calendar: calendar(this.now()) }; }
}
void Btn; void Mode;
