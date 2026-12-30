// The lizard: basks on its stone, leaps at what flies past low or lands nearby, and withdraws when it is hurt.
import { Act } from '../../shared/actions.ts';
import { MOVE } from '../../shared/constants.ts';
import type { Entity } from '../entity.ts';
import type { Wild } from '../wild.ts';
import { aimAhead, evading, findPrey, letSlip, loseTarget, strike, takeAim } from './attack.ts';
import type { Beast } from './beast.ts';
import { crawl, standStill, turnTo } from './movement.ts';
import { dropToGround } from './placement.ts';

const LEAP_SPEED = 95;
const FALL_ACCELERATION = 200;
/** Below this share of its health it withdraws. */
const WITHDRAW_HEALTH = 0.45;

export function liveLikeLizard(wild: Wild, beast: Beast, dt: number) {
  if (beast.state === 'aim' && beast.target) stalk(wild, beast, beast.target, dt);
  else if (beast.state === 'strike') leap(wild, beast, dt);
  else if (beast.state === 'back') returnToStone(wild, beast, dt);
  else bask(wild, beast);
}

export function onLizardHurt(beast: Beast) {
  if (beast.animal.hp >= beast.spec.hp * WITHDRAW_HEALTH || beast.state === 'back') return;
  loseTarget(beast);
  beast.state = 'back';
  beast.stateTimeLeft = 9;
  beast.attackCooldown = 12;
  beast.animal.setAct(Act.none);
}

function stalk(wild: Wild, beast: Beast, victim: Entity, dt: number) {
  const { animal, spec } = beast;
  const { body } = animal;
  const goal = victim.body;
  turnTo(animal, goal.x - body.x, 0, goal.z - body.z, 1 - Math.exp(-7 * dt));
  const distance = Math.sqrt(victim.distanceSquaredTo(body));
  const isOutOfReach = distance > spec.reach;
  if (isOutOfReach) crawl(wild.game.world, animal, goal.x, body.y, goal.z, spec.speed * 0.5, dt);
  else standStill(body);
  if (distance > spec.see * 1.2 || goal.y > body.y + 24 || (isOutOfReach && evading(victim))) {
    letSlip(wild.game, beast);
    beast.state = 'back';
    beast.stateTimeLeft = 5;
    animal.setAct(Act.none);
    return;
  }
  if (beast.stateTimeLeft > 0) return;
  if (distance > spec.reach + 3) {
    beast.stateTimeLeft = 0.35;
    return;
  }
  aimAhead(beast, 0.1);
  beast.state = 'strike';
  beast.stateTimeLeft = 0.24;
  beast.phase = 0;
  beast.progress = 0;
  animal.setAct(Act.bite);
}

function leap(wild: Wild, beast: Beast, dt: number) {
  const { body } = beast.animal;
  const x = beast.goalX - body.x;
  const y = beast.goalY - body.y;
  const z = beast.goalZ - body.z;
  const distance = Math.hypot(x, y, z) || 1;
  const step = Math.min(distance, LEAP_SPEED * dt);
  body.x += (x / distance) * step;
  body.y += (y / distance) * step;
  body.z += (z / distance) * step;
  body.vx = (x / distance) * LEAP_SPEED;
  body.vy = (y / distance) * LEAP_SPEED;
  body.vz = (z / distance) * LEAP_SPEED;
  if (beast.stateTimeLeft > 0 && distance >= 2) return;
  strike(wild.game, beast, 3.4);
  beast.target = null;
  beast.state = 'back';
  beast.stateTimeLeft = 7;
  beast.attackCooldown = beast.spec.cool;
}

function returnToStone(wild: Wild, beast: Beast, dt: number) {
  const { world, rng } = wild.game;
  const { animal } = beast;
  const { body } = animal;
  const groundY = dropToGround(world, body.x, body.z, MOVE[animal.kind]!.stand, 3)[1];
  if (body.y > groundY + 0.3) {
    // still in the air after the leap
    body.vy -= FALL_ACCELERATION * dt;
    body.y = Math.max(groundY, body.y + body.vy * dt);
    body.x += body.vx * 0.2 * dt;
    body.z += body.vz * 0.2 * dt;
    return;
  }
  if (animal.act === Act.bite) animal.setAct(Act.none);
  const speed = beast.spec.speed * (beast.angerLeft > 0 ? 1 : 0.4);
  const distance = crawl(world, animal, beast.homeX, beast.homeY, beast.homeZ, speed, dt);
  if (distance >= 3 && beast.stateTimeLeft > 0) return;
  beast.state = 'rest';
  beast.stateTimeLeft = rng.range(12, 30);
}

function bask(wild: Wild, beast: Beast) {
  const { game } = wild;
  const { animal } = beast;
  standStill(animal.body);
  if (beast.attackCooldown <= 0) {
    const victim = findPrey(game, beast, (other, distance) => isInLeapRange(wild, beast, other, distance));
    if (victim) {
      takeAim(beast, victim);
      return;
    }
  }
  if (beast.stateTimeLeft > 0) return;
  beast.stateTimeLeft = game.rng.range(10, 26);
  const angle = game.rng.range(0, 6.28);
  turnTo(animal, Math.cos(angle), 0, Math.sin(angle), 0.7);
}

function isInLeapRange(wild: Wild, beast: Beast, { body }: Entity, distance: number): boolean {
  return distance < 30 && body.y < beast.animal.body.y + 17 && body.y - wild.game.world.height(body.x, body.z) < 26;
}
