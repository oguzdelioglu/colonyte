// Requests of the players. Every value is checked, because a client may send anything.
import type { Channel } from '../../shared/chat.ts';
import { PERKS, SIGNALS, TRAITS } from '../../shared/constants.ts';
import { startSurge } from '../acts/surge.ts';
import type { Client } from '../client.ts';
import { skip, take } from '../duty.ts';
import type { Entity, SavedLife } from '../entity.ts';
import type { Game } from '../game.ts';
import { pick } from '../perks.ts';
import { hashOf } from '../persist.ts';
import { readToken } from './arrival.ts';
import { noteActivity } from './attendance.ts';
import { callForHelp, sendHelpers } from './casualties.ts';
import { runDevCommand } from './dev-commands.ts';
import { sendRanking } from './league.ts';
import { countPlaces, countPlayers } from './places.ts';
import { emitSignal } from './signals.ts';

export type ClientMessage = Record<string, unknown>;

// ---- least time between two requests of the same kind, in seconds ----
const SIGNAL_INTERVAL = 1.2;
const SKIP_INTERVAL = 4;
const HELP_INTERVAL = 8;
const CODE_INTERVAL = 5;
const RECOVER_INTERVAL_MS = 1500;

/** The page asks for these on its own. Everything else, and `here` in particular, shows that somebody is there. */
const AUTOMATIC_MESSAGES = new Set<unknown>(['peek', 'ranking']);

export function handleMessage(game: Game, client: Client, message: ClientMessage) {
  const { entity } = client;
  if (!AUTOMATIC_MESSAGES.has(message.t)) noteActivity(game, client);
  switch (message.t) {
    case 'join':
      game.join(client, message);
      break;
    case 'reborn':
      beginNextLife(game, client, message);
      break;
    case 'sig':
      if (entity?.isOnFeet) sendSignal(game, client, entity, Number(message.k));
      break;
    case 'giveup':
      if (entity?.alive && entity.hp <= 0) game.die(entity, entity.lastBy);
      break;
    case 'skip':
      if (entity && game.time - client.skipAt > SKIP_INTERVAL && skip(game, entity)) client.skipAt = game.time;
      break;
    case 'take':
      if (entity && Number.isInteger(message.i)) take(game, entity, message.i as number);
      break;
    case 'pick':
      if (entity && typeof message.k === 'string') pick(game, entity, message.k);
      break;
    case 'surge':
      if (entity) startSurge(game, entity);
      break;
    case 'help':
      if (entity) requestHelp(game, client, entity);
      break;
    case 'party':
      game.parties.request(client, message);
      break;
    case 'friends':
      game.friends.request(client, message);
      break;
    case 'chat':
      game.chat.say(client, message.ch as Channel, String(message.m));
      break;
    case 'report':
      game.chat.report(client, Number(message.n));
      break;
    case 'code':
      sendRecoveryCode(game, client);
      break;
    case 'recover':
      recover(game, client, String(message.code ?? ''));
      break;
    case 'peek':
      sendOverview(game, client, message.token);
      break;
    case 'ranking':
      sendRanking(game, client, message.token, message.long === 1);
      break;
    case 'dev':
      if (process.env.DEV === '1' && entity) runDevCommand(game, entity, message);
      break;
  }
}

/**
 * After death: the next life, with a trait or one of the perks of the last one. The player may have lost the place while
 * the life card was open; then the token of the message tells who it is.
 */
function beginNextLife(game: Game, client: Client, message: ClientMessage) {
  const { entity } = client;
  if (entity?.alive) return;
  const token = entity?.owner?.token ?? readToken(message.token);
  const profile = entity?.owner?.profile ?? game.store.get(token);
  if (!profile) return;
  const wish = String(message.trait ?? '');
  const isTrait = (TRAITS as readonly string[]).includes(wish);
  const isOwnPerk = (PERKS as readonly string[]).includes(wish) && !!profile.meta.perks?.includes(wish);
  profile.meta.trait = isTrait || isOwnPerk ? wish : '';
  if (entity) {
    entity.owner = null;
    entity.client = null;
    client.entity = null;
    game.owned.delete(token);
  }
  game.store.put(token, profile);
  const lang = entity ? client.lang : message.lang;
  game.join(client, { token, name: profile.name, kind: message.kind === 1 ? 1 : 0, lang });
}

function sendSignal(game: Game, client: Client, entity: Entity, signal: number) {
  if (SIGNALS[signal] === undefined || game.time - client.sigAt < SIGNAL_INTERVAL) return;
  client.sigAt = game.time;
  emitSignal(game, entity, signal);
}

function requestHelp(game: Game, client: Client, entity: Entity) {
  const isWounded = entity.alive && entity.hp <= 0;
  if (!isWounded || game.time - client.helpAt <= HELP_INTERVAL) return;
  client.helpAt = game.time;
  callForHelp(game, entity);
  sendHelpers(game, entity);
}

function sendRecoveryCode(game: Game, client: Client) {
  const { entity } = client;
  if (!entity?.owner || game.time - client.codeAt <= CODE_INTERVAL) return;
  client.codeAt = game.time;
  game.save(entity);
  client.raw({ t: 'code', code: game.store.code(entity.owner.token) });
}

function recover(game: Game, client: Client, code: string) {
  if (Date.now() - client.recoverAt < RECOVER_INTERVAL_MS) return;
  client.recoverAt = Date.now();
  // the guard makes guessing pointless
  const isAllowed = !game.guard || game.guard.allowsCode(client.ip);
  client.raw({ t: 'recovered', token: isAllowed ? game.store.recover(code) : null });
}

/** What the start page shows before the player joins. */
function sendOverview(game: Game, client: Client, token: unknown) {
  const profile = typeof token === 'string' ? game.store.get(token) : null;
  // the admin page names whoever comes back
  if (profile && !client.entity) client.account = { key: hashOf(token as string), name: profile.name };
  client.raw({
    t: 'peek',
    me: profile && {
      name: profile.name,
      bee: summarizeLife(profile.bee),
      hornet: summarizeLife(profile.hornet),
      lives: profile.meta.lives,
    },
    places: countPlaces(game),
    players: countPlayers(game),
    now: game.now(),
    col: game.summary(),
  });
}

const summarizeLife = (life: SavedLife | null) =>
  life ? { age: +Number(life.age).toFixed(1), hp: Math.round(Number(life.hp)) } : null;
