// A connected player: decodes messages, limits their rate and sends a snapshot of the surroundings.
import type { WebSocket } from 'ws';
import { isTooYoung } from '../shared/chat-rules.ts';
import { Button } from '../shared/constants.ts';
import {
  INPUT_BYTES,
  Msg,
  type NetEntity,
  Reader,
  readInput,
  type SelfState,
  Writer,
  writeEntity,
  writeSelf,
} from '../shared/protocol.ts';
import { HIVE } from '../shared/world.ts';
import type { Entity } from './entity.ts';
import type { Game } from './game.ts';
import { plainAddress } from './guard.ts';
import { readMessage } from './message-shapes.ts';
import { type Origin, UNKNOWN_ORIGIN } from './origin.ts';

// ---- view: squared distances in cm ----
/** Up to here others are sent in every snapshot, up to MIDDLE in every second one, beyond that in every fourth. */
const NEAR_SQUARED = 70 * 70;
const MIDDLE_SQUARED = 170 * 170;
const VIEW_SQUARED = 430 * 430;
/** How far one can see through the entrance of the hive. */
const DOORWAY_SQUARED = 90 * 90;
const MAX_VISIBLE = 72;
const MAX_REMOVED_PER_SNAPSHOT = 255;

// ---- rate limit: a bucket of tokens ----
const TOKENS_PER_SECOND = 45;
const MAX_TOKENS = 90;
const INPUT_COST = 1;
const TEXT_COST = 3;

// ---- strikes before the connection is closed ----
/** After a slow moment of the network everything arrives at once: this many messages too many are forgiven. */
const MAX_EXCESS = 400;
/** The excess is forgotten at this rate per second. */
const EXCESS_FORGOTTEN = 5;
/** Our page never sends a malformed message. */
const MAX_BAD_MESSAGES = 6;
/** Points for the guard. A flood can come from a bad connection, nonsense cannot. */
const FLOOD_POINTS = 1;
const NONSENSE_POINTS = 3;

const MAX_INPUTS_PER_MESSAGE = 8;
const MAX_QUEUED_INPUTS = 24;
const MAX_TEXT_BYTES = 1024;
const MAX_QUEUED_EVENTS = 80;
const NOTICE_INTERVAL_MS = 6000;
/** Nothing more is sent to a client that is this far behind. */
const MAX_UNSENT_BYTES = 200_000;
const SOCKET_OPEN = 1;

const IS_DEV = process.env.DEV === '1';
const KNOWN_BUTTONS = Object.values(Button).reduce((all, button) => all | button, 0);

interface VisibleEntity {
  distanceSquared: number;
  entity: Entity;
}

let connectionCount = 0;

export class Client {
  ws: WebSocket;
  game: Game;
  entity: Entity | null = null;
  /** what the client was last told about each being */
  known = new Map<number, NetEntity>();
  lang: 'tr' | 'en' = 'en';
  ip: string;
  origin: Origin;
  /** ms since 1970 */
  readonly connectedAt = Date.now();
  /** The account of whoever is behind this connection, also at the start screen; null: not known yet. */
  account: { id: string; name: string } | null = null;
  /** the key with which the page has opened the account; '': not in the game yet */
  token = '';
  /** the page forgets the account when it is closed: somebody who only has a try beside others */
  isGuest = false;
  /** number of the visit in the database (see visits.ts); 0: not in the game */
  visit = 0;
  /** round trip time, ms */
  rtt = 60;
  /** bytes sent */
  sent = 0;

  // ---- when each request was last granted ----
  sigAt = 0;
  accountAt: Record<string, number> = {};
  recoverAt = 0;
  helpAt = -99;
  skipAt = -99;
  /** when the points were last stored for the ranking, ms */
  pointsSavedAt = 0;

  /** whether the bee of this player was protected a second ago, see game/newcomers.ts */
  isNewcomer = false;

  // ---- see game/attendance.ts ----
  /** when the player last did something, in seconds of game time */
  activeAt = 0;
  /** when the player was asked whether somebody is there; null: not asked */
  askedAt: number | null = null;

  /** answered the last ping */
  alive = true;
  /** malformed messages */
  badMessages = 0;
  /** Also decides in which tick the snapshot is written, so that the work is spread. */
  readonly id = connectionCount++;

