// The sign of a place in the honey league: a crown for the best three, a comb cell with the number for the others, in
// the colour of the tier. It stands beside the name wherever a player appears.
import { type Tier, tierOf } from '../../../../shared/ranking.ts';
import { tierName } from '../../i18n/index.ts';
import { createElement, HEXAGON_PATH, icon } from '../dom.ts';

const CROWNED: ReadonlySet<Tier> = new Set<Tier>(['throne', 'crown']);

/** Class with the colour of the tier. The second and the third crown differ. */
export function tierClass(place: number): string {
  const tier = tierOf(place);
  if (!tier) return 'tr-none';
  return tier === 'crown' ? `tr-crown${place}` : `tr-${tier}`;
}

/** hasNumber: also the best three get a cell with their number, for lists where the numbers stand below each other. */
export function createBadge(place: number, hasNumber = false): HTMLElement {
  const tier = tierOf(place);
  const badge = createElement('span', `bdg ${tierClass(place)}`);
  if (tier) badge.title = tierName(tier);
  if (tier && CROWNED.has(tier) && !hasNumber) {
    badge.classList.add('cr');
    badge.append(icon('queen'));
    return badge;
  }
  const digits = String(place).length;
  badge.innerHTML =
    `<svg viewBox="-3 -3 58 66" aria-hidden="true"><path d="${HEXAGON_PATH}"/>` +
    `<text x="26" y="${digits > 2 ? 38 : 40}" class="n${Math.min(digits, 4)}">${place}</text></svg>`;
  return badge;
}
