// Fighting: the sting of the bee, the jaws of the hornet, damage and the alarm pheromone.
// An attack begins with the key and touches a moment later, when the animation does. Whoever gets away until then is safe.
// Catching and breaking free is in ./combat/grip.ts, the ball of bees around a hornet in ./combat/ball.ts, and the wrestling
// with bees of another colony in ./combat/grapple.ts.
import { Act, Mode } from '../shared/actions.ts';
import { placeInJaws, placeOnHornet } from '../shared/carrying.ts';
import { BALL, Button, Kind, STRIKE } from '../shared/constants.ts';
import { GIFT } from '../shared/lineage.ts';
import { CHILD } from '../shared/rules.ts';
import { SURGE } from '../shared/surge.ts';
import { SYNERGY } from '../shared/synergy.ts';
import { WILD } from '../shared/wild.ts';
import { clingTo, letGo, shakeOff, stayInBall, sufferInBall } from './combat/ball.ts';
import { canGrapple, type Grapple, startGrapple, stepGrapple, wrestle } from './combat/grapple.ts';
import { carryPrey, carryWounded, catchBee, dropCarried, liftWounded, struggle } from './combat/grip.ts';
import { findOpponent, findTarget, isHornetTarget, isStingableBy, tellIfSpared } from './combat/targeting.ts';
import { type Blow, placeOfBlow } from './combat/weak-spot.ts';
import type { Entity } from './entity.ts';
import { learnFromFight } from './game/fairness.ts';
import { isSparedBy, provoke } from './game/newcomers.ts';
import type { Game } from './game.ts';
import { dodged, evading } from './wild.ts';

export { HAND } from './combat/targeting.ts';

interface Alarm {
  x: number;
  y: number;
  z: number;
  /** Game time (s). */
  t: number;
}

/** What the players are told about a blow besides its strength. */
interface BlowNotes {
  /** counter strike after a dodge */
  isCritical?: boolean;
  /** hit between the plates */
  isSoft?: boolean;
}

const STING_REACH = 2.9;
const BITE_REACH = 3;
/** Reach within which a bee can hold on to a hornet (cm). */
const CLING_REACH = 3.2;
/** An opponent that was in reach when the attack began may be this much further away when it touches (cm). */
const FOLLOW_THROUGH = 1.6;
const STING_DAMAGE = 20;
const STING_DAMAGE_TO_HORNET = 5.5;
/** Robber bees sting players less hard, and bots of both colonies fight each other for a while. */
const ROBBER_STING_DAMAGE = 11;
const STING_DAMAGE_AMONG_BOTS = 9;
/** A mouse hardly feels the bots. */
const STING_DAMAGE_OF_BOT_TO_MOUSE = 0.3;
const RIPOSTE_FACTOR = 1.6;
/** Ages at which the sting is strongest (bee days). */
const PRIME_AGE = [15, 24] as const;
/** Time until the next attack (s). */
const STING_COOLDOWN = 1.05;
const MISSED_STING_COOLDOWN = 0.7;
const BITE_COOLDOWN = 0.75;
const BITE_COOLDOWN_IN_BALL = 1.5;
/** Venom of one sting, of one between the plates, and how much the body breaks down per second. */
const VENOM = 0.3;
const VENOM_SOFT = 0.5;
const VENOM_LOSS = 0.09;

/** Shortest time between two alarms, and how long an alarm is worth answering (s). */
const ALARM_PAUSE_SECONDS = 3;
const ALARM_SECONDS = 12;
const ALARM_RADIUS = 700;
const MAX_ALARMS = 12;

const roundToTenth = (value: number) => Math.round(value * 10) / 10;
/** Base damage by who stings whom. */
function stingDamage(bee: Entity, victim: Entity): number {
  if (victim.isHornet) return STING_DAMAGE_TO_HORNET;
  if (bee.bot && victim.kind === Kind.mouse) return STING_DAMAGE_OF_BOT_TO_MOUSE;
  if (bee.bot && victim.bot && (bee.isRival || victim.isRival)) return STING_DAMAGE_AMONG_BOTS;
  return bee.isRival ? ROBBER_STING_DAMAGE : STING_DAMAGE;
}

