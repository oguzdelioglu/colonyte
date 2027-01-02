// Bees that are only there for a task: foragers who want to get rid of their load, visitors at the entrance, a bee in a web.
// They come from outside and leave again. The colony does not count them, and nobody can touch them.
import { Kind } from '../../shared/constants.ts';
import type { Errand } from '../bots/guest.ts';
import { Brain } from '../bots.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** With so many of them in the world no others are invited. */
const MOST = 48;
/** As old as bees are that fly, in bee days, rested and warm. */
const STRENGTH = { age: 24, energy: 95, heat: 37 } as const;

export const hasRoomForGuests = ({ entities }: Game) => entities.filter(({ isGuest }) => isGuest).length < MOST;

/** `scene`: the number of the one that it comes for. */
export function invite(game: Game, scene: number, [x, y, z]: readonly number[], errand: Errand): Entity {
  const bee = game.spawn(Kind.bee);
  const brain = new Brain(game, bee, 'guest');
  Object.assign(brain, { scene, errand });
  Object.assign(bee, { bot: brain, isGuest: true, ...STRENGTH });
  Object.assign(bee.body, { x, y, z });
  return bee;
}
