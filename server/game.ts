// The authoritative world: the 30 Hz tick, all beings in it, and the entrance to everything that happens to them.
// The parts are in game/: arrival and departure of players, birth, population, dance, casualties and messages.

import { DT, hornetCap, type Job, Kind, MIN_BEES, SNAP_EVERY, TICK } from '../shared/constants.ts';
import type { SelfState } from '../shared/protocol.ts';
import { Rng } from '../shared/rng.ts';
import { calendar } from '../shared/seasons.ts';
import { World } from '../shared/world.ts';
import { Acts } from './acts.ts';
import type { Role } from './bots.ts';
import type { Client } from './client.ts';
import { Colony } from './colony.ts';
import { Combat } from './combat.ts';
import { progress, review } from './duty.ts';
import { Ent } from './ent.ts';
import { Events } from './events.ts';
import { Flora } from './flora.ts';
import { countPlayers, join } from './game/arrival.ts';
import { emerge, type NursingBond, rememberNurse } from './game/birth.ts';
import { die, fall, letGo, revive } from './game/casualties.ts';
import { leave, save, saveAll } from './game/departure.ts';
import { EntStep } from './game/ent-step.ts';
import { makeLifeCard } from './game/life-card.ts';
import { handleMessage } from './game/messages.ts';
import { standOnCell } from './game/placement.ts';
import { fillPopulation, spawnBot } from './game/population.ts';
import { describeSelf } from './game/self-state.ts';
import { isUnderTree, temperatureAtHome } from './game/surroundings.ts';
import { Hazards } from './hazards.ts';
import { earn } from './perks.ts';
import { Store } from './persist.ts';
import { Sky } from './weather.ts';
import { Wild } from './wild.ts';

export type { Profile } from './persist.ts';

export interface GameOptions {
  store?: Store;
  seed?: number;
  /** start of the clock, in seconds since 1970 */
  epoch?: number;
  bees?: number;
  hornets?: boolean;
  /** animals of the wild; the same as `hornets` when it is not given */
  wild?: boolean;
}

/** The state of the world as it is stored. */
interface SavedWorld {
  colony: Parameters<Colony['load']>[0];
  nest: Game['nest'];
}

const TICK_MS = 1000 / TICK;
/** Durations of the last ticks that are kept for the statistics. */
const TIMED_TICKS = 600;
/** After a delay at most this many ticks are made up at once. A greater delay is skipped. */
const MAX_TICKS_AT_ONCE = 5;
const MAX_DELAY_MS = 500;
/** The clock follows the wall clock slowly. It jumps only when it is off by more than this, in seconds. */
const MAX_CLOCK_DRIFT = 5;
const CLOCK_CORRECTION = 0.02;
const MAX_ID = 65535;
const MAX_NEST_SUGAR = 200;

// ---- how often things happen, in ticks. The offsets spread the work ----
const EVERY_SECOND = TICK;
const SEASON_OFFSET = 1;
const PLAYERS_OFFSET = 15;
const EVENTS_OFFSET = 22;
const COLONY_TICKS = 10;
const SUMMARY_TICKS = 60;
const SUMMARY_OFFSET = 20;
const WEATHER_TICKS = 240;
const SAVE_TICKS = 900;
const SAVE_OFFSET = 450;

export class Game {
  world = new World();
  tick = 0;
  ents: Ent[] = [];
  byId = new Map<number, Ent>();
  clients = new Set<Client>();
  /** the being that belongs to each key of a player */
  owned = new Map<string, Ent>();
  /** who fed the larva in each cell */
  bonds = new Map<number, NursingBond>();
  rng: Rng;
  tickMs = new Float32Array(TIMED_TICKS);
  /** Seconds the game has run. The real loop keeps it close to the wall clock, tests advance it faster. */
  time = 0;
  /** shifts the calendar, in seconds */
  offset = Number(process.env.TIME_OFFSET ?? 0);
  flora: Flora;
  sky: Sky;
  acts: Acts;
  colony: Colony;
  combat: Combat;
  hazards: Hazards;
  store: Store;
  wild: Wild;
  events: Events;
  /** the nest of the hornets */
  nest = { sugar: 60, larvae: 12, fed: 0 };
  minBees: number;
  /** whether bot hornets live in this world */
  hasHornets: boolean;
  private epoch: number;
  private nextId = 1;
  private timer: NodeJS.Timeout | null = null;
  private entStep: EntStep;

  constructor(options: GameOptions = {}) {
    this.rng = new Rng(options.seed ?? Date.now());
    this.epoch = options.epoch ?? Date.now() / 1000;
    this.minBees = options.bees ?? MIN_BEES;
    this.hasHornets = options.hornets ?? true;
    this.store = options.store ?? new Store(':memory:');
    this.flora = new Flora(this.world);
    this.sky = new Sky(this.rng, this.now());
    this.world.setSeason(this.sky.cal.season);
    this.acts = new Acts(this);
    this.colony = new Colony(this.rng);
    this.combat = new Combat(this);
    this.hazards = new Hazards(this);
    this.wild = new Wild(this, options.wild ?? options.hornets ?? true);
    this.events = new Events(this);
    this.entStep = new EntStep(this);
    this.loadWorld();
    this.colony.onEvent = (event) => this.onColonyEvent(event);
    fillPopulation(this, true);
  }