const isGrabbableHornet = (other: Entity) => other.isHornet && other.isOnFeet;

export class Combat {
  game: Game;
  alarms: Alarm[] = [];
  /** wrestling matches going on */
  grapples: Grapple[] = [];
  private lastAlarm = -99;

  constructor(game: Game) {
    this.game = game;
  }

  /** Once per tick, after everybody has moved: those that hold each other move together. */
  stepPairs(dt: number) {
    if (this.grapples.length) this.grapples = this.grapples.filter((grapple) => stepGrapple(this.game, grapple, dt));
    for (const { body, cling: hornet, holder, seat } of this.game.entities) {
      if (hornet && body.mode === Mode.cling) placeOnHornet(body, hornet.body, seat);
      else if (holder && body.mode === Mode.held) placeInJaws(body, holder.body, holder.body.mode);
    }
  }

  /** One step of the fight for this insect, right after its input. */
  step(entity: Entity, dt: number) {
    const { mode } = entity.body;
    entity.attackCooldown = Math.max(0, entity.attackCooldown - dt);
    entity.stun = Math.max(0, entity.stun - dt);
    entity.alarm = Math.max(0, entity.alarm - dt);
    entity.provoked = Math.max(0, entity.provoked - dt);
    entity.venom = Math.max(0, entity.venom - dt * VENOM_LOSS * (entity.combines('bulwark') ? SYNERGY.bulwark : 1));
    if (mode === Mode.grapple) {
      wrestle(this.game, entity);
      return;
    }
    if (entity.strikeIn > 0) this.followThrough(entity, dt);
    if (mode === Mode.held) {
      struggle(this.game, entity, dt);
      if (entity.web >= 0 && entity.client) this.fightFromWeb(entity);
      return;
    }
    if (mode === Mode.cling) {
      if (entity.client && this.wantsToAttack(entity)) this.sting(entity);
      stayInBall(this.game, entity, dt);
      return;
    }
    if (entity.isHornet) sufferInBall(this.game, entity, dt);
    if (!entity.isOnFeet || mode === Mode.cell || mode === Mode.dance) return;
    if (entity.isHornet) this.fightAsHornet(entity, dt);
    else if (entity.isBee || entity.isRival) this.fightAsBee(entity, dt);
  }

  /** For players the attack repeats on its own while the key is held and an opponent is in reach. */
  private wantsToAttack(entity: Entity): boolean {
    if (entity.pressed(Button.attack)) return entity.attackCooldown <= 0;
    return (
      entity.client !== null &&
      entity.attackCooldown <= 0 &&
      entity.held(Button.attack) &&
      findOpponent(this.game, entity) !== null
    );
  }

  /** Whoever hangs in a web can still strike at the spider that comes for it. */
  private fightFromWeb(entity: Entity) {
    if (entity.hp <= 0 || !entity.pressed(Button.attack) || entity.attackCooldown > 0) return;
    if (!findOpponent(this.game, entity)) return;
    if (entity.isHornet) this.bite(entity);
    else this.sting(entity);
  }

  private fightAsHornet(hornet: Entity, dt: number) {
    if (hornet.pressed(Button.dash)) shakeOff(this.game, hornet);
    if (this.wantsToAttack(hornet)) this.bite(hornet);
    if (hornet.pressed(Button.guard)) {
      if (hornet.holding) this.drop(hornet, true);
      else if (hornet.prey < hornet.preyLimit) catchBee(this.game, hornet);
    }
    if (hornet.holding) carryPrey(this.game, hornet, dt);
  }

