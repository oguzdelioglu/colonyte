// The lizard: basks on its stone, leaps at what flies past low or lands nearby, and withdraws when it is hurt.
import { Act } from '../../shared/actions.ts';
import { MOVE } from '../../shared/constants.ts';
import type { Ent } from '../ent.ts';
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
  if (beast.st === 'aim' && beast.target) stalk(wild, beast, beast.target, dt);
  else if (beast.st === 'strike') leap(wild, beast, dt);
  else if (beast.st === 'back') returnToStone(wild, beast, dt);
  else bask(wild, beast);
}

export function onLizardHurt(beast: Beast) {
  if (beast.e.hp >= beast.s.hp * WITHDRAW_HEALTH || beast.st === 'back') return;
  loseTarget(beast);
  beast.st = 'back';
  beast.t = 9;
  beast.cool = 12;
  beast.e.setAct(Act.none);
}

function stalk(wild: Wild, beast: Beast, victim: Ent, dt: number) {
  const { e: animal, s: spec } = beast;
  const { body } = animal;
  const goal = victim.body;
  turnTo(animal, goal.x - body.x, 0, goal.z - body.z, 1 - Math.exp(-7 * dt));
  const distance = Math.sqrt(victim.dist2(body));
  const isOutOfReach = distance > spec.reach;
  if (isOutOfReach) crawl(wild.g.world, animal, goal.x, body.y, goal.z, spec.speed * 0.5, dt);
  else standStill(body);
  if (distance > spec.see * 1.2 || goal.y > body.y + 24 || (isOutOfReach && evading(victim))) {
    letSlip(wild.g, beast);
    beast.st = 'back';
    beast.t = 5;
    animal.setAct(Act.none);
    return;
  }
  if (beast.t > 0) return;
  if (distance > spec.reach + 3) {
    beast.t = 0.35;
    return;
  }
  aimAhead(beast, 0.1);
  beast.st = 'strike';
  beast.t = 0.24;
  beast.a = 0;
  beast.hot = 0;
  animal.setAct(Act.bite);
}

function leap(wild: Wild, beast: Beast, dt: number) {
  const { body } = beast.e;
  const x = beast.px - body.x;
  const y = beast.py - body.y;
  const z = beast.pz - body.z;
  const distance = Math.hypot(x, y, z) || 1;
  const step = Math.min(distance, LEAP_SPEED * dt);
  body.x += (x / distance) * step;
  body.y += (y / distance) * step;
  body.z += (z / distance) * step;
  body.vx = (x / distance) * LEAP_SPEED;
  body.vy = (y / distance) * LEAP_SPEED;
  body.vz = (z / distance) * LEAP_SPEED;
  if (beast.t > 0 && distance >= 2) return;
  strike(wild.g, beast, 3.4);
  beast.target = null;
  beast.st = 'back';
  beast.t = 7;
  beast.cool = beast.s.cool;
}

function returnToStone(wild: Wild, beast: Beast, dt: number) {
  const { world, rng } = wild.g;
  const { e: animal } = beast;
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
  const speed = beast.s.speed * (beast.mad > 0 ? 1 : 0.4);
  const distance = crawl(world, animal, beast.hx, beast.hy, beast.hz, speed, dt);
  if (distance >= 3 && beast.t > 0) return;
  beast.st = 'rest';
  beast.t = rng.range(12, 30);
}

function bask(wild: Wild, beast: Beast) {
  const { g: game } = wild;
  const { e: animal } = beast;
  standStill(animal.body);
  if (beast.cool <= 0) {
    const victim = findPrey(game, beast, (other, distance) => isInLeapRange(wild, beast, other, distance));
    if (victim) {
      takeAim(beast, victim);
      return;
    }
  }
  if (beast.t > 0) return;
  beast.t = game.rng.range(10, 26);
  const angle = game.rng.range(0, 6.28);
  turnTo(animal, Math.cos(angle), 0, Math.sin(angle), 0.7);
}

function isInLeapRange(wild: Wild, beast: Beast, { body }: Ent, distance: number): boolean {
  return distance < 30 && body.y < beast.e.body.y + 17 && body.y - wild.g.world.height(body.x, body.z) < 26;
}
