// A player joins: with a new life, with the stored one, or by taking over a bee that is still in the world.
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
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
import type { Refusal } from '../guard.ts';
import { readToken } from '../keys.ts';
import { inherit, legacyOf, openCard } from '../legacy.ts';
import { applyLineage } from '../lineage.ts';
import { banMessage } from '../moderation.ts';
import { propose } from '../perks.ts';
import type { Profile, Store } from '../persist.ts';
import { awayLimit, noteActivity } from './attendance.ts';
import { type Company, findCompany, introduce, placeBeside } from './beside.ts';
import { beBorn, beBornAgain } from './birth.ts';
import { sendHome } from './departure.ts';
import { forgetGoals } from './goals.ts';
import type { ClientMessage } from './messages.ts';
import { nameFor } from './naming.ts';
import { placeInNest, placeOnComb } from './placement.ts';
import { countPlaces, roomForMore } from './places.ts';
import { fillPopulation } from './population.ts';
import { tellMissedResults } from './results.ts';
import { depthAtHome } from './surroundings.ts';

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
  client.lang = message.lang === 'tr' ? 'tr' : 'en';
  client.isGuest = message.guest === 1;
  const visitor = recognize(game, readToken(message.token));
  const isChild = visitor.profile ? !!visitor.profile.meta.child : message.child === 1;
  const kind = message.kind === 1 && !isChild ? Kind.hornet : Kind.bee;
  const refusal = refuse(game, client, visitor, kind);
  if (refusal) {
    client.raw(refusal);
    return;
  }
  const { id, token, profile } = visitor.profile ? (visitor as Account) : openAccount(game.store, isChild);
  // also an account that was opened by signing in, before anybody has played with it
  if (!profile.meta.seen) noteOrigin(profile, client);
  const { name, isRefused } = nameFor(profile, String(message.name ?? ''), client.lang);
  profile.name = name;
  profile.meta.seen = Math.round(Date.now() / 1000);
  leaveOtherBody(game, id, kind);
  const company = findCompany(game, client, message, kind, isChild);
  let entity = bodyOf(game, id, kind);
  const isBack = !!entity;
  if (entity) takeOver(entity);
  else {
    entity = game.spawn(kind);
    entity.owner = { id, profile };
    applyLineage(entity);
    game.weeks.crown(entity);
    enterWorld(game, entity, profile, company);
  }
  game.owned.set(id, entity);
  connect(client, entity, profile);
  client.token = token;
  game.store.keys.noteUse(token);
  noteVisit(game, client, entity);
  game.journal.add('join', client, isBack ? 'back' : describeVisit(profile));
  noteActivity(game, client, secondsAway);
  game.save(entity);
  if (entity.isBee) fillPopulation(game);
  sendWelcome(game, client, entity, token, profile);
  if (isRefused) client.raw({ t: 'renamed', name });
  if (company && !isBack) introduce(entity, company.host);
  game.friends.welcome(entity);
  game.parties.welcome(entity, company);
  game.teams.step();
  // the work of a party may be the one from before: only a change is announced to those who share it
  if (entity.duty) send(game, entity);
  else nextDuty(game, entity);
  game.families.welcome(entity);
  game.chat.welcome(client, entity, isBack);
  if (entity.owner) tellMissedResults(game, client, entity.owner);
}

// ---- accounts ----

interface Account {
  id: string;
  /** the key of this browser */
  token: string;
  profile: Profile;
}
/** Whoever stands at the door: `profile` is null for somebody new. */
type Visitor = Omit<Account, 'profile'> & { profile: Profile | null };

function recognize(game: Game, token: string): Visitor {
  const id = game.store.keys.accountOf(token);
  return { id, token, profile: id ? game.profileOf(id) : null };
}

/** The profile is not stored yet. */
export function openAccount(store: Store, isChild = false): Account {
  const profile = newProfile(store.invite());
  if (isChild) profile.meta.child = 1;
  return { ...store.keys.create(), profile };
}

function noteOrigin({ meta }: Profile, { origin }: Client) {
  const { source, referrer, campaign, invited } = origin;
  meta.from = { source, referrer, campaign, invited, at: Date.now() };
}

// ---- who may come in ----

/** The message for somebody who cannot play now; null: the way is free. */
function refuse(game: Game, client: Client, { id, profile }: Visitor, kind: number): object | null {
  const { moderation } = game;
  const ban = moderation.banOfPlayer(id) ?? moderation.banOfNetwork(client.ip);
  if (ban) return banMessage(ban, false);
  if (moderation.wasKicked(id)) return { t: 'refused', why: 'kicked', s: 0 };
  // a life has ended while the player was away: the next one begins when the player has seen the card
  const card = profile && openCard(profile, kind);
  if (card) return { t: 'missed', card };
  if (!game.owned.has(id)) {
    if (!roomForMore(game)) return { t: 'full' };
    const why = findCrowd(game, client, !profile);
    if (why) return { t: 'refused', why, s: 0 };
  }
  if (kind === Kind.hornet && !bodyOf(game, id, kind)) {
    const { hornets } = countPlaces(game);
    if (hornets.taken >= hornets.total) return { t: 'nohornet' };
  }
  return null;
}

/** One network cannot fill the meadow. Whoever still has a bee in the world gets it back in any case. */
function findCrowd({ guard, clients }: Game, client: Client, isNew: boolean): Refusal | null {
  if (!guard) return null;
  const playing = [...clients].filter((other) => other.entity).map(({ ip }) => ip);
  if (!guard.hasRoomFor(client.ip, playing)) return 'crowded';
  return isNew && !guard.allowsNewLife(client.ip) ? 'lives' : null;
}

