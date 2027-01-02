// Commands for tests: teleporting and changing the state of the world. They work only with DEV=1.
import { Act, Mode } from '../../shared/actions.ts';
import { ADVENTURE_NAMES, type Tale } from '../../shared/adventures.ts';
import { Cell } from '../../shared/comb.ts';
import { Kind } from '../../shared/constants.ts';
import { GOAL_KINDS } from '../../shared/goals.ts';
import { isJointTask } from '../../shared/joint.ts';
import type { EventKind } from '../../shared/notebook.ts';
import { COMB } from '../../shared/world.ts';
import { FULL_LEVEL } from '../colony/cells.ts';
import { clingTo } from '../combat/ball.ts';
import { markLessonsFinished } from '../duty/lessons.ts';
import { force, nextDuty, offer } from '../duty.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { choiceOf } from '../joint/kinds.ts';
import { earn } from '../perks.ts';
import { currentWeek } from '../ranking.ts';
import { countGoal } from './goals.ts';
import type { ClientMessage } from './messages.ts';
import { provoke } from './newcomers.ts';

type Offset = [number, number, number];

interface DevCommand {
  /** teleports to a position, in this mode of movement */
  tp?: Offset;
  mode?: number;
  /** overwrites fields of the player's bee */
  set?: Partial<Entity>;
  /** shifts the clock of the game, in seconds */
  offset?: number;
  /** fixes the weather */
  wx?: string;
  /** stands on this cell */
  cell?: number;
  /** dies of this cause */
  kill?: string;
  /** loses this much health */
  hurt?: number;
  /** kills the nearest animal of this kind */
  slay?: number;
  offer?: unknown;
  perk?: unknown;
  /** earns this much experience as a forager */
  gain?: number;
  event?: EventKind;
  /** adds an animal of this kind in a zone, or at a distance from the player */
  beast?: number;
  zone?: number;
  at?: Offset;
  ref?: number;
  /** the player knows the lessons of this side */
  taught?: unknown;
  /** gives the named duty, or the next one */
  duty?: unknown;
  /** gives a task for two to the player and the nearest member of the party */
  joint?: unknown;
  /** the same with a chapter of an adventure, counted from 0 */
  tale?: Tale;
  /** so many seconds are left of the contest of the two */
  left?: number;
  /** adds this many points to the bond of the two */
  bond?: number;
  /** the two have been together for so many seconds more */
  beside?: number;
  /** adds this many points to the family */
  family?: number;
  /** the player has done what one of the goals of the week asks for, this many times */
  goal?: string;
  /** the same for a task: the name of what is counted, for example "flowers" */
  deed?: string;
  /** accepts the rules of the chat at this age */
  chat?: number;
  times?: number;
  /** adds a hornet at a distance from the player, which stands still or hunts the player */
  hornet?: Offset;
  /** the same with a robber bee */
  robber?: Offset;
  /** removes all hornets and robber bees that are not players */
  clear?: unknown;
  still?: unknown;
  /** this many bees hold on to the nearest hornet */
  ball?: number;
  chase?: number;
  /** starts spraying the garden */
  spray?: unknown;
  /** changes the state of the colony */
  hive?: HiveChange;
  /** brings this much prey to the nest of the hornets */
  prey?: number;
  /** ends the week of the league or the year of the colony now */
  end?: unknown;
}

interface HiveChange {
  /** 0..1: how much it wants to swarm. From 0.4 on it raises young queens. */
  mood?: number;
  /** 0..1: how far the young queens are */
  growth?: number;
  /** 0..1: snow in the entrance */
  snow?: number;
  /** breaks this many cells around the one with this number */
  worn?: number;
  around?: number;
  /** a bee strays from the cluster */
  numb?: unknown;
  /** the queen dies */
  orphaned?: unknown;
}

