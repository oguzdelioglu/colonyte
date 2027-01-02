// The authoritative world: the 30 Hz tick, all beings in it, and the entrance to everything that happens to them.
// The parts are in game/: arrival and departure of players, birth, population, dance, casualties and messages.

import { type BotSettings, readBotSettings } from '../shared/bots.ts';
import { AWAY, DT, type Job, Kind, MIN_BEES, SNAP_EVERY, TICK } from '../shared/constants.ts';
import type { LoginWay } from '../shared/login.ts';
import { MAX_PLAYERS } from '../shared/places.ts';
import type { SelfState } from '../shared/protocol.ts';
import { POINTS_PER_XP, titleFor } from '../shared/ranking.ts';
import { Rng } from '../shared/rng.ts';
import { calendar } from '../shared/seasons.ts';
import { Surface, World } from '../shared/world.ts';
import { showGlow } from './acts/surge.ts';
import { Acts } from './acts.ts';
import { Journal } from './admin/journal.ts';
import type { Role } from './bots.ts';
import type { Client } from './client.ts';
import { Colony } from './colony.ts';
import { Combat } from './combat.ts';
import { Teams } from './duty/team.ts';
import { progress, review } from './duty.ts';
import { Entity } from './entity.ts';
import { Events } from './events.ts';
import { Flora } from './flora.ts';
import { countPlayedTime } from './game/account.ts';
import { join } from './game/arrival.ts';
import { reviewAttendance } from './game/attendance.ts';
import { emerge, type Nursing, rememberNurse, thankHeirNurses } from './game/birth.ts';
import { Bonds } from './game/bond.ts';
import { die, fall, letGo, revive } from './game/casualties.ts';
import { Chat } from './game/chat.ts';
import { leave, save, saveAll } from './game/departure.ts';
import { liveThrough } from './game/downtime.ts';
import { EntityStep } from './game/entity-step.ts';
import { Families } from './game/family.ts';
import { Friends } from './game/friends.ts';
import { countGoal, reviewGoals } from './game/goals.ts';
import { rankedBeings } from './game/league.ts';
import { makeLifeCard } from './game/life-card.ts';
import { reviewLineage } from './game/lineage.ts';
import { handleMessage } from './game/messages.ts';
import { reviewProtection } from './game/newcomers.ts';
import { noteDeed } from './game/notebook.ts';
import { Parties } from './game/party.ts';
import { standOnCell } from './game/placement.ts';
import { countPlaces, countPlayers } from './game/places.ts';
import { fillPopulation, spawnBot } from './game/population.ts';
import { Reports } from './game/reports.ts';
import { Robbers } from './game/robbers.ts';
import { describeSelf } from './game/self-state.ts';
import { isUnderTree, temperatureAtHome } from './game/surroundings.ts';
import { Weeks } from './game/weeks.ts';
import { Winter } from './game/winter.ts';
import { Year } from './game/year.ts';
import type { Guard } from './guard.ts';
import { Hazards } from './hazards.ts';
import { Joints } from './joint.ts';
import { Moderation } from './moderation.ts';
import { Nest, type SavedNest } from './nest.ts';
import { reviewPerks } from './perks.ts';
import { type Profile, Store } from './persist.ts';
import { countDeed, countExperience, pointsOf, talliesOf } from './ranking.ts';
import { Scenes } from './scenes.ts';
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
  /** the most players at the same time */
  maxPlayers?: number;
  /** seconds without a sign of life after which a player gives up the place; 0: never */
  awayLimit?: number;
  /** limits for each address */
  guard?: Guard;
}

/** The state of the world as it is stored. */
interface SavedWorld {
  colony: Parameters<Colony['load']>[0];
  nest: SavedNest;
  /** Time of the calendar at which it was stored. */
  at: number;
}

/** As long as nobody has changed them on the admin page. */
const USUAL_BOTS: BotSettings = { bees: MIN_BEES, hornets: 3, named: 16 };

