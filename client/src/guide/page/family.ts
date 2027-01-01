// The section about families and the goals of the week. Numbers come from the rules, the goals have the words of the game.
import {
  CORNER_CELLS,
  FAMILY_ASK_SECONDS,
  FAMILY_OFFER,
  FAMILY_SIZE,
  pointsForFamilyLevel,
  RIMS_AT,
} from '../../../../shared/family.ts';
import {
  BEGINNER,
  FAMILY_GOAL_POINTS,
  GOAL_KINDS,
  GOAL_POINTS,
  GOAL_ROWS,
  GOALS,
  GOALS_A_WEEK,
  type GoalKind,
} from '../../../../shared/goals.ts';
import type { Side } from '../../../../shared/lineage.ts';
import type { GuideKey } from '../types.ts';
import { figure, heading, image, paragraphs, table } from './html.ts';
import type { Text } from './text.ts';

/** What the rim of the seal looks like from the first level on, and from each level of `RIMS_AT`. */
const RIMS = [
  'family.wax',
  'family.leaves',
  'family.silver',
  'family.gold',
  'family.light',
] as const satisfies readonly GuideKey[];

function levelTable({ g, number }: Text): string {
  const rows = [1, ...RIMS_AT].map((level, rim) => [String(level), number(pointsForFamilyLevel(level)), g(RIMS[rim]!)]);
  return table([g('lineage.level'), g('lineage.points'), g('family.rim')], rows, 'num');
}

/** Every goal that a week can bring, in its full size. */
function goalTable({ g, t, rich, game }: Text): string {
  const isFor = (side: Side, kind: GoalKind) => GOAL_ROWS[side].some((row) => row.includes(kind));
  const whoCanGet = (kind: GoalKind) => {
    if (!isFor('hornet', kind)) return t('chat.bees');
    return isFor('bee', kind) ? g('family.everybody') : t('chat.hornets');
  };
  const rows = GOAL_KINDS.map((kind) => [rich(game.goals[kind], { n: GOALS[kind] }), whoCanGet(kind)]);
  return table([g('family.goal'), g('family.who')], rows);
}

export function familySection(text: Text): string {
  const { g, t, language, minutes } = text;
  const offer = { home: minutes(FAMILY_OFFER.home), apart: minutes(FAMILY_OFFER.apart) };
  const gifts = { n: GOALS_A_WEEK, points: GOAL_POINTS, ...FAMILY_GOAL_POINTS, level: BEGINNER.below };
  return (
    paragraphs(g('family.intro', { n: FAMILY_SIZE })) +
    figure(image(`family-${language}`, g('family.alt'), 1600, 900), g('family.caption')) +
    heading('found-family', g('family.foundTitle')) +
    paragraphs(
      g('family.byHand', { family: t('family.title'), seconds: FAMILY_ASK_SECONDS }),
      g('family.byOffer', offer),
      g('family.head'),
    ) +
    heading('corner', g('family.cornerTitle')) +
    paragraphs(g('family.corner', { show: t('family.showCorner') })) +
    heading('family-level', g('family.levelTitle')) +
    paragraphs(g('family.levels', { n: CORNER_CELLS })) +
    levelTable(text) +
    heading('goals', g('family.goalsTitle')) +
    paragraphs(g('family.goals', gifts), g('family.goalList')) +
    goalTable(text) +
    paragraphs(g('family.away'))
  );
}
