// The ball: bees hold on to a hornet, sting it and shiver until the heat kills it. With too few bees it never gets hot
// enough; players who shiver actively (R) only make it heat up faster.
// The hornet feels every step of this: stings from the start, then blows of heat that grow with the temperature. It gets
// out by biting single bees or by shaking several off at once with the dash key.
import { Act, Mode } from '../../shared/actions.ts';
import { nearestSeat, placeOnHornet } from '../../shared/carrying.ts';
import { BALL, Button } from '../../shared/constants.ts';
import type { Entity } from '../entity.ts';
import { learnFromFight } from '../game/fairness.ts';
import { provoke } from '../game/newcomers.ts';
import type { Game } from '../game.ts';

/** Speed with which a bee springs off the hornet, away from it and upwards (cm/s). */
const SPRING_OFF_SPEED = 25;
const SPRING_UP_SPEED = 12;
/** Time constant with which a hornet without bees cools down (s). */
const COOLING_SECONDS = 9;
/** The heat gauge runs from this body temperature over this range (°C). */
const GAUGE_START = 33;
const GAUGE_RANGE = 13;
/** Hottest body temperature the bees themselves reach in the ball (°C). */
const MAX_BEE_HEAT = 43.4;

/** The bees in the ball take turns in stinging: pause (s), and damage with one bee and for each further one. */
const STING_PAUSE_SECONDS = 1.5;
const STING_DAMAGE = 1;
const STING_DAMAGE_PER_BEE = 0.08;
/** Stings alone do not kill in the ball: below this health only the heat hurts. */
const STING_MIN_HP = 25;
/** Above the lethal temperature the heat strikes once a second: damage at that point, for each further °C, and at most. */
const HEAT_PAUSE_SECONDS = 1;
const HEAT_DAMAGE = 3;
const HEAT_DAMAGE_PER_DEGREE = 3;
const MAX_HEAT_DAMAGE = 9;

/** Body temperature of a hornet that has burst out of the ball with its inherited strength (°C). */
const BURST_HEAT = 38;

/** Shaking: pause (s), energy, share of the bees that fly off, and how long they stay away (s). */
const SHAKE_PAUSE_SECONDS = 1.8;
const SHAKE_ENERGY = 2.5;
const SHAKE_SHARE = 0.22;
const THROWN_OFF_SECONDS = 5;

const heatGauge = (temperature: number) => Math.max(0, Math.min(1, (temperature - GAUGE_START) / GAUGE_RANGE));

/** The bee holds on to the hornet, at the free place next to it. */
export function clingTo(game: Game, bee: Entity, hornet: Entity) {
  const { body } = bee;
  const seat = nearestSeat(body, hornet.body, (index) => isSeatTaken(hornet, index));
  if (seat < 0) return;
  provoke(bee, hornet);
  bee.seat = seat;
  bee.cling = hornet;
  hornet.clingers.add(bee);
  body.mode = Mode.cling;
  body.vx = 0;
  body.vy = 0;
  body.vz = 0;
  placeOnHornet(body, hornet.body, seat);
  bee.setAct(Act.shiver);
  bee.clingSeconds = 0;
  hornet.client?.event({ t: 'cling', n: hornet.clingers.size });
  game.combat.alarm(hornet.body.x, hornet.body.y, hornet.body.z, bee);
}

function isSeatTaken(hornet: Entity, seat: number): boolean {
  for (const bee of hornet.clingers) if (bee.seat === seat) return true;
  return false;
}

export function letGo(bee: Entity) {
  const { cling: hornet, body } = bee;
  if (!hornet) return;
  hornet.clingers.delete(bee);
  bee.cling = null;
  if (body.mode !== Mode.cling) return;
  body.vx = body.nx * SPRING_OFF_SPEED;
  body.vy = SPRING_UP_SPEED;
  body.vz = body.nz * SPRING_OFF_SPEED;
  body.nx = 0;
  body.ny = 1;
  body.nz = 0;
  body.mode = Mode.fly;
  body.air = 0;
  if (bee.act === Act.shiver) bee.setAct(Act.none);
}

/** One step of a bee in the ball: it shivers and uses energy. `Combat.stepPairs` moves it with the hornet. */
export function stayInBall(game: Game, bee: Entity, dt: number) {
  const { cling: hornet } = bee;
  bee.clingSeconds += dt;
  const wantsToLeave = bee.pressed(Button.up) && bee.clingSeconds > 0.5;
  if (!hornet || hornet.gone || !hornet.alive || bee.energy <= 1 || wantsToLeave) {
    letGo(bee);
    return;
  }
  if (bee.act === Act.none) bee.setAct(Act.shiver);
  const isShiveringHard = bee.client !== null && bee.held(Button.warm);
  bee.energy = Math.max(0, bee.energy - dt * (isShiveringHard ? 1.5 : 0.55));
  bee.heat += (Math.min(hornet.ballTemperature, MAX_BEE_HEAT) - bee.heat) * dt * 0.1;
  bee.meter = heatGauge(hornet.ballTemperature);
  game.gain(bee, 'guard', dt * (isShiveringHard ? 0.8 : 0.35));
  if (bee.client) game.count(bee, 'cling', dt * 0.4);
}

