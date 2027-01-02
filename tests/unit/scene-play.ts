// One player who does a livelier task, or two who share it: for the tests of the scenes.
import assert from 'node:assert/strict';
import { workOf } from '../../server/duty/team.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import type { Scene } from '../../server/scenes/types.ts';
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { REWARDS, type Risk } from '../../shared/rules.ts';
import { SCENE_PARTS, type SceneTask } from '../../shared/scenes.ts';
import { HIVE, Hit } from '../../shared/world.ts';
import { care, MEADOW } from './couple.ts';
import { advance, createGame, type GameSetup, makeExperienced, Player, placeInAir } from './helpers.ts';

process.env.DEV = '1';

export interface Solo {
  game: Game;
  player: Player;
  entity: Entity;
}

/** A grown bee (or a hornet) who knows the lessons, in the meadow, and nothing else is going on. */
export function startSolo(setup: GameSetup = {}, kind: number = Kind.bee): Solo {
  const game = createGame({ bees: 0, ...setup });
  game.events.next = 1e9;
  const player = new Player(game).join({ name: 'Ada', kind });
  settle(game, player.entity);
  return { game, player, entity: player.entity };
}

function settle(game: Game, entity: Entity, index = 0) {
  if (entity.isBee) game.emerge(entity);
  makeExperienced(entity);
  care(entity);
  entity.age = 22;
  placeInAir(entity, MEADOW.x + index * 10, MEADOW.y, MEADOW.z);
}

/** Two bees at one screen, who share their work. */
export function startPair(setup: GameSetup = {}): { game: Game; both: [Player, Player] } {
  const { game, player } = startSolo(setup);
  player.client.origin = { ...player.client.origin, screen: 'screen-of-two' };
  const other = new Player(game);
  other.client.origin = { ...other.client.origin, screen: 'screen-of-two' };
  other.join({ name: 'Bora', beside: player.lastMessage('welcome').inv });
  settle(game, other.entity, 1);
  // the lessons of the second one are over as well
  for (const one of [player, other]) game.message(one.client, { t: 'dev', taught: 1 });
  advance(game, 2, [player, other]);
  return { game, both: [player, other] };
}

/** Gives the task like the menu of a test, and returns its scene. */
export function begin(game: Game, { entity, client }: Player, k: SceneTask): Scene {
  game.message(client, { t: 'dev', duty: k });
  const duty = entity.duty!;
  assert.equal(duty.k, k);
  assert.ok((SCENE_PARTS[k] as readonly string[]).includes(duty.part!), `${k}: ${duty.part}`);
  const scene = sceneOf(game, entity);
  assert.ok(scene);
  return scene;
}

/** The scenes that are going on. */
export const scenesOf = (game: Game): Scene[] => [
  ...(game.scenes as unknown as { scenes: Map<number, Scene> }).scenes.values(),
];
export const sceneOf = (game: Game, entity: Entity) => scenesOf(game).find(({ id }) => id === workOf(entity)?.scene);

/** Runs the game until the task is done, and looks at what the player has got for it. Returns how long it has taken. */
export function playUntilDone(
  { game, player, entity }: Solo,
  k: SceneTask,
  act: (second: number, tick: number) => void,
  { seconds = 90, risk = 1 as Risk } = {},
): number {
  const before = entity.stat.duty ?? 0;
  let tick = 0;
  const passed = advance(game, seconds, [player], (elapsed) => {
    care(entity);
    act(elapsed, tick++);
    return entity.duty?.k !== k;
  });
  assert.ok(passed < seconds, `${k}: not finished, ${JSON.stringify(entity.duty)}`);
  // the messages go out with the next tick
  advance(game, 0.1, [player]);
  assert.equal(entity.stat.duty, before + 1, `${k}: counted once`);
  const done = player.messages('done').find((message) => message.k === k);
  assert.ok(done?.xp >= REWARDS[risk].xp, `${k}: ${JSON.stringify(done)}`);
  return passed;
}

/** The parts that a player was given during the task, without repetitions. */
export function partsOf(player: Player, k: SceneTask): string[] {
  const parts = player.messages('duty').flatMap((duty) => (duty.k === k ? [duty.part] : []));
  return parts.filter((part, index) => part !== parts[index - 1]);
}

/** Stands on the landing board, in front of the entrance. */
export function standOnBoard({ world }: Game, { body }: Entity, sideways = 2.5) {
  const ground = new Hit();
  const [x, y, z] = [HIVE.x + sideways, world.gate(0)[1] - 5, world.gate(5)[2]];
  world.nearest(x, y, z, ground);
  const { nx, ny, nz, tag, ref } = ground;
  Object.assign(body, { mode: Mode.walk, x, y, z, vx: 0, vy: 0, vz: 0, nx, ny, nz, tag, ref });
}

export const standOnCell = (game: Game, { client }: Player, cell: number) => game.message(client, { t: 'dev', cell });

/** Walks over the comb to a point, and stops when it is within `near` cm. Returns how far away it still is. */
export function walkTo({ entity, input }: Player, [, y, z]: readonly number[], near = 0.7): number {
  const up = y! - entity.body.y;
  const along = z! - entity.body.z;
  const distance = Math.hypot(up, along);
  const isThere = distance < near;
  Object.assign(input, { wx: 0, wy: isThere ? 0 : up / distance, wz: isThere ? 0 : along / distance });
  return distance;
}
