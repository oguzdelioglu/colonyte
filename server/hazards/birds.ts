// The bee-eater: a bird that hunts whoever flies too high for too long.
import { Act, Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import type { Body } from '../../shared/move.ts';
import { clamp } from '../../shared/rng.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { dodged, evading } from '../wild.ts';

/** Height above the ground from which birds notice insects (cm). */
const DANGEROUS_HEIGHT = 235;
/** Time up there until the warning and until the attack; it runs faster the higher the insect flies (s). */
const WARNING_AFTER_SECONDS = 3;
const ATTACK_AFTER_SECONDS = 6;
/** Start value after an attack: the bird leaves the insect alone for this much longer (s). */
const PAUSE_AFTER_ATTACK = -25;
const MAX_BIRDS = 3;
/** The bird appears this far to the side of its prey and this much higher (cm). */
const APPROACH_DISTANCE = 260;
const APPROACH_HEIGHT = 90;
const BIRD_SPEED = 118;
const BIRD_DAMAGE = 78;
const BITE_DISTANCE = 7.5;
const WARNING_DISTANCE = 95;
/** Time that the warning announces to the client (s). */
const WARNING_SECONDS = 0.9;
/** The bird chases this long and disappears after the longer time (s). */
const CHASE_SECONDS = 9;
const VISIT_SECONDS = 16;
/** An insect faster than this often escapes the bite (cm/s). */
const ESCAPE_SPEED = 66;
const ESCAPE_CHANCE = 0.55;

export interface Bird {
  animal: Entity;
  target: Entity;
  /** Time since it appeared (s). */
  age: number;
  /** Whether it has already snapped at its prey. */
  hit: boolean;
  /** Whether the prey has been warned. */
  warn?: boolean;
  vx: number;
  vy: number;
  vz: number;
}

/** Counts how long insects fly too high, warns them and finally sends a bird. */
export function watchHighFlyers(game: Game, birds: Bird[], highFlyers: WeakMap<Entity, number>, dt: number) {
  const { sky, world } = game;
  const { season } = sky.calendar;
  const areBirdsActive = sky.night < 0.4 && season > 0.25 && season < 2.75 && sky.rain < 0.4;
  for (const insect of game.entities) {
    const { body } = insect;
    if ((!insect.isBee && !insect.isHornet) || body.mode !== Mode.fly || insect.isUntouchable) {
      highFlyers.delete(insect);
      continue;
    }
    const height = body.y - world.height(body.x, body.z);
    let seconds = highFlyers.get(insect) ?? 0;
    if (areBirdsActive && height > DANGEROUS_HEIGHT) seconds += dt * (1 + (height - DANGEROUS_HEIGHT) / 160);
    else seconds = Math.max(0, seconds - dt * 1.5);
    if (seconds > WARNING_AFTER_SECONDS && seconds - dt * 2 <= WARNING_AFTER_SECONDS)
      insect.client?.event({ t: 'bird', w: 1 });
    const isDue = seconds > ATTACK_AFTER_SECONDS && birds.length < MAX_BIRDS;
    if (isDue && !birds.some((bird) => bird.target === insect)) {
      seconds = PAUSE_AFTER_ATTACK;
      sendBird(game, birds, insect);
    }
    highFlyers.set(insect, seconds);
  }
}

function sendBird(game: Game, birds: Bird[], prey: Entity) {
  const angle = game.rng.range(0, 6.28);
  const animal = game.spawn(Kind.bird);
  const { x, y, z } = prey.body;
  Object.assign(animal.body, {
    x: clamp(x + Math.cos(angle) * APPROACH_DISTANCE, -2040, 2040),
    y: Math.min(y + APPROACH_HEIGHT, 700),
    z: clamp(z + Math.sin(angle) * APPROACH_DISTANCE, -2040, 2040),
    mode: Mode.fly,
  });
  birds.push({ animal, target: prey, age: 0, hit: false, vx: 0, vy: 0, vz: 0 });
  prey.client?.event({ t: 'bird', w: 2, id: animal.id });
}

export function updateBirds(game: Game, birds: Bird[], dt: number) {
  for (let i = birds.length - 1; i >= 0; i--) {
    const bird = birds[i]!;
    bird.age += dt;
    const isChasing = canChase(game, bird);
    flyBird(game, bird, isChasing, dt);
    if (isChasing) attack(game, bird);
    if (bird.age > VISIT_SECONDS) {
      game.remove(bird.animal);
      birds.splice(i, 1);
    }
  }
}

/** The prey is safe near the ground, in the hive and in the nest. */
function canChase(game: Game, { hit, age, target: prey }: Bird): boolean {
  if (hit || age >= CHASE_SECONDS || prey.gone) return false;
  if (!prey.isOnFeet || prey.isUntouchable || prey.inside >= 0.3) return false;
  return prey.body.y > game.world.height(prey.body.x, prey.body.z) + 25;
}

function flyBird(game: Game, bird: Bird, isChasing: boolean, dt: number) {
  const { body } = bird.animal;
  const goal = bird.target.body;
  // without prey it keeps its direction and climbs away
  const dx = (isChasing ? goal.x + goal.vx * 0.25 : body.x + bird.vx) - body.x;
  const dy = (isChasing ? goal.y : body.y + 40) - body.y;
  const dz = (isChasing ? goal.z + goal.vz * 0.25 : body.z + bird.vz) - body.z;
  const distance = Math.hypot(dx, dy, dz) || 1;
  const turn = 1 - Math.exp(-2.4 * dt);
  bird.vx += ((dx / distance) * BIRD_SPEED - bird.vx) * turn;
  bird.vy += ((dy / distance) * BIRD_SPEED - bird.vy) * turn;
  bird.vz += ((dz / distance) * BIRD_SPEED - bird.vz) * turn;
  body.x = clamp(body.x + bird.vx * dt, -2045, 2045);
  // the ground is looked up at the new x and the old z
  body.y = Math.max(game.world.height(body.x, body.z) + 20, Math.min(1500, body.y + bird.vy * dt));
  body.z = clamp(body.z + bird.vz * dt, -2045, 2045);
  faceVelocity(body, bird);
}

function faceVelocity(body: Body, { vx, vy, vz }: Bird) {
  const horizontal = Math.hypot(vx, vz) || 1;
  body.hx = vx / horizontal;
  body.hz = vz / horizontal;
  body.vx = vx;
  body.vy = vy;
  body.vz = vz;
}

function attack(game: Game, bird: Bird) {
  const { animal, target: prey } = bird;
  const { body } = animal;
  if (!bird.warn && prey.distanceSquaredTo(body) < WARNING_DISTANCE * WARNING_DISTANCE) {
    bird.warn = true;
    prey.client?.event({ t: 'aim', id: animal.id, k: Kind.bird, s: WARNING_SECONDS });
  }
  if (prey.distanceSquaredTo(body) >= BITE_DISTANCE * BITE_DISTANCE) return;
  bird.hit = true;
  animal.setAct(Act.bite);
  const speed = Math.hypot(prey.body.vx, prey.body.vy, prey.body.vz);
  if (evading(prey) || (speed > ESCAPE_SPEED && game.rng.chance(ESCAPE_CHANCE))) dodged(game, prey, animal);
  else game.combat.hurt(prey, BIRD_DAMAGE, animal, 'bird');
}
