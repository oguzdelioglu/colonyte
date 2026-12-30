// The wax moth: walks about on the comb and soils the cells it touches with its web.
import { Act } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { MOVE } from '../../shared/constants.ts';
import { COMB, HIVE } from '../../shared/world.ts';
import type { Wild } from '../wild.ts';
import type { Beast } from './beast.ts';
import { crawl, standStill } from './movement.ts';
import { isPlayerNear } from './placement.ts';

/** The moth leaves after this time once no player is close, and in any case after the longer one (s). */
const VISIT_SECONDS = 130;
const MAX_VISIT_SECONDS = 170;
/** How long it works on a cell until the cell is dirty (s). */
const SOILING_SECONDS = 3;

export function crawlLikeMoth(wild: Wild, beast: Beast, dt: number) {
  const { game } = wild;
  const { x, y, z } = beast.animal.body;
  beast.phase += dt;
  if (beast.phase > VISIT_SECONDS || game.sky.night < 0.2) {
    if (!isPlayerNear(game, x, y, z, 12) || beast.phase > MAX_VISIT_SECONDS) wild.remove(beast);
    return;
  }
  if (beast.seat < 0 || beast.stateTimeLeft <= 0 || beast.state === 'rest') chooseCell(wild, beast);
  else visitCell(wild, beast, dt);
}

export function onMothHurt(beast: Beast) {
  beast.state = 'rest';
  beast.progress = 0;
}

function chooseCell(wild: Wild, beast: Beast) {
  const { world, rng } = wild.game;
  const { body } = beast.animal;
  const comb = body.ref >= 0 ? body.ref : Math.round((body.x - HIVE.x) / COMB.gap) + 1;
  const cell = world.nearestCell(comb, body.nx, body.y + rng.range(-11, 11), body.z + rng.range(-11, 11));
  if (cell < 0) return;
  beast.seat = cell;
  beast.state = 'go';
  beast.stateTimeLeft = 14;
}

function visitCell(wild: Wild, beast: Beast, dt: number) {
  const { world, colony } = wild.game;
  const { animal } = beast;
  const [x, y, z, outward] = world.cell(beast.seat);
  const speed = beast.spec.speed * (beast.angerLeft > 0 ? 2.2 : 0.8);
  const distance = crawl(world, animal, x! + outward! * MOVE[animal.kind]!.stand, y!, z!, speed, dt);
  if (distance >= 0.7) return;
  standStill(animal.body);
  if (animal.act !== Act.clean) animal.setAct(Act.clean, 3);
  beast.progress += dt;
  if (beast.progress <= SOILING_SECONDS) return;
  beast.progress = 0;
  beast.state = 'rest';
  animal.setAct(Act.none);
  const content = colony.type(beast.seat);
  if (content === Cell.clean || content === Cell.pollen || content === Cell.nectar || content === Cell.honey)
    colony.set(beast.seat, Cell.dirty, 0);
}
