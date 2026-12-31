// Young bees that leave their cells. The server knows the progress 15 times a second: here the own bee moves along the
// same path in every frame, and the cells of all hatching bees get a hole in their cap.
import { Act, Mode } from '../../../shared/actions.ts';
import { MOVE } from '../../../shared/constants.ts';
import { combIndex, HATCH, hatchDepth, hatchPose, openingAt } from '../../../shared/hatching.ts';
import type { Body } from '../../../shared/move.ts';
import type { SelfState } from '../../../shared/protocol.ts';
import type { World } from '../../../shared/world.ts';
import { damp } from '../engine/math.ts';
import { MAX_OPEN_CELLS } from '../world/comb/shader.ts';
import type { OtherBody } from './others.ts';

/** How fast the shown progress approaches the one of the server. */
const CORRECTION_RATE = 5;

export class Hatching {
  /** Cells with a hole in the cap: number of the cell and size of the hole, 0..1. */
  readonly openCells: [number, number][] = [];
  private readonly world: World;
  private progress = 0;
  private isGoing = false;
  /** Cells of the others by the number of the bee: on its way out a bee steps beside its cell. */
  private readonly cells = new Map<number, number>();

  constructor(world: World) {
    this.world = world;
  }

  /** Puts the drawn body of the player on its way out. */
  update(body: Body, self: SelfState | null, dt: number) {
    this.openCells.length = 0;
    if (!self || body.mode !== Mode.cell || self.mode !== Mode.cell) {
      this.isGoing = false;
      return;
    }
    if (!this.isGoing) this.progress = self.workProgress;
    this.isGoing = true;
    if (self.act === Act.emerge) this.progress += dt / HATCH.seconds;
    this.progress += (self.workProgress - this.progress) * damp(CORRECTION_RATE, dt);
    this.progress = Math.min(1, this.progress);
    const cell = this.world.cell(self.hintTarget);
    hatchPose(cell, this.progress, (MOVE[body.kind] ?? MOVE[0]!).stand, body);
    this.openCells.push([self.hintTarget, openingAt(hatchDepth(body))]);
  }

  /** Opens the cells of the others that hatch nearby. */
  addOthers(others: Iterable<OtherBody>) {
    const { cells } = this;
    for (const { id, state } of others) {
      if (state.mode !== Mode.cell) {
        cells.delete(id);
        continue;
      }
      let cell = cells.get(id);
      if (cell === undefined) {
        cell = this.world.nearestCell(combIndex(state.x), state.hx + state.nx, state.y, state.z);
        cells.set(id, cell);
      }
      if (this.openCells.length < MAX_OPEN_CELLS) this.openCells.push([cell, openingAt(hatchDepth(state))]);
    }
  }
}
