// A young bee on its first flight. It keeps beside the one it follows, a little ahead, where the player sees it. In a narrow
// place it flies where that one was a moment ago, and when it has strayed it hovers. When the flight is over, it goes home.
import { Mode } from '../../shared/actions.ts';
import { Button, Kind, MOVE } from '../../shared/constants.ts';
import { clamp } from '../../shared/rng.ts';
import { HIVE, Hit, type World } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Brain } from './brain.ts';

type Place = readonly [x: number, y: number, z: number];

export interface Outing {
  /** Null: the flight is over, and it goes home. */
  leader: Entity | null;
  /** its number among those that fly with it: each has a place of its own */
  row: number;
  /** where it has strayed to */
  spot: Place | null;
  /** the hole of its new home. Null: it lives in the hive. */
  home: Place | null;
}

/** The places of the young ones, as the one they follow sees them: to the right, above and ahead, in cm. */
const PLACES = [
  [-4.8, 2.4, 8],
  [5.2, 1.4, 10],
  [-9, 4.6, 13],
  [9.5, 3.6, 8],
] as const;
/** A place needs so much room around it, in cm. Without it they fly in single file. */
const ROOM = 4.5;
/** In single file the first one is so many ticks behind the leader, and each of the others so many behind the one before. */
const DELAY = { first: 8, next: 5 } as const;
/** From here on it flies more slowly, and when it is farther away than this it hurries, in cm. */
const NEAR = 10;
const HURRY_DISTANCE = 16;
/**
 * It heads for where its place will be in so many seconds: by then it is there, and it stays level with the leader, who sees
 * it where it was a moment ago.
 */
const LOOK_AHEAD = NEAR / MOVE[Kind.bee]!.cruise + 0.12;
/** Steeper than this the places do not tilt with the view, in radians. */
const STEEPEST = 0.6;
/** How far it sways from side to side, and up and down, in cm. So that the young ones do not hang in the air. */
const SWAY = { beside: 1.6, behind: 4, hover: 2.5 } as const;
/** Height above a leader who has landed, in cm. */
const ABOVE_LANDED = 9;
/** From here on it flies straight into the hole of its new home, and here it is inside, in cm. */
const HOLE = { ahead: 45, inside: 3.5 } as const;

const surface = new Hit();

export function flyAlong(brain: Brain) {
  const { game, entity: bee, outing } = brain;
  if (!outing?.leader) {
    goHome(brain, outing?.home ?? null);
    return;
  }
  if (!brain.leaveHive()) return;
  if (bee.body.mode === Mode.walk) {
    brain.rise();
    return;
  }
  const { leader, row, spot } = outing;
  const beside = spot ? null : findPlaceBeside(game.world, leader, row);
  const [x, y, z] = spot ?? beside ?? findPlaceBehind(game.tick, leader, row);
  const phase = game.time * 2.3 + bee.id * 1.9;
  let sway: number = SWAY.behind;
  if (spot) sway = SWAY.hover;
  else if (beside) sway = SWAY.beside;
  const distance = brain.fly(
    x + Math.sin(phase) * sway,
    y + Math.sin(phase * 1.3) * sway * 0.6,
    z + Math.cos(phase * 0.8) * sway,
    1,
    !spot,
    NEAR,
  );
  if (distance > HURRY_DISTANCE) bee.input.btn = Button.sprint;
}

/** Null: something is in the way there. */
function findPlaceBeside(world: World, { body, input }: Entity, row: number): Place | null {
  const [aside, above, ahead] = PLACES[row % PLACES.length]!;
  const pitch = clamp(input.pitch, -STEEPEST, STEEPEST);
  const along = ahead * Math.cos(pitch) - above * Math.sin(pitch);
  const height = ahead * Math.sin(pitch) + above * Math.cos(pitch) + aboveLanded(body);
  const [sin, cos] = [Math.sin(input.yaw), Math.cos(input.yaw)];
  const place: Place = [
    body.x - sin * along + cos * aside + body.vx * LOOK_AHEAD,
    body.y + height + body.vy * LOOK_AHEAD,
    body.z - cos * along - sin * aside + body.vz * LOOK_AHEAD,
  ];
  world.nearest(...place, surface);
  return surface.d > ROOM ? place : null;
}

function findPlaceBehind(tick: number, leader: Entity, row: number): Place {
  const [x, y, z] = leader.positionAt(tick - DELAY.first - row * DELAY.next, tick);
  return [x, y + 1 + aboveLanded(leader.body), z];
}

const aboveLanded = ({ mode }: Entity['body']) => (mode === Mode.walk ? ABOVE_LANDED : 0);

/** Once it is at home, it is nobody's concern any more. */
function goHome(brain: Brain, hole: Place | null) {
  const { game, entity: bee } = brain;
  if (!hole) {
    if (brain.landOnComb(brain.side, game.world.hiveY + 4, HIVE.z)) game.remove(bee);
    return;
  }
  if (bee.body.mode === Mode.walk) {
    brain.rise();
    return;
  }
  const isAhead = bee.distanceSquaredTo({ x: hole[0], y: hole[1], z: hole[2] }) < HOLE.ahead ** 2;
  if (brain.fly(...hole, 1, !isAhead, 10) < HOLE.inside) game.remove(bee);
}
