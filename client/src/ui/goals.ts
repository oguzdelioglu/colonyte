// The goals of a week in words and with their symbols: for a player, for a family, in the announcements and in the guide.
import { FAMILY_GOAL_POINTS, type FamilyGoal, type GoalKind } from '../../../shared/goals.ts';
import { t } from '../i18n/index.ts';
import type { MessageKey } from '../i18n/types.ts';
import { createElement, type IconName, icon } from './dom.ts';

interface GoalLook {
  text: MessageKey;
  icon: IconName;
}
export const GOAL_LOOKS: Record<GoalKind, GoalLook> = {
  duty: { text: 'goals.duty', icon: 'check' },
  flowers: { text: 'goals.flowers', icon: 'flower' },
  feed: { text: 'goals.feed', icon: 'grub' },
  build: { text: 'goals.build', icon: 'hex' },
  clean: { text: 'goals.clean', icon: 'star' },
  dance: { text: 'goals.dance', icon: 'dance' },
  hunt: { text: 'goals.hunt', icon: 'sting' },
  rescue: { text: 'goals.rescue', icon: 'sos' },
  dodge: { text: 'goals.dodge', icon: 'dash' },
  event: { text: 'goals.event', icon: 'alarm' },
  joint: { text: 'goals.joint', icon: 'bond' },
  nestfood: { text: 'goals.nestfood', icon: 'nest' },
  prey: { text: 'goals.prey', icon: 'claw' },
  loot: { text: 'goals.loot', icon: 'drop' },
};

/** A goal that only a newer server knows. */
const UNKNOWN_GOAL: GoalLook = { text: 'goals.unknown', icon: 'star' };
export const goalLook = (k: GoalKind): GoalLook => (Object.hasOwn(GOAL_LOOKS, k) ? GOAL_LOOKS[k] : UNKNOWN_GOAL);

/** What a goal asks for: Visit 30 flowers. */
export const goalText = (k: GoalKind, n: number): string => t(goalLook(k).text, { n });

/** A goal with its symbol, and how far it has come. The note stands below. */
export function createGoal({ k, n, c }: { k: GoalKind; n: number; c: number }, note = ''): HTMLElement {
  const isReached = c >= n;
  return createElement(
    'div',
    `week-goal${isReached ? ' on' : ''}`,
    { style: `--v:${Math.min(1, c / n).toFixed(3)}` },
    icon(isReached ? 'check' : goalLook(k).icon),
    createElement('b', '', {}, goalText(k, n)),
    createElement('em', '', {}, t('notebook.count', { n: Math.min(c, n), total: n })),
    createElement('i'),
    note ? createElement('small', '', {}, note) : null,
  );
}

/** What the goal of a family brings, or that it is reached. */
export const familyGoalNote = ({ c, n }: FamilyGoal): string =>
  c >= n ? t('family.goalReached') : t('family.goalGift', { points: FAMILY_GOAL_POINTS.lineage });

const DAY_S = 86400;
const HOUR_S = 3600;

/** How long the goals of this week still count. */
export function untilNextGoals(seconds: number): string {
  const hours = Math.floor((seconds % DAY_S) / HOUR_S);
  if (seconds >= DAY_S) return t('goals.nextDays', { d: Math.floor(seconds / DAY_S), h: hours });
  return t('goals.nextHours', { h: hours, m: Math.floor((seconds % HOUR_S) / 60) });
}
