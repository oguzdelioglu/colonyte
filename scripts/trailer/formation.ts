// The scene with the other players: named bees fly together, placed so that nobody covers anybody.
import type { Point } from './cameras.ts';
import type { Actor, Moves } from './cast.ts';
import type { FilmSet } from './set.ts';

/** Direction of the flight. */
export const FORMATION_YAW = 1.3;
/** The player whose page is filmed. */
const PLAYER = 'Mira';

/**
 * Places around the middle of the group: ahead, up, right (cm). They are computed for the path of the camera: no bee and
 * no name covers another one at any time.
 */
const PLACES: Record<'wide' | 'tall', Record<string, Point>> = {
  wide: {
    [PLAYER]: [2.1, -1.5, 0.8],
    Luna: [2.4, -1.5, -1.1],
    Kaan: [-3.5, 1.5, -0.7],
    Zoé: [0.8, 0.8, 4.4],
    Mateo: [-4, 1.6, 1.8],
    Yuki: [-2, -0.3, -0.6],
    Ada: [-1.5, -0.2, 2.2],
    Noah: [2.7, -1.3, 3],
    Elif: [0.4, 0.7, -4.2],
    Sofia: [3.3, -0.9, -2.9],
    Jonas: [-0.8, 1, -2.7],
  },
  tall: {
    [PLAYER]: [1.9, -1.9, -2],
    Luna: [-0.7, -0.7, 2.9],
    Kaan: [-1.2, 1.8, -2.7],
    Zoé: [1.9, -1.9, -0.1],
    Mateo: [0.9, -0.1, -2.5],
    Yuki: [-1.7, 1.8, 0.8],
    Ada: [1.6, -2.1, 1.8],
    Noah: [0.1, -0.4, -0.8],
    Elif: [-0.4, -0.5, 1],
    Sofia: [-0.2, 1.8, 2.6],
    Jonas: [-2.1, 2.1, -1.1],
  },
};

/** Everybody carries the same load, so all are equally fast. */
const CONDITION = { age: 22, energy: 95, heat: 36, pollen: 0.6, nectar: 0 };
/** Share of the highest speed at which the group flies: who falls behind can still catch up. */
const CRUISE = 0.85;
/** How strongly everybody steers back to the own place, per cm. */
const STEERING = 0.07;
/** Seconds until all have found their places. */
const GATHERING_SECONDS = 2.4;

const [AHEAD_X, AHEAD_Z] = [-Math.sin(FORMATION_YAW), -Math.cos(FORMATION_YAW)];
/** From ahead, up and right to the axes of the world. */
const inWorld = ([ahead, up, right]: Point): Point => [
  AHEAD_X * ahead - AHEAD_Z * right,
  up,
  AHEAD_Z * ahead + AHEAD_X * right,
];
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const average = (points: Point[]): Point => {
  const [x, y, z] = points.reduce(add, [0, 0, 0]);
  return [x / points.length, y / points.length, z / points.length];
};

/** The players beside the filmed one. They only know where the others are, like birds in a flock. */
class Flock {
  private readonly members: { actor: Actor; place: Point }[];
  private readonly height: number;

  /** @param height of the middle of the group (cm) */
  constructor(actors: Actor[], places: Point[], height: number) {
    this.members = actors.map((actor, index) => ({ actor, place: inWorld(places[index]!) }));
    this.height = height;
    for (const [index, { actor }] of this.members.entries())
      actor.role = (seconds) => this.steer(index, seconds) ?? { x: 0, y: 0, z: 0 };
  }

  private steer(index: number, seconds: number): Moves | null {
    const { actor, place } = this.members[index]!;
    if (!actor.self) return null;
    // where the middle must be, judged by where everybody is
    const middle = average(
      this.members.flatMap(({ actor: { self }, place: [x, y, z] }) =>
        self ? [[self.x - x, self.y - y, self.z - z]] : [],
      ),
    );
    const sway = (speed: number, shift: number) => 0.3 * Math.sin(seconds * speed + index * shift);
    const [toX, toZ] = [
      middle[0] + place[0] + sway(1.7, 2.1) - actor.self.x,
      middle[2] + place[2] + sway(1.3, 1.7) - actor.self.z,
    ];
    const toY = this.height + place[1] + sway(2.1, 2.9) - actor.self.y;
    return {
      x: AHEAD_X * CRUISE + toX * STEERING,
      y: Math.max(-0.4, Math.min(0.4, toY * STEERING * 1.5)),
      z: AHEAD_Z * CRUISE + toZ * STEERING,
      yaw: FORMATION_YAW,
    };
  }
}

