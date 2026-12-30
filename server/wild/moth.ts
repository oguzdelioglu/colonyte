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
  const { g: game } = wild;
  const { x, y, z } = beast.e.body;
  beast.a += dt;
  if (beast.a > VISIT_SECONDS || game.sky.night < 0.2) {
    if (!isPlayerNear(game, x, y, z, 12) || beast.a > MAX_VISIT_SECONDS) wild.remove(beast);
    return;
  }
  if (beast.ref < 0 || beast.t <= 0 || beast.st === 'rest') chooseCell(wild, beast);
  else visitCell(wild, beast, dt);
}

export function onMothHurt(beast: Beast) {
  beast.st = 'rest';
  beast.hot = 0;
}

function chooseCell(wild: Wild, beast: Beast) {
  const { world, rng } = wild.g;
  const { body } = beast.e;
  const comb = body.ref >= 0 ? body.ref : Math.round((body.x - HIVE.x) / COMB.gap) + 1;
  const cell = world.cellAt(comb, body.nx, body.y + rng.range(-11, 11), body.z + rng.range(-11, 11));
  if (cell < 0) return;
  beast.ref = cell;
  beast.st = 'go';
  beast.t = 14;
}

function visitCell(wild: Wild, beast: Beast, dt: number) {
  const { world, colony } = wild.g;
  const { e: animal } = beast;
  const [x, y, z, outward] = world.cell(beast.ref);
  const speed = beast.s.speed * (beast.mad > 0 ? 2.2 : 0.8);
  const distance = crawl(world, animal, x! + outward! * MOVE[animal.kind]!.stand, y!, z!, speed, dt);
  if (distance >= 0.7) return;
  standStill(animal.body);
  if (animal.act !== Act.clean) animal.setAct(Act.clean, 3);
  beast.hot += dt;
  if (beast.hot <= SOILING_SECONDS) return;
  beast.hot = 0;
  beast.st = 'rest';
  animal.setAct(Act.none);
  const content = colony.type(beast.ref);
  if (content === Cell.clean || content === Cell.pollen || content === Cell.nectar || content === Cell.honey)
    colony.set(beast.ref, Cell.dirty, 0);
}
