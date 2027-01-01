// The mouse: comes through the entrance in the cold season, leaps from comb to comb, eats honey and pollen and breaks the
// wax. Stings do not kill it, but after enough of them it runs away.
import { Act, Mode } from '../../shared/actions.ts';
import { Cell, neighbors } from '../../shared/comb.ts';
import { MOVE } from '../../shared/constants.ts';
import { clamp, lerp } from '../../shared/rng.ts';
import { MOUSE_BITE } from '../../shared/wild.ts';
import { LANDING_BOARD } from '../../shared/world/landmarks.ts';
import { COMB, HIVE, Surface } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Wild } from '../wild.ts';
import { aimAhead, findPrey, loseTarget, strike, takeAim } from './attack.ts';
import type { Beast } from './beast.ts';
import { crawl, standStill, stayOnSurface, turnTo } from './movement.ts';

type Vector = [x: number, y: number, z: number];

/** A leap from one surface to another. */
export interface Leap {
  from: Vector;
  to: Vector;
  fromNormal: Vector;
  toNormal: Vector;
  /** how far it swings out (cm) */
  height: number;
  seconds: number;
  passed: number;
}

/** cm/s, and the shortest leap (s). */
const LEAP_SPEED = 62;
const SHORTEST_LEAP = 0.42;
/** How far it swings out, as a share of the distance, and at most (cm). */
const LEAP_ARC = 0.22;
const HIGHEST_ARC = 7;
/** Places along the way, seen from the middle of the hive (cm): on the landing board, and where the tunnel ends. */
const ON_BOARD = 70;
const TUNNEL_END = 36;
/** It jumps down into the grass this far in front of the tree (cm). */
const IN_GRASS = 104;
/** Where it comes up on the trunk, and how near it has to be to a place to have reached it (cm). */
const REACHED = 2.2;
const MIDDLE_COMB = 1;
/** How many places it tries for a landing on the comb, and how far away from the first one (cm). */
const LANDING_TRIES = 24;
const LANDING_SPREAD = 22;

/** It stays this far away from the edges of the comb, and above the brood nest's lower end (cm from the middle of the hive). */
const WIDEST = 12.5;
const LOWEST = 2;
const HIGHEST = 30;
/** How far it looks for food, and how many places it tries (cm). */
const SNIFFING_RADIUS = 11;
const SNIFFING_TRIES = 26;
/** Time for one cell (s), and how near its mouth has to be (cm). */
const EATING_SECONDS = 1.7;
const MOUTH = 2.6;
/** Pause before the next attack once it is angry (s). */
const ANGRY_PAUSE = 1;
/** After each of these shares of its strength it leaps to another comb. */
const LEAPS_AT = [0.8, 0.6, 0.4, 0.2] as const;
/** What is left of a snowdrift in the entrance when it has dug through. */
const DUG_SNOW = 0.25;

/** What it eats, and what breaks beside the cell it eats from, with this chance. */
const FOOD: readonly number[] = [Cell.honey, Cell.pollen, Cell.nectar];
const BREAKABLE: readonly number[] = [...FOOD, Cell.clean, Cell.dirty];
const BREAKING_CHANCE = 0.45;
/** When it has found nothing to eat on so many combs in a row it leaves. */
const PATIENCE = 6;

export function liveLikeMouse(wild: Wild, beast: Beast, dt: number) {
  if (beast.leap) {
    continueLeap(wild, beast, beast.leap, dt);
    return;
  }
  if (beast.state === 'enter') comeIn(wild, beast, dt);
  else if (beast.state === 'flee') runAway(wild, beast, dt);
  else if (beast.state === 'aim' && beast.target) threaten(wild, beast, beast.target, dt);
  else if (!attackSomebody(wild, beast)) plunder(wild, beast, dt);
}

export function onMouseHurt(wild: Wild, beast: Beast) {
  if (beast.state === 'enter' || beast.state === 'flee') return;
  beast.attackCooldown = Math.min(beast.attackCooldown, ANGRY_PAUSE);
  const { hp, maxHp } = beast.animal;
  const leapsDone = LEAPS_AT.filter((share) => hp < maxHp * share).length;
  if (leapsDone <= beast.leaps || beast.leap) return;
  beast.leaps = leapsDone;
  leapAcross(wild, beast);
}

/** It has had enough, or the night is over: it runs out by the way it has come. Nobody can hurt it any more. */
export function driveOff(beast: Beast) {
  if (beast.state === 'flee') return;
  const isOnComb = beast.animal.body.z < HIVE.z + TUNNEL_END - REACHED;
  loseTarget(beast);
  beast.state = 'flee';
  beast.progress = isOnComb ? 0 : 1;
  beast.animal.shield = 0;
  beast.animal.setAct(Act.none);
}

// ---- way in and out ----

/** Places on the way: the landing board, the end of the tunnel inside, and the grass in front of the tree. */
function placesOf({ game: { world } }: Wild, stand: number): { board: Vector; tunnel: Vector; grass: Vector } {
  const [x, entranceY] = world.gate();
  const grassZ = HIVE.z + IN_GRASS;
  return {
    board: [x, entranceY + LANDING_BOARD.y + stand, HIVE.z + ON_BOARD],
    tunnel: [x, entranceY - HIVE.mouthR + stand, HIVE.z + TUNNEL_END],
    grass: [x, world.height(x, grassZ) + stand, grassZ],
  };
}