const TICK_MS = 1000 / TICK;
/** Durations of the last ticks that are kept for the statistics. */
const TIMED_TICKS = 600;
/** Weight of the last tick in the average: single slow ones do not matter, half a minute does. */
const TICK_WEIGHT = 0.002;
/** After a delay at most this many ticks are made up at once. A greater delay is skipped. */
const MAX_TICKS_AT_ONCE = 5;
const MAX_DELAY_MS = 500;
/** The clock follows the wall clock slowly. It jumps only when it is off by more than this, in seconds. */
const MAX_CLOCK_DRIFT = 5;
const CLOCK_CORRECTION = 0.02;
const MAX_ID = 65535;

// ---- how often things happen, in ticks. The offsets spread the work ----
const EVERY_SECOND = TICK;
const SEASON_OFFSET = 1;
const PLAYERS_OFFSET = 15;
const EVENTS_OFFSET = 22;
const COLONY_TICKS = 10;
const PARTY_TICKS = 10;
const PARTY_OFFSET = 4;
const SUMMARY_TICKS = 60;
const SUMMARY_OFFSET = 20;
const WEATHER_TICKS = 240;
const SAVE_TICKS = 900;
const SAVE_OFFSET = 450;

export class Game {
  world = new World();
  tick = 0;
  entities: Entity[] = [];
  byId = new Map<number, Entity>();
  clients = new Set<Client>();
  /** the being with which each account plays, also while its player is away */
  owned = new Map<string, Entity>();
  /** who fed the larva in each cell */
  nursings = new Map<number, Nursing>();
  /** how often each account has fed the young queens */
  heirNursings = new Map<string, number>();
  rng: Rng;
  tickMs = new Float32Array(TIMED_TICKS);
  /** Average duration of a tick, in ms. */
  tickAverage = 0;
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
  winter: Winter;
  robbers: Robbers;
  parties: Parties;
  friends: Friends;
  bonds: Bonds;
  teams: Teams;
  joints: Joints;
  scenes: Scenes;
  families: Families;
  chat: Chat;
  reports: Reports;
  weeks: Weeks;
  year: Year;
  /** Limits for each address. Null in simulations and unit tests. */
  guard: Guard | null;
  nest: Nest;
  bots: BotSettings;
  moderation: Moderation;
  /** what has happened lately, for the admin page */
  journal = new Journal();
  /** how players can sign in on this server (see login.ts) */
  loginWays: LoginWay[] = [];
  /** how many e-mails with a code have gone out today; null: none ever do */
  loginMails: () => number | null = () => null;
  maxPlayers: number;
  awayLimit: number;
  /** whether bot hornets live in this world */
  hasHornets: boolean;
  private epoch: number;
  private nextId = 1;
  private timer: NodeJS.Timeout | null = null;
  private entityStep: EntityStep;

  constructor(options: GameOptions = {}) {
    this.rng = new Rng(options.seed ?? Date.now());
    this.epoch = options.epoch ?? Date.now() / 1000;
    this.maxPlayers = options.maxPlayers ?? MAX_PLAYERS;
    this.awayLimit = options.awayLimit ?? AWAY.limit;
    this.hasHornets = options.hornets ?? true;
    this.store = options.store ?? new Store(':memory:');
    this.moderation = new Moderation(this.store);
    this.bots = readBotSettings(this.store.world('bots'), USUAL_BOTS);
    if (options.bees !== undefined) this.bots = { ...USUAL_BOTS, bees: options.bees };
    this.flora = new Flora(this.world);
    this.sky = new Sky(this.rng, this.now());
    this.world.setSeason(this.sky.calendar.season);
    this.acts = new Acts(this);
    this.colony = new Colony(this.rng);
    this.combat = new Combat(this);
    this.hazards = new Hazards(this);
    this.wild = new Wild(this, options.wild ?? options.hornets ?? true);
    this.events = new Events(this);
    this.winter = new Winter(this);
    this.nest = new Nest(this);
    this.robbers = new Robbers(this, options.hornets ?? true);
    this.parties = new Parties(this);
    this.friends = new Friends(this);
    this.bonds = new Bonds(this);
    this.teams = new Teams(this);
    this.joints = new Joints(this);
    this.scenes = new Scenes(this);
    this.families = new Families(this);
    this.chat = new Chat(this);
    this.reports = new Reports(this);
    this.weeks = new Weeks(this);
    this.year = new Year(this);
    this.guard = options.guard ?? null;
    this.entityStep = new EntityStep(this);
    this.loadWorld();
    this.nest.step();
    this.colony.onEvent = (event) => this.onColonyEvent(event);
    fillPopulation(this, true);
  }

