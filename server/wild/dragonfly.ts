// The dragonfly: patrols the shore of the pond, chases what flies there, dives in from the side and flies off again.
import { Act, Mode } from '../../shared/actions.ts';
import { Hit, POND, Surf } from '../../shared/world.ts';
import type { Ent } from '../ent.ts';
import type { Wild } from '../wild.ts';
import { aimAhead, dodged, findPrey, letSlip, loseTarget, strike, takeAim } from './attack.ts';
import type { Beast } from './beast.ts';
import { turnTo } from './movement.ts';

/** Dragonflies of the pond do not chase further than this from its middle (cm). */
const TERRITORY_RADIUS = 620;
/** Speeds in cm/s; the chase uses the speed of the species. */
const PATROL_SPEED = 46;
const AIM_SPEED = 88;
const DIVE_SPEED = 170;
const CHASE_SECONDS = 14;
/** Distance to the victim at which the warning starts and at which the attack is called off (cm). */
const AIM_DISTANCE = 32;
const GIVE_UP_DISTANCE = 75;
/** Space it keeps to surfaces and to the water (cm). */
const CLEARANCE = 2.2;
const WATER_CLEARANCE = 4;

const surface = new Hit();

export function flyLikeDragonfly(wild: Wild, beast: Beast, dt: number) {
  if (beast.st === 'strike') dive(wild, beast);
  else if ((beast.st === 'chase' || beast.st === 'aim') && beast.target) pursue(wild, beast, beast.target, dt);
  else if (beast.st === 'flee') flyOff(beast, dt);
  else patrol(wild, beast, dt);
  moveFreely(wild, beast, dt);
}

export function onDragonflyHurt(wild: Wild, beast: Beast) {
  if (beast.st === 'strike') return;
  loseTarget(beast);
  beast.st = 'flee';
  beast.t = 2.2;
  beast.a = wild.g.rng.range(0, 6.28);
}

/** Whether it may chase this one: it only hunts in the air. */
const isInTerritory = (beast: Beast, { body }: Ent) =>
  body.mode === Mode.fly && (beast.guest || Math.hypot(body.x - POND.x, body.z - POND.z) < TERRITORY_RADIUS);

/** Bends the velocity towards a point; the higher the agility, the sharper the turn. */
function steer(beast: Beast, tx: number, ty: number, tz: number, speed: number, agility: number, dt: number) {
  const { body } = beast.e;
  const x = tx - body.x;
  const y = ty - body.y;
  const z = tz - body.z;
  const distance = Math.hypot(x, y, z) || 1;
  const turn = 1 - Math.exp(-agility * dt);
  body.vx += ((x / distance) * speed - body.vx) * turn;
  body.vy += ((y / distance) * speed - body.vy) * turn;
  body.vz += ((z / distance) * speed - body.vz) * turn;
}

function dive(wild: Wild, beast: Beast) {
  const { body } = beast.e;
  const x = beast.px - body.x;
  const y = beast.py - body.y;
  const z = beast.pz - body.z;
  if (beast.t <= 0 || Math.hypot(x, y, z) < 3) {
    finishDive(wild, beast);
    return;
  }
  const distance = Math.hypot(x, y, z) || 1;
  body.vx = (x / distance) * DIVE_SPEED;
  body.vy = (y / distance) * DIVE_SPEED;
  body.vz = (z / distance) * DIVE_SPEED;
}

function finishDive(wild: Wild, beast: Beast) {
  const { e: animal, s: spec, target: victim } = beast;
  const { body } = animal;
  if (victim && Math.sqrt(victim.dist2(body)) < 13) {
    beast.px = body.x + body.vx * 0.02;
    beast.py = body.y;
    beast.pz = body.z + body.vz * 0.02;
    strike(wild.g, beast, spec.reach);
  } else if (victim) dodged(wild.g, victim, animal);
  beast.target = null;
  beast.st = 'flee';
  beast.t = 2.6;
  beast.cool = spec.cool;
  beast.a = Math.atan2(body.vz, body.vx) + wild.g.rng.range(-0.5, 0.5);
  animal.setAct(Act.none);
}

