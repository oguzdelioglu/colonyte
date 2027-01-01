// The lineage of an account: its level, the two trees of inheritance, the notebook and the look. The rules are in
// shared/lineage.ts and shared/notebook.ts.
import {
  BRANCH_POINTS,
  BRANCHES_OF,
  type Branch,
  freePoints,
  isLookOpen,
  LOOK_PLACES,
  type Look,
  type LookPlace,
  lineageLevel,
  MAX_SHOWN_LEVEL,
  packStyle,
  pointsIn,
  type Side,
  sideOf,
  spread,
  type Tree,
} from '../shared/lineage.ts';
import { bookPoints } from '../shared/notebook.ts';
import { crownStyle } from '../shared/results.ts';
import type { Entity } from './entity.ts';
import type { StoredGoals } from './game/goals.ts';
import type { Profile } from './persist.ts';
import { pointsOf, talliesOf } from './ranking.ts';

/** Stored in the profile: the names of the fields must not change. */
export interface StoredLineage {
  /** the level that the player has been told; missing for accounts from the time before the lineages */
  told?: number;
  /** points in the branches of each side */
  bee?: Tree;
  hornet?: Tree;
  /** first times: the day of each entry, counted from 1970 */
  book?: Record<string, number>;
  look?: Look;
  /** the goals of a week, and the points that goals have brought so far (see game/goals.ts) */
  goals?: StoredGoals;
  won?: number;
}

const DAY_MS = 86400000;

export function lineageOf({ meta }: Profile): StoredLineage {
  meta.lineage ??= {};
  return meta.lineage;
}

/** All points of the league that were ever earned, those of the notebook and of the goals. They never become fewer. */
export function lineagePoints(profile: Profile): number {
  const { book = {}, won = 0 } = profile.meta.lineage ?? {};
  return pointsOf(talliesOf(profile).all) + bookPoints(book) + won;
}
export const levelOf = (profile: Profile) => lineageLevel(lineagePoints(profile));

/** What the page of somebody who is not in the game shows. */
export function dressOf(profile: Profile, isChampion: boolean): number {
  const style = packStyle(lineageOf(profile).look ?? {});
  return isChampion ? crownStyle(style) : style;
}

/** The being gets what its account has: after joining, and whenever something has changed. */
export function applyLineage(entity: Entity) {
  const { owner } = entity;
  if (!owner) return;
  const lineage = lineageOf(owner.profile);
  entity.tree = { ...lineage[sideOf(entity.kind)] };
  entity.style = packStyle(lineage.look ?? {});
  entity.kin = Math.min(MAX_SHOWN_LEVEL, levelOf(owner.profile));
}

// ---- changes: each returns whether there was something to change ----

/** Puts a free point into a branch. */
export function grow(profile: Profile, side: Side, branch: Branch): boolean {
  const lineage = lineageOf(profile);
  const tree = lineage[side] ?? {};
  const inBranch = pointsIn(tree, branch);
  if (!BRANCHES_OF[side].includes(branch) || inBranch >= BRANCH_POINTS) return false;
  if (!freePoints(tree, levelOf(profile), side)) return false;
  lineage[side] = { ...tree, [branch]: inBranch + 1 };
  return true;
}

export function growEvenly(profile: Profile, side: Side): boolean {
  const lineage = lineageOf(profile);
  const tree = lineage[side] ?? {};
  const level = levelOf(profile);
  if (!freePoints(tree, level, side)) return false;
  lineage[side] = spread(tree, level, side);
  return true;
}

/** Takes all points of a side back. Only between two lives, see game/lineage.ts. */
export function takeBack(profile: Profile, side: Side): boolean {
  const lineage = lineageOf(profile);
  if (!lineage[side]) return false;
  delete lineage[side];
  return true;
}

export function dress(profile: Profile, place: LookPlace, choice: number): boolean {
  if (!LOOK_PLACES.includes(place) || !isLookOpen(place, choice, levelOf(profile))) return false;
  const lineage = lineageOf(profile);
  lineage.look = { ...lineage.look, [place]: choice };
  return true;
}

/** Makes an entry of the notebook, unless it is there already. */
export function enter(profile: Profile, entry: string): boolean {
  const lineage = lineageOf(profile);
  lineage.book ??= {};
  if (lineage.book[entry] !== undefined) return false;
  lineage.book[entry] = Math.floor(Date.now() / DAY_MS);
  return true;
}
