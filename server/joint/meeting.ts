// Where two players begin something that needs room: where they are, when they are out in the open and near each other,
// otherwise in front of their home.
import { TOGETHER } from '../../shared/bond.ts';
import { CONTEST } from '../../shared/joint.ts';
import { Hit, NEST, type World } from '../../shared/world.ts';
import type { At } from '../duty/types.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { isHome, middleOf, type Pair } from './types.ts';

/** Height above the ground, and the room around it, in cm. */
const HEIGHT = 45;
const ROOM = 16;
/** Distance from the own home, in cm. */
const FROM_HIVE = 96;
const FROM_NEST = NEST.half + 70;

const surface = new Hit();

const aboveGround = (world: World, x: number, y: number, z: number): At => [
  x,
  Math.max(y, world.height(x, z) + HEIGHT),
  z,
  CONTEST.start,
];

function inFrontOfHome(world: World, { isHornet }: Entity): At {
  if (!isHornet) return aboveGround(world, ...world.gate(FROM_HIVE));
  return aboveGround(world, NEST.x + NEST.ax * FROM_NEST, world.nestY, NEST.z + NEST.az * FROM_NEST);
}

export function meetingPoint({ world }: Game, pair: Pair): At {
  const [one, two] = pair;
  const areApart = isHome(one) || isHome(two) || one.distanceSquaredTo(two.body) > TOGETHER * TOGETHER;
  if (areApart) return inFrontOfHome(world, one);
  const middle = middleOf(pair);
  const place = aboveGround(world, middle.x, middle.y, middle.z);
  const [x, y, z] = place;
  return world.nearest(x, y, z, surface).d > ROOM ? place : inFrontOfHome(world, one);
}
