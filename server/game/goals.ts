// The goals of the week, see shared/goals.ts. They are chosen from the account and the week, so that everybody gets others
// every time, and they count what the counters of a life count anyway.

import { GOAL_KINDS, GOAL_POINTS, GOAL_ROWS, type Goal, type GoalKind, goalSize } from '../../shared/goals.ts';
import type { Side } from '../../shared/lineage.ts';
import { sideOf } from '../../shared/lineage.ts';
import { endOfWeek } from '../../shared/ranking.ts';
import type { Client } from '../client.ts';
import { hasFinishedLessons } from '../duty.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { levelOf, lineageOf } from '../lineage.ts';
import type { Profile } from '../persist.ts';
import { currentWeek } from '../ranking.ts';

/** Stored in the profile: the names of the fields must not change. */
export interface StoredGoals {
  /** number of the week */
  no: number;
  /** what the player was when they were chosen */
  side: Side;
  l: Goal[];
}

const KNOWN: ReadonlySet<string> = new Set(GOAL_KINDS);
/** From week to week each row moves on by so many. They have no divisor in common with the length of a row. */
const STEPS = [1, 1, 7];

/** A number that always is the same for an account. */
const seedOf = (account: string) => [...account].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 65521, 7);

/** Nobody is asked for a task for two without having somebody to do it with. */
const hasCompany = ({ parties, families }: Game, entity: Entity) =>
  parties.matesHere(entity).length > 0 || families.accountsWith(entity.owner!.id).length > 1;

function choose(game: Game, entity: Entity, side: Side, week: number): Goal[] {
  const { id, profile } = entity.owner!;
  const level = levelOf(profile);
  const seed = seedOf(id);
  return GOAL_ROWS[side].map((row, index) => {
    const possible = row.filter((k) => k !== 'joint' || hasCompany(game, entity));
    const k = possible[(seed + week * STEPS[index]!) % possible.length]!;
    return { k, n: goalSize(k, level), c: 0 };
  });
}

/** Whether the player has done something that only counts on the side for which the goals were chosen. */
const hasBegun = ({ l }: StoredGoals) => l.some(({ k, c }) => k !== 'duty' && c > 0);

/** The goals of this week. Without the lessons there are none yet. */
function goalsOf(game: Game, entity: Entity): Goal[] {
  const lineage = lineageOf(entity.owner!.profile);
  const week = currentWeek();
  const side = sideOf(entity.kind);
  const known = lineage.goals?.no === week ? lineage.goals : null;
  if (known && (known.side === side || hasBegun(known))) return known.l;
  if (!hasFinishedLessons(entity)) return known?.l ?? [];
  const l = choose(game, entity, side, week);
  // the player has changed the side: the tasks that are done stay done
  const tasks = known?.l.find(({ k }) => k === 'duty');
  if (tasks) l.splice(0, 1, tasks);
  lineage.goals = { no: week, side, l };
  return l;
}

/** Points for the lineage that are not points of the league. */
export function reward(profile: Profile, points: number) {
  const lineage = lineageOf(profile);
  lineage.won = (lineage.won ?? 0) + points;
}

/** A counter of the life has grown, or a task or an event is over. */
export function countGoal(game: Game, entity: Entity, counter: string, amount: number) {
  if (!entity.owner || !KNOWN.has(counter)) return;
  game.families.onDeed(entity, counter as GoalKind, amount);
  const goals = goalsOf(game, entity);
  const goal = goals.find(({ k, n, c }) => k === counter && c < n);
  if (!goal) return;
  goal.c = Math.min(goal.n, goal.c + amount);
  if (goal.c < goal.n) return;
  reward(entity.owner.profile, GOAL_POINTS);
  const left = goals.filter(({ n, c }) => c < n).length;
  entity.client?.event({ t: 'goal', k: goal.k, n: goal.n, pts: GOAL_POINTS, left });
}

/** The goals as each page knows them. */
const told = new WeakMap<Client, string>();

/** Once per second: tells the page about the goals when something has changed. */
export function reviewGoals(game: Game, client: Client, entity: Entity) {
  const own = goalsOf(game, entity);
  const won = lineageOf(entity.owner!.profile).won ?? 0;
  const now = JSON.stringify([own, won]);
  if (told.get(client) === now) return;
  told.set(client, now);
  client.raw({ t: 'goals', own, won, left: Math.max(0, Math.round(endOfWeek(currentWeek()) - Date.now() / 1000)) });
}

/** The page starts without them. */
export const forgetGoals = (client: Client) => told.delete(client);
