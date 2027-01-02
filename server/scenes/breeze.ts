// Fresh air: the bee stands in the entrance and beats its wings in time. Only a beat that is released in the bright zone
// counts, and every one is faster than the one before. It is the duet of two bees for everybody else.
import { standsAtMouth } from '../acts/choice.ts';
import { boardPlace } from '../duty/places.ts';
import type { Entity } from '../entity.ts';
import { type Assignment, Scene } from './types.ts';

export class Breeze extends Scene {
  readonly k = 'breeze';

  override onDeed(worker: Entity, deed: string) {
    if (deed !== 'beat' && deed !== 'offbeat') return;
    const isHit = deed === 'beat';
    this.tell(isHit ? 'beat' : 'missed', { id: worker.id, n: this.done + Number(isHit) });
    if (isHit) this.count(worker);
  }

  partOf(worker: Entity): Assignment {
    return standsAtMouth(this.game, worker) ? { part: 'beat' } : { part: 'stand', at: boardPlace(this.game) };
  }
}
