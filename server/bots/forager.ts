// The forager: flies from flower to flower, stores nectar and pollen in the comb and dances when a place was good.
import { Act, Hint, Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Button } from '../../shared/constants.ts';
import { type Flower, HIVE, Surface } from '../../shared/world.ts';
import { FULL_LEVEL, POLLEN_ZONE, UNSUITABLE } from '../colony/cells.ts';
import type { Site } from '../entity.ts';
import type { Brain } from './brain.ts';
import { workOnCells } from './cell-work.ts';
import { sleepOrShiver } from './house.ts';

/** Random flowers compared before the bee chooses one. */
const FLOWER_CANDIDATES = 26;
/** Below this pollen store (cell levels) flowers with pollen are worth more. */
const POLLEN_SHORTAGE = 3000;
/** Bots with a name see more of the meadow: after this many flowers they fly on to another part of it. */
const VISITS_PER_PATCH = 4;
/** How far from the hive they go, in cm. */
const MAX_PATCH_DISTANCE = 1100;

export function forage(brain: Brain, dt: number, isBadWeather: boolean) {
  switch (brain.state) {
    case 'start':
      brain.focus = null;
      brain.state = firstState(brain, isBadWeather);
      brain.timer = 20;
      break;
    case 'seek':
      seekFlower(brain, isBadWeather);
      break;
    case 'go':
      flyToFlower(brain);
      break;
    case 'sip':
      drinkFromFlower(brain, dt, isBadWeather);
      break;
    case 'home':
      if (brain.landOnComb(brain.side, brain.game.world.hiveY + 13, HIVE.z + 2)) {
        brain.state = 'store';
        brain.timer = 45;
        brain.focus = null;
      }
      break;
    case 'store':
      storeHarvest(brain, isBadWeather);
      break;
    case 'dance':
      dance(brain);
      break;
    case 'rest':
      rest(brain, isBadWeather);
      break;
    case 'leave':
      leave(brain);
      break;
    default:
      brain.state = 'start';
  }
}

function firstState(brain: Brain, isBadWeather: boolean): string {
  const { entity: bee } = brain;
  if (brain.home && bee.body.z < HIVE.z + 60) {
    if (isBadWeather) return 'rest';
    return bee.nectar > 0.1 || bee.pollen > 0.1 ? 'store' : 'leave';
  }
  return bee.nectar > 0.8 || isBadWeather ? 'home' : 'seek';
}

// ---- outside ----
function seekFlower(brain: Brain, isBadWeather: boolean) {
  if (isBadWeather) {
    brain.state = 'home';
    return;
  }
  const { world, flora, colony, rng } = brain.game;
  const isPatchDone = !brain.tip || (brain.visits > 0 && brain.visits % VISITS_PER_PATCH === 0);
  if (brain.entity.name && isPatchDone) brain.tip = anyPatch(brain);
  const pollenValue = colony.pollen < POLLEN_SHORTAGE ? 1 : 0.4;
  let best = -1;
  let bestCost = 1e9;
  for (let k = 0; k < FLOWER_CANDIDATES; k++) {
    const flower = world.flowers[rng.int(world.flowers.length)]!;
    if (!world.open[flower.species]) continue;
    if (flora.nectar[flower.id]! + flora.pollen[flower.id]! * pollenValue < 0.5) continue;
    const cost = flowerCost(brain, flower);
    if (cost < bestCost) {
      bestCost = cost;
      best = flower.id;
    }
  }
  brain.target = best;
  if (brain.tip && brain.visits > 6 && !brain.entity.name) brain.tip = null;
  brain.state = best < 0 ? 'home' : 'go';
  brain.timer = 40;
}

/** Some place with open flowers, or null when the bee has found none in a few tries. */
function anyPatch({ game: { world, rng } }: Brain): Site | null {
  for (let k = 0; k < FLOWER_CANDIDATES; k++) {
    const { x, z, species } = rng.pick(world.flowers);
    if (world.open[species] && Math.hypot(x - HIVE.x, z - HIVE.z) < MAX_PATCH_DISTANCE)
      return { x, z, sp: species, q: 0 };
  }
  return null;
}

/** The way to the flower and part of the way home; with a tip only the distance to the place of the tip counts. */
function flowerCost(brain: Brain, flower: Flower): number {
  const { tip } = brain;
  const { rng } = brain.game;
  const { body } = brain.entity;
  const cost =
    Math.hypot(flower.x - body.x, flower.z - body.z) * rng.range(0.6, 1.4) +
    Math.hypot(flower.x - HIVE.x, flower.z - HIVE.z) * 0.3;
  if (!tip) return cost;
  return Math.hypot(flower.x - tip.x, flower.z - tip.z) * rng.range(0.7, 1.3) + (flower.species === tip.sp ? 0 : 200);
}

