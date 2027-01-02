// Butterflies, and moths outside. They never fly straight ahead for longer than a moment. What the players have to do with
// them is in ../scenes/butterfly.ts and ../scenes/mothhunt.ts.
import type { Body } from '../../shared/move.ts';
import { lerp, TAU } from '../../shared/rng.ts';
import type { World } from '../../shared/world.ts';
import type { Game } from '../game.ts';
import type { Wild } from '../wild.ts';
import type { Beast } from './beast.ts';
import { flyOn, turnTo } from './movement.ts';

/** Space that they keep to everything, in cm. */
const CLEARANCE = 3;
/** They bob up and down: how fast (cm per second), and how often per second. */
const BOB = { speed: 11, rhythm: 1.5 } as const;
/** How quickly they follow their own wish, per second. */
const AGILITY = 7;
/** On the way out of sight: speed, and up, in cm per second, and for how long, in s. */
const LEAVING = { speed: 60, up: 26, seconds: 2.4 } as const;

/** Whoever comes as near as this frightens a butterfly, in cm. */
const SHY = 45;
/** A butterfly that flies about, or has just been touched, in cm per second. */
const SPEED = { idle: 17, dart: 75 } as const;
/** The same when it flees: with fresh strength, tired, and at the end of its strength. */
const FLIGHT = [37, 23, 13] as const;
/** So many seconds of the flight make it tired, and as many again bring it to its end. So many it takes to recover from one. */
const TIRING = { after: 8, recovery: 5 } as const;
const DART_SECONDS = 0.7;
/** It changes its direction after so many seconds, by so much to one side and then to the other one, in radians. */
const SWERVE = { idle: [0.6, 1.4], fleeing: [0.35, 0.75], angle: [0.55, 1.15] } as const;
/** So far from the flowers where it lives it does not go, in cm, and between these heights above the ground it flies. */
export const HAUNT = { radius: 110, low: 13, high: 40 } as const;

/** A moth that dodges, and how long it takes until it does that again. Distances in cm, times in s. */
const DODGE = { near: 13, speed: 40, seconds: 0.5, pause: 2.1 } as const;
/** It weaves to both sides of its way by this angle, so many times per second, and less and less near its goal (cm). */
const WEAVE = { angle: 0.75, rhythm: 0.33, straightFrom: 70 } as const;

const direction = (x: number, z: number) => Math.atan2(z, x);
const groundBelow = (world: World, { x, z }: Body) => Math.max(world.height(x, z), world.water(x, z));
const bobbing = ({ time }: Game, { animal }: Beast) => BOB.speed * Math.sin(TAU * BOB.rhythm * time + animal.id);

/** Everyone who is near enough to be noticed. */
function findPursuers({ game }: Wild, { animal: { body } }: Beast, distance: number): Body[] {
  return [...game.clients].flatMap(({ entity }) =>
    entity?.isOnFeet && entity.distanceSquaredTo(body) < distance * distance ? [entity.body] : [],
  );
}

/** One step in this direction over the ground, and up or down. */
function flutter(wild: Wild, beast: Beast, angle: number, speed: number, climb: number, dt: number) {
  const { animal } = beast;
  const { body } = animal;
  const turn = 1 - Math.exp(-AGILITY * dt);
  body.vx += (Math.cos(angle) * speed - body.vx) * turn;
  body.vy += (climb + bobbing(wild.game, beast) - body.vy) * turn;
  body.vz += (Math.sin(angle) * speed - body.vz) * turn;
  const wall = flyOn(wild.game.world, animal, CLEARANCE, dt);
  // along the wall instead of into it
  if (wall && Math.hypot(wall.nx, wall.nz) > 0.5) beast.phase = direction(wall.nx, wall.nz);
  turnTo(animal, body.vx, 0, body.vz, 1 - Math.exp(-8 * dt));
}

/** It has done its part: up and away, until nobody misses it. */
export function sendAway(beast: Beast, from: Body) {
  const { body } = beast.animal;
  beast.state = 'leave';
  beast.stateTimeLeft = LEAVING.seconds;
  beast.phase = direction(body.x - from.x, body.z - from.z);
}

function leave(wild: Wild, beast: Beast, dt: number) {
  if (beast.stateTimeLeft <= 0) wild.remove(beast);
  else flutter(wild, beast, beast.phase, LEAVING.speed, LEAVING.up, dt);
}

// ---- butterfly ----