  private messageTokens = 80;
  private tokensUpdatedAt = Date.now();
  private isExpelled = false;
  /** messages beyond the limit */
  private excess = 0;
  private writer = new Writer(8192);
  private snapshotCount = 0;
  private queuedEvents: unknown[] = [];
  private noticeSentAt = new Map<string, number>();

  /** The address as the admin sees it and the database keeps it: '' for a child and for whoever is too young for the chat. */
  get address(): string {
    const { entity, origin, ip } = this;
    const isSpared = entity?.isChild || isTooYoung(entity?.owner?.profile.meta.chat, origin.country);
    return isSpared ? '' : plainAddress(ip);
  }

  constructor(ws: WebSocket, game: Game, ip: string, origin = UNKNOWN_ORIGIN) {
    this.ws = ws;
    this.game = game;
    this.ip = ip;
    this.origin = origin;
    ws.binaryType = 'nodebuffer';
    ws.on('message', (data: Buffer, isBinary: boolean) => this.receive(data, isBinary));
    ws.on('close', () => {
      this.alive = false;
      game.leave(this);
    });
    ws.on('error', () => ws.terminate());
    ws.on('pong', () => {
      this.alive = true;
    });
  }

  // ---- receiving ----
  private receive(data: Buffer, isBinary: boolean) {
    if (this.isExpelled) return;
    if (!this.spendTokens(isBinary ? INPUT_COST : TEXT_COST)) {
      this.excess++;
      if (this.excess > MAX_EXCESS) this.expel(1008, 'rate limit', FLOOD_POINTS);
      return;
    }
    try {
      if (isBinary) this.receiveInputs(data);
      else this.receiveText(data);
    } catch {
      this.badMessages++;
      if (this.badMessages > MAX_BAD_MESSAGES) this.expel(1007, 'malformed message', NONSENSE_POINTS);
    }
  }
  /** Closes the connection. What still arrives is not read. */
  private expel(code: number, reason: string, points: number) {
    this.isExpelled = true;
    this.game.guard?.offend(this.ip, points);
    this.ws.close(code, reason);
  }
  /** False when the client sends faster than its bucket fills. Short bursts are allowed. */
  private spendTokens(cost: number) {
    const now = Date.now();
    const earned = ((now - this.tokensUpdatedAt) / 1000) * TOKENS_PER_SECOND;
    this.messageTokens = Math.min(MAX_TOKENS, this.messageTokens + earned);
    this.excess = Math.max(0, this.excess - ((now - this.tokensUpdatedAt) / 1000) * EXCESS_FORGOTTEN);
    this.tokensUpdatedAt = now;
    if (this.messageTokens < cost) return false;
    this.messageTokens -= cost;
    return true;
  }
  private receiveInputs(data: Buffer) {
    if (!data.length || data.length % INPUT_BYTES !== 0 || data.length > INPUT_BYTES * MAX_INPUTS_PER_MESSAGE) {
      throw new Error('wrong size');
    }
    const reader = new Reader(data);
    while (reader.left) {
      if (reader.u8() !== Msg.input) throw new Error('wrong type');
      const input = readInput(reader);
      if (input.btn & ~KNOWN_BUTTONS) throw new Error('unknown button');
      if (this.entity && this.entity.queue.length < MAX_QUEUED_INPUTS) this.entity.queue.push(input);
    }
  }
  private receiveText(data: Buffer) {
    if (data.length > MAX_TEXT_BYTES) throw new Error('too long');
    const message = readMessage(data.toString(), IS_DEV);
    if (message.t === 'ping') {
      this.rtt = Math.min(500, Math.max(0, Number(message.rtt) || 0));
      this.raw({ t: 'pong', c: message.c, s: this.game.now() });
      return;
    }
    this.game.message(this, message);
  }