  private fightAsBee(bee: Entity, dt: number) {
    if (this.wantsToAttack(bee)) this.sting(bee);
    if (bee.holding) {
      carryWounded(this.game, bee);
      return;
    }
    if (bee.pressed(Button.guard) && !bee.bot && liftWounded(this.game, bee)) return;
    if (bee.held(Button.guard)) this.guard(bee, dt);
    else if (bee.act === Act.guard && !bee.bot) bee.setAct(Act.none);
  }

  /** Holds on to a hornet in reach, clasps a robber, or else takes up the guard posture. */
  private guard(bee: Entity, dt: number) {
    const enemy = findTarget(this.game, bee, CLING_REACH, (other) => canGrapple(this.game, bee, other));
    if (enemy) {
      this.grapples.push(startGrapple(this.game, bee, enemy));
      return;
    }
    if (bee.isRival) return;
    const hornet = findTarget(this.game, bee, CLING_REACH, isGrabbableHornet);
    if (hornet && hornet.clingers.size < BALL.max && bee.clingPauseEnds <= this.game.time) {
      this.cling(bee, hornet);
      return;
    }
    if (bee.body.mode !== Mode.walk || (bee.act !== Act.none && bee.act !== Act.guard)) return;
    bee.setAct(Act.guard);
    this.game.count(bee, 'guard', dt);
    if ((this.game.tick & 31) === 0) this.game.gain(bee, 'guard', 0.12);
  }

  // ---- attack ----
  private sting(bee: Entity) {
    const target = findTarget(this.game, bee, STING_REACH, isStingableBy(bee));
    bee.setAct(Act.sting, 0.62);
    bee.attackCooldown = target ? STING_COOLDOWN : MISSED_STING_COOLDOWN;
    bee.energy = Math.max(0, bee.energy - 0.8);
    this.launch(bee, target, STRIKE.sting);
  }

  private bite(hornet: Entity) {
    hornet.setAct(Act.bite, 0.34);
    hornet.attackCooldown = hornet.clingers.size >= BALL.ground ? BITE_COOLDOWN_IN_BALL : BITE_COOLDOWN;
    const target = findTarget(this.game, hornet, BITE_REACH, isHornetTarget);
    if (!target) tellIfSpared(this.game, hornet, BITE_REACH);
    this.launch(hornet, target, STRIKE.bite);
  }

  private launch(attacker: Entity, target: Entity | null, seconds: number) {
    attacker.strikeIn = seconds;
    attacker.strikeTarget = target;
  }

  /** The attack touches when its time has come, unless the attacker was wounded in the meantime. */
  private followThrough(attacker: Entity, dt: number) {
    attacker.strikeIn -= dt;
    if (!attacker.isOnFeet || attacker.stun > 0) attacker.strikeIn = 0;
    else if (attacker.strikeIn <= 1e-6) {
      attacker.strikeIn = 0;
      if (attacker.isHornet) this.landBite(attacker);
      else this.landSting(attacker);
    }
  }

  /** Whoever is in front now, or the one the attack was aimed at if it has hardly moved away. */
  private findStruck(attacker: Entity, reach: number, isSuitable: (other: Entity) => boolean): Entity | null {
    const { strikeTarget: aimedAt } = attacker;
    attacker.strikeTarget = null;
    const farthest = reach + FOLLOW_THROUGH;
    const isStillNear =
      aimedAt && !aimedAt.gone && isSuitable(aimedAt) && aimedAt.distanceSquaredTo(attacker.body) < farthest * farthest;
    return isStillNear ? aimedAt : findTarget(this.game, attacker, reach, isSuitable);
  }

