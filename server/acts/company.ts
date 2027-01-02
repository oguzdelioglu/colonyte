// Work with another bee: rescuing, feeding, grooming, asking for food and looking after the queen.
import { Hint, Mode } from '../../shared/actions.ts';
import { HEAT, Kind } from '../../shared/constants.ts';
import { Surface } from '../../shared/world.ts';
import { WAITING } from '../bots/guest.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { offerCombWork } from './comb-choice.ts';
import { type Choice, hasRoomForLoad, setHint } from './hints.ts';

/** From this far away the use key reaches the bee a duty is about, in cm. */
const PARTNER_REACH = 4.2;
/** The partner chosen before keeps this advantage over nearer ones, in cm. */
const PARTNER_PREFERENCE = 1.5;
/** Work with a bee that is not part of a duty happens face to face, in cm. */
const SEARCH_RADIUS = 3.2;
const FACE_TO_FACE = 2.6;
/** Least cosine between the direction of the head and the direction to the other bee. */
const MIN_FACING = 0.25;
/** Asking for food with a score below this can wait for work in the cells. */
const URGENT_SCORE = 100;

interface PartnerWork {
  hint: number;
  /** Whether the bee has what the work takes. */
  isReady: (entity: Entity) => boolean;
  /** What the partner does must not change when somebody comes: it tells who that is. */
  isWatched?: boolean;
}

/** Duties that are about another bee. */
const PARTNER_DUTIES: Record<string, PartnerWork> = {
  queen: { hint: Hint.feedQueen, isReady: (entity) => entity.jelly > 0.04 },
  groom: { hint: Hint.groom, isReady: () => true },
  give: { hint: Hint.give, isReady: (entity) => entity.nectar > 0.03 },
  mouth: { hint: Hint.give, isReady: (entity) => entity.nectar > 0.03 && entity.duty?.part === 'give' },
  care: { hint: Hint.give, isReady: (entity) => entity.nectar > 0.03 && entity.duty?.part === 'feed' },
  stray: { hint: Hint.give, isReady: (entity) => entity.nectar > 0.03 && entity.duty?.part === 'feed' },
  wake: { hint: Hint.thaw, isReady: (entity) => entity.duty?.part === 'warm' },
  ask: { hint: Hint.ask, isReady: (entity) => entity.energy < 97 },
  thaw: { hint: Hint.thaw, isReady: () => true },
  shift: { hint: Hint.unload, isReady: hasRoomForLoad },
  inspect: { hint: Hint.sniff, isReady: () => true, isWatched: true },
};

/**
 * Selects the bee a duty is about. Cells do not get in the way then: a near bee is chosen without facing it,
 * and a bot usually waits for the player. True when no other work may be offered.
 */
export function offerPartnerWork(game: Game, entity: Entity, previous: Choice): boolean {
  const duty = entity.duty?.k;
  const work = duty === undefined ? undefined : PARTNER_DUTIES[duty];
  if (!work || entity.bot || !work.isReady(entity)) return false;
  const { body } = entity;
  const previousId = previous.hint === work.hint ? previous.target : -1;
  let nearest: Entity | null = null;
  let nearestDistance = 1e9;
  for (const other of game.near(body.x, body.y, body.z, PARTNER_REACH * 2)) {
    if (!isPossiblePartner(entity, other)) continue;
    const distance = Math.sqrt(other.distanceSquaredTo(body)) - (other.id === previousId ? PARTNER_PREFERENCE : 0);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = other;
    }
  }
  if (!nearest) return false;
  if (nearest.bot && !nearest.bot.isNumb && !work.isWatched) nearest.bot.pause(1, entity);
  // on the way to the queen no work in the cells is offered
  if (nearestDistance > PARTNER_REACH) return duty === 'queen';
  setHint(entity, work.hint, nearest.id);
  return true;
}

function isPossiblePartner(entity: Entity, other: Entity): boolean {
  const duty = entity.duty!;
  if (other === entity || !(duty.k === 'queen' ? other.kind === Kind.queen : other.isBee)) return false;
  if (other.body.mode !== Mode.walk || !isOnSameSide(entity, other)) return false;
  if (duty.k === 'queen') return true;
  if (duty.k === 'shift' || duty.k === 'inspect') return other.bot?.state === WAITING && other.bot.scene === duty.scene;
  if (duty.k === 'groom') return !duty.seen?.includes(other.id);
  if (duty.k === 'thaw' || duty.k === 'wake') return !!other.bot?.isNumb;
  if (duty.foe) return other.id === duty.foe[0];
  return duty.mate === undefined ? !!other.bot : other.id === duty.mate;
}

function isOnSameSide(entity: Entity, other: Entity): boolean {
  const a = entity.body;
  const b = other.body;
  return b.tag === a.tag && b.nx * a.nx + b.ny * a.ny + b.nz * a.nz >= 0.3;
}

/** A bee that floats on the water: it cannot do anything there but help another one. */
export const isSwimming = ({ body }: Entity) => body.mode === Mode.fly && body.swim > 0;

