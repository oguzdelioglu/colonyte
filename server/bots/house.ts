// Life on the comb: eating, sleeping, and the work of nurses, builders and cleaners.
import { Act, Hint, Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Button } from '../../shared/constants.ts';
import { HIVE, Surface } from '../../shared/world.ts';
import { UNSUITABLE } from '../colony/cells.ts';
import type { Brain } from './brain.ts';
import { workOnCells } from './cell-work.ts';

/** Builders only use wax while the colony has this much honey (cell levels). */
const HONEY_FOR_BUILDING = 12000;
/** Larvae up to this level take food. */
const HUNGRY_LARVA_LEVEL = 11;

export function eatFromComb(brain: Brain) {
  if (!workOnCells(brain, Hint.eat, Cell.honey) && !workOnCells(brain, Hint.eat, Cell.nectar)) brain.wander();
}

/** Sleeps; in the cold it joins the winter cluster and shivers. */
export function sleepOrShiver(brain: Brain) {
  const { game, entity: bee } = brain;
  if (game.sky.temp < 12) {
    joinWinterCluster(brain);
    return;
  }
  brain.stop();
  if (bee.act === Act.none) bee.setAct(Act.sleep);
}

function joinWinterCluster(brain: Brain) {
  const { game, entity: bee } = brain;
  const { body, input } = bee;
  const y = game.world.hiveY + 8 - body.y;
  const z = HIVE.z - body.z;
  const distance = Math.hypot(y, z);
  const ownPlace = 3.5 + (bee.id % 7) * 1.2;
  if (distance > ownPlace) {
    input.btn = 0;
    input.wx = 0;
    input.wy = (y / distance) * 0.5;
    input.wz = (z / distance) * 0.5;
    return;
  }
  brain.stop();
  if (bee.heat < 35) input.btn = Button.warm;
}

export function workIndoors(brain: Brain, isWinter: boolean) {
  const { game, entity: bee } = brain;
  const { body } = bee;
  if (body.mode !== Mode.walk || body.tag !== Surface.comb) {
    brain.landOnComb(brain.side, game.world.hiveY + 10, HIVE.z);
    return;
  }
  if (isWinter) {
    sleepOrShiver(brain);
    return;
  }
  if (brain.timer < 0 && planNextShift(brain)) return;
  if (brain.state === 'idle') {
    brain.wander();
    return;
  }
  if (!doOwnWork(brain) && !workOnCells(brain, Hint.clean, Cell.dirty)) brain.wander();
}

/** Now and then the bee moves to another side of the comb or takes a break. True if it is taking off. */
function planNextShift(brain: Brain): boolean {
  const { rng } = brain.game;
  brain.timer = rng.range(25, 60);
  if (rng.chance(0.18)) {
    brain.side = rng.pick([1, 2, 3, 4]);
    brain.rise();
    return true;
  }
  if (rng.chance(0.15)) {
    brain.state = 'idle';
    brain.timer = rng.range(3, 8);
  } else brain.state = 'work';
  brain.focus = null;
  return false;
}

/** The work of the role; false if there is none (cleaners always clean). */
function doOwnWork(brain: Brain): boolean {
  if (brain.role === 'nurse') return nurse(brain);
  if (brain.role === 'builder') return build(brain);
  return false;
}

function nurse(brain: Brain): boolean {
  const { colony } = brain.game;
  if (brain.entity.jelly < 0.12) return workOnCells(brain, Hint.eatPollen, Cell.pollen);
  return workOnCells(brain, Hint.feedLarva, Cell.larva, (cell) => {
    const level = colony.level(cell);
    return level <= HUNGRY_LARVA_LEVEL ? (HUNGRY_LARVA_LEVEL - level) * 0.8 : UNSUITABLE;
  });
}

function build(brain: Brain): boolean {
  const { colony } = brain.game;
  const canBuild = brain.entity.wax > 0.08 && colony.honey > HONEY_FOR_BUILDING;
  if (canBuild && workOnCells(brain, Hint.build, Cell.none, (cell) => (colony.frontier(cell) ? 5 : UNSUITABLE)))
    return true;
  return workOnCells(brain, Hint.ripen, Cell.nectar, (cell) => (colony.level(cell) >= 8 ? 4 : UNSUITABLE));
}
