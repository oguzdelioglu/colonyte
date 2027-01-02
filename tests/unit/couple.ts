// Two players of one party who do something together: shared by the tests of the tasks for two and of the contests.
import assert from 'node:assert/strict';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Mode } from '../../shared/actions.ts';
import { type Adventure, chapterOf, type Tale } from '../../shared/adventures.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { CARRY, JOINT_PARTS, type JointTask, type Possibilities } from '../../shared/joint.ts';
import { loadHandle } from '../../shared/rings.ts';
import { REWARDS } from '../../shared/rules.ts';
import { Hit } from '../../shared/world.ts';
import {
  advance,
  createGame,
  type GameSetup,
  joinAsPair,
  makeExperienced,
  type Player,
  placeInAir,
  standOnFlower,
} from './helpers.ts';

/** An open, flat spot in the meadow. */
export const MEADOW = { x: 160, y: 90, z: -330 };
export interface Couple {
  game: Game;
  ada: Player;
  bora: Player;
  both: [Player, Player];
}

/** Two grown bees (or hornets) of one party who know the lessons. */
export function startCouple(setup: GameSetup = {}, kind: number = Kind.bee): Couple {
  const game = createGame({ bees: 0, ...setup });
  // no event with work of its own
  game.events.next = 1e9;
  const both = joinAsPair(game, kind);
  for (const { entity } of both) {
    if (entity.isBee) game.emerge(entity);
    makeExperienced(entity);
    care(entity);
    entity.age = 22;
    entity.duty = { k: 'visit', goal: 1, n: 0, job: 'forager', step: 99, zone: 4 };
  }
  const [ada, bora] = both;
  return { game, ada, bora, both };
}

export const care = (entity: Entity) => Object.assign(entity, { energy: 90, hp: 100, heat: 37, wet: 0 });
export const caring = ({ both }: Couple) => void both.map(({ entity }) => care(entity));

// ---- movement ----

export type Place = readonly [number, number, number];

/** Flies to a place like a player who looks ahead, and stays there. Returns the distance. */
export function flyTo({ entity, input }: Player, [x, y, z]: Place): number {
  const { body } = entity;
  const way = [x - body.x, y - body.y, z - body.z] as const;
  const distance = Math.hypot(...way) || 1;
  const thrust = Math.min(1, distance / 6);
  input.wx = (way[0] / distance) * thrust;
  input.wy = (way[1] / distance) * thrust;
  input.wz = (way[2] / distance) * thrust;
  input.btn = body.mode === Mode.walk ? Button.up : 0;
  return distance;
}

export const stop = ({ input }: Player) => Object.assign(input, { wx: 0, wy: 0, wz: 0, btn: 0 });

/** Puts a bee on whatever is just below a place. */
export function standOn({ world }: Game, player: Player, [x, y, z]: Place) {
  const ground = new Hit();
  world.nearest(x, y, z, ground);
  const { nx, ny, nz, tag, ref } = ground;
  Object.assign(player.entity.body, { mode: Mode.walk, x, y, z, vx: 0, vy: 0, vz: 0, nx, ny, nz, tag, ref });
  stop(player);
}

/** Both are at the heavy load, each at its end of the twig: they stand there, or hover where there is no ground. */
export function standAtLoad({ game, both }: Couple) {
  both.forEach((player, seat) => {
    const [x, y, z] = loadHandle(game.world, seat as 0 | 1, player.entity.duty!.course);
    standOn(game, player, [x, y + 1, z]);
    if (game.world.nearest(x, y + 1, z, new Hit()).d > 2) placeInAir(player.entity, x, y + 1, z);
  });
}

/** Both fly side by side to where the task sends them, `apart` cm from each other. */
export function flyLoaded({ both }: Couple, apart: number = CARRY.length) {
  both.forEach((player, seat) => {
    const at = player.entity.duty?.at;
    if (at) flyTo(player, [at[0] + (seat ? -0.5 : 0.5) * apart, at[1], at[2]]);
  });
}

// ---- side by side ----

/** Both hover beside each other, `distance` cm apart. `active`: who is at the keys. */
export function playSideBySide(
  { game, both }: Couple,
  seconds: number,
  { distance = 20, active = both as Player[] } = {},
) {
  for (let second = 0; second < seconds; second++) {
    both.forEach((player, index) => {
      placeInAir(player.entity, MEADOW.x + index * distance, MEADOW.y, MEADOW.z);
      care(player.entity);
      player.client.activeAt = active.includes(player) ? game.time : -1000;
    });
    advance(game, 1, both);
  }
}

export const answer = ({ game }: Couple, player: Player, choice: 'yes' | 'no') =>
  game.message(player.client, { t: 'joint', do: choice });
