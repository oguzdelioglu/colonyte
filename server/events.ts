// World events: every few minutes the whole colony shares a task. A flow of nectar, a raid of ants, a night of moths, a
// swarm of dragonflies, robber bees from another colony, or a storm front (shared/storm.ts). They start only while
// players are present. All contributions add up, and everyone who helped is rewarded.
import { Kind, ROBBER } from '../shared/constants.ts';
import { EVENT_KINDS, type EventKind } from '../shared/notebook.ts';
import { distanceToHive, frontRadius, STORM, STORM_SECONDS } from '../shared/storm.ts';
import { AREAS, blooms } from '../shared/wild.ts';
import { tellHaul } from './acts/haul.ts';
import type { Client } from './client.ts';
import { hasFinishedLessons } from './duty.ts';
import type { Entity } from './entity.ts';
import { countGoal } from './game/goals.ts';
import { note } from './game/notebook.ts';
import type { Game } from './game.ts';
import { FLOWER_FIELDS, Zone } from './zones.ts';

/** A place: x, y, z and radius. */
type Place = [number, number, number, number];

interface CurrentEvent {
  k: EventKind;
  /** progress towards the goal */
  n: number;
  goal: number;
  /** game time at which it ends */
  until: number;
  zone: number;
  at: Place;
  /** contribution of each player, by account: a new life or a lost connection does not cost the reward */
  who: Map<string, number>;
  /** honey levels stolen by the ants or the robbers */
  lost: number;
}

const DURATION_SECONDS: Record<EventKind, number> = {
  flow: 180,
  ants: 160,
  moths: 150,
  swarm: 130,
  robbers: 150,
  storm: STORM_SECONDS,
};
/** Range of the pause before the first event and between two events, in seconds. */
const FIRST_PAUSE = [100, 160] as const;
const PAUSE = [210, 380] as const;
/** Pause after no event was possible, and after a time without players, in seconds. */
const RETRY_SECONDS = 30;
const EMPTY_WORLD_SECONDS = 40;
/** A field needs more open flowers than this for a flow of nectar. */
const MIN_FLOW_BLOOMS = 20;
/** Chance per second that a missing ant or moth arrives. */
const REINFORCEMENT_CHANCE = 0.4;
/** Robbers that are around at the same time. */
const MAX_ROBBERS = 5;
const DRAGONFLY_FIELDS: readonly number[] = [Zone.clover, Zone.lavender, Zone.poppy, Zone.daisy];
/** The storm ends early when everybody is at home, but not before the front has come closer. */
const SHORTEST_STORM = STORM.warning + 25;
/** Players inside the hive by more than this are safe from the storm. */
const SAFE_INSIDE = 0.5;
/** Pause between two messages to a player whom the storm has caught, in seconds. */
const STORM_WARNING_PAUSE = 9;
const REWARD = { xp: 14, energy: 30, hp: 25 } as const;

/** Each kind counts one deed, on one target: a zone for nectar, otherwise a kind of animal. */
function isContribution(event: CurrentEvent, deed: string, target: number): boolean {
  switch (event.k) {
    case 'flow':
      return deed === 'sip' && target === event.zone;
    case 'ants':
      return deed === 'kill' && target === Kind.ant;
    case 'moths':
      return deed === 'kill' && target === Kind.moth;
    case 'robbers':
      return deed === 'kill' && target === ROBBER;
    case 'swarm':
      return target === Kind.dragonfly && deed !== 'sip';
    case 'storm':
      // coming home counts, see countAtHome
      return false;
  }
}

export class Events {
  game: Game;
  current: CurrentEvent | null = null;
  /** game time of the next event */
  next = 0;
  private lastKind = '';
  /** progress the players were last told about */
  private announcedProgress = '';

  constructor(game: Game) {
    this.game = game;
  }

  get isStorm() {
    return this.current?.k === 'storm';
  }

  /** Players who can take part. */
  private get helperCount() {
    let count = 0;
    for (const { entity } of this.game.clients) if (entity?.isBee && !entity.rookie) count++;
    return count;
  }

  /** Beginners are spared the storm. */
  private get isAnyoneTrained() {
    for (const { entity } of this.game.clients) if (entity?.isBee && hasFinishedLessons(entity)) return true;
    return false;
  }

  /** Once per second. */
  step() {
    const { rng, time } = this.game;
    const { helperCount } = this;
    if (!this.next) this.next = time + rng.range(...FIRST_PAUSE);
    if (this.current) {
      this.continueEvent(this.current);
      return;
    }
    if (!helperCount) {
      this.next = Math.max(this.next, time + EMPTY_WORLD_SECONDS);
      return;
    }
    if (time < this.next) return;
    const possible = EVENT_KINDS.filter((kind) => kind !== this.lastKind && this.isPossible(kind));
    if (!possible.length) {
      this.next = time + RETRY_SECONDS;
      return;
    }
    this.start(rng.pick(possible));
  }

  private continueEvent(event: CurrentEvent) {
    this.sendReinforcements(event);
    if (event.k === 'storm') this.stepStorm(event);
    if (!this.current) return;
    if (this.game.time > event.until) this.end(event.k === 'storm' && event.n > 0);
    else if (this.announcedProgress !== progressOf(event)) {
      this.announcedProgress = progressOf(event);
      this.announce();
    }
  }

