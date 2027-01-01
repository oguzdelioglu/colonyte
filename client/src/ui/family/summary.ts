// The family on the start screen: its seal and its level, and who of it is in the game right now.
import { t } from '../../i18n/index.ts';
import type { PeekFamily } from '../../net/messages.ts';
import { createElement } from '../dom.ts';
import { createSeal } from './seal.ts';

/** So many names fit beside each other. */
const MAX_NAMES = 3;

function describeHere(here: readonly string[]): string {
  if (!here.length) return t('family.nobodyHere');
  const more = here.length > MAX_NAMES ? ` +${here.length - MAX_NAMES}` : '';
  return t('family.hereNow', { names: here.slice(0, MAX_NAMES).join(', ') + more });
}

export const createFamilySummary = (family: PeekFamily): HTMLElement =>
  createElement(
    'p',
    `m-family${family.here.length ? ' on' : ''}`,
    {},
    createSeal(family, family.level),
    createElement('b', '', {}, family.name),
    createElement('em', '', {}, t('family.level', { level: family.level })),
    createElement('small', '', {}, describeHere(family.here)),
  );
