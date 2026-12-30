// Fighting: the sting of the bee, the jaws of the hornet, damage and the alarm pheromone.
// Catching and breaking free is in ./combat/grip.ts, the ball of bees around a hornet in ./combat/ball.ts.
import { Act, Mode } from '../shared/actions.ts';
import { BALL, Btn, Kind } from '../shared/constants.ts';
import { WILD } from '../shared/wild.ts';
import { clingTo, heatUp, letGo, stayInBall } from './combat/ball.ts';
import { carryPrey, carryWounded, catchBee, dropCarried, liftWounded, struggle } from './combat/grip.ts';
import { findOpponent, findTarget, isHornetTarget, isStingable } from './combat/targeting.ts';
import type { Ent } from './ent.ts';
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
const isGrabbableHornet = (other: Ent) => other.isHornet && other.up;

export class Combat {
  g: Game;
  alarms: Alarm[] = [];
  private lastAlarm = -99;

  constructor(g: Game) {
    this.g = g;
  }

  /** One step of the fight for this insect, right after its input. */
  step(e: Ent, dt: number) {
    const { mode } = e.body;
    e.cool = Math.max(0, e.cool - dt);
    e.stun = Math.max(0, e.stun - dt);
    e.alarm = Math.max(0, e.alarm - dt);
    e.venom = Math.max(0, e.venom - dt * 0.35);
    if (mode === Mode.held) {
      struggle(this.g, e, dt);
      return;
    }
    if (mode === Mode.cling) {
      stayInBall(this.g, e, dt);
      return;
    }
    if (e.isHornet) heatUp(this.g, e, dt);
    if (!e.up || mode === Mode.cell || mode === Mode.dance) return;
    if (e.isHornet) this.fightAsHornet(e, dt);
    else if (e.isBee) this.fightAsBee(e, dt);
  }

  /** For players the attack repeats on its own while the key is held and an opponent is in reach. */
  private wantsToAttack(e: Ent): boolean {
    if (e.pressed(Btn.attack)) return e.cool <= 0;
    return e.client !== null && e.cool <= 0 && e.held(Btn.attack) && findOpponent(this.g, e) !== null;
  }

  private fightAsHornet(hornet: Ent, dt: number) {
    if (this.wantsToAttack(hornet)) this.bite(hornet);
    if (hornet.pressed(Btn.guard)) {
      if (hornet.holding) this.drop(hornet, true);
      else if (hornet.prey <= 0) catchBee(this.g, hornet);
    }
    if (hornet.holding) carryPrey(this.g, hornet, dt);
  }

  private fightAsBee(bee: Ent, dt: number) {
    if (this.wantsToAttack(bee)) this.sting(bee);
    if (bee.holding) {
      carryWounded(this.g, bee);
      return;
    }
    if (bee.pressed(Btn.guard) && !bee.bot && liftWounded(this.g, bee)) return;
    if (bee.held(Btn.guard)) this.guard(bee, dt);
    else if (bee.act === Act.guard && !bee.bot) bee.setAct(Act.none);
  }

  /** Holds on to a hornet in reach, otherwise takes up the guard posture. */
  private guard(bee: Ent, dt: number) {
    const hornet = findTarget(this.g, bee, CLING_REACH, isGrabbableHornet);
    if (hornet && hornet.clingers.size < BALL.max) {
      this.cling(bee, hornet);
      return;
    }
    if (bee.body.mode !== Mode.walk || (bee.act !== Act.none && bee.act !== Act.guard)) return;
    bee.setAct(Act.guard);
    this.g.count(bee, 'guard', dt);
    if ((this.g.tick & 31) === 0) this.g.gain(bee, 'guard', 0.12);
  }

