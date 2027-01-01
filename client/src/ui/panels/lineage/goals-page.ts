// What this week asks for: three goals of the player's own, and the one of the family.
import { GOAL_POINTS } from '../../../../../shared/goals.ts';
import type { GameClient } from '../../../game/game.ts';
import { t } from '../../../i18n/index.ts';
import { createElement } from '../../dom.ts';
import { createSmallSeal } from '../../family/seal.ts';
import { createGoal, familyGoalNote, untilNextGoals } from '../../goals.ts';

/** Everything the page shows: whoever keeps it open builds it anew when this changes. */
export const goalsInUse = ({ goals: { own, won, secondsLeft }, family: { now } }: GameClient) =>
  JSON.stringify([own, won, untilNextGoals(secondsLeft), now && [now.name, now.emblem, now.color, now.goal]]);

export function createGoalsPage({ goals, family }: GameClient): HTMLElement[] {
  const { own, won, secondsLeft } = goals;
  const { now } = family;
  const list = own.length ? own.map((goal) => createGoal(goal)) : [createElement('p', '', {}, t('goals.notYet'))];
  const left = createElement('small', '', {}, untilNextGoals(secondsLeft));
  return [
    createElement('p', '', {}, t('goals.note', { points: GOAL_POINTS })),
    createElement('section', 'kin-goals', {}, createElement('h3', '', {}, t('goals.title'), left), ...list),
    ...(now
      ? [
          createElement(
            'section',
            'kin-goals',
            {},
            createElement('h3', '', {}, createSmallSeal(now), now.name),
            createGoal(now.goal, familyGoalNote(now.goal)),
          ),
        ]
      : []),
    ...(won ? [createElement('p', '', {}, t('goals.won', { n: won }))] : []),
  ];
}
