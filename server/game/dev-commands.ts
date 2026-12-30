// Commands for tests: teleporting and changing the state of the world. They work only with DEV=1.
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { force, nextDuty, offer } from '../duty.ts';
import type { Ent } from '../ent.ts';
import type { EventKind } from '../events.ts';
import type { Game } from '../game.ts';
import { earn } from '../perks.ts';
import type { ClientMessage } from './messages.ts';

type Offset = [number, number, number];

interface DevCommand {
  /** teleports to a position, in this mode of movement */
  tp?: Offset;
  mode?: number;
  /** overwrites fields of the player's bee */
  set?: Partial<Ent>;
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
  event?: EventKind;
  /** adds an animal of this kind in a zone, or at a distance from the player */
  beast?: number;
  zone?: number;
  at?: Offset;
  ref?: number;
  /** gives the named duty, or the next one */
  duty?: unknown;
  /** adds a hornet at a distance from the player, which stands still or hunts the player */
  hornet?: Offset;
  still?: unknown;
  chase?: number;
  /** starts spraying the garden */
  spray?: unknown;
}

export function runDevCommand(game: Game, ent: Ent, message: ClientMessage) {
  const command = message as DevCommand;
  if (command.tp) teleport(ent, command.tp, command.mode ?? Mode.fly);
  if (command.set) Object.assign(ent, command.set);
  if (command.offset !== undefined) game.offset = Number(command.offset);
  if (command.wx !== undefined) game.sky.force = command.wx;
  if (command.cell !== undefined) game.stand(ent, game.world.cell(Number(command.cell)));
  if (command.kill) {
    ent.cause = command.kill;
    ent.lastBy = null;
    game.die(ent, null);
  }
  if (command.hurt) game.combat.hurt(ent, command.hurt, null, 'hornet');
  if (command.slay) {
    const animal = game.wild.nearest([Number(command.slay)], ent);
    if (animal) game.combat.hurt(animal, 9999, ent, 'sting');
  }
  if (command.offer) offer(game, ent);
  if (command.perk) earn(game, ent);
  if (command.event) game.events.start(command.event);
  if (command.beast) addAnimal(game, ent, command);
  if (typeof command.duty === 'string') force(game, ent, command.duty);
  else if (command.duty) nextDuty(game, ent);
  if (command.hornet) addHornet(game, ent, command.hornet, command);
  if (command.spray) startSpraying(game);
}

function teleport(ent: Ent, [x, y, z]: Offset, mode: number) {
  Object.assign(ent.body, { x, y, z, vx: 0, vy: 0, vz: 0, mode, air: 1, swim: 0 });
}

function addAnimal(game: Game, ent: Ent, { beast: kind, zone, at, ref }: DevCommand) {
  const animal = game.wild.spawn(Number(kind), Number(zone ?? 0), true);
  if (!animal || !at) return;
  const { body } = animal.e;
  Object.assign(body, { x: ent.body.x + at[0], y: ent.body.y + at[1], z: ent.body.z + at[2] });
  animal.hx = body.x;
  animal.hy = body.y;
  animal.hz = body.z;
  animal.ref = ref ?? animal.ref;
}

function addHornet(game: Game, ent: Ent, [x, y, z]: Offset, { still, chase }: DevCommand) {
  const hornet = game.spawnBot(Kind.hornet);
  Object.assign(hornet.body, {
    x: ent.body.x + x,
    y: ent.body.y + y,
    z: ent.body.z + z,
    mode: Mode.fly,
    air: 1,
  });
  if (still) hornet.bot!.role = 'idle';
  if (chase) hornet.bot!.hunt(ent, Number(chase));
}

function startSpraying(game: Game) {
  game.hazards.spray = {
    on: true,
    warn: game.time + 1,
    until: game.time + 60,
    day: game.sky.cal.dayIndex,
  };
  game.broadcast({ t: 'spray', on: 1, s: 1 });
}