/** From the trunk to the landing board, through the tunnel, and from there to the comb in the middle. */
function comeIn(wild: Wild, beast: Beast, dt: number) {
  const { game } = wild;
  const { animal } = beast;
  const { board, tunnel } = placesOf(wild, MOVE[animal.kind]!.stand);
  if (beast.progress === 0) {
    beast.progress = 1;
    beast.phase = 0;
    startLeap(beast, board, [0, 1, 0]);
    return;
  }
  if (crawl(game.world, animal, ...tunnel, beast.spec.speed * 1.4, dt) > REACHED) return;
  game.winter.drift = Math.min(game.winter.drift, DUG_SNOW);
  const outward = game.rng.chance(0.5) ? 1 : -1;
  if (!leapToComb(wild, beast, MIDDLE_COMB, outward, game.world.hiveY + 8, HIVE.z + 7)) return;
  beast.state = 'rest';
}

function runAway(wild: Wild, beast: Beast, dt: number) {
  const { world } = wild.game;
  const { board, tunnel, grass } = placesOf(wild, MOVE[beast.animal.kind]!.stand);
  if (beast.progress === 0) {
    beast.progress = 1;
    startLeap(beast, tunnel, [0, 1, 0]);
  } else if (beast.progress === 1) {
    if (crawl(world, beast.animal, ...board, beast.spec.speed * 2.4, dt) > REACHED) return;
    beast.progress = 2;
    startLeap(beast, grass, [0, 1, 0]);
  } else wild.remove(beast);
}

// ---- leaping ----

function startLeap(beast: Beast, to: Vector, toNormal: Vector) {
  const { body } = beast.animal;
  const distance = Math.hypot(to[0] - body.x, to[1] - body.y, to[2] - body.z);
  beast.leap = {
    from: [body.x, body.y, body.z],
    to,
    fromNormal: [body.nx, body.ny, body.nz],
    toNormal,
    height: Math.min(HIGHEST_ARC, distance * LEAP_ARC),
    seconds: Math.max(SHORTEST_LEAP, distance / LEAP_SPEED),
    passed: 0,
  };
  beast.animal.setAct(Act.carry);
}

function continueLeap({ game: { world } }: Wild, beast: Beast, leap: Leap, dt: number) {
  const { animal } = beast;
  const { body } = animal;
  leap.passed += dt;
  const share = Math.min(1, leap.passed / leap.seconds);
  const between = (from: Vector, to: Vector): Vector => [
    lerp(from[0], to[0], share),
    lerp(from[1], to[1], share),
    lerp(from[2], to[2], share),
  ];
  // in the air its back points upwards, so that it turns over when it flies from one comb to the opposite one
  const arc = Math.sin(Math.PI * share);
  const [nx, ny, nz] = between(leap.fromNormal, leap.toNormal);
  const length = Math.hypot(nx, ny + arc, nz) || 1;
  body.nx = nx / length;
  body.ny = (ny + arc) / length;
  body.nz = nz / length;
  const before: Vector = [body.x, body.y, body.z];
  const [x, y, z] = between(leap.from, leap.to);
  body.x = x;
  body.y = y + arc * leap.height;
  body.z = z;
  body.vx = (body.x - before[0]) / dt;
  body.vy = (body.y - before[1]) / dt;
  body.vz = (body.z - before[2]) / dt;
  turnTo(animal, leap.to[0] - leap.from[0], leap.to[1] - leap.from[1], leap.to[2] - leap.from[2], 0.3);
  if (share < 1) return;
  beast.leap = null;
  animal.setAct(Act.none);
  standStill(body);
  stayOnSurface(world, animal, 1);
}

/** To the comb on the other side of the lane. */
function leapAcross(wild: Wild, beast: Beast) {
  const { rng } = wild.game;
  const { body } = beast.animal;
  const outward = body.nx > 0 ? 1 : -1;
  loseTarget(beast);
  beast.state = 'rest';
  beast.seat = -1;
  leapToComb(wild, beast, body.ref + outward, -outward, body.y + rng.range(-9, 9), body.z + rng.range(-9, 9));
}

/** `outward`: the side of the comb, 1 or -1. False when nothing is built there that it could hold on to. */
function leapToComb(wild: Wild, beast: Beast, comb: number, outward: number, y: number, z: number): boolean {
  const { world, colony, rng } = wild.game;
  if (comb < 0 || comb >= COMB.count) return false;
  for (let i = 0; i < LANDING_TRIES; i++) {
    // farther and farther away from where it would like to land
    const spread = (i / LANDING_TRIES) * LANDING_SPREAD;
    const landingY = clamp(y + rng.range(-spread, spread), world.hiveY + LOWEST, world.hiveY + HIGHEST);
    const landingZ = clamp(z + rng.range(-spread, spread), HIVE.z - WIDEST, HIVE.z + WIDEST);
    const cell = world.nearestCell(comb, outward, landingY, landingZ);
    if (cell < 0 || colony.type(cell) === Cell.none) continue;
    const distance = COMB.halfT + MOVE[beast.animal.kind]!.stand;
    const x = HIVE.x + (comb - MIDDLE_COMB) * COMB.gap + outward * distance;
    startLeap(beast, [x, landingY, landingZ], [outward, 0, 0]);
    return true;
  }
  return false;
}

