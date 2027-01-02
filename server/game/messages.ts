// Requests of the players. Every value is checked, because a client may send anything.
import type { Channel } from '../../shared/chat.ts';
import { Kind, SIGNALS } from '../../shared/constants.ts';
import { startSurge } from '../acts/surge.ts';
import type { Client } from '../client.ts';
import { skip, take } from '../duty.ts';
import type { Entity, SavedLife } from '../entity.ts';
import type { Game } from '../game.ts';
import { readToken } from '../keys.ts';
import { choose, openCard } from '../legacy.ts';
import { dressOf, levelOf, lineagePoints } from '../lineage.ts';
import { pick } from '../perks.ts';
import { keepSettings, manageAccount, redeemCode } from './account.ts';
import { noteActivity } from './attendance.ts';
import { callForHelp, sendHelpers } from './casualties.ts';
import { runDevCommand } from './dev-commands.ts';
import { sendRanking } from './league.ts';
import { manageLineage, sendAlbum, waitingPoints } from './lineage.ts';
import { countPlaces, countPlayers } from './places.ts';
import { emitSignal } from './signals.ts';

export type ClientMessage = Record<string, unknown>;

// ---- least time between two requests of the same kind, in seconds ----
const SIGNAL_INTERVAL = 1.2;
const SKIP_INTERVAL = 4;
const HELP_INTERVAL = 8;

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
    case 'joint':
      game.joints.request(client, message);
      break;
    case 'family':
      game.families.request(client, message);
      break;
    case 'friends':
      game.friends.request(client, message);
      break;
    case 'chat':
      game.chat.say(client, message.ch as Channel, String(message.m));
      break;
    case 'rules':
      game.chat.acceptRules(client, Number(message.age));
      break;
    case 'report':
      game.chat.report(client, Number(message.n));
      break;
    case 'badname':
      game.reports.reportName(client, message);
      break;
    case 'account':
      manageAccount(game, client, message);
      break;
    case 'settings':
      keepSettings(game, client, message);
      break;
    case 'recover':
      redeemCode(game, client, message);
      break;
    case 'peek':
      sendOverview(game, client, message.token);
      break;
    case 'ranking':
      sendRanking(game, client, message.token, message.long === 1);
      break;
    case 'lineage':
      manageLineage(game, client, message);
      break;
    case 'album':
      sendAlbum(game, client, message);
      break;
    case 'dev':
      if (process.env.DEV === '1' && entity) runDevCommand(game, entity, message);
      break;
  }
}

/**
 * The player has closed a life card, right after the death or at the next visit, and has chosen what passes on. Without an
 * open card, for example when another page was faster, the life simply goes on.
 */
function beginNextLife(game: Game, client: Client, message: ClientMessage) {
  const { entity } = client;
  if (entity?.alive) return;
  const token = readToken(message.token) || client.token;
  const id = game.store.keys.accountOf(token);
  const profile = game.profileOf(id);
  if (!profile) return;
  const next = message.kind === 1 && !profile.meta.child ? Kind.hornet : Kind.bee;
  const other = next === Kind.bee ? Kind.hornet : Kind.bee;
  const died = [entity?.kind ?? next, next, other].find((kind) => openCard(profile, kind));
  if (died !== undefined) choose(profile, died, next, String(message.trait ?? ''));
  if (entity) {
    client.entity = null;
    entity.client = null;
    game.disown(entity);
  }
  game.store.put(id, profile);
  const lang = entity ? client.lang : message.lang;
  // only somebody who arrives can start beside another player, not somebody who has just died
  const company = entity ? {} : { with: message.with, beside: message.beside };
  game.join(client, { token, name: profile.name, kind: next, lang, ...company });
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

/** What the start page shows before the player joins. */
function sendOverview(game: Game, client: Client, token: unknown) {
  const id = game.store.keys.accountOf(readToken(token));
  const profile = id ? game.profileOf(id) : null;
  // the admin page names whoever comes back
  if (profile && !client.entity) client.account = { id, name: profile.name };
  client.raw({
    t: 'peek',
    me: profile && {
      name: profile.name,
      bee: summarizeLife(profile.bee),
      hornet: summarizeLife(profile.hornet),
      lives: profile.meta.lives,
      child: profile.meta.child,
      signed: game.store.logins.has(id) ? 1 : undefined,
      kin: levelOf(profile),
      pts: lineagePoints(profile),
      free: { bee: waitingPoints(profile, Kind.bee), hornet: waitingPoints(profile, Kind.hornet) },
      style: dressOf(profile, game.weeks.isChampion(id)),
      family: game.families.summaryFor(id),
    },
    ways: game.loginWays.length ? game.loginWays : undefined,
    places: countPlaces(game),
    players: countPlayers(game),
    now: game.now(),
    col: game.summary(),
  });
}

const summarizeLife = (life: SavedLife | null) =>
  life ? { age: +Number(life.age).toFixed(1), hp: Math.round(Number(life.hp)) } : null;
