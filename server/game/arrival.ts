// A player joins: with a new life, with the stored one, or by taking over a bee that is still in the world.
import { Mode } from '../../shared/actions.ts';
import { JOBS, Kind } from '../../shared/constants.ts';
import { PROTOCOL } from '../../shared/protocol.ts';
import { clamp } from '../../shared/rng.ts';
import { Surface } from '../../shared/world.ts';
import { tellGold } from '../acts/golden-dew.ts';
import { tellHaul } from '../acts/haul.ts';
import { tellSurge } from '../acts/surge.ts';
import type { Client } from '../client.ts';
import { firstDuty, hasFinishedLessons, nextDuty, send } from '../duty.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { plainAddress, type Refusal } from '../guard.ts';
import { banMessage } from '../moderation.ts';
import { cleanName } from '../names.ts';
import { propose } from '../perks.ts';
import { hashOf, type Profile } from '../persist.ts';
import { awayLimit, noteActivity } from './attendance.ts';
import { beBorn, beBornAgain } from './birth.ts';
import { park } from './departure.ts';
import type { ClientMessage } from './messages.ts';
import { placeInNest, placeOnComb } from './placement.ts';
import { countPlaces, roomForMore } from './places.ts';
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
  if (client.entity) return;
  const secondsAway = Math.max(0, Number(message.away) || 0);
  if (isAwayTooLong(game, secondsAway)) {
    client.raw({ t: 'rest' });
    return;
  }
  const kind = message.kind === 1 ? Kind.hornet : Kind.bee;
  client.lang = message.lang === 'tr' ? 'tr' : 'en';
  let token = readToken(message.token);
  const ban = game.moderation.banOfPlayer(token) ?? game.moderation.banOfNetwork(client.ip);
  if (ban) {
    client.raw(banMessage(ban, false));
    return;
  }
  if (game.moderation.wasKicked(token)) {
    client.raw({ t: 'refused', why: 'kicked', s: 0 });
    return;
  }
  let profile = token ? game.store.get(token) : null;
  let entity = token ? game.owned.get(token) : undefined;
  if (entity) {
    closeOtherTab(entity);
    if (profile) profile = entity.owner!.profile;
  } else if (!roomForMore(game)) {
    client.raw({ t: 'full' });
    return;
  }
  const refusal = refuse(game, client, entity, !profile);
  if (refusal) {
    client.raw({ t: 'refused', why: refusal, s: 0 });
    return;
  }
  if (entity && (entity.kind !== kind || !entity.alive)) {
    retire(game, entity, token);
    entity = undefined;
  }
  if (kind === Kind.hornet && !entity) {
    const { hornets } = countPlaces(game);
    if (hornets.taken >= hornets.total) {
      client.raw({ t: 'nohornet' });
      return;
    }
  }
  if (!profile) {
    token = game.store.token();
    profile = newProfile(game.store.invite());
    const { source, referrer, campaign, invited } = client.origin;
    profile.meta.from = { source, referrer, campaign, invited, at: Date.now() };
  }
  profile.name = cleanName(String(message.name ?? ''), profile.name || (client.lang === 'en' ? 'Bee' : 'Arı'));
  profile.meta.seen = Math.round(Date.now() / 1000);
  const isBack = !!entity;
  if (entity) takeOver(entity);
  else {
    entity = game.spawn(kind);
    entity.owner = { token, profile };
    game.owned.set(token, entity);
    enterWorld(game, entity, profile, typeof message.with === 'string' ? message.with : '');
  }
  connect(client, entity, profile);
  noteVisit(game, client, entity, token);
  game.journal.add('join', client, isBack ? 'back' : describeVisit(profile));
  noteActivity(game, client, secondsAway);
  game.save(entity);
  if (entity.isBee) fillPopulation(game);
  sendWelcome(game, client, entity, token, profile);
  game.friends.welcome(entity);
  game.parties.welcome(entity, typeof message.with === 'string' ? message.with : '');
  game.chat.welcome(client, entity, isBack);
}

/** One network cannot fill the meadow. Whoever still has a bee in the world gets it back in any case. */
function refuse({ guard, clients }: Game, client: Client, entity: Entity | undefined, isNew: boolean): Refusal | null {
  if (!guard || entity) return null;
  const playing = [...clients].filter((other) => other.entity).map(({ ip }) => ip);
  if (!guard.hasRoomFor(client.ip, playing)) return 'crowded';
  return isNew && !guard.allowsNewLife(client.ip) ? 'lives' : null;
}

/** For the journal: whether this is somebody's very first life. */
const describeVisit = ({ bee, hornet, meta }: Profile) => (bee || hornet || meta.lives ? '' : 'new');

export const readToken = (token: unknown) =>
  typeof token === 'string' && token.length > 20 && token.length < 80 ? token : '';

