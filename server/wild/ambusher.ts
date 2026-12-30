// Crab spider and mantis: they wait on a flower without moving, open their arms when someone comes near, and grab.
import { Act, Mode } from '../../shared/actions.ts';
import { Kind, MOVE } from '../../shared/constants.ts';
import { clamp } from '../../shared/rng.ts';
import { blooms } from '../../shared/wild.ts';
import type { Ent } from '../ent.ts';
import type { Wild } from '../wild.ts';
import { aimAhead, dodged, findPrey, letSlip, strike, takeAim } from './attack.ts';
import type { Beast } from './beast.ts';
import { standStill, turnTo } from './movement.ts';
import { isPlayerNear, isSeatFor, takeFlowerColor } from './placement.ts';

/** A crab spider overlooks what flies past faster than this (cm/s). */
const CRAB_MAX_PREY_SPEED = 26;
/** How far the next flower may be (cm). */
const MANTIS_FLOWER_RANGE = 110;
const CRAB_FLOWER_RANGE = 60;
/** Speed and height of the short flight of a mantis to its next flower. */
const MANTIS_FLIGHT_SPEED = 34;
const MANTIS_FLIGHT_HEIGHT = 14;
/** How often it looks for another flower while nothing happens (s). */
const FLOWER_CHECK_SECONDS = 20;

export function ambush(wild: Wild, beast: Beast, dt: number) {
  standStill(beast.e.body);
  if (beast.st === 'go') flyToNextFlower(wild, beast);
  else if (beast.st === 'aim' && beast.target) threaten(wild, beast, beast.target, dt);
  else if (beast.st === 'strike') grab(wild, beast);
  else if (beast.st === 'back') calmDown(wild, beast);
  else lieInWait(wild, beast);
}

function flyToNextFlower(wild: Wild, beast: Beast) {
  const { e: animal } = beast;
  const { body } = animal;
  const progress = clamp(1 - beast.t / Math.max(0.1, beast.hot));
  const eased = progress * progress * (3 - 2 * progress);
  body.vx = (beast.px - beast.hx) / beast.hot;
  body.vz = (beast.pz - beast.hz) / beast.hot;
  body.x = beast.hx + (beast.px - beast.hx) * eased;
  body.z = beast.hz + (beast.pz - beast.hz) * eased;
  body.y = beast.hy + (beast.py - beast.hy) * eased + Math.sin(Math.PI * eased) * MANTIS_FLIGHT_HEIGHT;
  turnTo(animal, body.vx, 0, body.vz, 0.2);
  if (beast.t > 0) return;
  sitDown(wild, beast);
  body.mode = Mode.walk;
  beast.st = 'rest';
  beast.t = wild.g.rng.range(30, 60);
  beast.cool = 2;
  animal.setAct(Act.none);
}

/** Takes its place on the flower it has chosen. */
function sitDown(wild: Wild, beast: Beast) {
  const { nx, ny, nz } = wild.g.world.flowers[beast.ref]!;
  Object.assign(beast.e.body, { x: beast.px, y: beast.py, z: beast.pz, nx, ny, nz });
  beast.hx = beast.px;
  beast.hy = beast.py;
  beast.hz = beast.pz;
}

function threaten(wild: Wild, beast: Beast, victim: Ent, dt: number) {
  const { e: animal } = beast;
  const { body } = animal;
  turnTo(animal, victim.body.x - body.x, victim.body.y - body.y, victim.body.z - body.z, 1 - Math.exp(-8 * dt));
  if (Math.sqrt(victim.dist2(body)) > beast.s.reach * 1.7 + 1) {
    letSlip(wild.g, beast);
    beast.st = 'rest';
    beast.t = 4;
    beast.cool = 1;
    animal.setAct(Act.none);
    return;
  }
  if (beast.t > 0) return;
  aimAhead(beast, 0.05);
  beast.st = 'strike';
  beast.t = 0.16;
  animal.setAct(Act.bite);
}

function grab(wild: Wild, beast: Beast) {
  if (beast.t > 0) return;
  const { e: animal, s: spec } = beast;
  const { body } = animal;
  const distance = Math.hypot(beast.px - body.x, beast.py - body.y - spec.head, beast.pz - body.z);
  if (distance < spec.reach + 1.4) strike(wild.g, beast, animal.kind === Kind.mantis ? 3.2 : 2);
  else if (beast.target) dodged(wild.g, beast.target, animal);
  beast.target = null;
  beast.st = 'back';
  beast.t = 0.5;
  beast.cool = spec.cool * (beast.mad > 0 ? 0.7 : 1);
}

function calmDown(wild: Wild, beast: Beast) {
  if (beast.t > 0) return;
  beast.st = 'rest';
  beast.t = wild.g.rng.range(25, 50);
  beast.e.setAct(Act.none);
}

function lieInWait(wild: Wild, beast: Beast) {
  if (beast.cool <= 0) {
    const victim = findPrey(wild.g, beast, (other, distance) => isInReach(beast, other, distance));
    if (victim) {
      takeAim(beast, victim);
      return;
    }
  }
  if (beast.t <= 0) lookForNextFlower(wild, beast);
}

function isInReach(beast: Beast, other: Ent, distance: number): boolean {
  const { mode, vx, vy, vz } = other.body;
  if (distance >= beast.s.reach * (beast.mad > 0 ? 1.35 : 1) + MOVE[other.kind]!.scale) return false;
  return beast.e.kind === Kind.mantis || mode === Mode.walk || Math.hypot(vx, vy, vz) < CRAB_MAX_PREY_SPEED;
}

function lookForNextFlower(wild: Wild, beast: Beast) {
  const { g: game } = wild;
  const { world } = game;
  const { x, y, z } = beast.e.body;
  beast.t = FLOWER_CHECK_SECONDS;
  const isFlowerOpen = world.open[world.flowers[beast.ref]?.sp ?? 0];
  if (!isFlowerOpen) {
    if (!isPlayerNear(game, x, y, z, 60)) wild.remove(beast);
    return;
  }
  const { kind } = beast.e;
  const range = kind === Kind.mantis ? MANTIS_FLOWER_RANGE : CRAB_FLOWER_RANGE;
  const seats = blooms(world, beast.zone).filter(
    (flower) =>
      flower.id !== beast.ref &&
      (flower.x - x) ** 2 + (flower.z - z) ** 2 < range ** 2 &&
      isSeatFor(world, kind, flower) &&
      !wild.list.some((other) => other.ref === flower.id),
  );
  // the crab spider only moves while nobody can see it
  if (!seats.length || (kind !== Kind.mantis && isPlayerNear(game, x, y, z, 26))) return;
  const flower = game.rng.pick(seats);
  const { stand } = MOVE[kind]!;
  beast.ref = flower.id;
  beast.px = flower.x + flower.nx * stand;
  beast.py = flower.y + flower.ny * stand;
  beast.pz = flower.z + flower.nz * stand;
  if (kind === Kind.mantis) takeOff(beast);
  else {
    sitDown(wild, beast);
    takeFlowerColor(world, beast);
  }
}

function takeOff(beast: Beast) {
  const { body } = beast.e;
  beast.st = 'go';
  beast.hot = Math.max(0.6, Math.hypot(beast.px - body.x, beast.pz - body.z) / MANTIS_FLIGHT_SPEED);
  beast.t = beast.hot;
  beast.hx = body.x;
  beast.hy = body.y;
  beast.hz = body.z;
  body.mode = Mode.fly;
  body.nx = 0;
  body.ny = 1;
  body.nz = 0;
}
