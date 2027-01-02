// The lost bee of an adventure, and the place where the two find her: a fallen log in front of the hive, which stands out of
// the grass and is seen from afar.
import { Mode } from '../../shared/actions.ts';
import { Kind, MOVE } from '../../shared/constants.ts';
import { Surface } from '../../shared/world.ts';
import { Brain } from '../bots.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { dropToGround } from '../wild/placement.ts';

/** The middle of the log, relative to the entrance, and its direction: [sideways, forward]. */
const LOG = { middle: [0.1, 688.2], along: [0.128, -0.992] } as const;
/** The search for the surface begins so far above the ground, in cm. */
const LIFT = 20;
/** When several pairs look for her at the same time, each finds its own one, so far from the middle of the log, in cm. */
const PLACES = [0, 10, -10, 20, -20] as const;
/** She is as old as bees are that gather, in bee days. */
const AGE = 24;
/** So long she stays when the two have left her, in seconds. */
const STAYS = 60;
const STRENGTH = { weak: { energy: 8, heat: 20 }, well: { energy: 95, heat: 37 } } as const;

const isLost = ({ bot, gone }: Entity) => !gone && bot?.role === 'lost';

/** One that waits there. The one that others have left is taken over. */
export function findLostBee(game: Game): Entity {
  const others = game.entities.filter(isLost);
  const left = others.find(({ bot }) => Number.isFinite(bot!.timer));
  const bee = left ?? create(game, PLACES[others.length % PLACES.length]!);
  bee.bot!.timer = Number.POSITIVE_INFINITY;
  return bee;
}

function create(game: Game, offset: number): Entity {
  const { world } = game;
  const [entranceX, , entranceZ] = world.gate(0);
  const x = entranceX + LOG.middle[0] + LOG.along[0] * offset;
  const z = entranceZ + LOG.middle[1] + LOG.along[1] * offset;
  const [, y] = dropToGround(world, x, z, MOVE[Kind.bee]!.stand, LIFT);
  const bee = game.spawn(Kind.bee);
  const brain = new Brain(game, bee, 'lost');
  brain.state = 'weak';
  Object.assign(bee, { bot: brain, isFledgling: true, age: AGE, ...STRENGTH.weak });
  const [hx, hz] = LOG.along;
  Object.assign(bee.body, { x, y, z, nx: 0, ny: 1, nz: 0, hx, hy: 0, hz, mode: Mode.walk, tag: Surface.wood });
  return bee;
}

/** She has recovered, but does not find home alone. */
export function recover(bee: Entity) {
  if (bee.bot) bee.bot.state = 'well';
  Object.assign(bee, STRENGTH.well);
}

/** Nobody looks after her right now. */
export function leaveBehind(bee: Entity) {
  if (isLost(bee)) bee.bot!.timer = STAYS;
}
