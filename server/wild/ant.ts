// The ant: guards the honeydew on the pines; in a raid it climbs to the entrance of the hive and carries honey away.
import { Act, Mode } from '../../shared/actions.ts';
import { type Dew, dewSpots } from '../../shared/wild.ts';
import type { Ent } from '../ent.ts';
import type { Wild } from '../wild.ts';
import { aimAhead, findPrey, loseTarget, strike, takeAim } from './attack.ts';
import type { Beast } from './beast.ts';
import { crawl } from './movement.ts';

/** What one raiding ant takes on each trip: time (s) and honey (cell levels). */
const STEAL_SECONDS = 3;
const STOLEN_HONEY = 4;
const WALK_SPEED = 3;

export function crawlLikeAnt(wild: Wild, beast: Beast, dt: number) {
  if (beast.st === 'aim' && beast.target) {
    attack(wild, beast, beast.target, dt);
    return;
  }
  if (beast.cool <= 0) {
    const victim = findPrey(
      wild.g,
      beast,
      (other, distance) => other.body.mode === Mode.walk && distance < beast.s.see,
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
  beast.cool = Math.min(beast.cool, 0.3);
}

function attack(wild: Wild, beast: Beast, victim: Ent, dt: number) {
  const { g: game } = wild;
  const { e: animal, s: spec } = beast;
  const { x, y, z } = victim.body;
  const distance = Math.sqrt(victim.dist2(animal.body));
  crawl(game.world, animal, x, y, z, distance > 1.2 ? spec.speed : 0.01, dt);
  if (distance > spec.see * 1.3) {
    loseTarget(beast);
    beast.st = 'rest';
    beast.t = 1;
    animal.setAct(Act.none);
    return;
  }
  if (beast.t > 0) return;
  if (distance < spec.reach) {
    aimAhead(beast, 0);
    strike(game, beast, 2.4);
    animal.setAct(Act.bite, 0.3);
    beast.cool = spec.cool;
  } else loseTarget(beast);
  beast.target = null;
  beast.st = 'rest';
  beast.t = game.rng.range(0.4, 1.2);
}

function raidHive(wild: Wild, beast: Beast, dt: number) {
  const { g: game } = wild;
  const { e: animal } = beast;
  const [x, y, z] = game.world.gate(1);
  const ownPlace = Math.sin(animal.id * 1.7) * 3.4;
  const distance = crawl(game.world, animal, x + ownPlace, y - 3.9, z - 5, beast.s.speed * 0.9, dt);
  if (distance >= 6) return;
  if (beast.st !== 'steal') {
    beast.st = 'steal';
    beast.t = STEAL_SECONDS;
  }
  if (beast.t > 0) return;
  beast.t = STEAL_SECONDS;
  beast.hot += game.colony.eat(STOLEN_HONEY);
  animal.setAct(Act.carry, 1);
  game.events.stolen(STOLEN_HONEY);
}

/** Runs about around the nearest honeydew. */
function guardDew(wild: Wild, beast: Beast, dt: number) {
  const { world, rng } = wild.g;
  if (beast.t <= 0) {
    beast.t = rng.range(1.5, 5);
    const dew = nearestDew(dewSpots(world), beast.e);
    beast.px = dew.x + rng.range(-5, 5);
    beast.py = dew.y + rng.range(-7, 7);
    beast.pz = dew.z + rng.range(-5, 5);
  }
  crawl(world, beast.e, beast.px, beast.py, beast.pz, WALK_SPEED, dt);
}

function nearestDew(spots: Dew[], { body }: Ent): Dew {
  const distanceTo = (dew: Dew) => Math.hypot(dew.x - body.x, dew.y - body.y, dew.z - body.z);
  return spots.reduce((nearest, dew) => (distanceTo(dew) < distanceTo(nearest) ? dew : nearest));
}
