// The account of a player on several devices. A code opens it on one more device, and the ones before stay signed in: the
// bee goes to the page that was opened last. Nobody has to give a name or an address for this. Whoever likes can also sign
// in (see login.ts).
import type { Client } from '../client.ts';
import type { Owner } from '../entity.ts';
import type { Game } from '../game.ts';
import { readToken, TRANSFER_SECONDS } from '../keys.ts';
import { forgetAddresses } from './children.ts';
import { eraseAccount } from './erase.ts';
import type { ClientMessage } from './messages.ts';
import { countSecond, playedSeconds } from './played-time.ts';

/** Least time between two requests of the same kind, in seconds, and between two attempts with a code, in ms. */
const REQUEST_INTERVAL = 0.5;
const REDEEM_INTERVAL_MS = 1500;

/**
 * Whoever has played for this long, in seconds, has something to lose: the card of the life offers a code. Without such a
 * card the game does it later, at the first of its steps.
 */
const WORTH_KEEPING = 600;
const OFFERED_IN_GAME = 3600;
const OFFER_STEP = 300;

// ---- requests ----

/**
 * transfer: a code for another device that is at hand. backup: a code to write down. signout: only this device stays.
 * child: turns the account into the profile of a child, or back. logins: only asks. unlink: a login no longer opens the
 * account. delete: the account is gone for good. All others tell how many devices are signed in, whether there is a code
 * that somebody has written down, and which logins open the account.
 */
export function manageAccount(game: Game, client: Client, message: ClientMessage) {
  const { keys } = game.store;
  const request = String(message.do);
  const token = readToken(message.token);
  const id = keys.accountOf(token);
  if (!id || game.time - (client.accountAt[request] ?? -99) <= REQUEST_INTERVAL) return;
  client.accountAt[request] = game.time;
  if (request === 'delete') {
    // this page hears of it like every other one with the account
    client.account = { id, name: '' };
    eraseAccount(game, id);
    return;
  }
  const answer: Record<string, unknown> = { t: 'account', do: request };
  if (request === 'transfer') Object.assign(answer, { code: keys.transferCode(id), s: TRANSFER_SECONDS });
  else if (request === 'backup') answer.code = keys.backupCode(id);
  else if (request === 'child') answer.child = setChild(game, id, message.on === 1);
  else if (request === 'unlink') game.store.logins.unlink(id, Number(message.id));
  else if (request === 'signout') signOutOthers(game, client, id, token);
  const logins = game.store.logins.of(id);
  client.raw({ ...answer, devices: keys.countOf(id), backup: keys.hasBackupCode(id) ? 1 : 0, logins });
}

/** How the player likes to play. Every other device of the account gets it at the next visit. */
export function keepSettings(game: Game, client: Client, message: ClientMessage) {
  const id = game.store.keys.accountOf(readToken(message.token));
  const profile = game.profileOf(id);
  if (!profile || game.time - (client.accountAt.settings ?? -99) <= REQUEST_INTERVAL) return;
  client.accountAt.settings = game.time;
  // two devices never have the same time, whatever the clock does
  const at = Math.max(Date.now(), (profile.meta.settings?.at ?? 0) + 1);
  profile.meta.settings = { at, v: message.v as object };
  game.store.put(id, profile);
  client.raw({ t: 'settings', at });
}

function setChild(game: Game, id: string, isChild: boolean): 0 | 1 {
  const profile = game.profileOf(id);
  if (!profile) return 0;
  if (isChild) {
    profile.meta.child = 1;
    forgetAddresses(game, id);
  } else delete profile.meta.child;
  game.store.put(id, profile);
  return isChild ? 1 : 0;
}

function signOutOthers(game: Game, client: Client, id: string, token: string) {
  game.store.keys.dropOthers(id, token);
  const playing = game.owned.get(id)?.client;
  if (!playing || playing === client) return;
  playing.raw({ t: 'other' });
  playing.ws.close(1000, 'signed out');
}

/** Exchanges a code for a key of its account. keys: those of everybody who plays in the browser. */
export function redeemCode(game: Game, client: Client, { code, keys }: ClientMessage) {
  if (Date.now() - client.recoverAt < REDEEM_INTERVAL_MS) return;
  client.recoverAt = Date.now();
  // the guard makes guessing pointless
  const isAllowed = !game.guard || game.guard.allowsCode(client.ip);
  const known = Array.isArray(keys) ? keys.map(readToken) : [];
  const token = isAllowed ? game.store.keys.redeem(String(code), Date.now(), known) : null;
  const { name, child } = token ? game.store.holderOf(token) : {};
  client.raw({ t: 'recovered', token, name, child });
}

// ---- the offer of a code ----

/** Whether to tell the player now that a code keeps the account: only once, and not when there is another way into it. */
export function offerCode({ store }: Game, { id, profile }: Owner, minSeconds = WORTH_KEEPING): boolean {
  if (profile.meta.offered || playedSeconds(profile) < minSeconds) return false;
  profile.meta.offered = 1;
  return store.keys.countOf(id) === 1 && !store.keys.hasBackupCode(id) && !store.logins.has(id);
}

/** Once per second for everyone who is in the game. */
export function countPlayedTime(game: Game, client: Client, owner: Owner) {
  const seconds = countSecond(owner.profile);
  if (seconds % OFFER_STEP === 0 && offerCode(game, owner, OFFERED_IN_GAME))
    client.event({ t: 'keepsafe', h: Math.floor(seconds / 3600) });
}
