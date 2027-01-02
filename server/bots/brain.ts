// The mind of a bot: decides what matters most right now (danger, an injured player, hunger) and otherwise hands over
// to the behaviour of its role. Roles: forager, nurse, cleaner, builder, guard, queen, hornet, robber, fledgling, lost and
// guest.
import { Act, Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { clamp } from '../../shared/rng.ts';
import { COMB, HIVE, Surface } from '../../shared/world.ts';
import type { Entity, Site } from '../entity.ts';
import { goodSite } from '../game/dance.ts';
import type { Game } from '../game.ts';
import { giveFirstAid, visitNewborn } from './care.ts';
import { defend, fightIntruder, flee, noticeDanger } from './danger.ts';
import { Duel, startDuel } from './duel.ts';
import { forage } from './forager.ts';
import { guardEntrance } from './guard.ts';
import type { Errand } from './guest.ts';
import { huntAsHornet, startChase, turnAgainst } from './hornet.ts';
import { eatFromComb, workIndoors } from './house.ts';
import type { Journey } from './journey.ts';
import { waitForHelp } from './lost.ts';
import { laneX, Pilot } from './pilot.ts';
import { ruleAsQueen } from './queen.ts';
import { attack, rob, startRaid } from './robber.ts';
import { flyAlong, type Outing } from './young.ts';

export type Role =
  | 'forager'
  | 'nurse'
  | 'cleaner'
  | 'builder'
  | 'guard'
  | 'queen'
  | 'hornet'
  /** a bee of another colony that comes for the honey */
  | 'robber'
  /** a young bee that somebody leads around on its first flight */
  | 'fledgling'
  /** a bee that has not come home: somebody looks for her, in an adventure or as a task */
  | 'lost'
  /** a bee that is only there for a task */
  | 'guest'
  /** on the way home: the player of this body has disconnected */
  | 'homing'
  /** for tests: stands still */
  | 'idle';

/** A bot that has not moved for this long frees itself (s). */
const STUCK_SECONDS = 9;
/** One that cannot get further on its way out of the cluster gets numb where it is (s). */
const STRAYING_STOPS = 1.5;
/**
 * Where a bee strays to: to the side of the cluster or above it, because the comb ends below. So far from its middle, which
 * is `height` above that of the hollow, and not near the edge of the comb, where nobody could stand beside her (cm).
 */
const STRAYING = { height: 8, from: 15, to: 23, down: 0.3, edge: 2.5 } as const;
/** Once it has come round it stays with the others for at least this time (s). */
const RECOVERY_SECONDS = 60;
/** How long a bot tries to reach an injured player (s). */
const RESCUE_SECONDS = 52;
const DANCE_SECONDS = 24;
/** A bee that was stung by a robber fights it for this long (s). */
const DUEL_SECONDS = 9;

const HELPLESS_MODES = new Set<number>([Mode.dead, Mode.down, Mode.cling, Mode.held, Mode.cell, Mode.grapple]);

export class Brain extends Pilot {
  role: Role;
  /** What the bot is doing; the possible values depend on the role. */
  state = 'start';
  /** Cell or flower the bot is working on, by its number; -1 = none. */
  target = -1;
  /** Time left for the current state (s); keeps counting below 0. */
  timer = 0;
  /** Flowers visited on this flight. */
  visits = 0;
  /** The only work the use key may choose for this bot. */
  focus: { hint: number; cell: number } | null = null;
  /** Whether the use key may choose other bees. */
  social = false;
  /** Feeding place learned from a dance or from a player. */
  tip: Site | null = null;
  /** The opponent being attacked. */
  opponent: Entity | null = null;
  /** The fight against a bee of another colony. */
  readonly duel = new Duel(this);
  /** Robber: game time until which it picks no fight. */
  peaceUntil = 0;
  /** Robber: has come for somebody in a field, not for the honey in the hive. Hornet: has come for a swarm. */
  isRaider = false;
  /** Queen: her way with the swarm, and whether she is on the way back from it. */
  journey: Journey | null = null;
  isReturning = false;
  /** Fledgling: whom it follows, and where it lives. */
  outing: Outing | null = null;
  /** Guest: what it has come for. */
  errand: Errand | null = null;
  /** The number of the livelier task that it belongs to, see scenes.ts. 0: none. */
  scene = 0;
  /** Newborn player: the bot goes there and feeds them. */
  newborn: Entity | null = null;
  /** Injured player the bot is on the way to rescue. */
  patient: Entity | null = null;
  /** Number of thoughts so far: the clock for things that happen every n-th thought. */
  thoughts = 0;
  /** Time without movement (s). */
  stuckTime = 0;
  /** Thoughts spent on the target cell without being able to work on it. */
  arrivalTries = 0;
  /** Hornet: time left of the turn away after biting a player (s). */
  retreatTime = 0;
  /** Hornet: place where it lies in wait, and the game time until which it stays there. */
  lair = [0, 100, -400];
  lairUntil = 0;
  /** Numb with cold, away from the winter cluster: time until it comes round by itself (s), and where it strays to. */
  private numbSeconds = 0;
  private recoversUntil = 0;
  private strayY = 0;
  private strayZ = 0;
  private helpDelay = 0;
  private helpTimeLeft = 0;
  private pauseLeft = 0;
  private pausePartner: Entity | null = null;
  private lastX = 0;
  private lastY = 0;
  private lastZ = 0;

  constructor(game: Game, entity: Entity, role: Role = 'forager') {
    super(game, entity);
    this.role = role;
    this.side = role === 'queen' ? 2 : game.rng.pick([1, 2, 2, 2, 3, 3, 3, 4]);
  }

  // ---- requests from the game ----
  /** Turns to the bee it is dealing with and waits (while giving food). One that is too weak does not move at all. */
  pause(seconds: number, partner: Entity) {
    if (this.role === 'lost') return;
    this.pauseLeft = seconds;
    this.pausePartner = partner;
  }

  /** For a player whose duty is to follow a dance: tells about a good flower place it knows or picks. */
  perform() {
    const { game, entity: bee } = this;
    bee.site ??= goodSite(game);
    if (!bee.site) return;
    this.state = 'dance';
    this.timer = DANCE_SECONDS;
    this.focus = null;
  }

  /** Answers the call of an injured player. Not at once: real players nearby get the first chance. */
  rescue(patient: Entity) {
    this.patient = patient;
    this.helpTimeLeft = RESCUE_SECONDS;
    this.helpDelay = this.game.rng.range(3, 8);
  }

  // ---- winter ----
  get isNumb() {
    return this.numbSeconds > 0;
  }

  /** Nobody needs it right now, and it has no role that it may not leave. */
  get isFree() {
    const isWorker = ['forager', 'builder', 'cleaner', 'guard'].includes(this.role);
    return isWorker && !this.isNumb && !this.newborn && !this.patient && this.pauseLeft <= 0;
  }

  /** Whether it could stray from the cluster. Nobody warms the same bee twice in a row. */
  get canStray() {
    return this.isFree && this.game.time >= this.recoversUntil;
  }

  /** Leaves the warm middle of the comb and gets numb there. */
  stray(seconds: number) {
    const { rng, world } = this.game;
    const angle = rng.range(-STRAYING.down, Math.PI + STRAYING.down);
    const distance = rng.range(STRAYING.from, STRAYING.to);
    const reach = COMB.halfZ - STRAYING.edge;
    this.numbSeconds = seconds;
    this.strayY = world.hiveY + STRAYING.height + Math.sin(angle) * distance * 0.8;
    this.strayZ = HIVE.z + clamp(Math.cos(angle) * distance, -reach, reach);
  }

  /** Somebody has warmed it, or something else has happened to it. */
  comeRound() {
    this.numbSeconds = 0;
    this.recoversUntil = this.game.time + RECOVERY_SECONDS;
    if (this.entity.act === Act.sleep) this.entity.setAct(Act.none);
  }

  private beNumb(dt: number) {
    const { entity: bee } = this;
    const { body, input } = bee;
    this.numbSeconds -= dt;
    if (!this.isNumb || body.tag !== Surface.comb) {
      this.comeRound();
      return;
    }
    this.stop();
    const y = this.strayY - body.y;
    const z = this.strayZ - body.z;
    const distance = Math.hypot(y, z);
    if (bee.act !== Act.sleep && distance > 1.5 && this.stuckTime < STRAYING_STOPS) {
      this.watchMovement(dt);
      input.wy = (y / distance) * 0.3;
      input.wz = (z / distance) * 0.3;
    } else bee.setAct(Act.sleep);
  }

  /** Hornet or robber: goes after this bee; a player is told about it. */
  hunt(opponent: Entity, seconds: number) {
    if (this.role === 'robber') attack(this, opponent);
    else startChase(this, opponent, seconds);
  }

  /** Robber: goes for somebody who gathers far from the hive. */
  raid(prey: Entity) {
    startRaid(this, prey);
  }

  onHurt(by: Entity | null) {
    if (this.isNumb) this.comeRound();
    if (this.role === 'robber') {
      if (by?.isBee) attack(this, by);
      return;
    }
    if (by?.isRival && this.entity.isBee && this.role !== 'idle') {
      startDuel(this, by, DUEL_SECONDS);
      return;
    }
    if (this.role === 'hornet' && this.isRaider && by?.owner) turnAgainst(this, by);
    if (!by?.isHornet || this.role === 'queen' || this.role === 'hornet') return;
    if (this.role === 'guard' || this.game.rng.chance(0.25)) {
      this.opponent = by;
      this.state = 'defend';
    } else if (this.entity.inside < 0.4) this.state = 'flee';
    this.timer = 9;
  }

  // ---- thinking ----
  /** One thought; dt is the time since the last one (s). */
  think(dt: number) {
    this.timer -= dt;
    this.thoughts++;
    if (this.isHelpless) {
      this.numbSeconds = 0;
      this.actHelpless();
      return;
    }
    if (this.isNumb) {
      this.beNumb(dt);
      return;
    }
    if (this.pauseLeft > 0) {
      this.keepPausing(dt);
      return;
    }
    this.watchMovement(dt);
    if (this.stuckTime > STUCK_SECONDS && this.role !== 'queen' && this.freeItself()) return;
    if (this.actOutsideColonyLife(dt)) return;
    if (this.newborn) {
      if (visitNewborn(this, this.newborn)) return;
      this.newborn = null;
    }
    if (this.reactToDanger(dt)) return;
    if (this.answerCallForHelp(dt)) return;
    if (this.satisfyHunger()) return;
    this.doRoleWork(dt);
  }

  /** Dead, injured, clinging to a hornet, held, wrestling or still in the cell. */
  private get isHelpless() {
    return HELPLESS_MODES.has(this.entity.body.mode);
  }

  private actHelpless() {
    const { entity: bee } = this;
    const { body, input, cling: hornet } = bee;
    this.stop();
    if (body.mode === Mode.cell) input.btn = Button.use;
    if (body.mode !== Mode.cling || !hornet) return;
    const shouldLetGo =
      !hornet.isOnFeet ||
      hornet.gone ||
      bee.energy < 14 ||
      hornet.distanceSquaredTo({ x: HIVE.x, y: body.y, z: HIVE.z }) > 640 * 640;
    if (shouldLetGo) input.btn = Button.up;
  }

  private keepPausing(dt: number) {
    const { entity: bee, pausePartner: partner } = this;
    this.pauseLeft -= dt;
    this.stop();
    if (partner && bee.body.mode === Mode.walk) this.faceBee(partner, dt);
    if (this.pauseLeft <= 0 && bee.act === Act.feed) bee.setAct(Act.none);
  }

  /** Comes closer step by step, then only turns the head so that the two bodies do not overlap. */
  private faceBee(partner: Entity, dt: number) {
    const { body, input } = this.entity;
    const x = partner.body.x - body.x;
    const y = partner.body.y - body.y;
    const z = partner.body.z - body.z;
    const distance = Math.hypot(x, y, z) || 1;
    if (distance > 1.3) {
      input.wx = (x / distance) * 0.16;
      input.wy = (y / distance) * 0.16;
      input.wz = (z / distance) * 0.16;
    } else if (distance > 0.2) {
      const turn = Math.min(1, dt * 9);
      body.hx += (x / distance - body.hx) * turn;
      body.hy += (y / distance - body.hy) * turn;
      body.hz += (z / distance - body.hz) * turn;
    }
  }

  private watchMovement(dt: number) {
    const { entity: bee } = this;
    const { x, y, z } = bee.body;
    const moved = Math.abs(x - this.lastX) + Math.abs(y - this.lastY) + Math.abs(z - this.lastZ);
    this.stuckTime = moved > 0.25 || bee.hint || bee.act ? 0 : this.stuckTime + dt;
    if (moved > 0.25) {
      this.lastX = x;
      this.lastY = y;
      this.lastZ = z;
    }
  }

  /** Way out for a bot that no longer gets ahead. True if this thought is used up. */
  private freeItself(): boolean {
    const { body } = this.entity;
    this.stuckTime = 0;
    this.target = -1;
    this.focus = null;
    if (body.mode === Mode.walk) {
      this.rise();
      return true;
    }
    if (this.home) {
      body.x = laneX(this.side);
      body.y = this.game.world.hiveY;
      body.z = HIVE.z + 25;
      body.vx = 0;
      body.vy = 0;
      body.vz = 0;
    } else this.state = 'start';
    return false;
  }

  /** Bots without a part in the life of the colony. */
  private actOutsideColonyLife(dt: number): boolean {
    if (this.role === 'idle') {
      this.stop();
      return true;
    }
    if (this.role === 'homing') {
      this.goHome(dt);
      return true;
    }
    if (this.role === 'hornet') {
      huntAsHornet(this, dt);
      return true;
    }
    if (this.role === 'robber') {
      rob(this, dt);
      return true;
    }
    if (this.role === 'fledgling') {
      flyAlong(this);
      return true;
    }
    if (this.role === 'lost') {
      waitForHelp(this);
      return true;
    }
    if (this.role === 'guest') {
      this.errand?.(this, dt);
      return true;
    }
    if (this.role === 'queen') {
      ruleAsQueen(this, dt);
      return true;
    }
    return false;
  }

  /** The body of a player who is away does nothing but fly home. */
  private goHome(dt: number) {
    if (!this.entity.isHornet) {
      if (this.landOnComb(this.side, this.game.world.hiveY + 4, HIVE.z)) this.stop();
      return;
    }
    if (this.state !== 'nest' && this.state !== 'escape') this.state = 'home';
    huntAsHornet(this, dt);
  }

  private reactToDanger(dt: number): boolean {
    const isAware = this.state === 'defend' || this.state === 'flee' || this.state === 'duel';
    if (!isAware && this.thoughts % 4 === 0) noticeDanger(this);
    if (this.state === 'duel') {
      fightIntruder(this, dt);
      return true;
    }
    if (this.state === 'defend') {
      defend(this);
      return true;
    }
    if (this.state === 'flee') {
      flee(this);
      return true;
    }
    return false;
  }

  private answerCallForHelp(dt: number): boolean {
    const { entity: bee, patient } = this;
    if (!patient) return false;
    this.helpDelay -= dt;
    if (this.helpDelay > 0) return false;
    this.helpTimeLeft -= dt;
    if (!this.social) {
      this.social = true;
      this.focus = null;
      if (bee.act === Act.sleep || bee.act === Act.fan) bee.setAct(Act.none);
    }
    if (this.helpTimeLeft > 0 && giveFirstAid(this, patient)) return true;
    this.patient = null;
    this.social = false;
    this.state = 'start';
    this.focus = null;
    this.target = -1;
    return false;
  }

  private satisfyHunger(): boolean {
    const { entity: bee } = this;
    const { body } = bee;
    const isOnComb = body.tag === Surface.comb;
    if (bee.energy < 34 && this.state !== 'eat' && this.home && body.mode === Mode.walk && isOnComb) {
      this.state = 'eat';
      this.timer = 25;
      this.focus = null;
    }
    if (this.state !== 'eat') return false;
    eatFromComb(this);
    if (bee.energy > 92 || this.timer < 0 || !isOnComb) {
      this.state = 'start';
      this.focus = null;
    }
    return true;
  }

  private doRoleWork(dt: number) {
    const { sky } = this.game;
    const { season } = sky.calendar;
    const isWinter = season >= 2.96 || season < 0.03;
    const isBadWeather = sky.night > 0.7 || sky.rain > 0.3 || sky.temp < 11 || isWinter;
    if (this.role === 'forager') forage(this, dt, isBadWeather);
    else if (this.role === 'guard') guardEntrance(this, isBadWeather);
    else workIndoors(this, isWinter);
  }
}
