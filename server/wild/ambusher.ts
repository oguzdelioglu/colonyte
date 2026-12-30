// Crab spider and mantis: they wait on a flower without moving, open their arms when someone comes near, and grab.
import { Act, Mode } from '../../shared/actions.ts';
import { Kind, MOVE } from '../../shared/constants.ts';
import { clamp } from '../../shared/rng.ts';
import { blooms } from '../../shared/wild.ts';
import type { Entity } from '../entity.ts';
import type { Wild } from '../wild.ts';
import { aimAhead, dodged, findPrey, letSlip, strike, takeAim } from './attack.ts';
import type { Beast } from './beast.ts';
import { standStill, turnTo } from './movement.ts';
import { isFlowerTaken, isPlayerNear, isSeatFor, takeFlowerColor } from './placement.ts';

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
  standStill(beast.animal.body);
  if (beast.state === 'go') flyToNextFlower(wild, beast);
  else if (beast.state === 'aim' && beast.target) threaten(wild, beast, beast.target, dt);
  else if (beast.state === 'strike') grab(wild, beast);
  else if (beast.state === 'back') calmDown(wild, beast);
  else lieInWait(wild, beast);
}

function flyToNextFlower(wild: Wild, beast: Beast) {
  const { animal } = beast;
  const { body } = animal;
  const progress = clamp(1 - beast.stateTimeLeft / Math.max(0.1, beast.progress));
  const eased = progress * progress * (3 - 2 * progress);
  body.vx = (beast.goalX - beast.homeX) / beast.progress;
  body.vz = (beast.goalZ - beast.homeZ) / beast.progress;
  body.x = beast.homeX + (beast.goalX - beast.homeX) * eased;
  body.z = beast.homeZ + (beast.goalZ - beast.homeZ) * eased;
  body.y = beast.homeY + (beast.goalY - beast.homeY) * eased + Math.sin(Math.PI * eased) * MANTIS_FLIGHT_HEIGHT;
  turnTo(animal, body.vx, 0, body.vz, 0.2);
  if (beast.stateTimeLeft > 0) return;
  sitDown(wild, beast);
  body.mode = Mode.walk;
  beast.state = 'rest';
  beast.stateTimeLeft = wild.game.rng.range(30, 60);
  beast.attackCooldown = 2;
  animal.setAct(Act.none);
}

/** Takes its place on the flower it has chosen. */
function sitDown(wild: Wild, beast: Beast) {
  const { nx, ny, nz } = wild.game.world.flowers[beast.seat]!;
  Object.assign(beast.animal.body, { x: beast.goalX, y: beast.goalY, z: beast.goalZ, nx, ny, nz });
  beast.homeX = beast.goalX;
  beast.homeY = beast.goalY;
  beast.homeZ = beast.goalZ;
}

function threaten(wild: Wild, beast: Beast, victim: Entity, dt: number) {
  const { animal } = beast;
  const { body } = animal;
  turnTo(animal, victim.body.x - body.x, victim.body.y - body.y, victim.body.z - body.z, 1 - Math.exp(-8 * dt));
  if (Math.sqrt(victim.distanceSquaredTo(body)) > beast.spec.reach * 1.7 + 1) {
    letSlip(wild.game, beast);
    beast.state = 'rest';
    beast.stateTimeLeft = 4;
    beast.attackCooldown = 1;
    animal.setAct(Act.none);
    return;
  }
  if (beast.stateTimeLeft > 0) return;
  aimAhead(beast, 0.05);
  beast.state = 'strike';
  beast.stateTimeLeft = 0.16;
  animal.setAct(Act.bite);
}

function grab(wild: Wild, beast: Beast) {
  if (beast.stateTimeLeft > 0) return;
  const { animal, spec } = beast;
  const { body } = animal;
  const distance = Math.hypot(beast.goalX - body.x, beast.goalY - body.y - spec.head, beast.goalZ - body.z);
  if (distance < spec.reach + 1.4) strike(wild.game, beast, animal.kind === Kind.mantis ? 3.2 : 2);
  else if (beast.target) dodged(wild.game, beast.target, animal);
  beast.target = null;
  beast.state = 'back';
  beast.stateTimeLeft = 0.5;
  beast.attackCooldown = spec.cool * (beast.angerLeft > 0 ? 0.7 : 1);
}

function calmDown(wild: Wild, beast: Beast) {
  if (beast.stateTimeLeft > 0) return;
  beast.state = 'rest';
  beast.stateTimeLeft = wild.game.rng.range(25, 50);
  beast.animal.setAct(Act.none);
}

function lieInWait(wild: Wild, beast: Beast) {
  if (beast.attackCooldown <= 0) {
    const victim = findPrey(wild.game, beast, (other, distance) => isInReach(beast, other, distance));
    if (victim) {
      takeAim(beast, victim);
      return;
    }
  }
  if (beast.stateTimeLeft <= 0) lookForNextFlower(wild, beast);
}

function isInReach(beast: Beast, other: Entity, distance: number): boolean {
  const { mode, vx, vy, vz } = other.body;
  if (distance >= beast.spec.reach * (beast.angerLeft > 0 ? 1.35 : 1) + MOVE[other.kind]!.scale) return false;
  return beast.animal.kind === Kind.mantis || mode === Mode.walk || Math.hypot(vx, vy, vz) < CRAB_MAX_PREY_SPEED;
}

function lookForNextFlower(wild: Wild, beast: Beast) {
  const { game } = wild;
  const { world } = game;
  const { x, y, z } = beast.animal.body;
  beast.stateTimeLeft = FLOWER_CHECK_SECONDS;
  const isFlowerOpen = world.open[world.flowers[beast.seat]?.species ?? 0];
  if (!isFlowerOpen) {
    if (!isPlayerNear(game, x, y, z, 60)) wild.remove(beast);
    return;
  }
  const { kind } = beast.animal;
  const range = kind === Kind.mantis ? MANTIS_FLOWER_RANGE : CRAB_FLOWER_RANGE;
  const seats = blooms(world, beast.zone).filter(
    (flower) =>
      flower.id !== beast.seat &&
      (flower.x - x) ** 2 + (flower.z - z) ** 2 < range ** 2 &&
      isSeatFor(world, kind, flower) &&
      !isFlowerTaken(wild, flower.id),
  );
  // the crab spider only moves while nobody can see it
  if (!seats.length || (kind !== Kind.mantis && isPlayerNear(game, x, y, z, 26))) return;
  const flower = game.rng.pick(seats);
  const { stand } = MOVE[kind]!;
  beast.seat = flower.id;
  beast.goalX = flower.x + flower.nx * stand;
  beast.goalY = flower.y + flower.ny * stand;
  beast.goalZ = flower.z + flower.nz * stand;
  if (kind === Kind.mantis) takeOff(beast);
  else {
    sitDown(wild, beast);
    takeFlowerColor(world, beast);
  }
}

function takeOff(beast: Beast) {
  const { body } = beast.animal;
  beast.state = 'go';
  beast.progress = Math.max(0.6, Math.hypot(beast.goalX - body.x, beast.goalZ - body.z) / MANTIS_FLIGHT_SPEED);
  beast.stateTimeLeft = beast.progress;
  beast.homeX = body.x;
  beast.homeY = body.y;
  beast.homeZ = body.z;
  body.mode = Mode.fly;
  body.nx = 0;
  body.ny = 1;
  body.nz = 0;
}