export function runDevCommand(game: Game, entity: Entity, message: ClientMessage) {
  const command = message as DevCommand;
  if (command.tp) teleport(entity, command.tp, command.mode ?? Mode.fly);
  if (command.set) Object.assign(entity, command.set);
  if (command.offset !== undefined) game.offset = Number(command.offset);
  if (command.wx !== undefined) game.sky.force = command.wx;
  if (command.cell !== undefined) game.stand(entity, game.world.cell(Number(command.cell)));
  if (command.kill) {
    entity.cause = command.kill;
    entity.lastBy = null;
    game.die(entity, null);
  }
  if (command.hurt) game.combat.hurt(entity, command.hurt, null, 'hornet');
  if (command.slay) {
    const animal = game.wild.nearest([Number(command.slay)], entity);
    if (animal) game.combat.hurt(animal, 9999, entity, 'sting');
  }
  if (command.offer) offer(game, entity);
  if (command.perk) earn(game, entity);
  if (command.gain) game.gain(entity, 'forager', command.gain);
  if (command.event) game.events.start(command.event);
  if (command.beast) addAnimal(game, entity, command);
  if (command.taught) {
    markLessonsFinished(entity);
    if (entity.duty) entity.duty.left = [];
  }
  if (command.chat !== undefined && entity.client) game.chat.acceptRules(entity.client, command.chat);
  if (typeof command.duty === 'string') force(game, entity, command.duty);
  else if (command.duty) nextDuty(game, entity);
  const mate = command.joint || command.tale || command.bond || command.beside ? nearestMate(game, entity) : undefined;
  if (mate && typeof command.joint === 'string' && isJointTask(command.joint))
    game.joints.start({ k: command.joint }, [entity, mate]);
  if (mate && command.tale && ADVENTURE_NAMES.includes(command.tale[0]))
    game.joints.start(choiceOf(command.tale), [entity, mate]);
  if (command.left !== undefined) game.joints.setTimeLeft(entity, Number(command.left));
  if (mate && command.bond) game.bonds.strengthen(entity, mate, Number(command.bond));
  if (mate && command.beside) game.bonds.strengthen(entity, mate, 0, { seconds: Number(command.beside) });
  if (command.family) game.families.earn(entity, Number(command.family));
  for (const kind of GOAL_KINDS) if (command.goal === kind) countGoal(game, entity, kind, Number(command.times ?? 1));
  if (command.deed) for (let i = 0; i < Number(command.times ?? 1); i++) game.count(entity, command.deed, 1);
  if (command.hornet) addOpponent(game.spawnBot(Kind.hornet), entity, command.hornet, command);
  if (command.clear)
    for (const other of [...game.entities]) if (other.bot && (other.isHornet || other.isRival)) game.remove(other);
  if (command.robber) addOpponent(game.robbers.send(), entity, command.robber, command);
  if (command.ball) surroundHornet(game, entity, command.ball);
  if (command.spray) startSpraying(game);
  if (command.hive) changeHive(game, entity, command.hive);
  for (let i = 0; i < Number(command.prey ?? 0); i++) game.nest.feed(entity);
  if (command.end === 'year') game.year.end();
  if (command.end === 'week') {
    game.weeks.closed = currentWeek() - 1;
    game.weeks.closeUntil(currentWeek());
  }
}

function changeHive(game: Game, entity: Entity, { mood, growth, snow, worn, around, numb, orphaned }: HiveChange) {
  const { colony, winter } = game;
  const { succession } = colony;
  if (mood !== undefined) succession.mood = mood;
  if (growth !== undefined) {
    succession.growth = growth;
    for (const cell of colony.cellsOf(Cell.queen)) colony.set(cell, Cell.queen, Math.floor(growth * FULL_LEVEL), false);
  }
  if (snow !== undefined) winter.drift = snow;
  for (let i = 0; i < (worn ?? 0); i++) colony.wear((around ?? 0) + i * 2 - (worn ?? 0) + (i % 3) * COMB.cols);
  if (numb) winter.provideNumb(entity);
  const queen = game.entities.find(({ kind }) => kind === Kind.queen);
  if (orphaned && queen) game.die(queen, null);
}

function teleport(entity: Entity, [x, y, z]: Offset, mode: number) {
  Object.assign(entity.body, { x, y, z, vx: 0, vy: 0, vz: 0, mode, air: 1, swim: 0 });
  // a dance ends here, for example
  entity.setAct(Act.none);
}

function addAnimal(game: Game, entity: Entity, { beast: kind, zone, at, ref }: DevCommand) {
  const animal = game.wild.spawn(Number(kind), Number(zone ?? 0), true);
  if (!animal || !at) return;
  const { body } = animal.animal;
  Object.assign(body, { x: entity.body.x + at[0], y: entity.body.y + at[1], z: entity.body.z + at[2] });
  animal.homeX = body.x;
  animal.homeY = body.y;
  animal.homeZ = body.z;
  animal.seat = ref ?? animal.seat;
}

function addOpponent(opponent: Entity, entity: Entity, [x, y, z]: Offset, { still, chase }: DevCommand) {
  Object.assign(opponent.body, {
    x: entity.body.x + x,
    y: entity.body.y + y,
    z: entity.body.z + z,
    mode: Mode.fly,
    air: 1,
  });
  if (still) opponent.bot!.role = 'idle';
  if (!chase) return;
  // otherwise it would leave a new player alone
  provoke(entity, opponent);
  opponent.bot!.hunt(entity, Number(chase));
}

const nearestMate = (game: Game, entity: Entity) =>
  game.parties
    .matesHere(entity)
    .sort((a, b) => a.distanceSquaredTo(entity.body) - b.distanceSquaredTo(entity.body))
    .at(0);

function surroundHornet(game: Game, entity: Entity, count: number) {
  const [hornet] = game.entities
    .filter((other) => other.isHornet && other.alive)
    .sort((a, b) => a.distanceSquaredTo(entity.body) - b.distanceSquaredTo(entity.body));
  if (!hornet) return;
  const { x, y, z } = hornet.body;
  for (let i = 0; i < count; i++) {
    const bee = game.spawnBot(Kind.bee);
    const height = 1 - (2 * (i + 0.5)) / count;
    const radius = Math.sqrt(1 - height * height);
    Object.assign(bee.body, { x: x + radius * Math.cos(i * 2.4), y: y + height, z: z + radius * Math.sin(i * 2.4) });
    clingTo(game, bee, hornet);
  }
}

function startSpraying(game: Game) {
  game.hazards.spray = {
    on: true,
    warn: game.time + 1,
    until: game.time + 60,
    day: game.sky.calendar.dayIndex,
  };
  game.broadcast({ t: 'spray', on: 1, s: 1 });
}
