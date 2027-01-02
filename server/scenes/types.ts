// What all livelier tasks have in common. Each kind is a class of its own in this folder, see shared/scenes.ts for the
// rules. How far it is done says the duty of whoever has it, so that a scene can begin in the middle: after a lost
// connection, or when somebody goes on without the others.
import type { SceneEvent, ScenePart, SceneTask } from '../../shared/scenes.ts';
import { type At, type Duty, stepsDone } from '../duty/types.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** Instead of the number of a cell: none of them counts, and no work in the cells is offered. */
export const NO_CELL = -1;

/** What one of the workers has to do right now. */
export interface Assignment {
  part: ScenePart;
  /** where, unless the page knows it: the hive, a flower */
  at?: At;
  /** the being it is about */
  foe?: Entity;
  /** everyone who waits until somebody looks after them: the page marks them */
  guests?: readonly Entity[];
  /** the only cell of the comb that counts. Nobody else touches it meanwhile */
  cell?: number;
  /** the threads of a web that have been cut already, by their numbers */
  cut?: readonly number[];
  /** seconds that are left for this step, if they are not the same for everybody */
  ttl?: number;
}

/** What a scene is made of: its number, and the work that it belongs to. */
export interface Setting {
  game: Game;
  id: number;
  duty: Duty;
  /** whoever has it first */
  worker: Entity;
}

export abstract class Scene {
  abstract readonly k: SceneTask;
  readonly id: number;
  /** Whoever is at it right now. Nobody, while all of them have something more urgent to do. */
  workers: readonly Entity[];
  /** Somebody still has it, even if something else comes first at the moment. */
  isWanted = true;
  /** It can be finished. Otherwise everyone gets other work. */
  isPossible = true;
  /** Seconds that are left for all of them, when the page has to show that. */
  ttl: number | undefined;
  protected readonly game: Game;

  constructor({ game, id, worker }: Setting) {
    this.game = game;
    this.id = id;
    this.workers = [worker];
  }

  abstract partOf(worker: Entity): Assignment;

  /** In every tick, as long as somebody is at it. */
  step() {}
  /** Once per second. False: it has become impossible. */
  review(): boolean {
    return true;
  }
  /** Somebody has done something that the game counts. */
  onDeed(_worker: Entity, _deed: string, _amount: number) {}
  /** It is over, whether it was finished or not: what belongs only to this scene goes away. */
  end() {}

  /** How many steps of the goal are done. */
  protected get done(): number {
    const [worker] = this.workers;
    return worker?.duty ? stepsDone(worker.duty) : 0;
  }

  protected count(worker: Entity, amount = 1) {
    this.game.count(worker, this.k, amount);
  }

  /** `s`: seconds, `n`: a number, `id`: the being it is about. */
  protected tell(e: SceneEvent, about: { s?: number; n?: number; id?: number } = {}) {
    for (const { client } of this.workers) client?.event({ t: 'scene', e, ...about });
  }
}