  private loadWorld() {
    const saved = this.store.world<SavedWorld>('colony');
    if (!saved) return;
    try {
      this.colony.load(saved.colony);
      this.nest.load(saved.nest);
      liveThrough(this.colony, saved.at, this.now());
    } catch (error) {
      console.error('the stored colony could not be read, a new one was founded', error);
      this.colony = new Colony(this.rng);
    }
  }

  private onColonyEvent(event: string) {
    this.broadcast({ t: 'colony', e: event });
    this.chat.tell('colony', event);
    if (event === 'newqueen') {
      thankHeirNurses(this);
      this.year.count('queens');
    } else if (event === 'swarm') this.year.count('swarms');
    const isQueenGone = event === 'collapse' || event === 'swarm';
    if (isQueenGone) for (const entity of [...this.entities]) if (entity.kind === Kind.queen) this.remove(entity);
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
        const duration = performance.now() - startedAt;
        this.tickMs[this.tick % TIMED_TICKS] = duration;
        this.tickAverage += (duration - this.tickAverage) * TICK_WEIGHT;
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
  spawn(kind: number): Entity {
    let id = this.nextId;
    while (this.byId.has(id) || id === 0) id = (id + 1) & MAX_ID;
    this.nextId = (id + 1) & MAX_ID;
    const entity = new Entity(id, kind);
    this.entities.push(entity);
    this.byId.set(id, entity);
    return entity;
  }
  remove(entity: Entity) {
    if (entity.gone) return;
    this.combat.drop(entity, true);
    if (entity.holder) this.combat.drop(entity.holder, false);
    letGo(this, entity);
    entity.gone = true;
    this.byId.delete(entity.id);
    const index = this.entities.indexOf(entity);
    if (index >= 0) this.entities.splice(index, 1);
    this.disown(entity);
  }
  /** The player gives up the being. When the account has another one in the world, that one counts from now on. */
  disown(entity: Entity) {
    const { owner } = entity;
    entity.owner = null;
    if (!owner || this.owned.get(owner.id) !== entity) return;
    const other = this.entities.find((one) => one.owner?.id === owner.id);
    if (other) this.owned.set(owner.id, other);
    else this.owned.delete(owner.id);
  }
  /** Everyone within this distance of a point. */
  near(x: number, y: number, z: number, radius: number): Entity[] {
    const found: Entity[] = [];
    const radiusSquared = radius * radius;
    for (const entity of this.entities) {
      const dx = entity.body.x - x;
      const dy = entity.body.y - y;
      const dz = entity.body.z - z;
      if (dx * dx + dy * dy + dz * dz < radiusSquared) found.push(entity);
    }
    return found;
  }
  /** Stands a being on a cell of the comb. `cell`: the result of world.cell. */
  stand(entity: Entity, cell: number[]) {
    standOnCell(entity, cell);
  }

  // ---- population ----
  /** Number of living beings of a kind that meet a condition. Robber bees of another colony do not count. */
  countAlive(kind: number, condition: (entity: Entity) => boolean = () => true) {
    let count = 0;
    for (const entity of this.entities) {
      if (entity.kind === kind && !entity.isRival && entity.alive && condition(entity)) count++;
    }
    return count;
  }
  get hornetPlayers() {
    return this.countAlive(Kind.hornet, (entity) => !!entity.owner);
  }
  /** `isAbroad`: a forager may start in the meadow instead of the hive. */
  spawnBot(kind: number, role?: Role, isAbroad = false): Entity {
    return spawnBot(this, kind, role, isAbroad);
  }

  /** The least number of bees. */
  get minBees() {
    return this.bots.bees;
  }
  setBots(settings: unknown) {
    this.bots = readBotSettings(settings, this.bots);
    this.store.setWorld('bots', this.bots);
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
  emerge(bee: Entity) {
    emerge(this, bee);
  }
  save(entity: Entity) {
    save(this, entity);
  }
  /** The profile of an account as it is right now: that of its being, otherwise the stored one. */
  profileOf(id: string): Profile | null {
    return this.owned.get(id)?.owner?.profile ?? this.store.get(id);
  }
  /** `isRestarting`: connected players who come back in time continue where they were. */
  saveAll(isRestarting = false) {
    saveAll(this, isRestarting);
  }

  // ---- surroundings ----
  sheltered(x: number, y: number, z: number) {
    return isUnderTree(this, x, y, z);
  }
  homeTemp(entity: Entity) {
    return temperatureAtHome(this, entity);
  }

  // ---- progress ----
  /** Adds experience in a job. */
  gain(entity: Entity, job: Job, experience: number) {
    const levelBefore = entity.level(job);
    const gained = experience * entity.learning;
    if (entity.owner) this.countPoints(entity, entity.owner.profile, job, gained);
    // the skill of a dead bee is of no use, the points belong to the player
    if (!entity.alive) return;
    entity.xp[job] += gained;
    const level = entity.level(job);
    if (level <= levelBefore) return;
    entity.client?.event({ t: 'level', job, lv: level });
  }
  /** Experience of a player counts for the ranking and for the family. A new title is news for everyone. */
  private countPoints(entity: Entity, profile: Profile, job: Job, gained: number) {
    const before = titleFor(pointsOf(talliesOf(profile).all));
    countExperience(profile, entity.kind, job, gained);
    this.families.earn(entity, gained * POINTS_PER_XP);
    this.year.earn(entity, gained * POINTS_PER_XP);
    const title = titleFor(pointsOf(talliesOf(profile).all));
    if (title > before) this.chat.tellTitle(entity, title);
  }
  /** Raises a counter of the life, which may advance the duty. */
  count(entity: Entity, counter: string, amount: number) {
    entity.stat[counter] = (entity.stat[counter] ?? 0) + amount;
    if (entity.owner) {
      countDeed(entity.owner.profile, counter, amount);
      countGoal(this, entity, counter, amount);
      noteDeed(entity, counter);
    }
    if (entity.duty) progress(this, entity, counter, amount);
  }
  rememberNurse(nurse: Entity, cell: number) {
    rememberNurse(this, nurse, cell);
  }

  // ---- casualties ----
  fall(entity: Entity, by: Entity | null) {
    fall(this, entity, by);
  }
  revive(wounded: Entity, rescuer: Entity) {
    revive(this, wounded, rescuer);
  }
  die(entity: Entity, by: Entity | null) {
    die(this, entity, by);
  }
  card(entity: Entity, by: Entity | null = null) {
    return makeLifeCard(entity, by, this.colony.generation);
  }

  // ---- tick ----
  step() {
    this.tick++;
    this.time += DT;
    this.weeks.step();
    const { sky, tick } = this;
    sky.step(DT, this.now());
    if (tick % EVERY_SECOND === SEASON_OFFSET) this.world.setSeason(sky.calendar.season);
    this.flora.step(sky.calendar.season, sky.night, sky.rain);
    this.reserveCells();
    for (const entity of [...this.entities]) if (!entity.gone) this.entityStep.step(entity);
    this.combat.stepPairs(DT);
    this.hazards.step(DT);
    this.robbers.step();
    this.wild.step(DT);
    this.joints.tick();
    this.scenes.tick();
    if (tick % EVERY_SECOND === EVENTS_OFFSET) this.events.step();
    if (sky.changed || tick % WEATHER_TICKS === 0) {
      sky.changed = false;
      this.broadcast(sky.message());
    }
    if (tick % COLONY_TICKS === 0) this.stepColony();
    if (tick % PARTY_TICKS === PARTY_OFFSET) this.parties.step();
    if (tick % EVERY_SECOND === PLAYERS_OFFSET) this.reviewPlayers();
    if (tick % SUMMARY_TICKS === SUMMARY_OFFSET && this.clients.size) {
      this.broadcast({ t: 'col', ...this.summary() });
    }
    if (tick % SAVE_TICKS === SAVE_OFFSET) this.saveAll();
    if (this.clients.size) this.sendSnapshots();
  }
  /** Keeps the cells in front of the players free from bots and from the virtual workers of the colony. */
  private reserveCells() {
    const { reserved } = this.colony;
    reserved.clear();
    for (const { entity } of this.clients) {
      if (!entity) continue;
      if (entity.hint && entity.body.tag === Surface.comb) reserved.set(entity.hintTarget, entity);
      const cell = entity.duty?.cell;
      if (cell !== undefined) reserved.set(cell, entity);
    }
  }
  private stepColony() {
    const { colony, sky, nest } = this;
    colony.step(COLONY_TICKS / TICK, {
      season: sky.calendar.season,
      night: sky.night,
      rain: sky.rain,
      air: sky.temp,
      snow: this.winter.drift,
    });
    nest.stepJuice(COLONY_TICKS / TICK);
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
      if (!client.entity) continue;
      if (flowers) client.bin(flowers);
      if (cells) client.bin(cells);
    }
  }
  private reviewPlayers() {
    this.nest.step();
    fillPopulation(this);
    this.winter.step();
    reviewAttendance(this);
    this.parties.tidy();
    this.friends.step();
    this.friends.tidy();
    this.bonds.step();
    this.teams.step();
    this.joints.step();
    this.scenes.review();
    this.families.step();
    this.year.step();
    this.chat.step();
    for (const client of this.clients) {
      const { entity } = client;
      if (!entity) continue;
      if (entity.owner && entity.alive) {
        countPlayedTime(this, client, entity.owner);
        reviewProtection(client, entity);
        reviewLineage(this, client, entity);
        reviewGoals(this, client, entity);
        reviewPerks(this, entity);
      }
      entity.sendSummary();
      showGlow(this, entity);
      review(this, entity);
    }
  }
  /** Every client has its own tick, so that the snapshots are not all written in the same one. */
  private sendSnapshots() {
    for (const entity of this.entities) entity.refresh();
    for (const client of this.clients) {
      if ((this.tick + client.id) % SNAP_EVERY === 0) client.snapshot(this.entities);
    }
  }

  // ---- messages ----
  broadcast(message: unknown) {
    for (const client of this.clients) if (client.entity) client.event(message);
  }
  /** The state of the colony, and which place in the ranking of the week everyone in the meadow has. */
  summary() {
    return {
      ...this.colony.summary(),
      bees: this.countAlive(Kind.bee),
      hornets: this.countAlive(Kind.hornet),
      players: countPlayers(this),
      nest: Math.round(this.nest.sugar),
      storey: this.nest.storey,
      growth: +this.nest.growth.toFixed(2),
      snow: +this.winter.drift.toFixed(2),
      ranked: rankedBeings(this),
    };
  }
  selfState(entity: Entity): SelfState {
    return describeSelf(this, entity);
  }
  /** Statistics for the health check of the server. */
  stats() {
    const durations = [...this.tickMs].sort((a, b) => a - b);
    return {
      players: countPlayers(this),
      places: countPlaces(this),
      entities: this.entities.length,
      tickAvg: durations.reduce((sum, duration) => sum + duration, 0) / durations.length,
      tickP99: durations[Math.floor(durations.length * 0.99)]!,
      calendar: calendar(this.now()),
      colony: this.colony.summary(),
    };
  }
}