/** Someone wounded nearby comes before all other work, also on a flower and in the water. True when there is one. */
export function offerRescue(game: Game, entity: Entity): boolean {
  if (entity.bot && !entity.bot.social) return false;
  const { x, y, z } = entity.body;
  let nearest: Entity | null = null;
  let nearestDistance = SEARCH_RADIUS * SEARCH_RADIUS;
  for (const other of game.near(x, y, z, SEARCH_RADIUS)) {
    if (other === entity || other.kind > Kind.queen || other.isHornet || other.isRival) continue;
    if (other.body.mode !== Mode.down) continue;
    const distance = other.distanceSquaredTo(entity.body);
    if (distance > nearestDistance) continue;
    nearestDistance = distance;
    nearest = other;
  }
  if (!nearest) return false;
  setHint(entity, Hint.rescue, nearest.id);
  return true;
}

/**
 * A friend from the party who is too cold to take off. That is over in a few seconds and comes before all other work on
 * foot, but it does not interrupt what has begun. True when there is such a friend.
 */
export function offerWarmth(game: Game, entity: Entity, previous: Choice): boolean {
  const isWorking = entity.busy > 0;
  if (entity.bot || entity.weak || (isWorking && previous.hint !== Hint.warm)) return false;
  let nearest: Entity | null = null;
  let nearestDistance = PARTNER_REACH * PARTNER_REACH;
  for (const mate of game.parties.matesHere(entity)) {
    if (mate.body.mode !== Mode.walk) continue;
    // what has begun goes on until `warmFriend` ends it
    const hasBegun = isWorking && previous.target === (mate.id & 65535);
    if (!hasBegun && mate.heat >= HEAT.takeoff) continue;
    const distance = mate.distanceSquaredTo(entity.body);
    if (distance > nearestDistance) continue;
    nearestDistance = distance;
    nearest = mate;
  }
  if (!nearest) return false;
  setHint(entity, Hint.warm, nearest.id);
  return true;
}

/** Offers work with the bee in front. True when something was selected. */
export function offerSocialWork(game: Game, entity: Entity): boolean {
  if (entity.bot && !entity.bot.social) return false;
  const { body } = entity;
  let best: Entity | null = null;
  let bestScore = 0;
  let bestHint = 0;
  for (const other of game.near(body.x, body.y, body.z, SEARCH_RADIUS)) {
    if (other === entity || other.isHornet || other.isRival || other.body.mode === Mode.dead || other.kind > Kind.queen)
      continue;
    const x = other.body.x - body.x;
    const y = other.body.y - body.y;
    const z = other.body.z - body.z;
    const distance = Math.sqrt(x * x + y * y + z * z);
    const facing = distance > 0.01 ? (x * body.hx + y * body.hy + z * body.hz) / distance : 0;
    const isFaceToFace = distance < FACE_TO_FACE && facing > MIN_FACING;
    const hint = chooseSocialHint(entity, other, isFaceToFace);
    const score = socialScore(entity, hint, distance);
    if (score > bestScore) {
      bestScore = score;
      best = other;
      bestHint = hint;
    }
  }
  if (!best) return false;
  const canWait = bestHint === Hint.ask && bestScore < URGENT_SCORE && entity.duty?.k !== 'ask';
  if (canWait && body.tag === Surface.comb) {
    offerCombWork(game, entity);
    if (isRealWork(entity.hint)) return true;
  }
  setHint(entity, bestHint, best.id);
  return true;
}

/** Work in a cell that is preferred to asking for food. */
const isRealWork = (hint: number) =>
  hint !== Hint.none && hint !== Hint.eat && hint !== Hint.ripen && hint !== Hint.eatPollen;

function chooseSocialHint(entity: Entity, other: Entity, isFaceToFace: boolean): number {
  if (!isFaceToFace || other.body.mode !== Mode.walk) return Hint.none;
  if (other.kind === Kind.queen) return entity.jelly > 0.15 && other.energy < 92 ? Hint.feedQueen : Hint.none;
  if (other.bot?.isNumb) return entity.bot ? Hint.none : Hint.thaw;
  if (canGive(entity, other)) return Hint.give;
  if (canGroom(entity, other)) return Hint.groom;
  if (canAsk(entity, other)) return Hint.ask;
  return Hint.none;
}

function canGive(entity: Entity, other: Entity): boolean {
  const isHungryPlayer = other.energy < 55 && !other.bot;
  const isPartOfDuty = entity.duty?.k === 'give' && !!other.bot;
  return entity.nectar > 0.05 && (isHungryPlayer || isPartOfDuty);
}

function canGroom(entity: Entity, other: Entity): boolean {
  if (entity.duty?.k === 'groom') return !entity.duty.seen?.includes(other.id);
  return !entity.bot && other.hp < 60 && other.inside > 0.5;
}

function canAsk(entity: Entity, other: Entity): boolean {
  const isHungry = entity.energy < (entity.duty?.k === 'ask' ? 96 : 70) && entity.nectar < 0.05;
  return isHungry && (other.bot ? other.inside > 0.5 : other.nectar > 0.1);
}

function socialScore(entity: Entity, hint: number, distance: number): number {
  switch (hint) {
    case Hint.feedQueen:
      return 120;
    case Hint.groom:
    case Hint.thaw:
      return 112 - distance;
    case Hint.give:
      return 110 - distance;
    case Hint.ask:
      return 85 + (entity.energy < 40 ? 20 : 0) - distance;
    default:
      return 0;
  }
}