  /** Hurts whoever is behind the front, and counts who is at home. */
  private stepStorm(event: CurrentEvent) {
    const secondsLeft = event.until - this.game.time;
    const radius = frontRadius(secondsLeft);
    event.who.clear();
    let players = 0;
    for (const { entity } of this.game.clients) {
      if (!entity?.owner || !entity.isBee || !entity.alive || !hasFinishedLessons(entity)) continue;
      players++;
      if (entity.inside > SAFE_INSIDE) event.who.set(entity.owner.id, 1);
      else if (distanceToHive(entity.body) > radius) this.batter(entity);
    }
    event.n = event.who.size;
    event.goal = Math.max(1, players);
    const isOld = secondsLeft < STORM_SECONDS - SHORTEST_STORM;
    if (isOld && event.n >= event.goal) this.end(true);
  }

  /** The storm hurts, but it leaves enough health to reach the hive. */
  private batter(entity: Entity) {
    const { time } = this.game;
    if (entity.hp > STORM.floor) entity.hp = Math.max(STORM.floor, entity.hp - STORM.hurt);
    if (time < entity.nextStormWarning) return;
    entity.nextStormWarning = time + STORM_WARNING_PAUSE;
    entity.client?.event({ t: 'caught' });
  }

  /** Keeps enough ants, moths or robbers around to reach the goal. */
  private sendReinforcements(event: CurrentEvent) {
    const { wild, rng, robbers } = this.game;
    if (event.k === 'robbers') {
      const present = robbers.alive.length;
      const isMissing = present < MAX_ROBBERS && event.n + present < event.goal;
      if (isMissing && rng.chance(REINFORCEMENT_CHANCE)) robbers.send();
    }
    if (event.k === 'ants') {
      const raiders = wild.list.filter(
        (beast) => beast.guest && beast.animal.kind === Kind.ant && beast.animal.alive,
      ).length;
      if (event.n + raiders < event.goal && rng.chance(REINFORCEMENT_CHANCE)) wild.spawn(Kind.ant, Zone.hive, true);
    }
    if (event.k === 'moths') {
      const moths = wild.countAlive(Kind.moth);
      if (event.n + moths < event.goal && rng.chance(REINFORCEMENT_CHANCE)) wild.spawn(Kind.moth, Zone.hive, true);
    }
  }

  private isPossible(kind: EventKind): boolean {
    if (kind === 'robbers') return this.game.robbers.isRobbingWeather;
    const { night, rain, temp, calendar } = this.game.sky;
    const { season } = calendar;
    if (kind === 'moths') return night > 0.6 && season > 0.2 && season < 2.8;
    if (kind === 'storm' && !this.isAnyoneTrained) return false;
    const isFairWeather = season > 0.1 && season < 2.8 && rain < 0.25 && temp > 11;
    return isFairWeather && night < (kind === 'ants' ? 0.9 : 0.35);
  }

  start(kind: EventKind) {
    const { world, time } = this.game;
    const helpers = Math.max(1, this.helperCount);
    const zone = this.chooseZone(kind);
    if (zone === null) return;
    this.current = {
      k: kind,
      n: 0,
      goal: goalFor(kind, helpers),
      until: time + DURATION_SECONDS[kind],
      zone,
      at: [...world.gate(6), 60] as Place,
      who: new Map(),
      lost: 0,
    };
    if (kind === 'flow' || kind === 'swarm') {
      const area = AREAS[zone]!;
      this.current.at = [area.x, world.height(area.x, area.z) + 22, area.z, kind === 'flow' ? area.r * 0.8 : 190];
    }
    this.lastKind = kind;
    this.announcedProgress = progressOf(this.current);
    this.sendAnimals(this.current, helpers);
    this.announce(1);
    if (kind === 'storm') this.changeStorm('front');
    this.game.chat.tell('event', kind);
  }
  /** The weather follows the event, and the bonus of every flight changes. */
  private changeStorm(weather: string) {
    this.game.sky.begin(weather, this.game.now());
    for (const { entity } of this.game.clients) if (entity) tellHaul(this.game, entity);
  }

