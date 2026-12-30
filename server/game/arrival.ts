// A player joins: with a new life, with the stored one, or by taking over a bee that is still in the world.
import { Mode } from '../../shared/actions.ts';
import { JOBS, Kind, MAX_PLAYERS } from '../../shared/constants.ts';
import { PROTOCOL } from '../../shared/protocol.ts';
import { clamp } from '../../shared/rng.ts';
import { Surf } from '../../shared/world.ts';
import type { Client } from '../client.ts';
import { firstDuty, nextDuty, send } from '../duty.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';
import { cleanName } from '../names.ts';
import { propose } from '../perks.ts';
import type { Profile } from '../persist.ts';
import { beBorn } from './birth.ts';
import { park } from './departure.ts';
import type { ClientMessage } from './messages.ts';
import { placeInNest, placeOnComb } from './placement.ts';
import { fillPopulation } from './population.ts';

/** How long the place of a player is kept when the server restarts. */
const RETURN_WINDOW_MS = 120 * 1000;
/** The inner combs, where a returning bee starts. */
const RETURN_SIDES = [2, 3];
/** A stored bee without health starts with this much. */
const MIN_RETURN_HEALTH = 30;
/** Energy and heat with which a bee starts at home at least. */
const HOME_ENERGY = 30;
const HOME_HEAT = 34;

export function join(game: Game, client: Client, message: ClientMessage) {
  if (client.ent) return;
  const kind = message.kind === 1 ? Kind.hornet : Kind.bee;
  client.lang = message.lang === 'tr' ? 'tr' : 'en';
  let token = readToken(message.token);
  let profile = token ? game.store.get(token) : null;
  let ent = token ? game.owned.get(token) : undefined;
  if (ent) {
    closeOtherTab(ent);
    if (profile) profile = ent.owner!.profile;
  } else if (countPlayers(game) >= MAX_PLAYERS) {
    client.raw({ t: 'full' });
    return;
  }
  if (ent && (ent.kind !== kind || !ent.alive)) {
    retire(game, ent, token);
    ent = undefined;
  }
  if (kind === Kind.hornet && !ent) {
    const quota = game.quota();
    if (quota.have >= quota.cap) {
      client.raw({ t: 'quota', ...quota });
      return;
    }
  }
  if (!profile) {
    token = game.store.token();
    profile = newProfile(game.store.invite());
  }
  profile.name = cleanName(String(message.name ?? ''), profile.name || (client.lang === 'en' ? 'Bee' : 'Arı'));
  profile.meta.seen = Math.round(Date.now() / 1000);
  if (ent) takeOver(ent);
  else {
    ent = game.spawn(kind);
    ent.owner = { token, profile };
    game.owned.set(token, ent);
    enterWorld(game, ent, profile, typeof message.with === 'string' ? message.with : '');
  }
  connect(client, ent, profile);
  game.save(ent);
  if (ent.isBee) fillPopulation(game);
  sendWelcome(game, client, ent, token, profile);
}

const readToken = (token: unknown) =>
  typeof token === 'string' && token.length > 20 && token.length < 80 ? token : '';

export function countPlayers(game: Game): number {
  let count = 0;
  for (const { ent } of game.clients) if (ent) count++;
  return count;
}

function newProfile(invite: string): Profile {
  return {
    name: '',
    bee: null,
    hornet: null,
    meta: { lives: 0, best: 0, heir: null, trait: '', seen: 0, inv: invite, card: null },
  };
}

/** The same player has opened the game a second time: the newer tab gets the bee. */
function closeOtherTab(ent: Ent) {
  const other = ent.client;
  if (!other) return;
  other.raw({ t: 'other' });
  other.ent = null;
  ent.client = null;
  other.ws.close(1000, 'opened in another tab');
}

/** Gives up a bee that is dead or of the other kind. */
function retire(game: Game, ent: Ent, token: string) {
  if (ent.alive) park(game, ent);
  else ent.owner = null;
  game.owned.delete(token);
}

/** The player gets back control of a bee that was flying home on its own. */
function takeOver(ent: Ent) {
  ent.bot = null;
  ent.orphan = 0;
  ent.queue = [];
  ent.prevBtn = 0;
  ent.lastBtn = 0;
}

function connect(client: Client, ent: Ent, profile: Profile) {
  ent.name = profile.name;
  ent.client = client;
  client.ent = ent;
  client.known.clear();
  ent.dash = 0;
}

// ---- lives ----

function enterWorld(game: Game, ent: Ent, profile: Profile, friendCode: string) {
  const saved = ent.isBee ? profile.bee : profile.hornet;
  const { at } = profile.meta;
  profile.meta.at = null;
  if (saved) {
    ent.load(saved);
    returnToPlace(game, ent, at);
    if (ent.isHornet && !ent.stat.exit) firstDuty(game, ent);
    else if (!ent.duty) nextDuty(game, ent);
    return;
  }
  beginLife(game, ent, profile, friendCode);
}

function returnToPlace(game: Game, ent: Ent, at: Profile['meta']['at']) {
  if (ent.hp <= 0) ent.hp = MIN_RETURN_HEALTH;
  const { body } = ent;
  if (at && at.kind === ent.kind && Date.now() - at.t < RETURN_WINDOW_MS) {
    Object.assign(body, at.body);
    if (body.mode === Mode.dance) body.mode = Mode.walk;
    else if (body.mode !== Mode.walk) Object.assign(body, { mode: Mode.fly, nx: 0, ny: 1, nz: 0, air: 1 });
  } else if (ent.isBee) placeOnComb(game, ent, game.rng.pick(RETURN_SIDES));
  else placeInNest(game, ent);
  if (ent.inside > 0.5) {
    ent.energy = Math.max(ent.energy, HOME_ENERGY);
    ent.heat = Math.max(ent.heat, HOME_HEAT);
  }
}

/** A new life inherits part of the mastery and one perk of the last one. */
function beginLife(game: Game, ent: Ent, { meta }: Profile, friendCode: string) {
  if (meta.heir) for (const job of JOBS) ent.xp[job] = meta.heir[job] ?? 0;
  ent.trait = meta.trait || '';
  ent.born = Date.now();
  if (ent.isHornet) {
    ent.age = 0.2;
    placeInNest(game, ent);
  } else beBorn(game, ent, friendCode);
  firstDuty(game, ent);
}

// ---- first messages ----

function sendWelcome(game: Game, client: Client, ent: Ent, token: string, { meta }: Profile) {
  client.raw({
    t: 'welcome',
    id: ent.id,
    token,
    inv: meta.inv,
    protocol: PROTOCOL,
    digest: game.world.digest,
    tick: game.tick,
    now: game.now(),
    kind: ent.kind,
    yaw: viewYaw(ent),
    lives: meta.lives,
  });
  client.raw(game.sky.message());
  client.raw(game.hazards.state());
  client.raw({ t: 'col', ...game.summary() });
  client.bin(game.flora.all());
  client.bin(game.colony.all());
  if (ent.duty) send(game, ent);
  ent.tellMe();
  propose(game, ent);
  const event = ent.isBee ? game.events.state() : null;
  if (event) client.raw(event);
  if (meta.card) {
    client.raw({ t: 'missed', card: meta.card });
    meta.card = null;
  }
}

/** Direction of the camera at the start: towards the opening of the cell or the comb, otherwise ahead. */
function viewYaw({ body }: Ent): number {
  if (body.mode === Mode.cell) return Math.asin(clamp(body.hx, -1, 1));
  if (body.tag === Surf.comb) return Math.asin(clamp(body.nx, -1, 1));
  return Math.atan2(-body.hx, -body.hz);
}