/** `k`: the task that has been chosen. Without it the game chooses. */
export const askFor = ({ game }: Couple, asker: Player, mate: Player, k?: JointTask) =>
  game.message(asker.client, { t: 'joint', do: 'ask', id: mate.entity.id, k });
/** The same with the next chapter of an adventure. */
export const askForTale = ({ game }: Couple, asker: Player, mate: Player, tale: Adventure) =>
  game.message(asker.client, { t: 'joint', do: 'ask', id: mate.entity.id, tale });
/** What the page of a player shows: everything the two could do together, and what stands in the way. */
export function listFor({ game }: Couple, player: Player): Possibilities {
  game.message(player.client, { t: 'joint', do: 'list' });
  return player.lastMessage('joints');
}
/** Both sit at the same screen. */
export function shareScreen({ both }: Couple) {
  for (const { client } of both) client.origin = { ...client.origin, screen: 'screen-of-two' };
}

/** Gives the couple a task; the one it was given to first has the first part, if the task leaves the choice. */
export const begin = (couple: Couple, k: JointTask) => startTask(couple, k);

/** The same with a chapter of an adventure. Returns the name of its task. */
export function beginChapter(couple: Couple, tale: Tale): JointTask {
  const { k } = chapterOf(tale);
  startTask(couple, k, tale);
  for (const { entity } of couple.both) assert.deepEqual(entity.duty!.tale, tale);
  return k;
}

function startTask(couple: Couple, k: JointTask, tale?: Tale) {
  const { game, ada, bora } = couple;
  game.joints.start({ k, tale }, [ada.entity, bora.entity]);
  for (const { entity } of couple.both) {
    assert.equal(entity.duty!.k, k);
    assert.ok((JOINT_PARTS[k] as readonly string[]).includes(entity.duty!.part!));
  }
  assert.deepEqual([ada.entity.duty!.mate, bora.entity.duty!.mate], [bora.entity.id, ada.entity.id]);
}

/** Runs the game until the task is done, and looks at what both have got for it. */
export function playUntilDone(
  couple: Couple,
  k: JointTask,
  act: (second: number, tick: number) => void,
  { seconds = 90, risk = 2 as 1 | 2 | 3 } = {},
) {
  const { game, both } = couple;
  const [ada, bora] = both;
  const before = both.map(({ entity }) => ({ duty: entity.stat.duty ?? 0, back: entity.duty!.back!.k }));
  const points = () => game.bonds.infoOf(ada.account, bora.account);
  const { tasks } = points();
  let tick = 0;
  const passed = advance(game, seconds, both, (elapsed) => {
    act(elapsed, tick++);
    return ada.entity.duty?.k !== k;
  });
  assert.ok(passed < seconds, `${k}: not finished, ${JSON.stringify(ada.entity.duty)}`);
  // the messages go out with the next tick
  advance(game, 0.1, both);
  both.forEach((player, index) => {
    const { entity } = player;
    assert.equal(entity.stat.duty, before[index]!.duty + 1, `${k}: counted once for ${entity.name}`);
    assert.equal(entity.duty!.k, before[index]!.back, 'the work from before goes on');
    const done = player.messages('done').find((message) => message.k === k);
    assert.ok(done, 'both are told');
    assert.equal(done.by, both[1 - index]!.entity.name);
    assert.ok(done.xp >= REWARDS[risk].xp);
  });
  assert.equal(points().tasks, tasks + 1);
  return passed;
}

/** The parts that a player was given during the task, without repetitions. `except`: one that does not matter. */
export function partsOf(player: Player, k: JointTask, except?: string): string[] {
  const duties = player.messages('duty').filter((duty) => duty.k === k && duty.part !== except);
  const parts = duties.map(({ part }) => part);
  return parts.filter((part, index) => part !== parts[index - 1]);
}

/** Flowers with nectar and pollen that stand close together. */
export function findFlowers({ world, flora }: Game) {
  const isFull = ({ id, species }: { id: number; species: number }) => world.open[species] && flora.nectar[id]! > 0.4;
  return world.flowers.filter((flower) => isFull(flower) && Math.hypot(flower.x - MEADOW.x, flower.z - MEADOW.z) < 500);
}

/** Somebody who goes from flower to flower and drinks. */
export function drinkFrom(game: Game, player: Player, flowers: ReturnType<typeof findFlowers>, tick: number) {
  care(player.entity);
  player.input.btn = Button.use;
  if (tick % 45 === 0) standOnFlower(player.entity, flowers[(tick / 45) % flowers.length]!);
  // a new flower needs a new press
  if (tick % 45 < 2) player.input.btn = 0;
  assert.ok(game.world.flowers.length);
}
