// Hungry larvae: each bee looks for the hungriest larva on the comb around it, and only the smell leads there. Once it is
// fed, the next one calls.
import { cellSide } from '../../shared/comb.ts';
import { CELLS_PER_SIDE } from '../../shared/world.ts';
import { combFace } from '../bots/pilot.ts';
import type { Entity } from '../entity.ts';
import { type Assignment, Scene } from './types.ts';

/** How far away the next one is, from and to, in cm. What comes later counts only when there is none in between. */
const DISTANCES = [
  [8, 16],
  [5, 25],
  [0, 60],
] as const;
/** Time between two looks around, in ticks. */
const LOOK_TICKS = 8;
/** Whoever finds a larva has enough royal jelly for it (0..1). */
const ENOUGH_JELLY = 0.2;
/** Radius of the place, in cm. */
const RADIUS = 2;

interface Larva {
  cell: number;
  /** how full it is */
  level: number;
  distance: number;
}

const place: number[] = [];

export class Hungry extends Scene {
  readonly k = 'hungry';
  /** The larva that each of them is looking for. */
  private readonly larvae = new Map<Entity, number>();

  override step() {
    if (this.game.tick % LOOK_TICKS) return;
    for (const worker of this.workers) if (!this.isLooking(worker)) this.look(worker);
  }

  /** Whether the larva is still hungry, and on the side of the comb on which the bee walks. In the air it does not matter. */
  private isLooking(worker: Entity): boolean {
    const cell = this.larvae.get(worker);
    if (cell === undefined || !this.game.colony.hasHungryLarva(cell)) return false;
    const face = combFace(worker.body);
    return face < 0 || face === cellSide(cell);
  }

  private look(worker: Entity) {
    const cell = this.findLarva(worker);
    if (cell === undefined) {
      this.larvae.delete(worker);
      return;
    }
    this.larvae.set(worker, cell);
    worker.jelly = Math.max(worker.jelly, ENOUGH_JELLY);
  }

  /** The hungriest one at a good distance. */
  private findLarva({ body }: Entity): number | undefined {
    const face = combFace(body);
    if (face < 0) return undefined;
    const { colony, world, rng } = this.game;
    const wanted = new Set(this.larvae.values());
    const larvae: Larva[] = [];
    for (let cell = face * CELLS_PER_SIDE; cell < (face + 1) * CELLS_PER_SIDE; cell++) {
      if (!colony.hasHungryLarva(cell) || wanted.has(cell)) continue;
      world.cell(cell, place);
      const distance = Math.hypot(place[1]! - body.y, place[2]! - body.z);
      larvae.push({ cell, level: colony.level(cell), distance });
    }
    for (const [from, to] of DISTANCES) {
      const there = larvae.filter(({ distance }) => distance >= from && distance <= to);
      const lowest = Math.min(...there.map(({ level }) => level));
      const hungriest = there.filter(({ level }) => level === lowest);
      if (hungriest.length) return rng.pick(hungriest).cell;
    }
    return undefined;
  }

  override onDeed(worker: Entity, deed: string) {
    if (deed !== 'feed' || worker.hintTarget !== this.larvae.get(worker)) return;
    this.look(worker);
    this.count(worker);
  }

  partOf(worker: Entity): Assignment {
    const cell = this.larvae.get(worker);
    if (cell === undefined) return { part: 'brood' };
    const [x, y, z] = this.game.world.cell(cell) as [number, number, number];
    return { part: 'seek', at: [x, y, z, RADIUS], cell };
  }
}
