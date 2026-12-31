// The ball: bees hold on to a hornet, sting it and shiver until the heat kills it. With too few bees it never gets hot
// enough; players who shiver actively (R) only make it heat up faster.
// The hornet feels every step of this: stings from the start, then blows of heat that grow with the temperature. It gets
// out by biting single bees or by shaking several off at once with the dash key.
import { Act, Mode } from '../../shared/actions.ts';
import { BALL, Button } from '../../shared/constants.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** Distance of the bees from the middle of the hornet (cm). */
const CLING_RADIUS = 1.02;
/** Angle between two places in the ball (radians): the golden angle spreads them evenly. */
const GOLDEN_ANGLE = 2.399;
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

/** Shaking: pause (s), energy, share of the bees that fly off, and how long they stay away (s). */
const SHAKE_PAUSE_SECONDS = 1.8;
const SHAKE_ENERGY = 2.5;
const SHAKE_SHARE = 0.22;
const THROWN_OFF_SECONDS = 5;

const heatGauge = (temperature: number) => Math.max(0, Math.min(1, (temperature - GAUGE_START) / GAUGE_RANGE));

/** The bee holds on to the hornet: where it touches it, or at another place if that one is taken. */
export function clingTo(game: Game, bee: Entity, hornet: Entity) {
  const { body } = bee;
  const x = body.x - hornet.body.x;
  const y = body.y - hornet.body.y;
  const z = body.z - hornet.body.z;
  const distance = Math.sqrt(x * x + y * y + z * z) || 1;
  const touch = { x: x / distance, y: y / distance, z: z / distance };
  const place = isPlaceTaken(hornet, touch) ? freePlace(hornet.clingers.size) : touch;
  bee.clingOffset = [place.x * CLING_RADIUS, place.y * CLING_RADIUS, place.z * CLING_RADIUS];
  bee.cling = hornet;
  hornet.clingers.add(bee);
  body.mode = Mode.cling;
  body.vx = 0;
  body.vy = 0;
  body.vz = 0;
  bee.setAct(Act.shiver);
  bee.clingSeconds = 0;
  hornet.client?.event({ t: 'cling', n: hornet.clingers.size });
  game.combat.alarm(hornet.body.x, hornet.body.y, hornet.body.z, bee);
}

interface Direction {
  x: number;
  y: number;
  z: number;
}

function isPlaceTaken(hornet: Entity, place: Direction): boolean {
  for (const { clingOffset } of hornet.clingers) {
    const closeness = clingOffset[0]! * place.x + clingOffset[1]! * place.y + clingOffset[2]! * place.z;
    if (closeness > 0.55 * CLING_RADIUS) return true;
  }
  return false;
}

function freePlace(index: number): Direction {
  const angle = index * GOLDEN_ANGLE;
  const x = Math.cos(angle) * 0.8;
  const y = Math.sin(index * 1.7) * 0.6;
  const z = Math.sin(angle) * 0.8;
  const length = Math.hypot(x, y, z);
  return { x: x / length, y: y / length, z: z / length };
}

export function letGo(bee: Entity) {
  const { cling: hornet, body, clingOffset } = bee;
  if (!hornet) return;
  hornet.clingers.delete(bee);
  bee.cling = null;
  if (body.mode !== Mode.cling) return;
  body.nx = 0;
  body.ny = 1;
  body.nz = 0;
  body.vx = clingOffset[0]! * 25;
  body.vy = 12;
  body.vz = clingOffset[2]! * 25;
  body.mode = Mode.fly;
  body.air = 0;
  if (bee.act === Act.shiver) bee.setAct(Act.none);
}

/** One step of a bee in the ball: it is carried along, shivers and uses energy. */
export function stayInBall(game: Game, bee: Entity, dt: number) {
  const { cling: hornet } = bee;
  bee.clingSeconds += dt;
  const wantsToLeave = bee.pressed(Button.up) && bee.clingSeconds > 0.5;
  if (!hornet || hornet.gone || !hornet.alive || bee.energy <= 1 || wantsToLeave) {
    letGo(bee);
    return;
  }
  attachToHornet(bee, hornet);
  if (bee.act === Act.none) bee.setAct(Act.shiver);
  const isShiveringHard = bee.client !== null && bee.held(Button.warm);
  bee.energy = Math.max(0, bee.energy - dt * (isShiveringHard ? 1.5 : 0.55));
  bee.heat += (Math.min(hornet.ballTemperature, MAX_BEE_HEAT) - bee.heat) * dt * 0.1;
  bee.meter = heatGauge(hornet.ballTemperature);
  game.gain(bee, 'guard', dt * (isShiveringHard ? 0.8 : 0.35));
  if (bee.client) game.count(bee, 'cling', dt * 0.4);
}

function attachToHornet({ body, clingOffset }: Entity, { body: hornet }: Entity) {
  const [offX, offY, offZ] = clingOffset as [number, number, number];
  body.x = hornet.x + offX;
  body.y = hornet.y + offY;
  body.z = hornet.z + offZ;
  const distance = Math.hypot(offX, offY, offZ) || 1;
  body.nx = offX / distance;
  body.ny = offY / distance;
  body.nz = offZ / distance;
  // heading: that of the hornet, turned into the surface the bee sits on
  const intoSurface = hornet.hx * body.nx + hornet.hy * body.ny + hornet.hz * body.nz;
  const x = hornet.hx - body.nx * intoSurface;
  const y = hornet.hy - body.ny * intoSurface;
  const z = hornet.hz - body.nz * intoSurface;
  const length = Math.hypot(x, y, z);
  if (length <= 0.1) return;
  body.hx = x / length;
  body.hy = y / length;
  body.hz = z / length;
}

/** Whether the hornet has bees on it and the strength to throw some off. */
export const canShake = (hornet: Entity) =>
  hornet.isHornet && hornet.clingers.size > 0 && hornet.energy > SHAKE_ENERGY && !hornet.holding;

/** The hornet shakes itself: some of the bees fly off and need a moment before they can hold on again. */
export function shakeOff(game: Game, hornet: Entity) {
  if (!canShake(hornet) || hornet.shakeCooldown > 0) return;
  hornet.shakeCooldown = SHAKE_PAUSE_SECONDS;
  hornet.energy -= SHAKE_ENERGY;
  const thrown = [...hornet.clingers].slice(0, Math.ceil(hornet.clingers.size * SHAKE_SHARE));
  for (const bee of thrown) {
    letGo(bee);
    bee.clingPauseEnds = game.time + THROWN_OFF_SECONDS;
  }
  hornet.client?.event({ t: 'shaken', n: thrown.length });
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
  hornet.ballHeatIn = HEAT_PAUSE_SECONDS;
  const bees = [...hornet.clingers];
  const damage = Math.min(MAX_HEAT_DAMAGE, HEAT_DAMAGE + HEAT_DAMAGE_PER_DEGREE * excess);
  game.combat.hurt(hornet, damage, bees[0] ?? null, 'ball');
  if (hornet.alive) return;
  for (const bee of bees) {
    game.gain(bee, 'guard', 14);
    game.count(bee, 'ball', 1);
    bee.client?.event({ t: 'ballkill' });
  }
}