  private landSting(bee: Entity) {
    const victim = this.findStruck(bee, STING_REACH, isStingableBy(bee));
    if (!victim) return;
    if (evading(victim)) {
      dodged(this.game, victim, bee);
      return;
    }
    const isRiposte = bee.riposte > this.game.time;
    const { factor, isSoft } = this.placeOfSting(bee, victim);
    const mastery = 0.9 + 0.12 * bee.fighting;
    const talent = bee.has('sting') ? 1.3 : 1;
    const riposte = isRiposte ? RIPOSTE_FACTOR : 1;
    const prime = bee.age >= PRIME_AGE[0] && bee.age <= PRIME_AGE[1] ? 1.15 : 1;
    const damage = stingDamage(bee, victim) * factor * mastery * talent * riposte * prime;
    this.hurt(victim, damage, bee, bee.isRival ? 'robber' : 'sting', { isCritical: isRiposte, isSoft });
    if (isRiposte) {
      bee.riposte = -1;
      this.game.count(bee, 'riposte', 1);
    }
    victim.venom = Math.min(1, victim.venom + (isSoft ? VENOM_SOFT : VENOM));
    this.springBack(bee);
    if (learnFromFight(this.game, bee, victim, 3)) this.game.count(bee, 'sting', 1);
    if (victim.isHornet || victim.isBee) this.alarm(bee.body.x, bee.body.y, bee.body.z, bee.isBee ? bee : victim);
  }

  /** The second gift of the sting: whoever has hit can leap away at once. */
  private springBack(bee: Entity) {
    const { time } = this.game;
    if (!bee.hasGift('sting', 1) || time - bee.sprungAt < GIFT.springBack || bee.body.dash <= 0) return;
    bee.sprungAt = time;
    bee.body.dash = 0;
  }

  /** In the ball and in a web there is no going around the opponent. */
  private placeOfSting(bee: Entity, victim: Entity): Blow {
    const isBound = bee.body.mode === Mode.cling || bee.body.mode === Mode.held;
    return isBound ? { factor: 1, isSoft: false } : placeOfBlow(bee, victim);
  }

  private landBite(hornet: Entity) {
    if (hornet.clingers.size) {
      this.biteOutOfBall(hornet);
      return;
    }
    const victim = this.findStruck(hornet, BITE_REACH, isHornetTarget);
    if (!victim) return;
    if (evading(victim)) {
      dodged(this.game, victim, hornet);
      return;
    }
    // bots attack from behind most of the time, which would be too much for their victims
    const { factor, isSoft } = hornet.bot ? { factor: 1, isSoft: false } : placeOfBlow(hornet, victim);
    const guardFactor = victim.act === Act.guard ? 0.6 : 1;
    const damage = 34 * guardFactor * factor * (0.95 + 0.08 * hornet.fighting);
    this.hurt(victim, damage, hornet, 'hornet', { isSoft });
    victim.body.vx += (victim.body.x - hornet.body.x) * 9;
    victim.body.vz += (victim.body.z - hornet.body.z) * 9;
    const counts = learnFromFight(this.game, hornet, victim, 1.5);
    if (!victim.isBee && victim.kind !== Kind.queen) return;
    if (counts) this.game.count(hornet, 'bite', 1);
    this.alarm(victim.body.x, victim.body.y, victim.body.z, victim);
  }

  /** Bites one of the bees holding on to it. In a large ball it can hardly move its jaws. */
  private biteOutOfBall(hornet: Entity) {
    const { rng } = this.game;
    const count = hornet.clingers.size;
    const isTight = count >= BALL.ground;
    const bee = [...hornet.clingers][rng.int(count)]!;
    this.hurt(bee, isTight ? 17 : 30, hornet, 'hornet');
    if (bee.body.mode === Mode.cling && rng.chance(isTight ? 0.25 : 0.6)) this.release(bee);
  }

