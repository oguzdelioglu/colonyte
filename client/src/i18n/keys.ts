import type { Risk } from '../../../shared/rules.ts';
import type { MessageKey } from './types.ts';

/** How dangerous a place or task is. */
export const RISK_KEYS = {
  1: 'play.riskCalm',
  2: 'play.riskRisky',
  3: 'play.riskDeadly',
} as const satisfies Record<Risk, MessageKey>;