  // ---- attack ----
  private sting(bee: Ent) {
    const victim = findTarget(this.g, bee, STING_REACH, isStingable);
    const isRiposte = bee.riposte > this.g.time;
    bee.setAct(Act.sting, 0.62);
    bee.cool = victim ? STING_COOLDOWN : MISSED_STING_COOLDOWN;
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
      this.g.count(bee, 'riposte', 1);
    }
    victim.venom = Math.min(1, victim.venom + 0.3);
    this.g.gain(bee, 'guard', 3);
    this.g.count(bee, 'sting', 1);
    if (victim.isHornet) this.alarm(bee.body.x, bee.body.y, bee.body.z, bee);
  }

  private bite(hornet: Ent) {
    hornet.setAct(Act.bite, 0.34);
    hornet.cool = hornet.clingers.size >= BALL.ground ? BITE_COOLDOWN_IN_BALL : BITE_COOLDOWN;
    if (hornet.clingers.size) {
      this.biteOutOfBall(hornet);
      return;
    }
    const victim = findTarget(this.g, hornet, BITE_REACH, isHornetTarget);
    if (!victim) return;
    if (victim.isBee && evading(victim)) {
      dodged(this.g, victim, hornet);
      return;
    }
    const guardFactor = victim.act === Act.guard ? 0.6 : 1;
    this.hurt(victim, 34 * guardFactor * (0.95 + 0.08 * hornet.level('guard')), hornet, 'hornet');
    victim.body.vx += (victim.body.x - hornet.body.x) * 9;
    victim.body.vz += (victim.body.z - hornet.body.z) * 9;
    this.g.gain(hornet, 'guard', 1.5);
    if (!victim.isBee && victim.kind !== Kind.queen) return;
    this.g.count(hornet, 'bite', 1);
    this.alarm(victim.body.x, victim.body.y, victim.body.z, victim);
  }

  /** Bites one of the bees holding on to it. In a large ball it can hardly move its jaws. */
  private biteOutOfBall(hornet: Ent) {
    const { rng } = this.g;
    const count = hornet.clingers.size;
    const isTight = count >= BALL.ground;
    const bee = [...hornet.clingers][rng.int(count)]!;
    this.hurt(bee, isTight ? 17 : 30, hornet, 'hornet');
    if (bee.body.mode === Mode.cling && rng.chance(isTight ? 0.25 : 0.6)) this.release(bee);
  }

  /** Every kind of damage goes through here. `cause` names it in the messages to the players. */
  hurt(o: Ent, dmg: number, by: Ent | null, cause: string, crit = false) {
    if (!o.alive) return;
    const damage = o.has('armor') ? dmg * 0.85 : dmg;
    const isWildAnimal = o.kind > Kind.bird;
    if (by && isWildAnimal) {
      o.hitters.set(by, this.g.time);
      this.g.count(by, `hit:${WILD[o.kind]!.key}`, 1);
    }
    o.hp -= damage;
    o.lastHurt = this.g.time;
    o.cause = cause;
    o.lastBy = by;
    this.reportHit(o, damage, by, cause, crit);
    if (isWildAnimal) this.g.wild.onHurt(o, by);
    if (o.bot) o.bot.onHurt(by);
    if (o.hp <= 0) this.g.fall(o, by);
  }

  private reportHit(victim: Ent, damage: number, by: Ent | null, cause: string, isCritical: boolean) {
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
  drop(e: Ent, free: boolean) {
    dropCarried(e, free);
  }

  /** The bee holds on to the hornet and joins the ball. */
  cling(e: Ent, h: Ent) {
    clingTo(this.g, e, h);
  }

  /** The bee leaves the ball. */
  release(e: Ent) {
    letGo(e);
  }

  // ---- alarm ----
  /** Alarm pheromone: warns the guards and the players around. */
  alarm(x: number, y: number, z: number, by: Ent | null) {
    const { time, clients } = this.g;
    if (by) by.alarm = 6;
    if (time - this.lastAlarm < ALARM_PAUSE_SECONDS) return;
    this.lastAlarm = time;
    this.alarms.push({ x, y, z, t: time });
    if (this.alarms.length > MAX_ALARMS) this.alarms.shift();
    for (const client of clients) {
      const { ent } = client;
      if (!ent || ent.isHornet || ent.dist2({ x, y, z }) >= ALARM_RADIUS * ALARM_RADIUS) continue;
      client.event({ t: 'alarm', x: Math.round(x), y: Math.round(y), z: Math.round(z) });
    }
  }

  /** The nearest alarm of the last 12 seconds. */
  nearestAlarm(x: number, y: number, z: number, r: number): Alarm | null {
    let nearest: Alarm | null = null;
    let nearestSquared = r * r;
    for (const alarm of this.alarms) {
      if (this.g.time - alarm.t > ALARM_SECONDS) continue;
      const squared = (alarm.x - x) ** 2 + (alarm.y - y) ** 2 + (alarm.z - z) ** 2;
      if (squared < nearestSquared) {
        nearestSquared = squared;
        nearest = alarm;
      }
    }
    return nearest;
  }
}
