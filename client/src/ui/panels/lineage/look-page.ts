// What the player wears: a row of samples for each place. Those that are still closed tell the level that opens them.
import { isLookOpen, type LineageView, LOOK_PLACES, LOOKS, type LookPlace } from '../../../../../shared/lineage.ts';
import { t } from '../../../i18n/index.ts';
import { createElement, icon } from '../../dom.ts';
import { createKinMark, createLookSample } from '../../lineage/dress.ts';
import { lookName, PLACE_LOOKS } from '../../lineage/names.ts';

export type ChooseLook = (place: LookPlace, choice: number) => void;

function createChoice(place: LookPlace, choice: number, current: number, level: number, choose: ChooseLook) {
  const isOpen = isLookOpen(place, choice, level);
  const name = t(lookName(place, choice));
  const from = choice ? t('looks.from', { level: LOOKS[place][choice - 1]![1] }) : '';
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
  const lock = isOpen ? null : createElement('small', '', {}, icon('lock'), String(LOOKS[place][choice - 1]![1]));
  return createElement('button', 'kin-choice', attributes, createLookSample(place, choice), lock);
}

function createPlace(
  place: LookPlace,
  { look, level }: LineageView,
  isCrowned: boolean,
  choose: ChooseLook,
): HTMLElement {
  const current = look[place] ?? 0;
  const { name, note } = PLACE_LOOKS[place];
  const choices = [0, ...LOOKS[place].map((_, index) => index + 1)];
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
      ...choices.map((choice) => createChoice(place, choice, current, level, choose)),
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
