// Shared by the unit tests: a game without a clock that runs as fast as the machine allows, and players with a fake socket.

import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import { Brain, type Role } from '../../server/bots.ts';
import { Client } from '../../server/client.ts';
import type { Entity } from '../../server/entity.ts';
import { Game, type GameOptions } from '../../server/game.ts';
import { Mode } from '../../shared/actions.ts';
import { groupOf } from '../../shared/chat-rules.ts';
import { Cell, neighbors } from '../../shared/comb.ts';
import { AUTUMN_S, Button, DT, Kind, SPRING_S, SUMMER_S, WINTER_S, YEAR_S } from '../../shared/constants.ts';
import type { NetInput } from '../../shared/protocol.ts';
import { secondsUntil } from '../../shared/seasons.ts';
import { CELLS_PER_SIDE, COMB, type Flower, Surface } from '../../shared/world.ts';
import { readLikePage14 } from './page-14.ts';

const TICKS_PER_SECOND = 30;
/** A practised player releases the key this far into the bright zone (share of its width). */
const RELEASE_AT = 0.3;

/** Years are counted from this epoch second (see shared/seasons.ts). They start with winter. */
const YEAR_ZERO = 7200;

/** Epoch second for a season (0..4, 0 is the start of spring) and the next time of day (0..1) after that. Without a
 *  time of day it is exactly this season. */
export function epochFor(season: number, timeOfDay?: number) {
  const lengths = [SPRING_S, SUMMER_S, AUTUMN_S, WINTER_S];
  const starts = [WINTER_S, WINTER_S + SPRING_S, WINTER_S + SPRING_S + SUMMER_S, 0];
  const index = Math.floor(season);
  const epoch = YEAR_ZERO + YEAR_S * 1000 + starts[index]! + (season - index) * lengths[index]!;
  if (timeOfDay === undefined) return epoch;
  return epoch + secondsUntil(epoch, timeOfDay);
}

/** Number of a comb cell. Sides 2 and 3 are the two faces of the middle comb. */
export const combCell = (side: number, row: number, column: number) => side * CELLS_PER_SIDE + row * COMB.cols + column;
/** A cell in the middle of the comb, where workers have room around them. */
export const MIDDLE_CELL = combCell(2, 40, 30);

export interface GameSetup extends GameOptions {
  season?: number;
  day?: number;
}

/** A small quiet colony: summer morning, clear sky, no hornets. */
export function createGame(setup: GameSetup = {}) {
  const game = new Game({
    seed: 7,
    bees: 6,
    hornets: false,
    // players of the tests often do nothing for long
    awayLimit: 0,
    epoch: epochFor(setup.season ?? 1.2, setup.day ?? 0.4),
    ...setup,
  });
  game.sky.force = 'clear';
  return game;
}

/** Two players of one party. */
export function joinAsPair(game: Game, kind: number = Kind.bee): [Player, Player] {
  const ada = new Player(game).join({ name: 'Ada', kind });
  const bora = new Player(game).join({ name: 'Bora', kind });
  game.message(ada.client, { t: 'party', do: 'invite', id: bora.entity.id });
  game.message(bora.client, { t: 'party', do: 'accept' });
  return [ada, bora];
}

/** Nobody takes this player for a beginner: one life and ten hours in the game, and all lessons. */
export function makeExperienced({ owner }: Entity) {
  Object.assign(owner!.profile.meta, { lives: 1, time: 10 * 3600, taught: 3 });
}

/** A player whose socket is a list of received messages and whose keys are set by the test. */
export class Player {
  /** Messages from the server, oldest first. */
  received: any[] = [];
  client: Client;
  /** What the player holds down right now. */
  input: Omit<NetInput, 'seq'> = { wx: 0, wy: 0, wz: 0, yaw: 0, pitch: 0, btn: 0 };
  token = '';
  /** Releases the use key like a practised player: inside the bright zone, and whenever the press is used up. false: keeps holding. */
  skilled = true;
  private game: Game;
  private sequence = 0;
  private autopilot: Brain | null = null;
  private socketHandlers: Record<string, (...args: any[]) => void> = {};

  constructor(game: Game) {
    this.game = game;
    this.client = new Client(this.fakeSocket() as unknown as WebSocket, game, '1');
    game.clients.add(this.client);
  }

  private fakeSocket() {
    const socket = {
      readyState: 1,
      bufferedAmount: 0,
      on: (event: string, handler: (...args: any[]) => void) => {
        this.socketHandlers[event] = handler;
      },
      send: (data: string | Uint8Array) => {
        if (typeof data === 'string') this.receive(JSON.parse(data));
      },
      close: () => {
        socket.readyState = 3;
        this.socketHandlers.close?.();
      },
      terminate: () => {},
    };
    return socket;
  }

  private receive(message: any) {
    const messages = message.t === 'ev' ? message.l : [message];
    messages.forEach(readLikePage14);
    this.received.push(...messages);
    if (message.t === 'welcome') this.token = message.token;
  }

  /** The bee or hornet of the player. */
  get entity(): Entity {
    return this.client.entity!;
  }

  /** The id of the account, as the database and the admin page know it. */
  get account(): string {
    return this.game.store.keys.accountOf(this.token);
  }

  join(options: Record<string, unknown> = {}) {
    this.game.message(this.client, { t: 'join', name: 'Test', kind: 0, ...options });
    return this;
  }

