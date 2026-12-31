// The shape of every text message that a page can send. Whatever does not fit has not been sent by our page.
import { CHANNELS } from '../shared/chat.ts';

type Check = (value: unknown) => boolean;
type Shape = Readonly<Record<string, Check>>;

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
const isNumber: Check = (value) => typeof value === 'number' && Number.isFinite(value);

const TOKEN = text(100);
const MAX_ID = 0xffff;
const JOIN: Shape = {
  // long names are cut later
  name: optional(text(200)),
  kind: optional(whole(0, 1)),
  token: optional(TOKEN),
  lang: optional(text(16)),
  away: optional(isNumber),
  with: optional(text(100)),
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
  account: { do: oneOf('transfer', 'backup', 'signout'), token: TOKEN },
  sig: { k: whole(0, 15) },
  take: { i: whole(0, 15) },
  pick: { k: text(40) },
  recover: { code: text(60) },
  // a message is cut later; an emoji can count as several characters
  chat: { ch: oneOf(...CHANNELS), m: text(400) },
  report: { n: whole(1, Number.MAX_SAFE_INTEGER) },
  party: {
    do: oneOf('list', 'invite', 'accept', 'decline', 'leave', 'remove'),
    id: optional(whole(0, MAX_ID)),
    n: optional(whole(0, 99)),
  },
  friends: {
    do: oneOf('add', 'accept', 'remove', 'block', 'unblock', 'inviters'),
    id: optional(whole(0, MAX_ID)),
    key: optional(text(20)),
    who: optional(oneOf('all', 'friends', 'none')),
  },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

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