/** For the journal: whether this is somebody's very first life. */
const describeVisit = ({ bee, hornet, meta }: Profile) => (bee || hornet || meta.lives ? '' : 'new');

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
    // nobody who begins at level 0 needs to be told what the lineage was worth before
    meta: { lives: 0, best: 0, seen: 0, inv: invite, lineage: { told: 0 } },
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

// ---- bodies ----

/** The living being of an account that is of this kind. After a change of the side there can be one of each. */
const bodyOf = (game: Game, id: string, kind: number) =>
  game.entities.find((entity) => entity.owner?.id === id && entity.kind === kind && entity.alive);

/** One player steers one being: another page lets go of its own, and a being of the other side finds its way home. */
function leaveOtherBody(game: Game, id: string, kind: number) {
  const other = game.owned.get(id);
  if (!other) return;
  closeOtherTab(other);
  const isWanted = other.kind === kind && other.alive;
  if (!isWanted && !other.bot) sendHome(game, other);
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

function noteVisit(game: Game, client: Client, { name, kind, owner }: Entity) {
  const { id } = owner!;
  client.account = { id, name };
  client.visit = game.store.visits.begin(id, { ip: client.address, ...client.origin, lang: client.lang, kind });
}

// ---- lives ----

function enterWorld(game: Game, entity: Entity, profile: Profile, company: Company | null) {
  const saved = entity.isBee ? profile.bee : profile.hornet;
  const { at } = profile.meta;
  profile.meta.at = null;
  if (saved) {
    entity.load(saved);
    // lives from before the lineages do not say what they began with
    if (!saved.inherited) entity.inherited = { ...legacyOf(profile, entity.kind).xp };
    const isBackSoon = returnToPlace(game, entity, at);
    if (company?.isAtScreen && !isBackSoon) placeBeside(game, entity, company.host);
    if (entity.isHornet && !entity.stat.exit) firstDuty(game, entity);
    else if (!entity.duty) nextDuty(game, entity);
    return;
  }
  beginLife(game, entity, profile, company);
}

/** Returns whether the player was away only for a moment: then the life goes on where it was, otherwise at home. */
function returnToPlace(game: Game, entity: Entity, at: Profile['meta']['at']): boolean {
  if (entity.hp <= 0) entity.hp = MIN_RETURN_HEALTH;
  const { body } = entity;
  const isBackSoon = !!at && at.kind === entity.kind && Date.now() - at.t < RETURN_WINDOW_MS;
  if (isBackSoon) {
    Object.assign(body, at.body);
    if (body.mode === Mode.dance) body.mode = Mode.walk;
    else if (body.mode !== Mode.walk) Object.assign(body, { mode: Mode.fly, nx: 0, ny: 1, nz: 0, air: 1 });
  } else if (entity.isHornet) placeInNest(game, entity);
  else if (!placeInBed(game, entity)) placeOnComb(game, entity, game.rng.pick(RETURN_SIDES));
  if (depthAtHome(game, entity) > 0.5) {
    entity.energy = Math.max(entity.energy, HOME_ENERGY);
    entity.heat = Math.max(entity.heat, HOME_HEAT);
  }
  return isBackSoon;
}

/** A bee of a family wakes up in the corner of its family. Returns whether there is one. */
function placeInBed(game: Game, entity: Entity): boolean {
  const bed = game.families.bedOf(entity.owner!.id);
  if (!bed) return false;
  game.stand(entity, game.world.cell(bed.cell));
  Object.assign(entity.body, { hy: bed.up, hz: bed.ahead });
  return true;
}

function beginLife(game: Game, entity: Entity, profile: Profile, company: Company | null) {
  inherit(entity, profile);
  entity.born = Date.now();
  if (entity.isHornet) {
    entity.age = 0.2;
    placeInNest(game, entity);
  } else if (!hasFinishedLessons(entity)) beBorn(game, entity, company?.host ?? null);
  else beBornAgain(game, entity);
  if (company) placeBeside(game, entity, company.host);
  if (entity.isBee && hasFinishedLessons(entity)) nextDuty(game, entity);
  else firstDuty(game, entity);
}

// ---- first messages ----

function sendWelcome(game: Game, client: Client, entity: Entity, token: string, { meta }: Profile) {
  // the page starts without a party, friends, a family and goals
  game.parties.forget(client);
  game.friends.forget(client);
  game.families.forget(client);
  forgetGoals(client);
  const logins = game.store.logins.of(game.store.keys.accountOf(token));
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
    child: meta.child,
    settings: meta.settings,
    logins: logins.length ? logins : undefined,
  });
  client.raw(game.sky.message());
  client.raw(game.hazards.state());
  client.raw({ t: 'col', ...game.summary() });
  client.bin(game.flora.all());
  client.bin(game.colony.all());
  entity.toldRace = null;
  tellHaul(game, entity);
  tellSurge(entity);
  tellGold(game, entity);
  entity.sendSummary(true);
  propose(game, entity);
  const event = game.events.stateFor(entity);
  if (event) client.raw(event);
}

/** At a cell the camera looks past the opening along the comb, to the light of the entrance, by this angle. */
const VIEW_ALONG_COMB = 0.62;

/** Direction of the camera at the start: towards the opening of the cell or the comb, otherwise ahead. */
function viewYaw({ body }: Entity): number {
  if (body.mode === Mode.cell) return Math.atan2(body.hx * Math.cos(VIEW_ALONG_COMB), -Math.sin(VIEW_ALONG_COMB));
  if (body.tag === Surface.comb) return Math.asin(clamp(body.nx, -1, 1));
  return Math.atan2(-body.hx, -body.hz);
}
