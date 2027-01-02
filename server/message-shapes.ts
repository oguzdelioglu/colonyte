// The shape of every text message that a page can send. Whatever does not fit has not been sent by our page.

import { ADVENTURE_NAMES } from '../shared/adventures.ts';
import { CHANNELS } from '../shared/chat.ts';
import { EMBLEMS, SEAL_COLORS } from '../shared/family.ts';
import { JOINT_TASKS } from '../shared/joint.ts';
import { BRANCHES, LOOK_PLACES, SIDES } from '../shared/lineage.ts';
import { MAX_PEOPLE, MAX_SETTINGS_LENGTH } from '../shared/people.ts';

type Check = (value: unknown) => boolean;
type Shape = Readonly<Record<string, Check>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const optional =
  (check: Check): Check =>
  (value) =>
    value === undefined || check(value);
const text =
  (maxLength: number): Check =>
  (value) =>
    typeof value === 'string' && value.length <= maxLength;
const whole =
  (min: number, max: number): Check =>
  (value) =>
    Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const oneOf =
  (...values: string[]): Check =>
  (value) =>
    typeof value === 'string' && values.includes(value);
/** A small object of any content. Only the page that has sent it reads it again. */
const record =
  (maxLength: number): Check =>
  (value) =>
    isRecord(value) && JSON.stringify(value).length <= maxLength;
const isNumber: Check = (value) => typeof value === 'number' && Number.isFinite(value);
const listOf =
  (check: Check, maxLength: number): Check =>
  (value) =>
    Array.isArray(value) && value.length <= maxLength && value.every(check);

const TOKEN = text(100);
const MAX_ID = 0xffff;
const JOIN: Shape = {
  // long names are cut later
  name: optional(text(200)),
  kind: optional(whole(0, 1)),
  token: optional(TOKEN),
  lang: optional(text(16)),
  away: optional(isNumber),
  // the code of somebody to play with: from the address of the page, or from the other half of the screen
  with: optional(text(100)),
  beside: optional(text(100)),
  // for a new account: 1 for the profile of a child
  child: optional(whole(0, 1)),
  // 1: the page forgets this account when it is closed
  guest: optional(whole(0, 1)),
};

const SHAPES: Readonly<Record<string, Shape>> = {
  ping: { c: isNumber, rtt: optional(isNumber) },
  peek: { token: optional(TOKEN) },
  // long: 1 for all rows of the boards
  ranking: { token: optional(TOKEN), long: optional(whole(0, 1)) },
  join: JOIN,
  reborn: { ...JOIN, trait: optional(text(40)) },
  here: {},
  giveup: {},
  skip: {},
  help: {},
  surge: {},
  // id: the login that the account no longer wants
  account: {
    do: oneOf('transfer', 'backup', 'signout', 'child', 'delete', 'logins', 'unlink'),
    token: TOKEN,
    on: optional(whole(0, 1)),
    id: optional(whole(1, Number.MAX_SAFE_INTEGER)),
  },
  // how the player likes to play, for the other devices of the account
  settings: { token: TOKEN, v: record(MAX_SETTINGS_LENGTH) },
  sig: { k: whole(0, 15) },
  take: { i: whole(0, 15) },
  pick: { k: text(40) },
  // keys: of everybody who plays in the browser
  recover: { code: text(60), keys: optional(listOf(TOKEN, MAX_PEOPLE)) },
  // a message is cut later; an emoji can count as several characters
  chat: { ch: oneOf(...CHANNELS), m: text(400) },
  // accepts the rules of the chat. age: the first age of the group, see shared/chat-rules.ts
  rules: { age: whole(0, 18) },
  // a message of the chat
  report: { n: whole(1, Number.MAX_SAFE_INTEGER) },
  // the name of a player: of the one with this key, or of one on a board of the league. token: from the start page
  badname: {
    key: optional(text(20)),
    board: optional(oneOf('week', 'all')),
    name: optional(text(200)),
    token: optional(TOKEN),
  },
  lineage: {
    do: oneOf('open', 'spend', 'spread', 'reset', 'look'),
    token: optional(TOKEN),
    side: optional(oneOf(...SIDES)),
    branch: optional(oneOf(...BRANCHES)),
    place: optional(oneOf(...LOOK_PLACES)),
    choice: optional(whole(0, 15)),
  },
  // id: the card of one life, otherwise the list of all
  album: { token: optional(TOKEN), id: optional(whole(1, Number.MAX_SAFE_INTEGER)) },
  // on: whether all of them share their tasks
  party: {
    do: oneOf('list', 'invite', 'accept', 'decline', 'leave', 'remove', 'share'),
    id: optional(whole(0, MAX_ID)),
    n: optional(whole(0, 99)),
    on: optional(whole(0, 1)),
  },
  // id: the other one. list, start: what the two could do, and what the player has chosen from that: a task, or an
  // adventure, which goes on where the two are in it
  joint: {
    do: oneOf('list', 'start', 'ask', 'yes', 'no'),
    id: optional(whole(0, MAX_ID)),
    k: optional(oneOf(...JOINT_TASKS)),
    tale: optional(oneOf(...ADVENTURE_NAMES)),
  },
  // id: a player to invite, or the family that is reported. name: for a new family, a change, or the answer to the
  // question. token: for a report from the start page
  family: {
    do: oneOf('open', 'found', 'change', 'people', 'invite', 'accept', 'decline', 'leave', 'remove', 'report'),
    id: optional(whole(0, Number.MAX_SAFE_INTEGER)),
    n: optional(whole(0, 99)),
    name: optional(text(200)),
    emblem: optional(whole(0, EMBLEMS.length - 1)),
    color: optional(whole(0, SEAL_COLORS - 1)),
    token: optional(TOKEN),
  },
  friends: {
    do: oneOf('add', 'accept', 'remove', 'block', 'unblock', 'inviters'),
    id: optional(whole(0, MAX_ID)),
    key: optional(text(20)),
    who: optional(oneOf('all', 'friends', 'none')),
  },
};

/** Reads a message, or throws when it is none of ours. `isDev`: commands for tests are allowed as well. */
export function readMessage(source: string, isDev: boolean): Record<string, unknown> {
  const message: unknown = JSON.parse(source);
  if (!isRecord(message) || typeof message.t !== 'string') throw new Error('not a message');
  if (isDev && message.t === 'dev') return message;
  const shape = Object.hasOwn(SHAPES, message.t) ? SHAPES[message.t] : undefined;
  if (!shape) throw new Error('unknown message');
  for (const name in shape) if (!shape[name]!(message[name])) throw new Error('wrong value');
  return message;
}