  private loadWorld() {
    const saved = this.store.world<SavedWorld>('colony');
    if (!saved) return;
    try {
      this.colony.load(saved.colony);
      this.nest = saved.nest;
    } catch (error) {
      console.error('the stored colony could not be read, a new one was founded', error);
      this.colony = new Colony(this.rng);
    }
  }

  private onColonyEvent(event: string) {
    this.broadcast({ t: 'colony', e: event });
    if (event === 'collapse') for (const ent of this.ents) if (ent.kind === Kind.queen) this.remove(ent);
    fillPopulation(this, true);
  }

  // ---- clock ----
  /** The time of the calendar, in seconds since 1970. */
  now() {
    return this.epoch + this.time + this.offset;
  }
  start() {
    let nextTickAt = performance.now();
    const loop = () => {
      const now = performance.now();
      for (let ticks = 0; nextTickAt <= now && ticks < MAX_TICKS_AT_ONCE; ticks++) {
        const startedAt = performance.now();
        this.step();
        this.tickMs[this.tick % TIMED_TICKS] = performance.now() - startedAt;
        nextTickAt += TICK_MS;
      }
      if (nextTickAt < now - MAX_DELAY_MS) nextTickAt = now;
      this.followWallClock();
      this.timer = setTimeout(loop, Math.max(0, nextTickAt - performance.now()));
    };
    loop();
  }
  private followWallClock() {
    const drift = Date.now() / 1000 - this.epoch - this.time;
    this.epoch += Math.abs(drift) > MAX_CLOCK_DRIFT ? drift : drift * CLOCK_CORRECTION;
  }
  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  // ---- beings ----
  spawn(kind: number): Ent {
    let id = this.nextId;
    while (this.byId.has(id) || id === 0) id = (id + 1) & MAX_ID;
    this.nextId = (id + 1) & MAX_ID;
    const ent = new Ent(id, kind);
    this.ents.push(ent);
    this.byId.set(id, ent);
    return ent;
  }
  remove(ent: Ent) {
    if (ent.gone) return;
    this.combat.drop(ent, true);
    if (ent.holder) this.combat.drop(ent.holder, false);
    letGo(this, ent);
    ent.gone = true;
    this.byId.delete(ent.id);
    const index = this.ents.indexOf(ent);
    if (index >= 0) this.ents.splice(index, 1);
    if (ent.owner && this.owned.get(ent.owner.token) === ent) this.owned.delete(ent.owner.token);
  }
  /** Everyone within this distance of a point. */
  near(x: number, y: number, z: number, radius: number): Ent[] {
    const found: Ent[] = [];
    const radiusSquared = radius * radius;
    for (const ent of this.ents) {
      const dx = ent.body.x - x;
      const dy = ent.body.y - y;
      const dz = ent.body.z - z;
      if (dx * dx + dy * dy + dz * dz < radiusSquared) found.push(ent);
    }
    return found;
  }
  /** Stands a being on a cell of the comb. `cell`: the result of world.cell. */
  stand(ent: Ent, cell: number[]) {
    standOnCell(ent, cell);
  }

  // ---- population ----
  /** Number of living beings of a kind that meet a condition. */
  count2(kind: number, condition: (ent: Ent) => boolean = () => true) {
    let count = 0;
    for (const ent of this.ents) if (ent.kind === kind && ent.alive && condition(ent)) count++;
    return count;
  }
  get hornetPlayers() {
    return this.count2(Kind.hornet, (ent) => !!ent.owner);
  }
  /** One hornet player is allowed for every seven bees, bots included. */
  quota() {
    const bees = Math.max(this.count2(Kind.bee), this.minBees);
    return { cap: hornetCap(bees), have: this.hornetPlayers };
  }
  /** `isAbroad`: a forager may start in the meadow instead of the hive. */
  spawnBot(kind: number, role?: Role, isAbroad = false): Ent {
    return spawnBot(this, kind, role, isAbroad);
  }

  // ---- players ----
  join(client: Client, message: Record<string, unknown>) {
    join(this, client, message);
  }
  leave(client: Client) {
    leave(this, client);
  }
  message(client: Client, message: Record<string, unknown>) {
    handleMessage(this, client, message);
  }
  emerge(bee: Ent) {
    emerge(this, bee);
  }
  save(ent: Ent) {
    save(this, ent);
  }
  /** `isRestarting`: connected players who come back in time continue where they were. */
  saveAll(isRestarting = false) {
    saveAll(this, isRestarting);
  }

  // ---- surroundings ----
  sheltered(x: number, y: number, z: number) {
    return isUnderTree(this, x, y, z);
  }
  homeTemp(ent: Ent) {
    return temperatureAtHome(this, ent);
  }

