// The symbols of what a bee carries, and what is told when a work with it has ended.
import type { Load, LoadEnd } from '../../../../shared/actions.ts';
import { isCargo } from '../../game/loads.ts';
import type { MessageKey } from '../../i18n/index.ts';
import type { IconName } from '../dom.ts';

interface LoadLook {
  symbol: IconName;
  /** What is told when there is no more room. */
  full: MessageKey;
  /** What is told when the colony has got all of it. Only for what is brought home. */
  stored?: MessageKey;
}

export const LOAD_LOOKS: Record<Load, LoadLook> = {
  nectar: { symbol: 'flower', full: 'load.fullNectar', stored: 'load.storedNectar' },
  pollen: { symbol: 'pollen', full: 'load.fullPollen', stored: 'load.storedPollen' },
  water: { symbol: 'water', full: 'load.fullWater', stored: 'load.storedWater' },
  resin: { symbol: 'resin', full: 'load.fullResin', stored: 'load.storedResin' },
  jelly: { symbol: 'queen', full: 'load.fullJelly' },
  energy: { symbol: 'bolt', full: 'load.fullEnergy' },
  rest: { symbol: 'bolt', full: 'load.rested' },
};

/** The end of a work: its word and symbol, its colour on the screen, and the sound. */
interface EndLook {
  text: MessageKey;
  symbol: IconName;
  className: string;
  cue: 'gathered' | 'full' | 'stored';
}

export function endLook(load: Load, end: LoadEnd): EndLook {
  const { symbol, full, stored } = LOAD_LOOKS[load];
  if (end === 'empty') return { text: 'load.empty', symbol: 'empty', className: 'load-empty', cue: 'gathered' };
  if (end === 'stored' && stored) return { text: stored, symbol, className: 'load-stored', cue: 'stored' };
  return { text: full, symbol, className: 'load-full', cue: isCargo(load) ? 'full' : 'gathered' };
}