  /** Null when no field has enough open flowers. */
  private chooseZone(kind: EventKind): number | null {
    const { world, rng } = this.game;
    if (kind === 'swarm') return rng.pick(DRAGONFLY_FIELDS);
    if (kind !== 'flow') return Zone.hive;
    const inBloom = FLOWER_FIELDS.filter((zone) => blooms(world, zone).length > MIN_FLOW_BLOOMS);
    return inBloom.length ? rng.pick(inBloom) : null;
  }
  private sendAnimals(event: CurrentEvent, helpers: number) {
    const { flora, wild, robbers } = this.game;
    switch (event.k) {
      case 'robbers':
        for (let i = robbers.alive.length; i < Math.min(3, event.goal); i++) robbers.send();
        break;
      case 'flow':
        flora.boost = event.zone;
        wild.spawn(Kind.crab, event.zone, true);
        wild.spawn(Kind.mantis, event.zone, true);
        break;
      case 'swarm':
        for (let i = 0; i < Math.min(6, 2 + helpers); i++) this.sendDragonfly(event);
        break;
      case 'ants':
        for (let i = 0; i < Math.min(8, event.goal); i++) wild.spawn(Kind.ant, Zone.hive, true);
        break;
      case 'moths':
        for (let i = 0; i < Math.min(5, event.goal); i++) wild.spawn(Kind.moth, Zone.hive, true);
        break;
    }
  }
  /** Dragonflies hunt around the middle of the field and start on a circle around it. */
  private sendDragonfly(event: CurrentEvent) {
    const { wild, rng } = this.game;
    const dragonfly = wild.spawn(Kind.dragonfly, event.zone, true);
    if (!dragonfly) return;
    const [x, y, z] = event.at;
    dragonfly.homeX = x;
    dragonfly.homeZ = z;
    const angle = rng.range(0, 6.28);
    Object.assign(dragonfly.animal.body, { x: x + Math.cos(angle) * 170, z: z + Math.sin(angle) * 170, y: y + 26 });
  }

  stolen(levels: number) {
    if (this.current?.k === 'ants' || this.current?.k === 'robbers') this.current.lost += levels;
  }
  /** Adds a contribution: nectar that was gathered, or an animal that was hit, killed or dodged.
   *  `target` is the zone for 'sip' and the kind of animal otherwise. */
  contribute(entity: Entity, deed: 'sip' | 'kill' | 'dodge' | 'hit', target: number, amount: number) {
    const event = this.current;
    const { owner } = entity;
    if (!event || !owner || !entity.isBee || entity.bot || !isContribution(event, deed, target)) return;
    event.n = Math.min(event.goal, event.n + amount);
    event.who.set(owner.id, (event.who.get(owner.id) ?? 0) + amount);
    if (event.n >= event.goal - 1e-6) this.end(true);
  }

  end(isWon: boolean) {
    const event = this.current;
    if (!event) return;
    const { rng, time, flora, clients } = this.game;
    this.current = null;
    this.next = time + rng.range(...PAUSE);
    flora.boost = -1;
    this.sendGuestsAway(event, isWon);
    // the rain that the front has brought
    if (event.k === 'storm') this.changeStorm('rain');
    this.game.chat.tell(isWon ? 'won' : 'lost', event.k);
    for (const client of clients) this.finishFor(client, event, isWon);
  }
  /** Animals that came with an event leave, except after a lost night of moths, which stay as well when another event ends. */
  private sendGuestsAway(event: CurrentEvent, isWon: boolean) {
    const { wild, robbers } = this.game;
    if (event.k === 'robbers') robbers.sendAway();
    if (event.k === 'moths' && !isWon) return;
    for (const beast of [...wild.list]) {
      if (!beast.guest) continue;
      if (event.k === 'moths' || beast.animal.kind !== Kind.moth) wild.remove(beast);
    }
  }
  private finishFor(client: Client, event: CurrentEvent, isWon: boolean) {
    const player = client.entity;
    if (!player?.owner || !player.isBee) return;
    const isRewarded = isWon && (event.who.get(player.owner.id) ?? 0) > 0;
    // whoever still reads the life card gets the points
    if (isRewarded) {
      this.game.gain(player, event.k === 'flow' || event.k === 'storm' ? 'forager' : 'guard', REWARD.xp);
      note(player, 'event', event.k);
      countGoal(this.game, player, 'event', 1);
    }
    if (isRewarded && player.alive) {
      player.energy = Math.min(100, player.energy + REWARD.energy);
      if (player.hp > 0) player.hp = Math.min(100, player.hp + REWARD.hp);
      player.stat.event = (player.stat.event ?? 0) + 1;
    }
    client.event({
      t: 'evend',
      k: event.k,
      ok: isWon ? 1 : 0,
      mine: isRewarded ? 1 : 0,
      lost: event.lost || undefined,
    });
  }

  /** The message about the current event, or null. `fresh` is 1 when it has just begun. */
  state(fresh = 0) {
    const event = this.current;
    if (!event) return null;
    return {
      t: 'event',
      k: event.k,
      n: +event.n.toFixed(1),
      goal: event.goal,
      s: Math.round(event.until - this.game.time),
      zone: event.zone,
      at: event.at.map(Math.round),
      fresh,
    };
  }
  private announce(fresh = 0) {
    const message = this.state(fresh);
    if (!message) return;
    for (const client of this.game.clients) if (client.entity?.isBee) client.event(message);
  }
}

const progressOf = ({ n, goal }: CurrentEvent) => `${n}/${goal}`;

/** The goal grows with the number of players. */
function goalFor(kind: EventKind, helpers: number): number {
  switch (kind) {
    case 'flow':
      return 14 + 12 * helpers;
    case 'swarm':
      return 3 + 2 * helpers;
    case 'ants':
      return Math.min(16, 4 + 2 * helpers);
    case 'moths':
      return Math.min(10, 3 + helpers);
    case 'robbers':
      return Math.min(12, 2 + 2 * helpers);
    case 'storm':
      return helpers;
  }
}