  /** The player says how old it is, and may write in the chat if that is old enough. */
  acceptRules(age = 30) {
    this.game.message(this.client, { t: 'rules', age: groupOf(age) });
    return this;
  }

  leave() {
    this.socketHandlers.close?.();
  }

  lastMessage(type: string) {
    return this.messages(type).pop();
  }

  messages(type: string) {
    return this.received.filter((message) => message.t === type);
  }

  /** Lets a bot brain press the keys of this player. */
  playAs(role: Role) {
    this.autopilot = new Brain(this.game, this.entity, role);
    return this;
  }

  /** Sends the input of one tick: from the autopilot, or what the test has set. */
  sendInput(tick: number) {
    const entity = this.client.entity;
    if (!entity?.alive) return;
    if (this.autopilot) {
      const queuedInput = entity.input;
      entity.input = { seq: 0, ...this.input };
      if (tick % 4 === 0) this.autopilot.think(DT * 4);
      this.input = { ...entity.input };
      entity.input = queuedInput;
    }
    const isInBrightZone = entity.zoneStart > 0 && entity.work >= entity.zoneStart + entity.zoneWidth * RELEASE_AT;
    const releases = this.skilled && (entity.mustRelease || isInBrightZone);
    this.sequence = (this.sequence + 1) & 65535;
    entity.queue.push({
      ...this.input,
      btn: releases ? this.input.btn & ~Button.use : this.input.btn,
      seq: this.sequence,
    });
  }
}

/**
 * Runs the game for a number of seconds, or until `onTick` returns true.
 * Returns the time that has passed in seconds.
 */
export function advance(
  game: Game,
  seconds: number,
  players: Player[] = [],
  onTick?: (elapsed: number) => boolean | undefined,
) {
  const ticks = Math.round(seconds * TICKS_PER_SECOND);
  for (let tick = 0; tick < ticks; tick++) {
    for (const player of players) player.sendInput(tick);
    game.step();
    const elapsed = tick / TICKS_PER_SECOND;
    if (onTick?.(elapsed)) return elapsed;
  }
  return seconds;
}

/** Works on one target until `isDone`, pressing again for every unit. Bypasses target selection. */
export function workOn(
  game: Game,
  entity: Entity,
  hint: number,
  target: number,
  isDone: () => boolean,
  maxSeconds = 6,
) {
  let tick = 0;
  for (; tick < maxSeconds * TICKS_PER_SECOND && !isDone(); tick++) {
    entity.hint = hint;
    entity.hintTarget = target;
    const releases = entity.mustRelease || (entity.zoneStart > 0 && entity.work >= entity.zoneStart + 0.03);
    entity.input.btn = releases ? 0 : Button.use;
    game.acts.run(entity, 1 / TICKS_PER_SECOND);
  }
  entity.input.btn = 0;
  game.acts.run(entity, 1 / TICKS_PER_SECOND);
  return tick / TICKS_PER_SECOND;
}

/** Puts an entity in the air, without speed. */
export const placeInAir = (entity: Entity, x: number, y: number, z: number) =>
  Object.assign(entity.body, { mode: Mode.fly, x, y, z, vx: 0, vy: 0, vz: 0, nx: 0, ny: 1, nz: 0, air: 1 });

/** Stands an entity on a flower. */
export const standOnFlower = ({ body }: Entity, { id, x, y, z, nx, ny, nz }: Flower) =>
  Object.assign(body, {
    mode: Mode.walk,
    x: x + nx * 0.4,
    y: y + ny * 0.4,
    z: z + nz * 0.4,
    nx,
    ny,
    nz,
    vx: 0,
    vy: 0,
    vz: 0,
    tag: Surface.flower,
    ref: id,
  });

/** Turns the head of an entity towards another one. */
export function faceTowards(entity: Entity, other: Entity) {
  const { body } = entity;
  const x = other.body.x - body.x;
  const y = other.body.y - body.y;
  const z = other.body.z - body.z;
  const distance = Math.hypot(x, y, z) || 1;
  body.hx = x / distance;
  body.hy = y / distance;
  body.hz = z / distance;
}

/** The cell a standing bee works on: a little ahead of its body. */
export const cellInFront = ({ world }: Game, { body }: Entity) =>
  world.nearestCell(body.ref, body.nx, body.y + body.hy * 0.55, body.z + body.hz * 0.55);

/** Makes the cell in front of a bee and its neighbours dirty. */
export function soilCellsAround(game: Game, entity: Entity) {
  const cell = cellInFront(game, entity);
  assert.ok(cell >= 0);
  for (const dirty of [cell, ...neighbors(cell, [])]) game.colony.set(dirty, Cell.dirty, 0);
}

/** The storage of a browser window. */
export class FakeStorage {
  private readonly values = new Map<string, string>();

  get length() {
    return this.values.size;
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, String(value));
  }

  removeItem(key: string) {
    this.values.delete(key);
  }

  clear() {
    this.values.clear();
  }

  copy() {
    return Object.fromEntries(this.values);
  }
}

/** Gives this process the storage of a browser. Modules that read it have to be imported afterwards. */
export function useFakeStorage() {
  const local = new FakeStorage();
  const session = new FakeStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: local, writable: true, configurable: true });
  Object.defineProperty(globalThis, 'sessionStorage', { value: session, writable: true, configurable: true });
  return { local, session };
}
