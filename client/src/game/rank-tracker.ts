// Follows the player's place in the honey league while the game is open: what this visit has brought, and who was
// passed or came by.
import { type Period, type Ranking, type Standing, type Tier, tierIndex, tierOf } from '../../../shared/ranking.ts';

export type RankNews =
  | { kind: 'entered' | 'first'; place: number }
  /** The player passed someone, or several at once. */
  | { kind: 'passed'; place: number; name: string; places: number }
  /** The player has reached a higher tier. */
  | { kind: 'tier'; place: number; tier: Tier }
  | { kind: 'lost'; place: number; name: string };

/** What has changed since the game was opened. */
export interface Gains {
  points: number;
  /** Places gained; never negative. */
  places: number;
}

/** The time until the end of the week only gets shorter, except when a new week begins (seconds). */
const NEW_WEEK_JUMP = 3600;
const NOBODY: Standing = { place: 0, points: 0, rival: null };

export class RankTracker {
  /** Place in the ranking of the week, 0 without one. */
  place = 0;
  /** Points of the week. */
  points = 0;
  private left = Number.NEGATIVE_INFINITY;
  private start: Record<Period, Standing> | null = null;
  private last: Standing | null = null;

  /** Takes over a new ranking and tells what has happened to the place of the week. */
  update({ left, week, all }: Ranking): RankNews | null {
    const now = week.me ?? NOBODY;
    const isNewWeek = this.start !== null && left > this.left + NEW_WEEK_JUMP;
    this.left = left;
    this.place = now.place;
    this.points = now.points;
    const before = this.last;
    this.last = now;
    if (!this.start || !before) {
      this.start = { week: now, all: all.me ?? NOBODY };
      return null;
    }
    if (isNewWeek) {
      this.start.week = { ...NOBODY, place: 0 };
      return null;
    }
    return compare(before, now);
  }

  gains(period: Period, me: Standing | null): Gains {
    const start = this.start?.[period];
    if (!start || !me) return { points: 0, places: 0 };
    const places = start.place && me.place ? start.place - me.place : 0;
    return { points: Math.max(0, me.points - start.points), places: Math.max(0, places) };
  }
}

function compare(before: Standing, now: Standing): RankNews | null {
  const { place } = now;
  if (!place || place === before.place) return null;
  if (!before.place) return { kind: place === 1 ? 'first' : 'entered', place };
  if (place < before.place) {
    if (place === 1) return { kind: 'first', place };
    const tier = tierOf(place);
    if (tier && tierIndex(place) !== tierIndex(before.place)) return { kind: 'tier', place, tier };
    return { kind: 'passed', place, name: before.rival?.name ?? '', places: before.place - place };
  }
  // the one who is ahead now has come by
  return now.rival ? { kind: 'lost', place, name: now.rival.name } : null;
}