  /** Every kind of damage goes through here. `cause` names it in the messages to the players. */
  hurt(victim: Entity, fullDamage: number, by: Entity | null, cause: string, notes: BlowNotes = {}) {
    // whoever lies wounded has no health to lose: only the time counts
    if (!victim.alive || victim.hp <= 0 || victim.isUntouchable || (by && isSparedBy(by, victim))) return;
    if (by) provoke(by, victim);
    const damage =
      fullDamage *
      // the heat of a ball belongs to all of its bees
      (by && cause !== 'ball' ? by.strength : 1) *
      victim.toughness *
      victim.shield *
      (victim.has('armor') ? 0.85 : 1) *
      (victim.surgeSeconds > 0 ? SURGE.damage : 1) *
      (victim.isChild ? CHILD.damage : 1);
    const isWildAnimal = victim.kind > Kind.bird;
    if (by && (isWildAnimal || victim.isRival)) victim.hitters.set(by, this.game.time);
    if (by && isWildAnimal) {
      this.game.count(by, `hit:${WILD[victim.kind]!.key}`, 1);
    }
    victim.hp -= damage;
    victim.lastHurt = this.game.time;
    victim.cause = cause;
    victim.lastBy = by;
    this.reportHit(victim, damage, by, cause, notes);
    if (by) this.game.events.contribute(by, 'hit', victim.foeKind, 1);
    if (isWildAnimal) this.game.wild.onHurt(victim, by);
    if (victim.bot) victim.bot.onHurt(by);
    if (victim.hp <= 0) this.game.fall(victim, by);
  }

  private reportHit(victim: Entity, damage: number, by: Entity | null, cause: string, notes: BlowNotes) {
    const source = by?.body ?? victim.body;
    victim.client?.event({
      t: 'hurt',
      d: Math.round(damage),
      c: cause,
      x: roundToTenth(source.x),
      y: roundToTenth(source.y),
      z: roundToTenth(source.z),
      id: by?.id ?? 0,
    });
    by?.client?.event({
      t: 'hit',
      id: victim.id,
      d: Math.round(damage),
      hp: Math.max(0, Math.round((victim.hp / victim.maxHp) * 100)),
      end: victim.hp <= 0 ? 1 : undefined,
      k: victim.foeKind || undefined,
      crit: notes.isCritical ? 1 : undefined,
      soft: notes.isSoft ? 1 : undefined,
    });
  }

  // ---- holding on to each other ----
  /** Lets go of the bee being carried; `free`: it can move again. */
  drop(entity: Entity, free: boolean) {
    dropCarried(entity, free);
  }

  /** The bee holds on to the hornet and joins the ball. */
  cling(bee: Entity, hornet: Entity) {
    clingTo(this.game, bee, hornet);
  }

  /** The bee leaves the ball. */
  release(bee: Entity) {
    letGo(bee);
  }

  // ---- alarm ----
  /** Alarm pheromone: warns the guards and the players around. */
  alarm(x: number, y: number, z: number, by: Entity | null) {
    const { time, clients } = this.game;
    if (by) by.alarm = 6;
    if (time - this.lastAlarm < ALARM_PAUSE_SECONDS) return;
    this.lastAlarm = time;
    this.alarms.push({ x, y, z, t: time });
    if (this.alarms.length > MAX_ALARMS) this.alarms.shift();
    for (const client of clients) {
      const { entity } = client;
      if (!entity || entity.isHornet || entity.distanceSquaredTo({ x, y, z }) >= ALARM_RADIUS * ALARM_RADIUS) continue;
      client.event({ t: 'alarm', x: Math.round(x), y: Math.round(y), z: Math.round(z) });
    }
  }

  /** The nearest alarm of the last 12 seconds. */
  nearestAlarm(x: number, y: number, z: number, r: number): Alarm | null {
    let nearest: Alarm | null = null;
    let nearestSquared = r * r;
    for (const alarm of this.alarms) {
      if (this.game.time - alarm.t > ALARM_SECONDS) continue;
      const squared = (alarm.x - x) ** 2 + (alarm.y - y) ** 2 + (alarm.z - z) ** 2;
      if (squared < nearestSquared) {
        nearestSquared = squared;
        nearest = alarm;
      }
    }
    return nearest;
  }
}