/** Whether the hornet has bees on it and the strength to throw some off. */
export const canShake = (hornet: Entity) =>
  hornet.isHornet && hornet.clingers.size > 0 && hornet.energy > SHAKE_ENERGY && !hornet.holding;

/** The hornet shakes itself: some of the bees fly off and need a moment before they can hold on again. */
export function shakeOff(game: Game, hornet: Entity) {
  if (!canShake(hornet) || hornet.shakeCooldown > 0) return;
  hornet.shakeCooldown = SHAKE_PAUSE_SECONDS;
  hornet.energy -= SHAKE_ENERGY;
  const thrown = throwOff(game, hornet, SHAKE_SHARE);
  hornet.client?.event({ t: 'shaken', n: thrown });
}

/** Returns how many bees have flown off. */
function throwOff(game: Game, hornet: Entity, share: number): number {
  const thrown = [...hornet.clingers].slice(0, Math.ceil(hornet.clingers.size * share));
  for (const bee of thrown) {
    letGo(bee);
    bee.clingPauseEnds = game.time + THROWN_OFF_SECONDS;
  }
  return thrown.length;
}

/** The first gift of the claw: once in its life a hornet bursts out when the heat of the ball becomes deadly. */
function burstOut(game: Game, hornet: Entity) {
  hornet.stat.burst = 1;
  hornet.ballTemperature = BURST_HEAT;
  hornet.client?.event({ t: 'burst', n: throwOff(game, hornet, 1) });
}

/** One step of a hornet: the bees on it heat it up and sting it. Without bees it cools down. */
export function sufferInBall(game: Game, hornet: Entity, dt: number) {
  hornet.shakeCooldown = Math.max(0, hornet.shakeCooldown - dt);
  heatUp(hornet, dt);
  if (!hornet.clingers.size) {
    hornet.ballStingIn = STING_PAUSE_SECONDS;
    if (hornet.ballTemperature <= BALL.lethal) return;
  }
  stingInBall(game, hornet, dt);
  if (hornet.alive) overheat(game, hornet, dt);
}

function heatUp(hornet: Entity, dt: number) {
  let warmth = 0;
  let hardShiverers = 0;
  for (const bee of hornet.clingers) {
    if (bee.gone || bee.cling !== hornet || bee.body.mode !== Mode.cling) {
      hornet.clingers.delete(bee);
      continue;
    }
    warmth += bee.act === Act.shiver || bee.act === Act.sting ? 1 : 0.5;
    if (bee.client && bee.held(Button.warm)) hardShiverers++;
  }
  const balance = BALL.base + BALL.per * warmth;
  const timeConstant = warmth ? BALL.tau / (1 + 0.35 * Math.min(4, hardShiverers)) : COOLING_SECONDS;
  hornet.ballTemperature += (balance - hornet.ballTemperature) * (1 - Math.exp(-dt / timeConstant));
  hornet.meter = heatGauge(hornet.ballTemperature);
}

/** The bees sting in turns, so the hornet sees and feels from the first moment that it is being attacked. */
function stingInBall(game: Game, hornet: Entity, dt: number) {
  const bees = [...hornet.clingers];
  hornet.ballStingIn -= dt;
  if (hornet.ballStingIn > 0 || !bees.length) return;
  hornet.ballStingIn += STING_PAUSE_SECONDS;
  const bee = game.rng.pick(bees);
  bee.setAct(Act.sting, 0.62);
  const damage = STING_DAMAGE + STING_DAMAGE_PER_BEE * (bees.length - 1);
  if (hornet.hp - damage > STING_MIN_HP) game.combat.hurt(hornet, damage, bee, 'sting');
}

function overheat(game: Game, hornet: Entity, dt: number) {
  hornet.ballHeatIn = Math.max(0, hornet.ballHeatIn - dt);
  const excess = hornet.ballTemperature - BALL.lethal;
  if (excess <= 0 || hornet.ballHeatIn > 0) return;
  if (hornet.hasGift('claw', 0) && !hornet.stat.burst) {
    burstOut(game, hornet);
    return;
  }
  hornet.ballHeatIn = HEAT_PAUSE_SECONDS;
  const bees = [...hornet.clingers];
  const damage = Math.min(MAX_HEAT_DAMAGE, HEAT_DAMAGE + HEAT_DAMAGE_PER_DEGREE * excess);
  game.combat.hurt(hornet, damage, bees[0] ?? null, 'ball');
  if (hornet.alive) return;
  for (const bee of bees) {
    learnFromFight(game, bee, hornet, 14);
    game.count(bee, 'ball', 1);
    bee.client?.event({ t: 'ballkill' });
  }
}
