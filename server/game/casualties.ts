// Being wounded, rescue and death.
import { Act, Mode } from '../../shared/actions.ts';
import { DOWN_BOT_S, DOWN_S, JOBS, Kind } from '../../shared/constants.ts';
import { WILD } from '../../shared/wild.ts';
import { call } from '../duty.ts';
import type { Ent, Owner } from '../ent.ts';
import type { Game } from '../game.ts';

/** Players within this distance hear a call for help, in cm. */
const CALL_DISTANCE = 500;
/** Bots that come, from within this distance. Someone alone far away stays alone. */
const MAX_HELPERS = 2;
const HELPER_DISTANCE = 700;
/** A dead body disappears after this time, in seconds. */
const BODY_SECONDS = 22;
/** The colony has no queen for this long after her death, in seconds. */
const QUEENLESS_SECONDS = 480;
/** Whoever hit an animal within this time before its death shares the reward, in seconds. */
const HUNT_SHARE_SECONDS = 25;
/** Share of the mastery that passes on to the next life. */
const INHERITED_SHARE = 0.25;

// ---- wounded ----

/** Health is gone: a bee lies wounded and can be saved, everyone else dies at once. */
export function fall(game: Game, ent: Ent, by: Ent | null) {
  if (!ent.alive) return;
  ent.hp = 0;
  ent.streak = 0;
  ent.offers = [];
  ent.cargo = 0;
  game.combat.drop(ent, true);
  letGo(game, ent);
  if (ent.kind !== Kind.bee || ent.cause === 'age') {
    game.die(ent, by);
    return;
  }
  ent.downT = ent.owner ? DOWN_S : DOWN_BOT_S;
  ent.setAct(Act.none);
  ent.web = -1;
  ent.prog = 0;
  if (!ent.holder) ent.body.mode = Mode.down;
  ent.client?.event({ t: 'down', c: ent.cause, s: ent.downT });
  if (ent.owner) callForHelp(game, ent);
}

/** Ends its own grip on others, and that of others on it. */
export function letGo({ combat }: Game, ent: Ent) {
  combat.release(ent);
  for (const clinger of [...ent.clingers]) combat.release(clinger);
}

/** Marks a wounded player for the other bees nearby and gives them the duty to help. */
export function callForHelp(game: Game, wounded: Ent) {
  const { x, y, z } = wounded.body;
  const isNear = (player: Ent) => player !== wounded && player.dist2(wounded.body) < CALL_DISTANCE * CALL_DISTANCE;
  for (const client of game.clients) {
    if (!client.ent?.isBee || !isNear(client.ent)) continue;
    client.event({
      t: 'sos',
      id: wounded.id,
      by: wounded.name,
      x: Math.round(x),
      y: Math.round(y),
      z: Math.round(z),
    });
  }
  for (const { ent } of game.clients) {
    if (ent && isNear(ent)) call(game, ent, 'rescue', wounded, wounded.downT);
  }
}

/** The nearest bots that are free come to help. */
export function sendHelpers(game: Game, wounded: Ent) {
  const candidates = game.ents
    .filter((ent) => canHelp(ent, wounded))
    .sort((a, b) => a.dist2(wounded.body) - b.dist2(wounded.body));
  const alreadyComing = game.ents.filter((ent) => ent.bot?.help === wounded).length;
  let coming = alreadyComing;
  for (const { bot } of candidates) {
    if (coming >= MAX_HELPERS || !bot || bot.help) continue;
    bot.rescue(wounded);
    coming++;
  }
  if (coming > alreadyComing || !coming) wounded.client?.event({ t: 'coming', n: coming });
}

function canHelp(ent: Ent, wounded: Ent): boolean {
  const { bot } = ent;
  if (!bot || !ent.isBee || ent.owner || !ent.up) return false;
  if (ent.holder || ent.cling || ent.hp <= 40 || ent.energy <= 25) return false;
  if (bot.role === 'idle' || bot.help === wounded) return false;
  if (ent.dist2(wounded.body) >= HELPER_DISTANCE * HELPER_DISTANCE) return false;
  // inside, only those on the same side of the same comb can get there
  return wounded.inside < 0.5 || isOnSameSurface(ent, wounded);
}