// ---- food ----

function plunder(wild: Wild, beast: Beast, dt: number) {
  const { game } = wild;
  const { colony, world } = game;
  const { animal } = beast;
  if (beast.seat < 0 || !FOOD.includes(colony.type(beast.seat))) {
    if (animal.act === Act.clean) animal.setAct(Act.none);
    beast.seat = smellFood(wild, beast);
    beast.progress = 0;
    beast.phase = beast.seat < 0 ? beast.phase + 1 : 0;
    if (beast.phase > PATIENCE) driveOff(beast);
    else if (beast.seat < 0) leapAcross(wild, beast);
    return;
  }
  const [x, y, z, outward] = world.cell(beast.seat);
  const { body } = animal;
  if (Math.hypot(y! - body.y, z! - body.z) > MOUTH + 0.3) {
    const speed = beast.spec.speed * (beast.angerLeft > 0 ? 1 : 0.55);
    crawl(world, animal, x! + outward! * MOVE[animal.kind]!.stand, y!, z!, speed, dt);
    return;
  }
  standStill(body);
  turnTo(animal, 0, y! - body.y, z! - body.z, 1 - Math.exp(-8 * dt));
  animal.setAct(Act.clean);
  beast.progress += dt;
  if (beast.progress < EATING_SECONDS) return;
  devour(wild, beast.seat);
  beast.seat = -1;
}

/** It eats what is in the cell and breaks the wax all around. */
function devour({ game: { colony, events, rng } }: Wild, cell: number) {
  for (const near of [cell, ...neighbors(cell)]) {
    const isInReach = near === cell || rng.chance(BREAKING_CHANCE);
    if (!isInReach || colony.reserved.has(near) || !BREAKABLE.includes(colony.type(near))) continue;
    events.stolen(colony.level(near));
    colony.wear(near);
  }
}

/** The nearest cell with something to eat on this side of the comb, -1: none. */
function smellFood({ game: { rng, world, colony } }: Wild, { animal: { body } }: Beast): number {
  let nearest = -1;
  let nearestDistance = 1e9;
  for (let i = 0; i < SNIFFING_TRIES; i++) {
    const y = clamp(body.y + rng.range(-SNIFFING_RADIUS, SNIFFING_RADIUS), world.hiveY + LOWEST, world.hiveY + HIGHEST);
    const z = clamp(body.z + rng.range(-SNIFFING_RADIUS, SNIFFING_RADIUS), HIVE.z - WIDEST, HIVE.z + WIDEST);
    const cell = world.nearestCell(body.ref, body.nx, y, z);
    if (cell < 0 || !FOOD.includes(colony.type(cell)) || colony.reserved.has(cell)) continue;
    const distance = Math.hypot(y - body.y, z - body.z);
    // not one under its belly, where its mouth does not get to
    if (distance < MOUTH * 0.7 || distance >= nearestDistance) continue;
    nearestDistance = distance;
    nearest = cell;
  }
  return nearest;
}

// ---- attack ----

const isBesideIt = ({ body: mouse }: Entity, { body }: Entity) =>
  body.mode === Mode.fly || (body.tag === Surface.comb && body.ref === mouse.ref && body.nx * mouse.nx > 0);

function attackSomebody(wild: Wild, beast: Beast): boolean {
  if (beast.attackCooldown > 0) return false;
  const { animal, spec } = beast;
  const victim = findPrey(wild.game, beast, (other, distance) => distance < spec.reach && isBesideIt(animal, other));
  if (!victim) return false;
  takeAim(beast, victim);
  return true;
}

function threaten(wild: Wild, beast: Beast, victim: Entity, dt: number) {
  const { animal, spec } = beast;
  const { body } = animal;
  standStill(body);
  const isLocked = beast.stateTimeLeft < MOUSE_BITE.lockSeconds;
  if (!isLocked) {
    aimAhead(beast, 0);
    if (victim.distanceSquaredTo(body) > (spec.reach * 1.6) ** 2) {
      loseTarget(beast);
      beast.state = 'rest';
      beast.attackCooldown = ANGRY_PAUSE;
      animal.setAct(Act.none);
      return;
    }
  }
  turnTo(animal, beast.goalX - body.x, beast.goalY - body.y, beast.goalZ - body.z, 1 - Math.exp(-9 * dt));
  if (beast.stateTimeLeft > 0) return;
  strike(wild.game, beast, MOUSE_BITE.radius);
  animal.setAct(Act.bite, 0.4);
  beast.target = null;
  beast.state = 'rest';
  beast.seat = -1;
  beast.attackCooldown = spec.cool;
}
