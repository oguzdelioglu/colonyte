// The section about playing together: the bond of two players and the tasks for two. Numbers come from the rules, the names
// of the steps and what they give from the game.
import { BOND_POINTS, BOND_STEPS, TOGETHER } from '../../../../shared/bond.ts';
import { Kind } from '../../../../shared/constants.ts';
import {
  CARRY,
  COMMON_TASKS,
  CONTESTS,
  CONVOY,
  DUET,
  FIND,
  HARVEST,
  HORNET_JOINT_TASKS,
  JOINT,
  type JointTask,
  LANTERN,
  TAG,
} from '../../../../shared/joint.ts';
import { WARMTH } from '../../../../shared/rules.ts';
import type { MessageValues } from '../../i18n/types.ts';
import { bondName, giftIcon, giftText } from '../../ui/bond.ts';
import type { GuideKey } from '../types.ts';
import { figure, heading, icon, image, paragraphs, type Row, table } from './html.ts';
import type { Text } from './text.ts';

const CM_PER_METRE = 100;

/** What to know about each task, with the numbers in it. */
const ADVICE: Record<JointTask, readonly [GuideKey, MessageValues?]> = {
  relay: ['together.relay'],
  mouth: ['together.mouth'],
  find: ['together.find', { n: FIND.circuits }],
  decoy: ['together.decoy'],
  cluster: ['together.cluster'],
  harvest: ['together.harvest', { distance: HARVEST.near, n: HARVEST.stings }],
  carry: ['together.carry', { distance: CARRY.stretch }],
  lantern: ['together.lantern', { distance: LANTERN.light }],
  convoy: ['together.convoy', { n: CONVOY.straysAfter.length }],
  duet: ['together.duet', { n: DUET.beats }],
  ringrace: ['together.ringrace'],
  pollenrace: ['together.pollenrace'],
  tag: ['together.tag', { n: TAG.grace, distance: TAG.field }],
};

/** The steps of a bond. One of the gifts is different for hornets. */
function stepTable(text: Text): string {
  const { g, t, number } = text;
  const rows = BOND_STEPS.map((points, index): Row => {
    const step = index + 1;
    const gift = giftText(step, Kind.bee, text);
    const ofHornets = giftText(step, Kind.hornet, text);
    const other = ofHornets === gift ? '' : ` <small>${t('chat.hornets')}: ${ofHornets}</small>`;
    return [`${icon(giftIcon(step))}${bondName(step, text)}`, number(points), `${gift}${other}`];
  });
  return table([g('together.step'), g('together.points'), g('together.gift')], rows, 'bond');
}

function taskTable({ g, t, game, rich }: Text, tasks: readonly JointTask[]): string {
  const rows = tasks.map((task): Row => {
    const { title, text } = game.tasks.duties[task];
    const [advice, values] = ADVICE[task];
    const sides = HORNET_JOINT_TASKS.includes(task) ? [t('chat.bees'), t('chat.hornets')] : [t('chat.bees')];
    return [rich(title), `${rich(text)} <span class="how">${g(advice, values)}</span>`, sides.join(', ')];
  });
  return table([g('labels.task'), g('labels.whatToDo'), g('together.who')], rows, 'duties');
}

export function togetherSection(text: Text): string {
  const { g, t, language, minutes } = text;
  return (
    paragraphs(g('together.intro')) +
    figure(image(`together-${language}`, g('together.alt'), 1600, 900), g('together.caption')) +
    paragraphs(g('together.grow', { metres: TOGETHER / CM_PER_METRE, ...BOND_POINTS })) +
    stepTable(text) +
    heading('warming', g('together.warmingTitle')) +
    paragraphs(g('together.warming', { cold: t('party.cold'), seconds: WARMTH.cosy })) +
    heading('tasks-for-two', g('together.tasksTitle')) +
    paragraphs(
      g('together.tasks', { time: minutes(JOINT.beside) }),
      g('together.end', { time: minutes(JOINT.limit) }),
    ) +
    taskTable(text, COMMON_TASKS) +
    heading('contests', g('together.contestsTitle')) +
    paragraphs(g('together.contests')) +
    taskTable(text, CONTESTS)
  );
}
