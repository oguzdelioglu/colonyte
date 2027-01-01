// The queen: walks over the brood nest and lays eggs into clean cells. With a swarm she moves out, see journey.ts.
import { Act, Mode } from '../../shared/actions.ts';
import { Cell, cellSide } from '../../shared/comb.ts';
import { CELLS_PER_SIDE, COMB, HIVE, Surface } from '../../shared/world.ts';
import { UNSUITABLE } from '../colony/cells.ts';
import type { Brain } from './brain.ts';
import { findCell } from './cell-work.ts';

const LAY_SECONDS = 3.4;
/** No eggs from late autumn on (season axis 0..4). */
const LAST_LAYING_SEASON = 2.8;
/** Cells further out than this do not belong to the brood nest (see nestZone). */
const BROOD_NEST_EDGE = 0.95;

/** The cell in the middle of the brood nest, for a queen that finds no clean one. */
const NEST_CENTRE = 2 * CELLS_PER_SIDE + 40 * COMB.cols + 30;
/** The side of the comb on which she lives. */
const QUEEN_SIDE = 2;
/** On the way back from a swarm she gives up after so long without getting ahead, and is simply there (s). */
const LOST_SECONDS = 9;

const cellPosition: number[] = [];

export function ruleAsQueen(brain: Brain, dt: number) {
  const { game, entity: queen } = brain;
  const { colony } = game;
  const { body, input } = queen;
  if (brain.journey) {
    brain.journey.follow(brain, dt);
    return;
  }
  if (brain.isReturning) {
    const isHome = brain.landOnComb(QUEEN_SIDE, game.world.hiveY + 4, HIVE.z);
    if (isHome || brain.stuckTime > LOST_SECONDS) brain.isReturning = false;
    return;
  }
  if (body.tag !== Surface.comb || body.mode !== Mode.walk) {
    returnToBroodNest(brain);
    return;
  }
  if (brain.state === 'lay') {
    layEgg(brain);
    return;
  }
  if (brain.target < 0 || colony.type(brain.target) !== Cell.clean) {
    brain.side = body.nx > 0 ? 3 : 2;
    brain.target = findCell(brain, Cell.clean, (cell) => broodNestScore(colony.zone[cell]!), 80);
    if (brain.target < 0) {
      brain.wander();
      return;
    }
  }
  const distance = brain.walkToCell(brain.target);
  input.wy *= 0.8;
  input.wz *= 0.8;
  if (distance >= 0.4) return;
  if (game.sky.calendar.season < LAST_LAYING_SEASON) {
    brain.state = 'lay';
    // whoever is well fed lays faster
    brain.timer = LAY_SECONDS / (0.5 + colony.queenCare);
    queen.setAct(Act.lay);
  } else brain.target = -1;
}

const broodNestScore = (zone: number) => (zone < BROOD_NEST_EDGE ? -zone * 3 : UNSUITABLE);

function returnToBroodNest(brain: Brain) {
  const { game, entity: queen } = brain;
  const { colony } = game;
  queen.body.mode = Mode.walk;
  const cleanCell = colony.pick(Cell.clean, 60, (i) => (cellSide(i) === QUEEN_SIDE ? -colony.zone[i]! : UNSUITABLE));
  game.stand(queen, game.world.cell(cleanCell >= 0 ? cleanCell : NEST_CENTRE, cellPosition));
}

function layEgg(brain: Brain) {
  const { colony } = brain.game;
  brain.stop();
  if (brain.timer >= 0) return;
  if (colony.type(brain.target) === Cell.clean) colony.set(brain.target, Cell.egg, 0);
  brain.entity.setAct(Act.none);
  brain.state = 'roam';
  brain.target = -1;
}
