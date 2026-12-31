// What a life leaves to the next one: a share of the mastery, and a trait or a perk that the player chooses on the life
// card. Bees and hornets keep theirs apart, and a short life takes nothing away from what a longer one has left.
import { JOBS, type Job, Kind, PERKS, TRAITS } from '../shared/constants.ts';
import { isUsefulFor } from '../shared/perks.ts';
import type { Entity } from './entity.ts';
import type { Profile } from './persist.ts';

/** Stored in the profile: the names of the fields must not change. */
export interface Legacy {
  /** experience with which the next life begins */
  xp: Partial<Record<Job, number>>;
  /** perks of the last life, one of which can pass on */
  perks: string[];
  /** what the next life is born with: a trait, a perk, or nothing */
  trait: string;
  /** card of the last life until the player has chosen what passes on; null: the next life can begin */
  card: unknown;
}
export interface Legacies {
  bee: Legacy;
  hornet: Legacy;
}
/** From the time when both sides shared one legacy. */
export interface SharedLegacy {
  heir?: Legacy['xp'] | null;
  perks?: string[];
  trait?: string;
  card?: unknown;
}

/** Share of the mastery that passes on to the next life. */
const INHERITED_SHARE = 0.25;

function separate({ heir, perks, trait, card }: SharedLegacy): Legacies {
  const legacyFor = (kind: number): Legacy => ({
    xp: { ...heir },
    perks: [...(perks ?? [])],
    trait: trait && isUsefulFor(trait, kind) ? trait : '',
    card: (card as { kind?: number } | null)?.kind === kind ? card : null,
  });
  return { bee: legacyFor(Kind.bee), hornet: legacyFor(Kind.hornet) };
}

/** What the next life of this kind inherits. */
export function legacyOf({ meta }: Profile, kind: number): Legacy {
  if (!meta.legacies) {
    meta.legacies = separate(meta);
    for (const old of ['heir', 'perks', 'trait', 'card'] as const) delete meta[old];
  }
  return kind === Kind.hornet ? meta.legacies.hornet : meta.legacies.bee;
}

/** A life has ended. In every job the better one of the old and the new share counts. */
export function bequeath(profile: Profile, entity: Entity, card: unknown) {
  const legacy = legacyOf(profile, entity.kind);
  for (const job of JOBS) {
    const share = Math.round(entity.xp[job] * INHERITED_SHARE * 10) / 10;
    legacy.xp[job] = Math.max(legacy.xp[job] ?? 0, share);
  }
  legacy.perks = [...entity.perks];
  legacy.card = card;
}

/** The new life begins with what the last one of its kind has left. */
export function inherit(entity: Entity, profile: Profile) {
  const { xp, trait } = legacyOf(profile, entity.kind);
  for (const job of JOBS) entity.xp[job] = xp[job] ?? 0;
  entity.trait = trait;
}

/** The card of a life that has ended without the player having chosen what passes on, or null. */
export function openCard(profile: Profile, kind: number): unknown {
  const isAlive = kind === Kind.hornet ? profile.hornet : profile.bee;
  return isAlive ? null : (legacyOf(profile, kind).card ?? null);
}

/**
 * The player has closed the life card with a wish. When the next life belongs to the other side and begins there from the
 * start, it gets the wish as well, unless it has no use for it.
 */
export function choose(profile: Profile, died: number, next: number, wish: string) {
  const legacy = legacyOf(profile, died);
  const isTrait = (TRAITS as readonly string[]).includes(wish);
  const isOwnPerk = (PERKS as readonly string[]).includes(wish) && legacy.perks.includes(wish);
  legacy.trait = isTrait || isOwnPerk ? wish : '';
  legacy.card = null;
  const isBorn = next === Kind.hornet ? !profile.hornet : !profile.bee;
  if (next !== died && isBorn && legacy.trait && isUsefulFor(legacy.trait, next))
    legacyOf(profile, next).trait = legacy.trait;
}
