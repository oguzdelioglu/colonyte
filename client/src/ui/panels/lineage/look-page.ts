// What the player wears: a row of samples for each place. Those that are still closed tell the level, or the adventure for
// two, that opens them.
import { ADVENTURE_NAMES, adventureOf, flowerOf } from '../../../../../shared/adventures.ts';
import { isLookOpen, type LineageView, LOOK_PLACES, LOOKS, type LookPlace } from '../../../../../shared/lineage.ts';
import { storyText, t } from '../../../i18n/index.ts';
import { createElement, icon } from '../../dom.ts';
import { createKinMark, createLookSample } from '../../lineage/dress.ts';
import { lookName, PLACE_LOOKS } from '../../lineage/names.ts';

export type ChooseLook = (place: LookPlace, choice: number) => void;

/** How a choice is opened, and whether it is open already. The sign stands at the lock. */
function wayTo(place: LookPlace, choice: number, { level, tales = [] }: LineageView) {
  const adventure = place === 'flower' ? adventureOf(choice) : undefined;
  if (adventure) {
    const from = t('looks.fromStory', { adventure: storyText(adventure).title });
    return { isOpen: tales.includes(adventure), from, sign: icon('duo') };
  }
  const needed = LOOKS[place][choice - 1]?.[1] ?? 0;
  return { isOpen: isLookOpen(place, choice, level), from: t('looks.from', { level: needed }), sign: String(needed) };
}

function createChoice(place: LookPlace, choice: number, current: number, lineage: LineageView, choose: ChooseLook) {
  const { isOpen, from, sign } = wayTo(place, choice, lineage);
  const name = t(lookName(place, choice));
  const label = isOpen ? name : `${name}, ${from}`;
  const attributes = {
    type: 'button',
    role: 'radio',
    'aria-checked': String(choice === current),
    'aria-label': label,
    title: label,
    'data-key': `look-${place}-${choice}`,
    disabled: !isOpen,
    onclick: () => choose(place, choice),
  };
  const lock = isOpen ? null : createElement('small', '', {}, icon('lock'), sign);
  return createElement('button', 'kin-choice', attributes, createLookSample(place, choice), lock);
}

function createPlace(place: LookPlace, lineage: LineageView, isCrowned: boolean, choose: ChooseLook): HTMLElement {
  const current = lineage.look[place] ?? 0;
  const { name, note } = PLACE_LOOKS[place];
  const ofStories = place === 'flower' ? ADVENTURE_NAMES.map(flowerOf) : [];
  const choices = [0, ...LOOKS[place].map((_, index) => index + 1), ...ofStories];
  return createElement(
    'section',
    'kin-place',
    { 'data-place': place },
    createElement(
      'h3',
      '',
      {},
      t(name),
      createElement('small', '', {}, t(place === 'flower' && isCrowned ? 'looks.crowned' : note)),
      createElement('b', '', {}, t(lookName(place, current))),
    ),
    createElement(
      'div',
      'kin-choices',
      { role: 'radiogroup', 'aria-label': t(name) },
      ...choices.map((choice) => createChoice(place, choice, current, lineage, choose)),
    ),
  );
}

/** `isCrowned`: the player wears the crown of the week, which hides the flower. */
export function createLookPage(
  name: string,
  lineage: LineageView,
  isCrowned: boolean,
  choose: ChooseLook,
): HTMLElement[] {
  const preview = createElement(
    'div',
    'kin-preview',
    {},
    createElement('b', '', {}, createKinMark(lineage.level, lineage.look.crest ?? 0), name),
    createElement('small', '', {}, t('looks.preview')),
  );
  return [preview, ...LOOK_PLACES.map((place) => createPlace(place, lineage, isCrowned, choose))];
}