  // ---- progress ----
  /** Adds experience in a job. Every new level gives a perk to choose. */
  gain(ent: Ent, job: Job, experience: number) {
    const levelBefore = ent.level(job);
    ent.xp[job] += ent.has('wise') ? experience * 1.15 : experience;
    const level = ent.level(job);
    if (level <= levelBefore) return;
    ent.client?.event({ t: 'level', job, lv: level });
    if (ent.bot) return;
    for (let i = levelBefore; i < level; i++) earn(this, ent);
  }
  /** Raises a counter of the life, which may advance the duty. */
  count(ent: Ent, counter: string, amount: number) {
    ent.stat[counter] = (ent.stat[counter] ?? 0) + amount;
    if (ent.duty) progress(this, ent, counter, amount);
  }
  bond(nurse: Ent, cell: number) {
    rememberNurse(this, nurse, cell);
  }
  /** A hornet feeds its prey to the larvae of the nest. */
  feedNest(hornet: Ent) {
    hornet.prey = 0;
    this.nest.sugar = Math.min(MAX_NEST_SUGAR, this.nest.sugar + 42);
    this.nest.fed++;
    hornet.energy = Math.min(100, hornet.energy + 18);
    this.gain(hornet, 'nurse', 6);
    this.count(hornet, 'nestfood', 1);
  }

  // ---- casualties ----
  fall(ent: Ent, by: Ent | null) {
    fall(this, ent, by);
  }
  revive(wounded: Ent, rescuer: Ent) {
    revive(this, wounded, rescuer);
  }
  die(ent: Ent, by: Ent | null) {
    die(this, ent, by);
  }
  card(ent: Ent, by: Ent | null = null) {
    return makeLifeCard(ent, by, this.colony.generation);
  }

  // ---- tick ----
  step() {
    this.tick++;
    this.time += DT;
    const { sky, tick } = this;
    sky.step(DT, this.now());
    if (tick % EVERY_SECOND === SEASON_OFFSET) this.world.setSeason(sky.cal.season);
    this.flora.step(sky.cal.season, sky.night, sky.rain);
    for (const ent of [...this.ents]) if (!ent.gone) this.entStep.step(ent);
    this.hazards.step(DT);
    this.wild.step(DT);
    if (tick % EVERY_SECOND === EVENTS_OFFSET) this.events.step();
    if (sky.changed || tick % WEATHER_TICKS === 0) {
      sky.changed = false;
      this.broadcast(sky.message());
    }
    if (tick % COLONY_TICKS === 0) this.stepColony();
    if (tick % EVERY_SECOND === PLAYERS_OFFSET) this.reviewPlayers();
    if (tick % SUMMARY_TICKS === SUMMARY_OFFSET && this.clients.size) {
      this.broadcast({ t: 'col', ...this.summary() });
    }
    if (tick % SAVE_TICKS === SAVE_OFFSET) this.saveAll();
    if (this.clients.size) this.sendSnapshots();
  }
  private stepColony() {
    const { colony, sky, nest } = this;
    colony.step(COLONY_TICKS / TICK, { season: sky.cal.season, night: sky.night, rain: sky.rain, air: sky.temp });
    nest.sugar = Math.max(0, Math.min(MAX_NEST_SUGAR, nest.sugar + 0.03 - nest.sugar * 0.0002));
    if (this.clients.size) {
      this.sendChanges();
      return;
    }
    // nobody is there to be told
    this.flora.delta();
    colony.dirtySet.clear();
  }
  /** Tells the players which flowers and cells have changed. */
  private sendChanges() {
    const flowers = this.flora.delta();
    const cells = this.colony.delta();
    for (const client of this.clients) {
      if (!client.ent) continue;
      if (flowers) client.bin(flowers);
      if (cells) client.bin(cells);
    }
  }
  private reviewPlayers() {
    fillPopulation(this);
    for (const { ent } of this.clients) {
      if (!ent) continue;
      ent.tellMe();
      review(this, ent);
    }
  }
  /** Every client has its own tick, so that the snapshots are not all written in the same one. */
  private sendSnapshots() {
    for (const ent of this.ents) ent.refresh();
    for (const client of this.clients) {
      if ((this.tick + client.phase) % SNAP_EVERY === 0) client.snapshot(this.ents);
    }
  }

  // ---- messages ----
  broadcast(message: unknown) {
    for (const client of this.clients) if (client.ent) client.event(message);
  }
  /** The state of the colony and its best players. */
  summary() {
    const top = this.ents
      .filter((ent) => ent.owner && ent.isBee && ent.alive)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((ent) => ({ id: ent.id, n: ent.name, s: Math.round(ent.score) }));
    return {
      ...this.colony.summary(),
      bees: this.count2(Kind.bee),
      hornets: this.count2(Kind.hornet),
      players: countPlayers(this),
      nest: Math.round(this.nest.sugar),
      top,
    };
  }
  selfState(ent: Ent): SelfState {
    return describeSelf(this, ent);
  }
  /** Statistics for the health check of the server. */
  stats() {
    const durations = [...this.tickMs].sort((a, b) => a - b);
    return {
      players: countPlayers(this),
      ents: this.ents.length,
      tickAvg: durations.reduce((sum, duration) => sum + duration, 0) / durations.length,
      tickP99: durations[Math.floor(durations.length * 0.99)]!,
      calendar: calendar(this.now()),
      colony: this.colony.summary(),
    };
  }
}
