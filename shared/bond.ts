// The bond between two players who play together again and again. It grows while they are beside each other, belongs to
// the two of them and never gets weaker. The server plays by these numbers, the page and the guide show them.
import type { Tales } from './adventures.ts';
import type { Contest } from './joint.ts';
import { LOOKS, packStyle, styleOf } from './lineage.ts';

/** Points with which each step begins. A minute side by side gives one point. */
export const BOND_STEPS = [10, 45, 150, 420, 1000] as const;
/** Points for what the two do for each other besides. task: a task for two, shared: ordinary work that they share. */
export const BOND_POINTS = { task: 6, shared: 1, rescue: 3, warmth: 1 } as const;
/** So near each other two players are together, in cm. */
export const TOGETHER = 200;

/** Experience and points that all work brings in addition while the two are together, by the step of their bond. */
const EXTRA = [0, 0.05, 0.06, 0.07, 0.08, 0.1] as const;

/** What a step gives besides, from the second one on. */
export const BOND_GIFTS = {
  /** the signal "come here" leads the other one to the caller from everywhere, for so many seconds */
  call: { step: 2, seconds: 25 },
  /**
   * For bees: more seconds until help has to be there, and a factor on the speed of the helper. Hornets never lie
   * wounded: their health recovers faster beside the other one, by this factor.
   */
  care: { step: 3, seconds: 20, rescue: 1.5, recovery: 2 },
  /** a drop of royal jelly strengthens the other one as well, for this share of the time */
  jelly: { step: 4, share: 0.5 },
  /** the same shimmer and the same trail for both */
  twins: { step: 5 },
} as const;
export type BondGift = keyof typeof BOND_GIFTS;

/** The step that a bond has reached, 0..5. */
export const bondStep = (points: number) => BOND_STEPS.filter((from) => points >= from).length;
export const bondExtra = (step: number) => EXTRA[step] ?? 0;
/** Points that are missing for the next step, and the share of the way to it. Null: there is none left. */
export function wayToBondStep(points: number): { missing: number; share: number } | null {
  const step = bondStep(points);
  const next = BOND_STEPS[step];
  if (next === undefined) return null;
  const from = step > 0 ? BOND_STEPS[step - 1]! : 0;
  return { missing: next - points, share: Math.max(0, (points - from) / (next - from)) };
}

/** What both are told about their bond. */
export interface BondInfo {
  points: number;
  /** minutes side by side, in all */
  minutes: number;
  /** tasks that the two have finished together */
  tasks: number;
  /** their best time in a relay race, in ms; 0: none yet */
  relay: number;
  /** when it began, in seconds since 1970; 0: it has not begun yet */
  since: number;
  /** contests won by the player and by the other one */
  wins?: Partial<Record<Contest, readonly [own: number, other: number]>>;
  /** how far the two are in the adventures */
  tales?: Tales;
}

/** The look of two players with the strongest bond. It follows after the ones that a player can choose. */
export const TWIN_LOOK = LOOKS.shimmer.length + 1;
/** A look with the shimmer and the trail of the twins. Emblem and flower stay. */
export const twinStyle = (style: number) =>
  packStyle({
    crest: styleOf(style, 'crest'),
    flower: styleOf(style, 'flower'),
    shimmer: TWIN_LOOK,
    trail: TWIN_LOOK,
  });
