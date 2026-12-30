// The ball: bees hold on to a hornet and shiver until the heat kills it. With too few bees it never gets hot enough;
// players who shiver actively (R) only make it heat up faster.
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

/** One step of a hornet: it heats up with the bees around it and dies above the lethal temperature. */
export function heatUp(game: Game, hornet: Entity, dt: number) {
  let warmth = 0;
  let hardShiverers = 0;
  for (const bee of hornet.clingers) {
    if (bee.gone || bee.cling !== hornet || bee.body.mode !== Mode.cling) {
      hornet.clingers.delete(bee);
      continue;
    }
    warmth += bee.act === Act.shiver ? 1 : 0.5;
    if (bee.client && bee.held(Button.warm)) hardShiverers++;
  }
  const balance = BALL.base + BALL.per * warmth;
  const timeConstant = warmth ? BALL.tau / (1 + 0.35 * Math.min(4, hardShiverers)) : COOLING_SECONDS;
  hornet.ballTemperature += (balance - hornet.ballTemperature) * (1 - Math.exp(-dt / timeConstant));
  hornet.meter = heatGauge(hornet.ballTemperature);
  if (hornet.ballTemperature > BALL.lethal) overheat(game, hornet, dt);
}

function overheat(game: Game, hornet: Entity, dt: number) {
  const bees = [...hornet.clingers];
  hornet.cause = 'ball';
  hornet.hp -= dt * (hornet.ballTemperature - BALL.lethal) * 9;
  hornet.lastHurt = game.time;
  if (hornet.hp > 0) return;
  for (const bee of bees) {
    game.gain(bee, 'guard', 14);
    game.count(bee, 'ball', 1);
    bee.client?.event({ t: 'ballkill' });
  }
  game.fall(hornet, bees[0] ?? null);
}
