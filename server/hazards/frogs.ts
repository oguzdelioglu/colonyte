// Frogs on the lily pads: they turn to what comes near, take aim and shoot out their tongue.
// Fast insects are harder to aim at.
import { Act, Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { POND } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { dodged, evading } from '../wild.ts';

const FROG_COUNT = 2;
/** Reach of the tongue and how far above the frog it still catches something (cm). */
const TONGUE_REACH = 17;
const TONGUE_HEIGHT = 15;
const TONGUE_DAMAGE = 72;
/** The tongue hits within this distance of the point it was aimed at (cm). */
const HIT_RADIUS = 3.4;
/** Flight time of the tongue, how far ahead it is aimed, and the rest after it (s). */
const TONGUE_SECONDS = 0.2;
const LEAD_SECONDS = 0.16;
const REST_SECONDS = 5;
/** Time that the warning announces to the client (s). */
const WARNING_SECONDS = 0.9;

export interface Frog {
  animal: Entity;
  /** 0..1: at 1 the tongue shoots out. */
  aim: number;
  target: Entity | null;
  /** Time until the next hunt (s). */
  cooldown: number;
  /** Time until it jumps to another lily pad (s). */
  hopCountdown: number;
  /** The point the tongue is aimed at. */
  aimX: number;
  aimY: number;
  aimZ: number;
  /** Time until the tongue arrives (s); 0 = not shot. */
  strike: number;
}

export function spawnFrogs(game: Game): Frog[] {
  const frogs: Frog[] = [];
  for (let i = 0; i < FROG_COUNT; i++) {
    const animal = game.spawn(Kind.frog);
    animal.body.mode = Mode.walk;
    const frog: Frog = {
      animal,
      aim: 0,
      target: null,
      cooldown: 3,
      hopCountdown: 5 + i * 9,
      aimX: 0,
      aimY: 0,
      aimZ: 0,
      strike: 0,
    };
    frogs.push(frog);
    jumpToLilyPad(game, frog);
  }
  return frogs;
}

/** Sits down on a random lily pad without a flower and looks roughly towards the middle of the pond. */
function jumpToLilyPad(game: Game, frog: Frog) {
  const { world, rng } = game;
  const lilyPads = world.prims.filter(({ draw }) => draw?.type === 'lily' && !draw.bloom);
  const { cx: x, cy, cz: z } = rng.pick(lilyPads).draw!;
  const angle = Math.atan2(POND.z - z, POND.x - x) + rng.range(-1.2, 1.2);
  Object.assign(frog.animal.body, {
    x,
    y: cy + 0.2,
    z,
    nx: 0,
    ny: 1,
    nz: 0,
    hx: Math.cos(angle),
    hy: 0,
    hz: Math.sin(angle),
  });
  frog.animal.setAct(Act.none);
}

export function updateFrogs(game: Game, frogs: Frog[], dt: number) {
  const { season } = game.sky.calendar;
  const isAsleep = season > 2.9 || season < 0.15;
  for (const frog of frogs) {
    frog.cooldown -= dt;
    if (frog.strike > 0) {
      frog.strike -= dt;
      if (frog.strike <= 0) finishStrike(game, frog);
      continue;
    }
    if (isAsleep) continue;
    const prey = frog.cooldown <= 0 ? findPrey(game, frog) : null;
    if (prey) takeAim(frog, prey, dt);
    else waitForPrey(game, frog, dt);
  }
}

function finishStrike(game: Game, frog: Frog) {
  const { animal, target: prey } = frog;
  animal.setAct(Act.none);
  frog.cooldown = REST_SECONDS;
  frog.aim = 0;
  frog.target = null;
  if (!prey) return;
  const { x, y, z } = prey.body;
  const miss = Math.hypot(x - frog.aimX, y - frog.aimY, z - frog.aimZ);
  if (prey.isOnFeet && !evading(prey) && miss < HIT_RADIUS) {
    game.combat.hurt(prey, TONGUE_DAMAGE, animal, 'frog');
    prey.wet = Math.min(1, prey.wet + 0.4);
  } else dodged(game, prey, animal);
}

function findPrey(game: Game, frog: Frog): Entity | null {
  const { body } = frog.animal;
  let nearest: Entity | null = null;
  let nearestSquared = TONGUE_REACH * TONGUE_REACH;
  for (const insect of game.entities) {
    if ((!insect.isBee && !insect.isHornet) || !insect.isOnFeet) continue;
    if (insect.isUntouchable || insect.inside > 0.3) continue;
    const squared = insect.distanceSquaredTo(body);
    if (squared < nearestSquared && insect.body.y < body.y + TONGUE_HEIGHT) {
      nearestSquared = squared;
      nearest = insect;
    }
  }
  return nearest;
}

function takeAim(frog: Frog, prey: Entity, dt: number) {
  const { animal } = frog;
  if (prey !== frog.target) {
    if (frog.target) frog.target.warned = false;
    frog.target = prey;
    frog.aim = 0;
  }
  turnTowards(animal, prey, dt);
  const { vx, vy, vz } = prey.body;
  frog.aim += dt * aimingSpeed(Math.hypot(vx, vy, vz));
  animal.setAct(Act.guard);
  if (frog.aim > 0.35 && !prey.warned) {
    prey.warned = true;
    prey.client?.event({ t: 'frog', id: animal.id });
    prey.client?.event({ t: 'aim', id: animal.id, k: Kind.frog, s: WARNING_SECONDS });
  }
  if (frog.aim >= 1) shootTongue(frog, prey);
}

function turnTowards(animal: Entity, prey: Entity, dt: number) {
  const { body } = animal;
  const x = prey.body.x - body.x;
  const z = prey.body.z - body.z;
  const distance = Math.hypot(x, z) || 1;
  const turn = 1 - Math.exp(-3 * dt);
  body.hx += (x / distance - body.hx) * turn;
  body.hz += (z / distance - body.hz) * turn;
  const headingLength = Math.hypot(body.hx, body.hz) || 1;
  body.hx /= headingLength;
  body.hz /= headingLength;
}

/** Progress of the aim per second, by the speed of the prey (cm/s). */
function aimingSpeed(preySpeed: number): number {
  if (preySpeed < 12) return 0.75;
  return preySpeed < 34 ? 0.5 : 0.12;
}

function shootTongue(frog: Frog, prey: Entity) {
  const { animal } = frog;
  const { x, y, z, vx, vy, vz } = prey.body;
  frog.aimX = x + vx * LEAD_SECONDS;
  frog.aimY = y + vy * LEAD_SECONDS;
  frog.aimZ = z + vz * LEAD_SECONDS;
  frog.strike = TONGUE_SECONDS;
  animal.setAct(Act.bite);
  // the client draws the tongue with this length
  animal.meter = Math.min(1, Math.sqrt(prey.distanceSquaredTo(animal.body)) / 20);
  prey.warned = false;
}

function waitForPrey(game: Game, frog: Frog, dt: number) {
  if (frog.target) frog.target.warned = false;
  frog.target = null;
  frog.aim = 0;
  if (frog.animal.act === Act.guard) frog.animal.setAct(Act.none);
  frog.hopCountdown -= dt;
  if (frog.hopCountdown > 0) return;
  frog.hopCountdown = game.rng.range(35, 90);
  jumpToLilyPad(game, frog);
}