const isOnSameSurface = ({ body: a }: Ent, { body: b }: Ent) => a.tag === b.tag && a.ref === b.ref && a.nx * b.nx > 0.5;

export function revive(game: Game, wounded: Ent, rescuer: Ent) {
  if (!wounded.alive || wounded.hp > 0) return;
  wounded.hp = 45;
  wounded.energy = Math.max(wounded.energy, 40);
  wounded.heat = Math.max(wounded.heat, 33);
  wounded.wet *= 0.4;
  wounded.body.mode = Mode.walk;
  wounded.setAct(Act.none);
  wounded.lastHurt = game.time;
  game.gain(rescuer, 'nurse', 14);
  game.count(rescuer, 'rescue', 1);
  wounded.client?.event({ t: 'saved', by: rescuer.name });
  rescuer.client?.event({ t: 'rescued', by: wounded.name });
}

// ---- death ----

export function die(game: Game, ent: Ent, by: Ent | null) {
  if (!ent.alive) return;
  game.combat.drop(ent, true);
  if (ent.holder) {
    ent.holder.holding = null;
    ent.holder = null;
  }
  letGo(game, ent);
  ent.body.mode = Mode.dead;
  ent.hp = 0;
  ent.web = -1;
  ent.setAct(Act.none);
  ent.downT = BODY_SECONDS;
  if (ent.isBee) game.colony.lose(1);
  if (ent.kind > Kind.bird) rewardHunters(game, ent, by);
  else if (by && by !== ent) game.count(by, 'kill', 1);
  if (ent.kind === Kind.queen) {
    game.colony.queenless = QUEENLESS_SECONDS;
    game.broadcast({ t: 'colony', e: 'queendead' });
  }
  if (ent.owner) endLife(game, ent, ent.owner, by);
}

/** Everyone who hit the animal shortly before gets a share. */
function rewardHunters(game: Game, animal: Ent, by: Ent | null) {
  const { key, xp } = WILD[animal.kind]!;
  for (const [hunter, hitAt] of animal.hitters) {
    if (hunter.gone || !hunter.alive || game.time - hitAt > HUNT_SHARE_SECONDS) continue;
    game.count(hunter, key, 1);
    game.count(hunter, 'hunt', 1);
    game.gain(hunter, 'guard', xp);
    hunter.energy = Math.min(100, hunter.energy + (hunter.isHornet ? 14 : 6));
    game.events.did(hunter, 'kill', animal.kind, 1);
    // a hornet carries the grub to the nest
    if (animal.kind === Kind.grub && hunter === by && hunter.isHornet && !hunter.holding) {
      hunter.prey = 1;
      hunter.preyId = animal.id;
    }
    hunter.client?.event({ t: 'slain', k: animal.kind, xp, own: hunter === by ? 1 : 0 });
  }
  animal.hitters.clear();
}

/** Closes the life of a player: the card, the inheritance and the profile. */
function endLife(game: Game, ent: Ent, { token, profile }: Owner, by: Ent | null) {
  const { meta } = profile;
  const card = game.card(ent, by);
  meta.lives++;
  meta.best = Math.max(meta.best, ent.age);
  meta.heir = Object.fromEntries(JOBS.map((job) => [job, Math.round(ent.xp[job] * INHERITED_SHARE * 10) / 10]));
  if (ent.isBee) profile.bee = null;
  else profile.hornet = null;
  // a player who is away sees the card at the next visit
  if (ent.client) ent.client.event({ t: 'death', card });
  else meta.card = card;
  game.store.put(token, profile);
  if (!ent.client) {
    game.owned.delete(token);
    ent.owner = null;
  }
}