  // ---- sending ----
  /** Sends a message at once. */
  raw(message: unknown) {
    if (this.ws.readyState !== SOCKET_OPEN) return;
    const text = JSON.stringify(message);
    this.sent += text.length;
    this.ws.send(text);
  }
  /** Sends an event together with the next snapshot. */
  event(message: unknown) {
    if (this.queuedEvents.length < MAX_QUEUED_EVENTS) this.queuedEvents.push(message);
  }
  /** Sends a notice about another bee, but the same kind only once in a while. */
  notify(kind: string, by: Entity) {
    const now = Date.now();
    if (now - (this.noticeSentAt.get(kind) ?? 0) < NOTICE_INTERVAL_MS) return;
    this.noticeSentAt.set(kind, now);
    this.event({ t: kind, id: by.id, by: by.name });
  }
  bin(bytes: Uint8Array) {
    if (this.ws.readyState !== SOCKET_OPEN) return;
    this.sent += bytes.length;
    this.ws.send(bytes);
  }

  // ---- snapshot ----
  /** Sends the queued events, the player's own state and what has changed in the surroundings. */
  snapshot(entities: Entity[]) {
    const player = this.entity;
    if (this.queuedEvents.length) {
      this.raw({ t: 'ev', l: this.queuedEvents });
      this.queuedEvents = [];
    }
    if (!player || this.ws.readyState !== SOCKET_OPEN) return;
    if (this.ws.bufferedAmount > MAX_UNSENT_BYTES) return;
    const snapshotNumber = this.snapshotCount++;
    const writer = this.writer.reset();
    writer.u8(Msg.snapshot).u32(this.game.tick);
    writeSelf(writer, this.game.selfState(player) as SelfState);
    // the two counts are filled in once they are known
    const countsAt = writer.n;
    writer.u8(0).u8(0);
    const visible = this.visibleFrom(player, entities);
    const updatedCount = this.writeVisible(writer, visible, snapshotNumber);
    const removedCount = this.writeRemoved(writer, visible);
    writer.view.setUint8(countsAt, updatedCount);
    writer.view.setUint8(countsAt + 1, removedCount);
    this.bin(writer.done());
  }
  private visibleFrom(player: Entity, entities: Entity[]): VisibleEntity[] {
    const visible: VisibleEntity[] = [];
    for (const entity of entities) {
      if (entity === player) continue;
      const distanceSquared = entity.distanceSquaredTo(player.body);
      if (canSee(player, entity, distanceSquared)) visible.push({ distanceSquared, entity });
    }
    if (visible.length > MAX_VISIBLE) {
      visible.sort((a, b) => a.distanceSquared - b.distanceSquared);
      visible.length = MAX_VISIBLE;
    }
    return visible;
  }
  /** Writes the changes of those in view and returns their number. */
  private writeVisible(writer: Writer, visible: VisibleEntity[], snapshotNumber: number): number {
    let count = 0;
    for (const { distanceSquared, entity } of visible) {
      const before = this.known.get(entity.id);
      if (before && !isDue(snapshotNumber + entity.id, distanceSquared)) continue;
      if (writeEntity(writer, entity.net, before)) count++;
      if (!before) this.known.set(entity.id, { ...entity.net });
    }
    return count;
  }
  /** Writes who has gone out of view and returns their number. */
  private writeRemoved(writer: Writer, visible: VisibleEntity[]): number {
    const visibleIds = new Set<number>();
    for (const { entity } of visible) visibleIds.add(entity.id);
    let count = 0;
    for (const id of this.known.keys()) {
      if (visibleIds.has(id)) continue;
      this.known.delete(id);
      if (count < MAX_REMOVED_PER_SNAPSHOT) {
        writer.u16(id);
        count++;
      }
    }
    return count;
  }
}

/** Walls hide those on the other side, except close to the entrance or while one holds the other. */
function canSee(player: Entity, other: Entity, distanceSquared: number): boolean {
  if (distanceSquared >= VIEW_SQUARED) return false;
  const isPlayerInside = player.inside > 0.5;
  const isOtherInside = other.inside > 0.5;
  if (isOtherInside === isPlayerInside || other.holder === player || other === player.holder) return true;
  const outsideBody = isPlayerInside ? other.body : player.body;
  return distanceSquared < DOORWAY_SQUARED && outsideBody.z > HIVE.z + 20;
}

/** Whether a being at this distance is part of the snapshot. The turn is shifted by its id. */
function isDue(turn: number, distanceSquared: number): boolean {
  if (distanceSquared <= NEAR_SQUARED) return true;
  return turn % (distanceSquared > MIDDLE_SQUARED ? 4 : 2) === 0;
}
