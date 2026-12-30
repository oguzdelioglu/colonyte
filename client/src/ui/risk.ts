// Shows how dangerous a place or task is with one to three filled comb cells.
import type { Risk } from '../../../shared/rules.ts';
import { t } from '../i18n/index.ts';
import { RISK_KEYS } from '../i18n/keys.ts';
import { HEXAGON_PATH } from './dom.ts';

const PIP = `<svg viewBox="0 0 52 60"><path d="${HEXAGON_PATH}"/></svg>`;

/** Markup of the cells: 1 calm, 2 risky, 3 deadly. */
export const pips = (risk: Risk) =>
  `<span class="pips r${risk}" role="img" aria-label="${t(RISK_KEYS[risk])}">${PIP.repeat(3)}</span>`;
