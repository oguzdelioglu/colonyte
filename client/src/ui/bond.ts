// How a bond looks and what it gives: in the list of the party, in the announcements, in the window of a bond and in the
// guide.
import { BOND_GIFTS, BOND_STEPS, bondExtra } from '../../../shared/bond.ts';
import { Kind } from '../../../shared/constants.ts';
import { percent, t } from '../i18n/index.ts';
import type { MessageKey, Words } from '../i18n/types.ts';
import { createElement, type IconName } from './dom.ts';

/** In the language of the player. The guide has the words of its page. */
const OWN: Words = { t, percent };

const NAMES = [
  'bond.step0',
  'bond.step1',
  'bond.step2',
  'bond.step3',
  'bond.step4',
  'bond.step5',
] as const satisfies readonly MessageKey[];
const ICONS = ['bond', 'come', 'heart', 'surge', 'wing'] as const satisfies readonly IconName[];

/** The name of a step, 0..5. */
export const bondName = (step: number, words = OWN): string => words.t(NAMES[step] ?? NAMES[0]);

/** The symbol of what a step gives, 1..5. */
export const giftIcon = (step: number): IconName => ICONS[step - 1] ?? 'bond';

/** What a step gives, 1..5. `kind` is the side that the two play. */
export function giftText(step: number, kind: number, words = OWN): string {
  const share = words.percent(bondExtra(step));
  switch (step) {
    case 1:
      return words.t('bond.gift1', { share });
    case 2:
      return words.t('bond.gift2', { signal: words.t('signals.come') });
    case 3:
      return kind === Kind.hornet ? words.t('bond.gift3Hornet') : words.t('bond.gift3', { n: BOND_GIFTS.care.seconds });
    case 4:
      return words.t('bond.gift4');
    default:
      return words.t('bond.gift5', { share });
  }
}

/** The step as five small cells in a row. */
export function createPips(step: number): HTMLElement {
  const cells = BOND_STEPS.map((_, index) => createElement('i', index < step ? 'on' : ''));
  return createElement('span', 'pips', { role: 'img', 'aria-label': bondName(step) }, ...cells);
}