/** After a lost connection the page returns by itself, also when nobody is there any more. */
function isAwayTooLong(game: Game, secondsAway: number): boolean {
  const limit = awayLimit(game);
  return limit > 0 && secondsAway >= limit;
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
function closeOtherTab(entity: Entity) {
  const other = entity.client;
  if (!other) return;
  other.raw({ t: 'other' });
  other.entity = null;
  other.visit = 0;
  entity.client = null;
  other.ws.close(1000, 'opened in another tab');
}

/** Gives up a bee that is dead or of the other kind. */
function retire(game: Game, entity: Entity, token: string) {
  if (entity.alive) park(game, entity);
  else entity.owner = null;
  game.owned.delete(token);
}

/** The player gets back control of a bee that was flying home on its own. */
function takeOver(entity: Entity) {
  entity.bot = null;
  entity.orphan = 0;
  entity.queue = [];
  entity.prevBtn = 0;
  entity.lastBtn = 0;
}

function connect(client: Client, entity: Entity, profile: Profile) {
  entity.name = profile.name;
  entity.client = client;
  client.entity = entity;
  client.known.clear();
  entity.dash = 0;
}

function noteVisit(game: Game, client: Client, { name, kind }: Entity, token: string) {
  const key = hashOf(token);
  client.account = { key, name };
  client.visit = game.store.visits.begin(key, {
    ip: plainAddress(client.ip),
    ...client.origin,
    lang: client.lang,
    kind,
  });
}

// ---- lives ----

function enterWorld(game: Game, entity: Entity, profile: Profile, friendCode: string) {
  const saved = entity.isBee ? profile.bee : profile.hornet;
  const { at } = profile.meta;
  profile.meta.at = null;
  if (saved) {
    entity.load(saved);
    returnToPlace(game, entity, at);
    if (entity.isHornet && !entity.stat.exit) firstDuty(game, entity);
    else if (!entity.duty) nextDuty(game, entity);
    return;
  }
  beginLife(game, entity, profile, friendCode);
}

function returnToPlace(game: Game, entity: Entity, at: Profile['meta']['at']) {
  if (entity.hp <= 0) entity.hp = MIN_RETURN_HEALTH;
  const { body } = entity;
  if (at && at.kind === entity.kind && Date.now() - at.t < RETURN_WINDOW_MS) {
    Object.assign(body, at.body);
    if (body.mode === Mode.dance) body.mode = Mode.walk;
    else if (body.mode !== Mode.walk) Object.assign(body, { mode: Mode.fly, nx: 0, ny: 1, nz: 0, air: 1 });
  } else if (entity.isBee) placeOnComb(game, entity, game.rng.pick(RETURN_SIDES));
  else placeInNest(game, entity);
  if (entity.inside > 0.5) {
    entity.energy = Math.max(entity.energy, HOME_ENERGY);
    entity.heat = Math.max(entity.heat, HOME_HEAT);
  }
}

/** A new life inherits part of the mastery and one perk of the last one. */
function beginLife(game: Game, entity: Entity, { meta }: Profile, friendCode: string) {
  if (meta.heir) for (const job of JOBS) entity.xp[job] = meta.heir[job] ?? 0;
  entity.trait = meta.trait || '';
  entity.born = Date.now();
  if (entity.isHornet) {
    entity.age = 0.2;
    placeInNest(game, entity);
  } else if (hasFinishedLessons(entity) && !friendCode) {
    beBornAgain(game, entity);
    nextDuty(game, entity);
    return;
  } else beBorn(game, entity, friendCode);
  firstDuty(game, entity);
}

// ---- first messages ----

function sendWelcome(game: Game, client: Client, entity: Entity, token: string, { meta }: Profile) {
  // the page starts without a party and without friends
  game.parties.forget(client);
  game.friends.forget(client);
  client.raw({
    t: 'welcome',
    id: entity.id,
    token,
    inv: meta.inv,
    protocol: PROTOCOL,
    digest: game.world.digest,
    tick: game.tick,
    now: game.now(),
    kind: entity.kind,
    yaw: viewYaw(entity),
    lives: meta.lives,
  });
  client.raw(game.sky.message());
  client.raw(game.hazards.state());
  client.raw({ t: 'col', ...game.summary() });
  client.bin(game.flora.all());
  client.bin(game.colony.all());
  entity.toldRace = null;
  if (entity.duty) send(game, entity);
  tellHaul(game, entity);
  tellSurge(entity);
  tellGold(game, entity);
  entity.sendSummary();
  propose(game, entity);
  const event = entity.isBee ? game.events.state() : null;
  if (event) client.raw(event);
  if (meta.card) {
    client.raw({ t: 'missed', card: meta.card });
    meta.card = null;
  }
}

/** At a cell the camera looks past the opening along the comb, to the light of the entrance, by this angle. */
const VIEW_ALONG_COMB = 0.62;

/** Direction of the camera at the start: towards the opening of the cell or the comb, otherwise ahead. */
function viewYaw({ body }: Entity): number {
  if (body.mode === Mode.cell) return Math.atan2(body.hx * Math.cos(VIEW_ALONG_COMB), -Math.sin(VIEW_ALONG_COMB));
  if (body.tag === Surface.comb) return Math.asin(clamp(body.nx, -1, 1));
  return Math.atan2(-body.hx, -body.hz);
}
