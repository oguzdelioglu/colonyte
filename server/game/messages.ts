// Requests of the players. Every value is checked, because a client may send anything.
import { PERKS, SIGNALS, TRAITS } from '../../shared/constants.ts';
import type { Client } from '../client.ts';
import { skip, take } from '../duty.ts';
import type { Entity, SavedLife } from '../entity.ts';
import type { Game } from '../game.ts';
import { pick } from '../perks.ts';
import { countPlayers } from './arrival.ts';
import { callForHelp, sendHelpers } from './casualties.ts';
import { runDevCommand } from './dev-commands.ts';
import { sendRanking } from './league.ts';
import { emitSignal } from './signals.ts';

export type ClientMessage = Record<string, unknown>;

// ---- least time between two requests of the same kind, in seconds ----
const SIGNAL_INTERVAL = 1.2;
const SKIP_INTERVAL = 4;
const HELP_INTERVAL = 8;
const CODE_INTERVAL = 5;
const RECOVER_INTERVAL_MS = 1500;
/** Strikes for a wrong recovery code, which make guessing pointless. */
const WRONG_CODE_STRIKES = 3;

export function handleMessage(game: Game, client: Client, message: ClientMessage) {
  const { entity } = client;
  switch (message.t) {
    case 'join':
      game.join(client, message);
      break;
    case 'reborn':
      if (entity) beginNextLife(game, client, entity, message);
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
    case 'help':
      if (entity) requestHelp(game, client, entity);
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
      sendRanking(game, client, message.token);
      break;
    case 'dev':
      if (process.env.DEV === '1' && entity) runDevCommand(game, entity, message);
      break;
  }
}

/** After death: the next life, with a trait or one of the perks of the last one. */
function beginNextLife(game: Game, client: Client, entity: Entity, message: ClientMessage) {
  if (entity.alive || !entity.owner) return;
  const { token, profile } = entity.owner;
  const wish = String(message.trait ?? '');
  const isTrait = (TRAITS as readonly string[]).includes(wish);
  const isOwnPerk = (PERKS as readonly string[]).includes(wish) && entity.perks.includes(wish);
  profile.meta.trait = isTrait || isOwnPerk ? wish : '';
  entity.owner = null;
  entity.client = null;
  client.entity = null;
  game.owned.delete(token);
  game.store.put(token, profile);
  game.join(client, { token, name: profile.name, kind: message.kind === 1 ? 1 : 0, lang: client.lang });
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
  const token = game.store.recover(code);
  client.raw({ t: 'recovered', token });
  if (!token) client.strikes += WRONG_CODE_STRIKES;
}

/** What the start page shows before the player joins. */
function sendOverview(game: Game, client: Client, token: unknown) {
  const profile = typeof token === 'string' ? game.store.get(token) : null;
  client.raw({
    t: 'peek',
    me: profile && {
      name: profile.name,
      bee: summarizeLife(profile.bee),
      hornet: summarizeLife(profile.hornet),
      lives: profile.meta.lives,
    },
    quota: game.quota(),
    players: countPlayers(game),
    now: game.now(),
    col: game.summary(),
  });
}

const summarizeLife = (life: SavedLife | null) =>
  life ? { age: +Number(life.age).toFixed(1), hp: Math.round(Number(life.hp)) } : null;
