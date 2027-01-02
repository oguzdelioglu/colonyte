// A bee that has not come home. Too weak to fly, she sits on top of something that stands out of the grass and is seen from
// afar: on a stone, or in an adventure on the fallen log in front of the hive.
import { Mode } from '../../shared/actions.ts';
import { Kind, MOVE } from '../../shared/constants.ts';
import { Surface } from '../../shared/world.ts';
import { Brain } from '../bots.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { dropToGround } from '../wild/placement.ts';

/** Where she sits: the point on the ground plan, what is there, and where her head points to. */
interface Seat {
  x: number;
  z: number;
  surface: number;
  hx: number;
  hz: number;
}

/** The middle of the log, relative to the entrance, and its direction: [sideways, forward]. */
const LOG = { middle: [0.1, 688.2], along: [0.128, -0.992] } as const;
/** The search for the surface begins so far above the ground, in cm. */
const LIFT = 40;
/** When several pairs look for her at the same time, each finds its own one, so far from the middle of the log, in cm. */
const PLACES = [0, 10, -10, 20, -20] as const;
/** She is as old as bees are that gather, in bee days. */
const AGE = 24;
/** So long she stays when the two have left her, in seconds. */
const STAYS = 60;
const STRENGTH = { weak: { energy: 8, heat: 20 }, well: { energy: 95, heat: 37 } } as const;

const isLost = ({ bot, gone }: Entity) => !gone && bot?.role === 'lost';

/** The one of an adventure, who waits on the log. The one that others have left is taken over. */
export function findLostBee(game: Game): Entity {
  const others = game.entities.filter((entity) => isLost(entity) && !entity.bot!.scene);
  const left = others.find(({ bot }) => Number.isFinite(bot!.timer));
  const bee = left ?? loseBee(game, seatOnLog(game, PLACES[others.length % PLACES.length]!));
  bee.bot!.timer = Number.POSITIVE_INFINITY;
  return bee;
}

function seatOnLog({ world }: Game, offset: number): Seat {
  const [entranceX, , entranceZ] = world.gate(0);
  const [hx, hz] = LOG.along;
  const x = entranceX + LOG.middle[0] + hx * offset;
  const z = entranceZ + LOG.middle[1] + hz * offset;
  return { x, z, surface: Surface.wood, hx, hz };
}

/** She waits until somebody comes, and stays until `leaveBehind`. */
export function loseBee(game: Game, { x, z, surface, hx, hz }: Seat): Entity {
  const [, y] = dropToGround(game.world, x, z, MOVE[Kind.bee]!.stand, LIFT);
  const bee = game.spawn(Kind.bee);
  const brain = new Brain(game, bee, 'lost');
  Object.assign(brain, { state: 'weak', timer: Number.POSITIVE_INFINITY });
  Object.assign(bee, { bot: brain, isGuest: true, age: AGE, ...STRENGTH.weak });
  Object.assign(bee.body, { x, y, z, nx: 0, ny: 1, nz: 0, hx, hy: 0, hz, mode: Mode.walk, tag: surface });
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