/** Somebody has touched it, and it darts away. */
export function startleInFlight(beast: Beast, { x, z }: Body) {
  const { body } = beast.animal;
  beast.angerLeft = DART_SECONDS;
  beast.phase = direction(body.x - x, body.z - z);
  body.vx = Math.cos(beast.phase) * SPEED.dart;
  body.vz = Math.sin(beast.phase) * SPEED.dart;
  // the fright gives it new strength
  beast.progress = Math.min(beast.progress, 1) * 0.5;
}

export function flyLikeButterfly(wild: Wild, beast: Beast, dt: number) {
  if (beast.state === 'leave') {
    leave(wild, beast, dt);
    return;
  }
  const { game } = wild;
  const { body, id } = beast.animal;
  const pursuers = findPursuers(wild, beast, SHY);
  const isFleeing = pursuers.length > 0;
  beast.progress += isFleeing ? dt / TIRING.after : -dt / TIRING.recovery;
  beast.progress = Math.max(0, Math.min(2, beast.progress));

  const isDarting = beast.angerLeft > 0;
  if (!isDarting && beast.stateTimeLeft <= 0) {
    beast.leaps++;
    const [from, to] = isFleeing ? SWERVE.fleeing : SWERVE.idle;
    beast.stateTimeLeft = game.rng.range(from, to);
    const side = beast.leaps % 2 ? 1 : -1;
    beast.phase = wayOut(beast, pursuers) + side * game.rng.range(...SWERVE.angle);
  }
  let speed: number = SPEED.idle;
  if (isDarting) speed = SPEED.dart;
  else if (isFleeing) speed = speedOfFlight(beast.progress);

  // slowly up and down between the flowers
  const height = lerp(HAUNT.low, HAUNT.high, 0.5 + 0.5 * Math.sin(game.time * 0.6 + id));
  const climb = (groundBelow(game.world, body) + height - body.y) * 1.4;
  flutter(wild, beast, beast.phase, speed, Math.max(-speed, Math.min(speed, climb)), dt);
}

const speedOfFlight = (tiredness: number) =>
  tiredness < 1 ? lerp(FLIGHT[0], FLIGHT[1], tiredness) : lerp(FLIGHT[1], FLIGHT[2], tiredness - 1);

/** Away from everybody who is near, and the more towards its flowers, the farther away they are. */
function wayOut({ animal: { body }, homeX, homeZ, phase }: Beast, pursuers: readonly Body[]): number {
  let x = 0;
  let z = 0;
  for (const pursuer of pursuers) {
    const distance = Math.hypot(body.x - pursuer.x, body.z - pursuer.z) || 1;
    x += (body.x - pursuer.x) / distance;
    z += (body.z - pursuer.z) / distance;
  }
  // on its own it goes on in about the same direction
  if (!pursuers.length) {
    x = Math.cos(phase);
    z = Math.sin(phase);
  }
  const fromHome = Math.hypot(homeX - body.x, homeZ - body.z) || 1;
  const pull = (fromHome / HAUNT.radius) ** 3 * 1.6;
  return direction(x + ((homeX - body.x) / fromHome) * pull, z + ((homeZ - body.z) / fromHome) * pull);
}

// ---- moth ----

/** Outside, on its way into the home of bees or hornets: `goalX`, `goalY`, `goalZ`. */
export function flyLikeMoth(wild: Wild, beast: Beast, dt: number) {
  if (beast.state === 'leave') {
    leave(wild, beast, dt);
    return;
  }
  const { game } = wild;
  const { body, id } = beast.animal;
  const x = beast.goalX - body.x;
  const z = beast.goalZ - body.z;
  const distance = Math.hypot(x, z);
  if (beast.attackCooldown <= 0) dodge(wild, beast);
  const isDodging = beast.angerLeft > 0;
  const weave =
    Math.sin(TAU * WEAVE.rhythm * game.time + id) * WEAVE.angle * Math.min(1, distance / WEAVE.straightFrom);
  const speed = isDodging ? DODGE.speed : beast.progress;
  // it arrives at the right height, and keeps above the grass on its way
  const climb = ((beast.goalY - body.y) / Math.max(distance, 8)) * speed;
  const isLow = body.y < groundBelow(game.world, body) + HAUNT.low;
  flutter(wild, beast, isDodging ? beast.phase : direction(x, z) + weave, speed, isLow ? speed : climb, dt);
}

/** To one side, away from the one who is right behind it. */
function dodge(wild: Wild, beast: Beast) {
  const [pursuer] = findPursuers(wild, beast, DODGE.near);
  if (!pursuer) return;
  const { body } = beast.animal;
  beast.angerLeft = DODGE.seconds;
  beast.attackCooldown = DODGE.pause;
  beast.leaps++;
  beast.phase = direction(body.x - pursuer.x, body.z - pursuer.z) + (beast.leaps % 2 ? 0.9 : -0.9);
}
