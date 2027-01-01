// The section about the year of the colony: how it grows and divides, where its queens come from, and how it gets through
// the winter. Seasons, events and animals have the names of the game.
import { YEAR_S } from '../../../../shared/constants.ts';
import { definitions, figure, heading, image, list, paragraphs, table } from './html.ts';
import type { Text } from './text.ts';

const SECONDS_PER_HOUR = 3600;

/** In the order of the year, which begins with the winter. */
function seasonTable({ g, t }: Text): string {
  return table(
    [g('year.season'), g('year.hive'), g('year.outside')],
    [
      [t('seasons.winter'), g('year.winterHive'), g('year.winterOutside')],
      [t('seasons.spring'), g('year.springHive'), g('year.springOutside')],
      [t('seasons.summer'), g('year.summerHive'), g('year.summerOutside')],
      [t('seasons.autumn'), g('year.autumnHive'), g('year.autumnOutside')],
    ],
  );
}

/** What the winter brings, and what can be done about it. */
function winterTerms({ g, t, game, rich }: Text): string {
  return definitions([
    [g('year.snow'), g('year.snowNote')],
    [g('year.numb'), g('year.numbNote')],
    [g('year.sealed'), g('year.sealedNote')],
    [g('year.mild'), g('year.mildNote')],
    [rich(game.tasks.events.frost.title), g('year.frostNote')],
    [t('creatures.mouse'), g('year.mouseNote')],
  ]);
}

export function yearSection(text: Text): string {
  const { g } = text;
  return (
    paragraphs(g('year.intro', { n: YEAR_S / SECONDS_PER_HOUR })) +
    seasonTable(text) +
    heading('swarm', g('year.swarmTitle')) +
    paragraphs(g('year.swarm'), g('year.leaving')) +
    figure(image('beard', g('year.beardAlt'), 960, 600), g('year.beardCaption')) +
    list(g('year.escort'), g('year.raiders'), g('year.lost'), g('year.won'), g('year.ofHornets')) +
    figure(image('swarm', g('year.swarmAlt'), 1280, 720), g('year.swarmCaption')) +
    heading('new-queen', g('year.queenTitle')) +
    figure(image('heirs', g('year.queenAlt'), 960, 600), g('year.queenCaption')) +
    paragraphs(g('year.queen')) +
    heading('winter', g('year.winterTitle')) +
    figure(image('winter', g('year.winterAlt'), 1280, 720), g('year.winterCaption')) +
    paragraphs(g('year.winter')) +
    winterTerms(text)
  );
}
