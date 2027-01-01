// What the admin can do: take somebody out of the game, ban, lift a ban, settle what was reported, look for accounts, delete
// one, look after the names of players and families and change the bots.
import {
  ACCOUNT_SORTS,
  ACCOUNT_STATUSES,
  type AccountQuery,
  type AdminCommand,
  type AdminMessage,
  MAX_ACCOUNTS_SHOWN,
  MAX_BAN_HOURS,
  MAX_REASON_LENGTH,
} from '../../shared/admin.ts';
import { DECISIONS } from '../../shared/reports.ts';
import type { Client } from '../client.ts';
import { release } from '../game/departure.ts';
import { eraseAccount } from '../game/erase.ts';
import type { Game } from '../game.ts';
import { banMessage } from '../moderation.ts';
import { describeAccount, listAccounts } from './accounts.ts';

const MAX_SEARCH_LENGTH = 40;
const ACCOUNT_KEY = /^[0-9a-f]{64}$/;
const ALL_DECISIONS = Object.values(DECISIONS).flat();
/** Code of the closing of a connection from a banned network, see main.ts. */
const TURNED_AWAY = 4001;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What to look for, or null when something is missing. */
function readQuery(value: unknown): AccountQuery | null {
  if (!isRecord(value)) return null;
  const { q, kind, country, source, limit } = value;
  const status = ACCOUNT_STATUSES.find((one) => one === value.status);
  const sort = ACCOUNT_SORTS.find((one) => one === value.sort);
  if (typeof q !== 'string' || !status || !sort) return null;
  if (!Number.isSafeInteger(kind) || !Number.isSafeInteger(limit)) return null;
  if (typeof country !== 'string' || !/^([A-Z]{2})?$/.test(country)) return null;
  if (typeof source !== 'string' || !/^[a-z]{0,20}$/.test(source)) return null;
  return {
    q: q.slice(0, MAX_SEARCH_LENGTH).trim(),
    status,
    kind: kind as number,
    country,
    source,
    sort,
    limit: Math.min(MAX_ACCOUNTS_SHOWN, Math.max(1, limit as number)),
  };
}

/** The command in a message, or null when it is none. */
export function readCommand(source: string): AdminCommand | null {
  let message: unknown;
  try {
    message = JSON.parse(source);
  } catch {
    return null;
  }
  if (!isRecord(message)) return null;
  const { t, id, key, network, hours, reason, query, settings, name, decision } = message;
  const hasId = Number.isSafeInteger(id);
  if ((t === 'kick' || t === 'unban' || t === 'dissolve') && hasId) return { t, id: id as number };
  // the name is checked like one that a player chooses
  if (t === 'rename') return hasId && typeof name === 'string' ? { t, id: id as number, name } : null;
  if (t === 'settle') {
    const chosen = ALL_DECISIONS.find((one) => one === decision);
    return hasId && chosen ? { t, id: id as number, decision: chosen } : null;
  }
  if (t === 'accounts') {
    const wanted = readQuery(query);
    return wanted && { t, query: wanted };
  }
  const isAccount = typeof key === 'string' && ACCOUNT_KEY.test(key);
  if (t === 'account' || t === 'erase' || t === 'takename') return isAccount ? { t, key } : null;
  const isTime = typeof hours === 'number' && hours >= 0 && hours <= MAX_BAN_HOURS;
  if (t === 'mute') return isAccount && isTime ? { t, key, hours } : null;
  // the values are checked where they are used
  if (t === 'bots' && isRecord(settings)) return { t, settings: settings as never };
  if (t !== 'ban' || typeof reason !== 'string' || typeof network !== 'boolean') return null;
  if (!isTime) return null;
  const rest = { network, hours, reason: reason.slice(0, MAX_REASON_LENGTH).trim() };
  if (hasId) return { t, id: id as number, ...rest };
  return isAccount ? { t, key, ...rest } : null;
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
    case 'mute': {
      const { key, hours } = command;
      const ok = game.chat.silence(key, hours);
      if (ok) game.journal.add(hours ? 'mute' : 'unmute', null, '', game.store.accounts.nameOf(key));
      return { t: 'done', what: hours ? 'mute' : 'unmute', ok };
    }
    case 'settle':
      return { t: 'done', what: 'settle', ok: game.reports.settle(command.id, command.decision) };
    case 'takename':
      return { t: 'done', what: 'takename', ok: game.reports.takeName(command.key) };
    case 'rename':
      return { t: 'done', what: 'rename', ok: game.families.rename(command.id, command.name) };
    case 'dissolve':
      return { t: 'done', what: 'dissolve', ok: game.families.dissolve(command.id) };
    case 'erase':
      return { t: 'done', what: 'erase', ok: eraseAccount(game, command.key) };
    case 'bots':
      game.setBots(command.settings);
      return { t: 'done', what: 'bots', ok: true };
    case 'accounts':
      return { t: 'accounts', ...listAccounts(game, command.query) };
    case 'account':
      return { t: 'account', key: command.key, detail: describeAccount(game, command.key) };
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
  game.moderation.kick(owner.id);
  takeOut(game, client, { t: 'refused', why: 'kicked', s: 0 });
  return true;
}

function ban(game: Game, { id, key = '', network, hours, reason }: AdminCommand & { t: 'ban' }): boolean {
  const { moderation } = game;
  const client = id === undefined ? undefined : clientWith(game, id);
  const player = client ? (client.account?.id ?? '') : key;
  const address = network ? (client?.ip ?? game.store.accounts.get(key)?.ip ?? '') : '';
  if (!player && !address) return false;
  const name = client?.account?.name ?? game.store.accounts.nameOf(player);
  moderation.ban({ player, address, name, reason, hours });
  game.journal.add('ban', client ?? null, reason, name);
  if (player) game.reports.settleMessagesOf(player, 'banned');
  expelBanned(game);
  return true;
}

/** Sends away everyone whom a ban concerns. */
function expelBanned(game: Game) {
  const { moderation } = game;
  for (const client of [...game.clients]) {
    const networkBan = moderation.banOfNetwork(client.ip);
    const found = networkBan ?? moderation.banOfPlayer(client.entity?.owner?.id ?? '');
    if (!found) continue;
    takeOut(game, client, banMessage(found, !!networkBan));
    if (networkBan) client.ws.close(TURNED_AWAY, 'banned');
  }
}
