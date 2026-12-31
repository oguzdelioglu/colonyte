// Fighting: the sting of the bee, the jaws of the hornet, damage and the alarm pheromone.
// Catching and breaking free is in ./combat/grip.ts, the ball of bees around a hornet in ./combat/ball.ts.
import { Act, Mode } from '../shared/actions.ts';
import { BALL, Button, Kind } from '../shared/constants.ts';
import { WILD } from '../shared/wild.ts';
import { clingTo, letGo, shakeOff, stayInBall, sufferInBall } from './combat/ball.ts';
import { carryPrey, carryWounded, catchBee, dropCarried, liftWounded, struggle } from './combat/grip.ts';
import { findOpponent, findTarget, isHornetTarget, isStingable } from './combat/targeting.ts';
import type { Entity } from './entity.ts';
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

const STING_REACH = 2.9;
const BITE_REACH = 3;
/** Reach within which a bee can hold on to a hornet (cm). */
const CLING_REACH = 3.2;
const STING_DAMAGE = 20;
const STING_DAMAGE_TO_HORNET = 5.5;
const RIPOSTE_FACTOR = 1.6;
/** Ages at which the sting is strongest (bee days). */
const PRIME_AGE = [15, 24] as const;
/** Time until the next attack (s). */
const STING_COOLDOWN = 1.05;
const MISSED_STING_COOLDOWN = 0.7;
const BITE_COOLDOWN = 0.75;
const BITE_COOLDOWN_IN_BALL = 1.5;

/** Shortest time between two alarms, and how long an alarm is worth answering (s). */
const ALARM_PAUSE_SECONDS = 3;
const ALARM_SECONDS = 12;
const ALARM_RADIUS = 700;
const MAX_ALARMS = 12;

const roundToTenth = (value: number) => Math.round(value * 10) / 10;
const isGrabbableHornet = (other: Entity) => other.isHornet && other.isOnFeet;

export class Combat {
  game: Game;
  alarms: Alarm[] = [];
  private lastAlarm = -99;

  constructor(game: Game) {
    this.game = game;
  }

  /** One step of the fight for this insect, right after its input. */
  step(entity: Entity, dt: number) {
    const { mode } = entity.body;
    entity.attackCooldown = Math.max(0, entity.attackCooldown - dt);
    entity.stun = Math.max(0, entity.stun - dt);
    entity.alarm = Math.max(0, entity.alarm - dt);
    entity.venom = Math.max(0, entity.venom - dt * 0.35);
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
    else if (entity.isBee) this.fightAsBee(entity, dt);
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
      else if (hornet.prey <= 0) catchBee(this.game, hornet);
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

  /** Holds on to a hornet in reach, otherwise takes up the guard posture. */
  private guard(bee: Entity, dt: number) {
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
    const victim = findTarget(this.game, bee, STING_REACH, isStingable);
    const isRiposte = bee.riposte > this.game.time;
    bee.setAct(Act.sting, 0.62);
    bee.attackCooldown = victim ? STING_COOLDOWN : MISSED_STING_COOLDOWN;
    bee.energy = Math.max(0, bee.energy - 0.8);
    if (!victim) return;
    const base = victim.isHornet ? STING_DAMAGE_TO_HORNET : STING_DAMAGE;
    const mastery = 0.9 + 0.12 * bee.level('guard');
    const talent = bee.has('sting') ? 1.3 : 1;
    const riposte = isRiposte ? RIPOSTE_FACTOR : 1;
    const prime = bee.age >= PRIME_AGE[0] && bee.age <= PRIME_AGE[1] ? 1.15 : 1;
    this.hurt(victim, base * mastery * talent * riposte * prime, bee, 'sting', isRiposte);
    if (isRiposte) {
      bee.riposte = -1;
      this.game.count(bee, 'riposte', 1);
    }
    victim.venom = Math.min(1, victim.venom + 0.3);
    this.game.gain(bee, 'guard', 3);
    this.game.count(bee, 'sting', 1);
    if (victim.isHornet) this.alarm(bee.body.x, bee.body.y, bee.body.z, bee);
  }

  private bite(hornet: Entity) {
    hornet.setAct(Act.bite, 0.34);
    hornet.attackCooldown = hornet.clingers.size >= BALL.ground ? BITE_COOLDOWN_IN_BALL : BITE_COOLDOWN;
    if (hornet.clingers.size) {
      this.biteOutOfBall(hornet);
      return;
    }
    const victim = findTarget(this.game, hornet, BITE_REACH, isHornetTarget);
    if (!victim) return;
    if (victim.isBee && evading(victim)) {
      dodged(this.game, victim, hornet);
      return;
    }
    const guardFactor = victim.act === Act.guard ? 0.6 : 1;
    this.hurt(victim, 34 * guardFactor * (0.95 + 0.08 * hornet.level('guard')), hornet, 'hornet');
    victim.body.vx += (victim.body.x - hornet.body.x) * 9;
    victim.body.vz += (victim.body.z - hornet.body.z) * 9;
    this.game.gain(hornet, 'guard', 1.5);
    if (!victim.isBee && victim.kind !== Kind.queen) return;
    this.game.count(hornet, 'bite', 1);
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
  hurt(victim: Entity, fullDamage: number, by: Entity | null, cause: string, crit = false) {
    if (!victim.alive) return;
    const damage = victim.has('armor') ? fullDamage * 0.85 : fullDamage;
    const isWildAnimal = victim.kind > Kind.bird;
    if (by && isWildAnimal) {
      victim.hitters.set(by, this.game.time);
      this.game.count(by, `hit:${WILD[victim.kind]!.key}`, 1);
    }
    victim.hp -= damage;
    victim.lastHurt = this.game.time;
    victim.cause = cause;
    victim.lastBy = by;
    this.reportHit(victim, damage, by, cause, crit);
    if (isWildAnimal) this.game.wild.onHurt(victim, by);
    if (victim.bot) victim.bot.onHurt(by);
    if (victim.hp <= 0) this.game.fall(victim, by);
  }

  private reportHit(victim: Entity, damage: number, by: Entity | null, cause: string, isCritical: boolean) {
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
      k: victim.kind || undefined,
      crit: isCritical ? 1 : undefined,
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
