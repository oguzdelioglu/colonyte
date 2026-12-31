// The next goal of a player in the honey league: whom to pass, and how many points that takes.
import { MIN_POINTS, POINTS_PER_XP, type Standing } from '../../../../shared/ranking.ts';
import { REWARDS, type Risk } from '../../../../shared/rules.ts';
import type { Duty } from '../../game/guide.ts';
import { amount, t } from '../../i18n/index.ts';
import { createElement } from '../dom.ts';

export interface Goal {
  title: string;
  text: string;
  /** How much of the way is done, 0..1. */
  share: number;
  /** Points that are missing; 0 for the leader. */
  gap: number;
}

export function describeGoal(me: Standing | null): Goal {
  if (!me?.points) {
    return { title: t('league.invite'), text: t('league.inviteNote', { n: MIN_POINTS }), share: 0, gap: MIN_POINTS };
  }
  const { place, points, rival } = me;
  if (!place) {
    const gap = MIN_POINTS - points;
    return { title: t('league.notYet'), text: t('league.enter', { n: gap }), share: points / MIN_POINTS, gap };
  }
  const title = t('league.yourPlace', { place });
  if (!rival) return { title, text: t('league.alone'), share: 1, gap: 0 };
  const { name } = rival;
  if (place === 1) return { title, text: t('league.lead', { name, n: points - rival.points }), share: 1, gap: 0 };
  const gap = rival.points - points + 1;
  return { title, text: t('league.pass', { name, n: gap }), share: points / rival.points, gap };
}

// ---- the way there ----

/** With more tasks than this the number no longer helps. */
const MAX_TASKS = 15;
const pointsFor = (risk: Risk) => REWARDS[risk].xp * POINTS_PER_XP;

/** What the player can do to reach the goal, or '' when there is nothing to say. */
export function describeWay(gap: number, duty: Pick<Duty, 'job' | 'risk'> | null, isHornet: boolean): string {
  if (gap <= 0) return '';
  // the hunt itself earns the points of a hornet, not its tasks
  if (isHornet) return t('league.wayHunt');
  // lessons have no job and earn no points
  if (duty?.job && gap <= pointsFor(duty.risk ?? 1)) return t('league.wayCurrent');
  if (gap <= pointsFor(2)) return t('league.wayRisky');
  if (gap <= pointsFor(3)) return t('league.wayDeadly');
  const tasks = Math.ceil(gap / pointsFor(2));
  return tasks <= MAX_TASKS ? t('league.wayTasks', { n: tasks }) : '';
}

/** The goal on the start screen. */
export function createGoal(me: Standing | null): HTMLElement {
  const { title, text, share } = describeGoal(me);
  const goal = createElement(
    'div',
    'lg-goal',
    {},
    createElement('b', '', {}, title),
    createElement('span', '', {}, text),
  );
  if (me?.points) {
    goal.prepend(createElement('span', 'pts', {}, amount(me.points)));
    goal.append(createElement('i', '', { style: `--v:${Math.round(share * 100)}%` }));
  }
  return goal;
}
