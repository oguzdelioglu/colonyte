// Being wounded, rescue and death.
import { Act, Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { compareWithRecords, raiseRecords } from '../../shared/records.ts';
import { WILD } from '../../shared/wild.ts';
import { Surface } from '../../shared/world.ts';
import { loseHaul } from '../acts/haul.ts';
import { endGrapple } from '../combat/grapple.ts';
import { takePrey } from '../combat/grip.ts';
import { call } from '../duty.ts';
import type { Entity, Owner } from '../entity.ts';
import type { Game } from '../game.ts';
import { bequeath } from '../legacy.ts';
import { offerCode } from './account.ts';
import { resultsOf } from './life-card.ts';
import { note } from './notebook.ts';

/** Players within this distance hear a call for help, in cm. */
const CALL_DISTANCE = 500;
/** Bots that come, from within this distance. Someone alone far away stays alone. */
const MAX_HELPERS = 2;
const HELPER_DISTANCE = 700;
/** Around the comb to another side of it is as far as this, in cm. */
const WAY_AROUND_COMB = 70;
/** A dead body disappears after this time, in seconds. */
const BODY_SECONDS = 22;
/** Whoever hit an animal within this time before its death shares the reward, in seconds. */
const HUNT_SHARE_SECONDS = 25;
/** Experience for saving a bee. The same bee pays again only after this time, in seconds. */
const RESCUE_XP = 14;
const RESCUE_PAUSE_SECONDS = 300;
/** Counter and experience for a robber bee. */
const ROBBER_REWARD = { key: 'robber', xp: 8 } as const;

// ---- wounded ----

/** Health is gone: a bee lies wounded and can be saved, a mouse runs away, everyone else dies at once. */
export function fall(game: Game, entity: Entity, by: Entity | null) {
  if (!entity.alive) return;
  entity.hp = 0;
  entity.streak = 0;
  entity.surgeSeconds = 0;
  entity.offers = [];
  entity.cargo = 0;
  loseHaul(game, entity);
  game.combat.drop(entity, true);
  letGo(game, entity);
  if (entity.kind === Kind.mouse) {
    rewardHunters(game, entity, by);
    game.wild.driveOff(entity);
    return;
  }
  if (!entity.isBee || entity.cause === 'age') {
    game.die(entity, by);
    return;
  }
  entity.downSeconds = entity.rescueSeconds;
  entity.setAct(Act.none);
  entity.web = -1;
  entity.workProgress = 0;
  if (!entity.holder) entity.body.mode = Mode.down;
  entity.client?.event({ t: 'down', c: entity.cause, s: entity.downSeconds });
  if (entity.owner) callForHelp(game, entity);
}

/** Ends its own grip on others, and that of others on it. */
export function letGo(game: Game, entity: Entity) {
  if (entity.grapple) endGrapple(game, entity.grapple);
  const { combat } = game;
  combat.release(entity);
  for (const clinger of [...entity.clingers]) combat.release(clinger);
}

/** Marks a wounded player for the other bees nearby and gives them the duty to help. */
export function callForHelp(game: Game, wounded: Entity) {
  const { x, y, z } = wounded.body;
  const isNear = (player: Entity) =>
    player !== wounded && player.distanceSquaredTo(wounded.body) < CALL_DISTANCE * CALL_DISTANCE;
  for (const client of game.clients) {
    if (!client.entity?.isBee || !isNear(client.entity)) continue;
    client.event({
      t: 'sos',
      id: wounded.id,
      by: wounded.name,
      x: Math.round(x),
      y: Math.round(y),
      z: Math.round(z),
    });
  }
  for (const { entity } of game.clients) {
    if (entity && isNear(entity)) call(game, entity, 'rescue', wounded, wounded.downSeconds);
  }
}

/** The nearest bots that are free come to help. */
export function sendHelpers(game: Game, wounded: Entity) {
  const candidates = game.entities
    .filter((entity) => canHelp(entity, wounded))
    .sort((a, b) => wayTo(wounded, a) - wayTo(wounded, b));
  const alreadyComing = game.entities.filter((entity) => entity.bot?.patient === wounded).length;
  let coming = alreadyComing;
  for (const { bot } of candidates) {
    if (coming >= MAX_HELPERS || !bot || bot.patient) continue;
    bot.rescue(wounded);
    coming++;
  }
  if (coming > alreadyComing || !coming) wounded.client?.event({ t: 'coming', n: coming });
}

function canHelp(entity: Entity, wounded: Entity): boolean {
  const { bot } = entity;
  if (!bot || !entity.isBee || entity.owner || !entity.isOnFeet) return false;
  if (entity.holder || entity.cling || entity.hp <= 40 || entity.energy <= 25) return false;
  if (bot.role === 'idle' || bot.patient === wounded) return false;
  if (entity.distanceSquaredTo(wounded.body) >= HELPER_DISTANCE * HELPER_DISTANCE) return false;
  return wounded.inside < 0.5 || wounded.body.tag === Surface.comb || isOnSameSurface(entity, wounded);
}

function wayTo(wounded: Entity, helper: Entity) {
  const distance = Math.sqrt(helper.distanceSquaredTo(wounded.body));
  return wounded.inside < 0.5 || isOnSameSurface(helper, wounded) ? distance : distance + WAY_AROUND_COMB;
}

const isOnSameSurface = ({ body: a }: Entity, { body: b }: Entity) =>
  a.tag === b.tag && a.ref === b.ref && a.nx * b.nx > 0.5;

export function revive(game: Game, wounded: Entity, rescuer: Entity) {
  if (!wounded.alive || wounded.hp > 0) return;
  wounded.hp = 45;
  wounded.energy = Math.max(wounded.energy, 40);
  wounded.heat = Math.max(wounded.heat, 33);
  wounded.wet *= 0.4;
  wounded.body.mode = Mode.walk;
  wounded.setAct(Act.none);
  wounded.lastHurt = game.time;
  if (game.time - wounded.savedAt > RESCUE_PAUSE_SECONDS) {
    wounded.savedAt = game.time;
    game.gain(rescuer, 'nurse', RESCUE_XP);
    game.count(rescuer, 'rescue', 1);
    game.bonds.countRescue(rescuer, wounded);
  }
  wounded.client?.event({ t: 'saved', by: rescuer.name });
  rescuer.client?.event({ t: 'rescued', by: wounded.name });
}

// ---- death ----

export function die(game: Game, entity: Entity, by: Entity | null) {
  if (!entity.alive) return;
  game.combat.drop(entity, true);
  if (entity.holder) {
    entity.holder.holding = null;
    entity.holder = null;
  }
  letGo(game, entity);
  entity.body.mode = Mode.dead;
  entity.hp = 0;
  entity.web = -1;
  entity.setAct(Act.none);
  entity.downSeconds = BODY_SECONDS;
  if (entity.isBee) game.colony.lose(1);
  if (entity.isHornet) {
    game.year.count('foes');
    if (entity.bot && !entity.bot.isRaider) game.nest.lose();
  }
  if (entity.kind > Kind.bird || entity.isRival) rewardHunters(game, entity, by);
  else if (by && by !== entity) game.count(by, 'kill', 1);
  if (entity.kind === Kind.queen) {
    game.colony.succession.loseQueen();
    game.broadcast({ t: 'colony', e: 'queendead' });
    game.chat.tell('colony', 'queendead');
  }
  if (entity.owner) endLife(game, entity, entity.owner, by);
}

/** Everyone who hit the animal shortly before gets a share. */
function rewardHunters(game: Game, animal: Entity, by: Entity | null) {
  const { key, xp } = animal.isRival ? ROBBER_REWARD : WILD[animal.kind]!;
  for (const [hunter, hitAt] of animal.hitters) {
    if (hunter.gone || !hunter.alive || game.time - hitAt > HUNT_SHARE_SECONDS) continue;
    game.count(hunter, key, 1);
    game.count(hunter, 'hunt', 1);
    game.gain(hunter, 'guard', xp);
    hunter.energy = Math.min(100, hunter.energy + (hunter.isHornet ? 14 : 6));
    game.events.contribute(hunter, 'kill', animal.foeKind, 1);
    // a hornet carries the grub to the nest
    if (animal.kind === Kind.grub && hunter === by && hunter.isHornet && !hunter.holding) takePrey(hunter, animal);
    hunter.client?.event({ t: 'slain', k: animal.foeKind, xp, own: hunter === by ? 1 : 0 });
  }
  animal.hitters.clear();
}

/** Closes the life of a player: the card, the inheritance and the profile. */
function endLife(game: Game, entity: Entity, owner: Owner, by: Entity | null) {
  const { id, profile } = owner;
  const { meta } = profile;
  const results = resultsOf(entity);
  const records = { ...meta.records, age: meta.best };
  const card = { ...game.card(entity, by), rec: compareWithRecords(entity.kind, results, records) };
  meta.records = raiseRecords(records, results);
  meta.lives++;
  meta.best = Math.max(meta.best, entity.age);
  if (card.full) note(entity, 'moment', 'fulllife');
  game.families.noteLife(entity);
  game.store.album.add(id, card);
  // the card stays until the player has chosen what passes on, also when the connection is lost before
  bequeath(profile, entity, card);
  if (entity.isBee) profile.bee = null;
  else profile.hornet = null;
  const { client } = entity;
  if (client) {
    game.journal.add('death', client, entity.cause || 'age');
    game.chat.tell('death', entity.cause || 'age', entity);
    client.event({ t: 'death', card, ...(offerCode(game, owner) && { offer: 1 }) });
  }
  // a player who is away sees the card at the next visit
  else game.disown(entity);
  game.store.put(id, profile);
}
