// Commands for tests: teleporting and changing the state of the world. They work only with DEV=1.
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { GOAL_KINDS } from '../../shared/goals.ts';
import { isJointTask } from '../../shared/joint.ts';
import type { EventKind } from '../../shared/notebook.ts';
import { clingTo } from '../combat/ball.ts';
import { markLessonsFinished } from '../duty/lessons.ts';
import { force, nextDuty, offer } from '../duty.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { earn } from '../perks.ts';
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
  /** adds this many points to the bond of the two */
  bond?: number;
  /** the two have been together for so many seconds more */
  beside?: number;
  /** adds this many points to the family */
  family?: number;
  /** the player has done what one of the goals of the week asks for, this many times */
  goal?: string;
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
  if (command.taught) markLessonsFinished(entity);
  if (typeof command.duty === 'string') force(game, entity, command.duty);
  else if (command.duty) nextDuty(game, entity);
  const mate = command.joint || command.bond || command.beside ? nearestMate(game, entity) : undefined;
  if (mate && typeof command.joint === 'string' && isJointTask(command.joint))
    game.joints.start(command.joint, [entity, mate]);
  if (mate && command.bond) game.bonds.strengthen(entity, mate, Number(command.bond));
  if (mate && command.beside) game.bonds.strengthen(entity, mate, 0, { seconds: Number(command.beside) });
  if (command.family) game.families.earn(entity, Number(command.family));
  for (const kind of GOAL_KINDS) if (command.goal === kind) countGoal(game, entity, kind, Number(command.times ?? 1));
  if (command.hornet) addOpponent(game.spawnBot(Kind.hornet), entity, command.hornet, command);
  if (command.clear)
    for (const other of [...game.entities]) if (other.bot && (other.isHornet || other.isRival)) game.remove(other);
  if (command.robber) addOpponent(game.robbers.send(), entity, command.robber, command);
  if (command.ball) surroundHornet(game, entity, command.ball);
  if (command.spray) startSpraying(game);
}

function teleport(entity: Entity, [x, y, z]: Offset, mode: number) {
  Object.assign(entity.body, { x, y, z, vx: 0, vy: 0, vz: 0, mode, air: 1, swim: 0 });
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
