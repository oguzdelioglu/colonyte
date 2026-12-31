// What the admin can do: take somebody out of the game, ban, lift a ban, look for accounts and change the bots.
import {
  type AdminAccount,
  type AdminCommand,
  type AdminMessage,
  MAX_BAN_HOURS,
  MAX_REASON_LENGTH,
} from '../../shared/admin.ts';
import type { Client } from '../client.ts';
import { release } from '../game/departure.ts';
import type { Game } from '../game.ts';
import { banMessage } from '../moderation.ts';
import { hashOf } from '../persist.ts';
import { pointsOf, talliesOf } from '../ranking.ts';

const ACCOUNTS_SHOWN = 50;
const MAX_SEARCH_LENGTH = 40;
const ACCOUNT_KEY = /^[0-9a-f]{64}$/;
/** Code of the closing of a connection from a banned network, see main.ts. */
const TURNED_AWAY = 4001;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The command in a message, or null when it is none. */
export function readCommand(source: string): AdminCommand | null {
  let message: unknown;
  try {
    message = JSON.parse(source);
  } catch {
    return null;
  }
  if (!isRecord(message)) return null;
  const { t, id, key, network, hours, reason, q, settings } = message;
  const hasId = Number.isSafeInteger(id);
  if ((t === 'kick' || t === 'unban') && hasId) return { t, id: id as number };
  if (t === 'accounts' && typeof q === 'string') return { t, q: q.slice(0, MAX_SEARCH_LENGTH).trim() };
  // the values are checked where they are used
  if (t === 'bots' && isRecord(settings)) return { t, settings: settings as never };
  if (t !== 'ban' || typeof reason !== 'string' || typeof network !== 'boolean') return null;
  if (typeof hours !== 'number' || !(hours >= 0 && hours <= MAX_BAN_HOURS)) return null;
  const rest = { network, hours, reason: reason.slice(0, MAX_REASON_LENGTH).trim() };
  if (hasId) return { t, id: id as number, ...rest };
  return typeof key === 'string' && ACCOUNT_KEY.test(key) ? { t, key, ...rest } : null;
}

export function runCommand(game: Game, command: AdminCommand): AdminMessage {
  switch (command.t) {
    case 'kick':
      return { t: 'done', what: 'kick', ok: kick(game, command.id) };
    case 'ban':
      return { t: 'done', what: 'ban', ok: ban(game, command) };
    case 'unban': {
      const ok = game.moderation.lift(command.id);
      if (ok) game.journal.add('unban', null);
      return { t: 'done', what: 'unban', ok };
    }
    case 'bots':
      game.setBots(command.settings);
      return { t: 'done', what: 'bots', ok: true };
    case 'accounts':
      return { t: 'accounts', q: command.q, list: findAccounts(game, command.q) };
  }
}

const clientWith = (game: Game, id: number) => [...game.clients].find((client) => client.id === id);

/** The bee flies home, and the page goes back to its start screen. */
function takeOut(game: Game, client: Client, message: unknown) {
  if (client.entity) release(game, client);
  client.raw(message);
}

function kick(game: Game, id: number): boolean {
  const client = clientWith(game, id);
  const owner = client?.entity?.owner;
  if (!client || !owner) return false;
  game.journal.add('kick', client);
  game.moderation.kick(owner.token);
  takeOut(game, client, { t: 'refused', why: 'kicked', s: 0 });
  return true;
}

function ban(game: Game, { id, key = '', network, hours, reason }: AdminCommand & { t: 'ban' }): boolean {
  const { moderation } = game;
  const client = id === undefined ? undefined : clientWith(game, id);
  const token = client?.entity?.owner?.token;
  const player = token ? hashOf(token) : key;
  const address = network && client ? client.ip : '';
  if (!player && !address) return false;
  const name = client?.entity?.name || (key && game.store.nameOf(key)) || '';
  moderation.ban({ player, address, name, reason, hours });
  game.journal.add('ban', client ?? null, reason, name);
  expelBanned(game);
  return true;
}

/** Sends away everyone whom a ban concerns. */
function expelBanned(game: Game) {
  const { moderation } = game;
  for (const client of [...game.clients]) {
    const networkBan = moderation.banOfNetwork(client.ip);
    const found = networkBan ?? moderation.banOfPlayer(client.entity?.owner?.token ?? '');
    if (!found) continue;
    takeOut(game, client, banMessage(found, !!networkBan));
    if (networkBan) client.ws.close(TURNED_AWAY, 'banned');
  }
}

/** Accounts by a part of the name, or those who were here last. */
function findAccounts(game: Game, query: string): AdminAccount[] {
  const online = new Set<string>();
  for (const { entity } of game.clients) if (entity?.owner) online.add(hashOf(entity.owner.token));
  return game.store.findPlayers(query, ACCOUNTS_SHOWN).map(({ id, profile, updated }) => ({
    key: id,
    name: profile.name,
    points: pointsOf(talliesOf(profile).all),
    lives: profile.meta.lives,
    seen: profile.meta.seen * 1000 || updated,
    online: online.has(id),
    banned: !!game.store.findBan('player', id),
  }));
}