function flyToFlower(brain: Brain) {
  const { game, entity: bee } = brain;
  const { body, input } = bee;
  const flower = game.world.flowers[brain.target];
  if (!flower) {
    brain.state = 'seek';
    return;
  }
  if (bee.energy < 32 && bee.nectar < 0.1) {
    brain.state = 'home';
    return;
  }
  if (body.mode === Mode.walk) {
    if (body.tag !== Surface.flower) {
      brain.rise();
      return;
    }
    brain.state = 'sip';
    brain.timer = game.rng.range(6, 12);
    brain.stop();
    return;
  }
  const distance = brain.fly(flower.x + flower.nx * 3, flower.y + flower.ny * 3 + 1, flower.z + flower.nz * 3);
  if (distance < 6) input.btn = Button.use;
  if (brain.timer < 0) brain.state = 'seek';
}

function drinkFromFlower(brain: Brain, dt: number, isBadWeather: boolean) {
  const { entity: bee } = brain;
  const { rng } = brain.game;
  const { input } = bee;
  brain.stop();
  input.btn = Button.use;
  if (bee.hint === 0) brain.timer -= dt * 4;
  if (rng.chance(0.08)) {
    const angle = rng.range(0, 6.28);
    input.wx = Math.cos(angle) * 0.5;
    input.wz = Math.sin(angle) * 0.5;
  }
  if (brain.timer >= 0) return;
  brain.visits++;
  const isLoaded = bee.nectar > 0.85 && bee.pollen > 0.3;
  brain.state = isLoaded || brain.visits % 14 === 0 || isBadWeather ? 'home' : 'seek';
  input.btn = Button.up;
  input.wy = 1;
}

// ---- in the hive ----
function storeHarvest(brain: Brain, isBadWeather: boolean) {
  const { entity: bee } = brain;
  if (bee.body.tag !== Surface.comb) {
    brain.state = brain.home ? 'home' : 'start';
    return;
  }
  const isStoring = storeCargo(brain);
  if (isStoring && brain.timer >= 0) return;
  brain.focus = null;
  if (bee.energy < 85) {
    brain.state = 'eat';
    brain.timer = 20;
    return;
  }
  const wantsToDance = bee.site && bee.site.q > 2.5 && !isBadWeather && brain.game.rng.chance(0.4);
  if (wantsToDance) brain.state = 'dance';
  else brain.state = isBadWeather ? 'rest' : 'leave';
  brain.timer = 24;
}

/** Brings the cargo into cells that are already in use, otherwise into clean ones. False if there is nothing to do. */
function storeCargo(brain: Brain): boolean {
  const { entity: bee } = brain;
  const { colony } = brain.game;
  const hasSpace = (cell: number) => (colony.level(cell) < FULL_LEVEL ? 3 : UNSUITABLE);
  if (bee.nectar > 0.03)
    return (
      workOnCells(brain, Hint.storeNectar, Cell.nectar, hasSpace) ||
      workOnCells(brain, Hint.storeNectar, Cell.clean, (cell) => colony.zone[cell]! * 4)
    );
  if (bee.pollen > 0.05)
    return (
      workOnCells(brain, Hint.storePollen, Cell.pollen, hasSpace) ||
      workOnCells(brain, Hint.storePollen, Cell.clean, (cell) => -Math.abs(colony.zone[cell]! - POLLEN_ZONE) * 6)
    );
  return false;
}

function dance(brain: Brain) {
  const { entity: bee } = brain;
  const { body, input, id } = bee;
  if (body.mode === Mode.dance) {
    brain.stop();
    if (brain.timer < 0) input.btn = Button.dance;
    return;
  }
  if (brain.timer < 0 || body.tag !== Surface.comb) {
    brain.state = 'leave';
    bee.site = null;
    return;
  }
  // the dance floor is near the entrance; every bee has its own place there
  const y = brain.game.world.hiveY + 6 + (id % 5) * 2 - body.y;
  const z = HIVE.z + 5 - (id % 3) * 4 - body.z;
  const distance = Math.hypot(y, z) || 1;
  if (distance > 1.2) {
    input.btn = 0;
    input.wx = 0;
    input.wy = y / distance;
    input.wz = z / distance;
    return;
  }
  brain.stop();
  if (brain.thoughts % 2) input.btn = Button.dance;
  brain.timer = Math.min(brain.timer, 16);
}

function rest(brain: Brain, isBadWeather: boolean) {
  const { game, entity: bee } = brain;
  const { body } = bee;
  if (body.tag !== Surface.comb || body.mode !== Mode.walk) {
    brain.landOnComb(brain.side, game.world.hiveY + 8, HIVE.z + (bee.id % 9) - 4);
    return;
  }
  sleepOrShiver(brain);
  if (brain.timer >= 0) return;
  brain.timer = game.rng.range(8, 20);
  if (isBadWeather) return;
  brain.state = bee.nectar > 0.1 ? 'store' : 'leave';
  if (bee.act === Act.sleep) bee.setAct(Act.none);
}

function leave(brain: Brain) {
  const { body } = brain.entity;
  brain.focus = null;
  if (brain.leaveHive()) {
    brain.state = 'seek';
    brain.visits = 0;
  } else if (brain.timer < -20) {
    // it does not find the way out: put it in front of the entrance
    brain.timer = 0;
    body.x = HIVE.x;
    body.y = brain.game.world.hiveY + HIVE.mouthY;
    body.z = HIVE.z + 90;
    body.mode = Mode.fly;
  }
}
