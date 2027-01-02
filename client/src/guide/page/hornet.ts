// The chapter about the hornet: how it hunts, its tasks, and the nest that grows from spring to the first frost. Numbers come
// from the rules.
import { BALL, HORNET_RATIO } from '../../../../shared/constants.ts';
import { HATCHING_SECONDS, juiceOf, PLAYER_PREY, STOREY_XP, STOREYS } from '../../../../shared/nest.ts';
import { HORNET_PLACES } from '../../../../shared/places.ts';
import { figure, heading, image, list, paragraphs, steps, table } from './html.ts';
import { taskTable } from './tasks.ts';
import type { Text } from './text.ts';

export const TASKS_OF_HORNETS = [
  'prey',
  'bite',
  'nestfood',
  'grub',
  'visit',
  'butterfly',
  'mothhunt',
  'dragonfly',
  'loot',
] as const;

function storeyTable({ g, number }: Text): string {
  const rows = STOREYS.map((prey, index) => [String(index + 1), number(prey), number(juiceOf(index + 1))]);
  return table([g('hornet.storey'), g('hornet.prey'), g('hornet.juice')], rows, 'num');
}

export function hornetSection(text: Text): string {
  const { g, minutes } = text;
  const hunt = [
    { title: g('hornet.hunt'), text: g('hornet.huntNote') },
    { title: g('hornet.hold'), text: g('hornet.holdNote') },
    { title: g('hornet.feed'), text: g('hornet.feedNote') },
    { title: g('hornet.steal'), text: g('hornet.stealNote') },
  ];
  const [inSmallest, inLargest] = HATCHING_SECONDS;
  const gains = { slow: minutes(inSmallest), fast: minutes(inLargest), xp: STOREY_XP };
  return (
    paragraphs(g('hornet.intro', { n: HORNET_RATIO, players: HORNET_PLACES.playersForOne })) +
    figure(image('nest', g('hornet.nestAlt'), 800, 500), g('hornet.nestCaption')) +
    steps(hunt) +
    list(
      g('hornet.shield'),
      g('hornet.clinging', { degrees: BALL.lethal }),
      g('hornet.spider'),
      g('hornet.resin'),
      g('hornet.energy'),
    ) +
    heading('hornet-tasks', g('hornet.tasksTitle')) +
    paragraphs(g('hornet.tasks')) +
    taskTable(TASKS_OF_HORNETS, text) +
    heading('nest', g('hornet.nestTitle')) +
    figure(image('nest-comb', g('hornet.combAlt'), 1280, 720), g('hornet.combCaption')) +
    paragraphs(g('hornet.nest', { n: PLAYER_PREY })) +
    storeyTable(text) +
    paragraphs(g('hornet.nestGain', gains), g('hornet.winter'))
  );
}
