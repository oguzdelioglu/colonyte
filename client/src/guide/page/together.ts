// The section about playing together: the bond of two players, the tasks for two and the adventures. Numbers come from the
// rules, the names of the steps and what they give from the game.
import { ADVENTURE_NAMES, ADVENTURE_POINTS, flowerOf } from '../../../../shared/adventures.ts';
import { BOND_POINTS, BOND_STEPS, TOGETHER } from '../../../../shared/bond.ts';
import { Kind } from '../../../../shared/constants.ts';
import {
  CARE,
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
  STORY_TASKS,
  TAG,
  TRAIL,
  WAKE,
} from '../../../../shared/joint.ts';
import { TEAM, WARMTH } from '../../../../shared/rules.ts';
import type { MessageValues } from '../../i18n/types.ts';
import { bondName, giftIcon, giftText } from '../../ui/bond.ts';
import { storyIcon } from '../../ui/hud/symbols.ts';
import { lookName } from '../../ui/lineage/names.ts';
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
  trail: ['together.trail', { n: TRAIL.traces, distance: TRAIL.near }],
  care: ['together.care', { distance: CARE.near }],
  wake: ['together.wake', { n: WAKE.together }],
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

/** Every story with its chapters, and the flower that both get. */
function storyTable({ g, t, game, rich }: Text): string {
  const rows = ADVENTURE_NAMES.map((name): Row => {
    const { title, about, chapters } = game.stories[name];
    const names = chapters.map((chapter) => `<li>${rich(chapter.title)}</li>`).join('');
    const flower = `${icon('flower')}${t(lookName('flower', flowerOf(name)))}`;
    return [`${icon(storyIcon(name))}${rich(title)}`, `${rich(about)}<ol>${names}</ol>`, flower];
  });
  return table([g('together.story'), g('together.chapters'), g('together.flower')], rows, 'sym bond stories');
}

/** What two players at one screen do from the start, and every other party if it wants to. */
function sharedTasks({ g, t, game, rich, number }: Text): string {
  return (
    heading('shared-tasks', g('together.sharedTitle')) +
    paragraphs(
      g('together.shared', {
        n: number(1 + TEAM.more, 1),
        metres: TEAM.near / CM_PER_METRE,
        seconds: TEAM.active,
      }),
      g('together.sharedStrip'),
      g('together.sharedParty', { share: t('together.shareTitle'), escort: rich(game.tasks.duties.escort.title) }),
    )
  );
}

/** The adventures, with the page that the album gets at the end of one. */
function adventures(text: Text): string {
  const { g, t, game, rich, language } = text;
  const alt = g('together.storyAlt', { story: rich(game.stories.sister.title) });
  const about = paragraphs(g('together.adventures'), g('together.adventuresEnd', { n: ADVENTURE_POINTS }));
  return (
    heading('adventures', t('adventures.title')) +
    `<div class="split">${image(`story-${language}`, alt, 720, 900)}<div>${about}</div></div>` +
    storyTable(text) +
    paragraphs(g('together.storyTasks')) +
    taskTable(text, STORY_TASKS)
  );
}

export function togetherSection(text: Text): string {
  const { g, t, language, minutes } = text;
  return (
    paragraphs(g('together.intro')) +
    figure(image(`together-${language}`, g('together.alt'), 1600, 900), g('together.caption')) +
    paragraphs(g('together.grow', { metres: TOGETHER / CM_PER_METRE, ...BOND_POINTS })) +
    stepTable(text) +
    sharedTasks(text) +
    heading('warming', g('together.warmingTitle')) +
    paragraphs(g('together.warming', { cold: t('party.cold'), seconds: WARMTH.cosy })) +
    heading('tasks-for-two', g('together.tasksTitle')) +
    paragraphs(
      g('together.tasks', { time: minutes(JOINT.beside) }),
      g('together.end', { time: minutes(JOINT.limit) }),
    ) +
    figure(image('load', g('together.loadAlt'), 1280, 640), g('together.loadCaption')) +
    taskTable(text, COMMON_TASKS) +
    heading('contests', g('together.contestsTitle')) +
    paragraphs(g('together.contests')) +
    taskTable(text, CONTESTS) +
    adventures(text)
  );
}