/**
 * Runs in the page: the filmed player flies with the group. The page sees the others a little late, so it keeps its
 * place among them as they look here.
 * @param others where the middle of the others belongs, seen from the player: ahead, up, right (cm)
 */
function flyAlong(yaw: number, cruise: number, steering: number, others: Point) {
  const { game } = window as any;
  const { input, predictor, net } = game;
  const [aheadX, aheadZ] = [-Math.sin(yaw), -Math.cos(yaw)];
  const poll = input.poll.bind(input);
  input.poll = (dt: number) => {
    poll(dt);
    const { x, y, z } = predictor.view;
    const seen: Point[] = [];
    for (const [id, remote] of net.remotes) {
      const player = remote.net.kind === 0 && !(remote.net.flags & 1) && game.seen(id);
      if (player) seen.push([player.x - x, player.y - y, player.z - z]);
    }
    /** Steers so that the others get to their place in one direction. */
    const effort = (axis: 0 | 1 | 2, distance: (way: Point) => number) => {
      if (!seen.length) return 0;
      const middle = seen.reduce((sum, way) => sum + distance(way), 0) / seen.length;
      return Math.max(-0.4, Math.min(0.4, (middle - others[axis]) * steering));
    };
    input.yaw = yaw;
    input.pitch = effort(1, ([, up]) => up);
    input.forward = Math.min(1, cruise + effort(0, ([toX, , toZ]) => toX * aheadX + toZ * aheadZ));
    input.right = effort(2, ([toX, , toZ]) => toZ * aheadX - toX * aheadZ);
  };
}

/** Runs in the page: notes in every frame where the names of the players belong. The editor writes them. */
function noteNames(ownName: string) {
  const { game, film } = window as any;
  const abovePlayer = 0.5;
  film.tags = () => {
    const players = [[ownName, game.predictor.view]];
    for (const [id, remote] of game.net.remotes) {
      const seen = remote.net.kind === 0 && !(remote.net.flags & 1) && game.seen(id);
      if (seen) players.push([remote.net.name, seen]);
    }
    return players.flatMap(([name, { x, y, z }]) => {
      const point = game.project(x, y + abovePlayer, z);
      return point ? [[name, point[0] / game.view.w, point[1] / game.view.h, point[2]]] : [];
    });
  };
}

/** The group flies past a place: x, height above the ground, z. */
export async function flyInFormation(set: FilmSet, start: Point) {
  const { [PLAYER]: ownPlace, ...places } = PLACES[set.isTall ? 'tall' : 'wide'] as Record<string, Point>;
  const others = Object.values(places);
  await set.teleport(...start);
  const actors = await set.addActors(Object.keys(places));
  await set.wait(0.6);
  const middle: Point = await set.evaluate('(({x,y,z})=>[x,y,z])(game.predictor.view)');
  for (const [index, actor] of actors.entries())
    actor.command({ set: CONDITION, duty: 'free', tp: add(middle, inWorld(others[index]!)) });
  await set.command({ set: CONDITION, tp: add(middle, inWorld(ownPlace!)) });
  await set.wait(0.2);
  new Flock(actors, others, middle[1]);
  const fromPlayer = average(others).map((value, axis) => value - ownPlace![axis]!);
  const values = [FORMATION_YAW, CRUISE, STEERING, fromPlayer].map((value) => JSON.stringify(value));
  await set.page.evaluate(`(${flyAlong})(${values.join(',')})`);
  await set.page.evaluate(`(${noteNames})('${PLAYER}')`);
  await set.wait(GATHERING_SECONDS);
}
