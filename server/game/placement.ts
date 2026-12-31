// Puts a being at a place in the world: on the comb, in a cell or in the nest of the hornets.
import { Hint, Mode } from '../../shared/actions.ts';
import { cellSide } from '../../shared/comb.ts';
import { Kind, MOVE } from '../../shared/constants.ts';
import { CRADLE_DEPTH, hatchPose } from '../../shared/hatching.ts';
import { CELLS_PER_SIDE, COMB, HIVE, Hit, NEST, Surface } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** Sides of the combs in the middle of the hive, with the inner ones twice. */
const COMMON_SIDES = [1, 2, 2, 3, 3, 4];

/** This far in front of the entrance the landing board is wide enough to stand on, in cm. */
const LANDING_BOARD = 6;

const ground = new Hit();

/** Stands a being on the surface of the comb. `cell`: x, y, z and the direction of the opening, from world.cell. */
export function standOnCell(entity: Entity, cell: number[]) {
  const [x, y, z, outward] = cell as [number, number, number, number];
  Object.assign(entity.body, {
    mode: Mode.walk,
    x: x + outward * MOVE[entity.kind]!.stand,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    nx: outward,
    ny: 0,
    nz: 0,
    hx: 0,
    hy: 1,
    hz: 0,
    tag: Surface.comb,
    ref: Math.round((x - outward * COMB.halfT - HIVE.x) / COMB.gap) + 1,
    air: 0,
    swim: 0,
  });
  entity.inside = 1;
}

/** Stands a being on a random cell, away from the edges of the comb. */
export function placeOnComb({ rng, world }: Game, entity: Entity, side = rng.pick(COMMON_SIDES)) {
  const row = 24 + rng.int(48);
  const column = 8 + rng.int(44);
  standOnCell(entity, world.cell(side * CELLS_PER_SIDE + row * COMB.cols + column));
}

/** Puts an unborn bee into its cell. */
export function placeInCell({ world }: Game, bee: Entity, cell: number) {
  const [x, y, z, outward] = world.cell(cell) as [number, number, number, number];
  bee.cell = cell;
  Object.assign(bee.body, {
    mode: Mode.cell,
    x: x + outward * CRADLE_DEPTH,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    hx: outward,
    hy: 0,
    hz: 0,
    tag: Surface.comb,
    ref: cellSide(cell) >> 1,
  });
  bee.inside = 1;
  // the page needs the cell from the first moment on
  bee.hint = Hint.emerge;
  bee.hintTarget = cell;
}

/** Moves a bee that leaves its cell along its way to the comb. */
export function climbOutOfCell({ world }: Game, bee: Entity, progress = bee.work) {
  hatchPose(world.cell(bee.cell), progress, MOVE[bee.kind]!.stand, bee.body);
}

/** Stands a bee where its way out of the cell ends. */
export function stepOntoComb(game: Game, bee: Entity) {
  standOnCell(bee, game.world.cell(bee.cell));
  climbOutOfCell(game, bee, 1);
}

/** Stands a bee on the landing board in front of the entrance, with the meadow ahead. */
export function placeAtEntrance({ rng, world }: Game, bee: Entity) {
  const { body } = bee;
  const [x, y, z] = world.gate(LANDING_BOARD);
  Object.assign(body, { mode: Mode.fly, x: x + rng.range(-3, 3), y, z, vx: 0, vy: 0, vz: 0, hx: 0, hy: 0, hz: 1 });
  world.nearest(body.x, body.y, body.z, ground);
  const { d, nx, ny, nz, tag, ref } = ground;
  const drop = d - MOVE[bee.kind]!.stand;
  Object.assign(body, {
    mode: Mode.walk,
    x: body.x - nx * drop,
    y: body.y - ny * drop,
    z: body.z - nz * drop,
    nx,
    ny,
    nz,
    tag,
    ref,
    air: 0,
    swim: 0,
  });
  bee.inside = world.inHive(body.x, body.y, body.z);
}

export function placeInNest({ rng, world }: Game, hornet: Entity) {
  const { body } = hornet;
  Object.assign(body, {
    mode: Mode.walk,
    x: NEST.x + NEST.ax * -14 + rng.range(-5, 5),
    z: NEST.z + NEST.az * -14 + rng.range(-4, 4),
    y: world.nestY + 11,
    vx: 0,
    vy: 0,
    vz: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    hx: NEST.ax,
    hy: 0,
    hz: NEST.az,
    air: 0,
  });
  world.nearest(body.x, body.y, body.z, ground);
  body.y += MOVE[Kind.hornet]!.stand - ground.d;
  hornet.inside = 1;
}
