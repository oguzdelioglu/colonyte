// The ant: guards the honeydew on the pines; in a raid it climbs to the entrance of the hive and carries honey away.
import { Act, Mode } from '../../shared/actions.ts';
import { type Dew, dewSpots } from '../../shared/wild.ts';
import type { Entity } from '../entity.ts';
import type { Wild } from '../wild.ts';
import { aimAhead, findPrey, loseTarget, strike, takeAim } from './attack.ts';
import type { Beast } from './beast.ts';
import { crawl } from './movement.ts';

/** What one raiding ant takes on each trip: time (s) and honey (cell levels). */
const STEAL_SECONDS = 3;
const STOLEN_HONEY = 4;
const WALK_SPEED = 3;

export function crawlLikeAnt(wild: Wild, beast: Beast, dt: number) {
  if (beast.state === 'aim' && beast.target) {
    attack(wild, beast, beast.target, dt);
    return;
  }
  if (beast.attackCooldown <= 0) {
    const victim = findPrey(
      wild.game,
      beast,
      (other, distance) => other.body.mode === Mode.walk && distance < beast.spec.see,
    );
    if (victim) {
      takeAim(beast, victim);
      return;
    }
  }
  if (beast.guest) raidHive(wild, beast, dt);
  else guardDew(wild, beast, dt);
}

export function onAntHurt(beast: Beast) {
  beast.attackCooldown = Math.min(beast.attackCooldown, 0.3);
}

function attack(wild: Wild, beast: Beast, victim: Entity, dt: number) {
  const { game } = wild;
  const { animal, spec } = beast;
  const { x, y, z } = victim.body;
  const distance = Math.sqrt(victim.distanceSquaredTo(animal.body));
  crawl(game.world, animal, x, y, z, distance > 1.2 ? spec.speed : 0.01, dt);
  if (distance > spec.see * 1.3) {
    loseTarget(beast);
    beast.state = 'rest';
    beast.stateTimeLeft = 1;
    animal.setAct(Act.none);
    return;
  }
  if (beast.stateTimeLeft > 0) return;
  if (distance < spec.reach) {
    aimAhead(beast, 0);
    strike(game, beast, 2.4);
    animal.setAct(Act.bite, 0.3);
    beast.attackCooldown = spec.cool;
  } else loseTarget(beast);
  beast.target = null;
  beast.state = 'rest';
  beast.stateTimeLeft = game.rng.range(0.4, 1.2);
}

function raidHive(wild: Wild, beast: Beast, dt: number) {
  const { game } = wild;
  const { animal } = beast;
  const [x, y, z] = game.world.gate(1);
  const ownPlace = Math.sin(animal.id * 1.7) * 3.4;
  const distance = crawl(game.world, animal, x + ownPlace, y - 3.9, z - 5, beast.spec.speed * 0.9, dt);
  if (distance >= 6) return;
  if (beast.state !== 'steal') {
    beast.state = 'steal';
    beast.stateTimeLeft = STEAL_SECONDS;
  }
  if (beast.stateTimeLeft > 0) return;
  beast.stateTimeLeft = STEAL_SECONDS;
  beast.progress += game.colony.eat(STOLEN_HONEY);
  animal.setAct(Act.carry, 1);
  game.events.stolen(STOLEN_HONEY);
}

/** Runs about around the nearest honeydew. */
function guardDew(wild: Wild, beast: Beast, dt: number) {
  const { world, rng } = wild.game;
  if (beast.stateTimeLeft <= 0) {
    beast.stateTimeLeft = rng.range(1.5, 5);
    const dew = nearestDew(dewSpots(world), beast.animal);
    beast.goalX = dew.x + rng.range(-5, 5);
    beast.goalY = dew.y + rng.range(-7, 7);
    beast.goalZ = dew.z + rng.range(-5, 5);
  }
  crawl(world, beast.animal, beast.goalX, beast.goalY, beast.goalZ, WALK_SPEED, dt);
}

function nearestDew(spots: Dew[], { body }: Entity): Dew {
  const distanceTo = (dew: Dew) => Math.hypot(dew.x - body.x, dew.y - body.y, dew.z - body.z);
  return spots.reduce((nearest, dew) => (distanceTo(dew) < distanceTo(nearest) ? dew : nearest));
}
