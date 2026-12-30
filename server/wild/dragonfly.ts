// The dragonfly: patrols the shore of the pond, chases what flies there, dives in from the side and flies off again.
import { Act, Mode } from '../../shared/actions.ts';
import { Hit, POND, Surface } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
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
  if (beast.state === 'strike') dive(wild, beast);
  else if ((beast.state === 'chase' || beast.state === 'aim') && beast.target) pursue(wild, beast, beast.target, dt);
  else if (beast.state === 'flee') flyOff(beast, dt);
  else patrol(wild, beast, dt);
  moveFreely(wild, beast, dt);
}

export function onDragonflyHurt(wild: Wild, beast: Beast) {
  if (beast.state === 'strike') return;
  loseTarget(beast);
  beast.state = 'flee';
  beast.stateTimeLeft = 2.2;
  beast.phase = wild.game.rng.range(0, 6.28);
}

/** Whether it may chase this one: it only hunts in the air. */
const isInTerritory = (beast: Beast, { body }: Entity) =>
  body.mode === Mode.fly && (beast.guest || Math.hypot(body.x - POND.x, body.z - POND.z) < TERRITORY_RADIUS);

/** Bends the velocity towards a point; the higher the agility, the sharper the turn. */
function steer(beast: Beast, tx: number, ty: number, tz: number, speed: number, agility: number, dt: number) {
  const { body } = beast.animal;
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
  const { body } = beast.animal;
  const x = beast.goalX - body.x;
  const y = beast.goalY - body.y;
  const z = beast.goalZ - body.z;
  if (beast.stateTimeLeft <= 0 || Math.hypot(x, y, z) < 3) {
    finishDive(wild, beast);
    return;
  }
  const distance = Math.hypot(x, y, z) || 1;
  body.vx = (x / distance) * DIVE_SPEED;
  body.vy = (y / distance) * DIVE_SPEED;
  body.vz = (z / distance) * DIVE_SPEED;
}

function finishDive(wild: Wild, beast: Beast) {
  const { animal, spec, target: victim } = beast;
  const { body } = animal;
  if (victim && Math.sqrt(victim.distanceSquaredTo(body)) < 13) {
    beast.goalX = body.x + body.vx * 0.02;
    beast.goalY = body.y;
    beast.goalZ = body.z + body.vz * 0.02;
    strike(wild.game, beast, spec.reach);
  } else if (victim) dodged(wild.game, victim, animal);
  beast.target = null;
  beast.state = 'flee';
  beast.stateTimeLeft = 2.6;
  beast.attackCooldown = spec.cool;
  beast.phase = Math.atan2(body.vz, body.vx) + wild.game.rng.range(-0.5, 0.5);
  animal.setAct(Act.none);
}

/** Stays beside the victim; the warning starts when it is close enough. */
function pursue(wild: Wild, beast: Beast, victim: Entity, dt: number) {
  const { animal } = beast;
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
    beast.state === 'aim' ? AIM_SPEED : beast.spec.speed,
    4,
    dt,
  );
  turnTo(animal, -x, 0, -z, 0.3);
  const distance = Math.sqrt(victim.distanceSquaredTo(body));
  if (beast.state === 'aim') threaten(wild, beast, victim, distance);
  else if (!isInTerritory(beast, victim) || beast.stateTimeLeft < 0) {
    loseTarget(beast);
    beast.state = 'rest';
    beast.attackCooldown = 6;
  } else if (distance < AIM_DISTANCE) takeAim(beast, victim);
}

function threaten(wild: Wild, beast: Beast, victim: Entity, distance: number) {
  const { animal } = beast;
  if (distance > GIVE_UP_DISTANCE || !isInTerritory(beast, victim)) {
    letSlip(wild.game, beast);
    beast.state = 'flee';
    beast.stateTimeLeft = 2;
    beast.attackCooldown = 3;
    animal.setAct(Act.none);
  } else if (beast.stateTimeLeft <= 0) {
    aimAhead(beast, 0.14);
    beast.state = 'strike';
    beast.stateTimeLeft = 0.45;
    animal.setAct(Act.bite);
  }
}

function flyOff(beast: Beast, dt: number) {
  const { x, y, z } = beast.animal.body;
  steer(beast, x + Math.cos(beast.phase) * 60, y + 6, z + Math.sin(beast.phase) * 60, beast.spec.speed, 3, dt);
  if (beast.stateTimeLeft <= 0) beast.state = 'rest';
}

/** Circles around the pond, guests around the place of their event. */
function patrol(wild: Wild, beast: Beast, dt: number) {
  const { game } = wild;
  const { animal, guest } = beast;
  beast.phase += dt * 0.16;
  const radius = 300 + 110 * Math.sin(beast.phase * 2.3 + animal.id);
  const centerX = guest ? beast.homeX : POND.x;
  const centerZ = guest ? beast.homeZ : POND.z;
  const scale = guest ? 0.35 : 1;
  const angle = beast.phase * (animal.id & 1 ? 1 : -1);
  const x = centerX + Math.cos(angle) * radius * scale;
  const z = centerZ + Math.sin(angle) * radius * scale;
  const height = Math.max(game.world.height(x, z), POND.level) + 26 + 10 * Math.sin(beast.phase * 5);
  steer(beast, x, height, z, PATROL_SPEED, 1.6, dt);
  if (beast.attackCooldown > 0) return;
  const victim = findPrey(game, beast, (other) => isInTerritory(beast, other));
  if (!victim) return;
  beast.target = victim;
  beast.state = 'chase';
  beast.stateTimeLeft = CHASE_SECONDS;
  victim.client?.event({ t: 'stalk', id: animal.id, k: animal.kind });
}

function moveFreely(wild: Wild, beast: Beast, dt: number) {
  const { world } = wild.game;
  const { animal } = beast;
  const { body } = animal;
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  body.z += body.vz * dt;
  world.nearest(body.x, body.y, body.z, surface, Surface.flower);
  if (surface.d < CLEARANCE) {
    const push = CLEARANCE - surface.d;
    body.x += surface.nx * push;
    body.y += surface.ny * push;
    body.z += surface.nz * push;
  }
  body.y = Math.max(body.y, world.water(body.x, body.z) + WATER_CLEARANCE);
  if (beast.state !== 'aim' && beast.state !== 'chase') turnTo(animal, body.vx, 0, body.vz, 1 - Math.exp(-7 * dt));
}