/** Stays beside the victim; the warning starts when it is close enough. */
function pursue(wild: Wild, beast: Beast, victim: Ent, dt: number) {
  const { e: animal } = beast;
  const { body } = animal;
  const goal = victim.body;
  const x = body.x - goal.x;
  const z = body.z - goal.z;
  const side = Math.hypot(x, z) || 1;
  steer(
    beast,
    goal.x + (x / side) * 20 + goal.vx * 0.2,
    goal.y + 7,
    goal.z + (z / side) * 20 + goal.vz * 0.2,
    beast.st === 'aim' ? AIM_SPEED : beast.s.speed,
    4,
    dt,
  );
  turnTo(animal, -x, 0, -z, 0.3);
  const distance = Math.sqrt(victim.dist2(body));
  if (beast.st === 'aim') threaten(wild, beast, victim, distance);
  else if (!isInTerritory(beast, victim) || beast.t < 0) {
    loseTarget(beast);
    beast.st = 'rest';
    beast.cool = 6;
  } else if (distance < AIM_DISTANCE) takeAim(beast, victim);
}

function threaten(wild: Wild, beast: Beast, victim: Ent, distance: number) {
  const { e: animal } = beast;
  if (distance > GIVE_UP_DISTANCE || !isInTerritory(beast, victim)) {
    letSlip(wild.g, beast);
    beast.st = 'flee';
    beast.t = 2;
    beast.cool = 3;
    animal.setAct(Act.none);
  } else if (beast.t <= 0) {
    aimAhead(beast, 0.14);
    beast.st = 'strike';
    beast.t = 0.45;
    animal.setAct(Act.bite);
  }
}

function flyOff(beast: Beast, dt: number) {
  const { x, y, z } = beast.e.body;
  steer(beast, x + Math.cos(beast.a) * 60, y + 6, z + Math.sin(beast.a) * 60, beast.s.speed, 3, dt);
  if (beast.t <= 0) beast.st = 'rest';
}

/** Circles around the pond, guests around the place of their event. */
function patrol(wild: Wild, beast: Beast, dt: number) {
  const { g: game } = wild;
  const { e: animal, guest } = beast;
  beast.a += dt * 0.16;
  const radius = 300 + 110 * Math.sin(beast.a * 2.3 + animal.id);
  const centerX = guest ? beast.hx : POND.x;
  const centerZ = guest ? beast.hz : POND.z;
  const scale = guest ? 0.35 : 1;
  const angle = beast.a * (animal.id & 1 ? 1 : -1);
  const x = centerX + Math.cos(angle) * radius * scale;
  const z = centerZ + Math.sin(angle) * radius * scale;
  const height = Math.max(game.world.height(x, z), POND.level) + 26 + 10 * Math.sin(beast.a * 5);
  steer(beast, x, height, z, PATROL_SPEED, 1.6, dt);
  if (beast.cool > 0) return;
  const victim = findPrey(game, beast, (other) => isInTerritory(beast, other));
  if (!victim) return;
  beast.target = victim;
  beast.st = 'chase';
  beast.t = CHASE_SECONDS;
  victim.client?.event({ t: 'stalk', id: animal.id, k: animal.kind });
}

function moveFreely(wild: Wild, beast: Beast, dt: number) {
  const { world } = wild.g;
  const { e: animal } = beast;
  const { body } = animal;
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  body.z += body.vz * dt;
  world.nearest(body.x, body.y, body.z, surface, Surf.flower);
  if (surface.d < CLEARANCE) {
    const push = CLEARANCE - surface.d;
    body.x += surface.nx * push;
    body.y += surface.ny * push;
    body.z += surface.nz * push;
  }
  body.y = Math.max(body.y, world.water(body.x, body.z) + WATER_CLEARANCE);
  if (beast.st !== 'aim' && beast.st !== 'chase') turnTo(animal, body.vx, 0, body.vz, 1 - Math.exp(-7 * dt));
}
