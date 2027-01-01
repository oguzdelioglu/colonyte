// Everything that a player can wear: its symbols and samples, and the mark of the lineage that stands beside a name.
import type { LookPlace } from '../../../../shared/lineage.ts';
import { lookColor } from '../../bee/looks.ts';
import { createElement, type IconName, icon } from '../dom.ts';
import { drawSample } from './samples.ts';

const CREST_ICONS: readonly IconName[] = ['leaf', 'drop', 'star', 'moon', 'sun'];
export const crestIcon = (choice: number): IconName | undefined => CREST_ICONS[choice - 1];

/** The picture of a choice in its colours. */
export function createLookSample(place: LookPlace, choice: number): HTMLElement {
  const colors = lookColor(place, choice);
  if (!colors) return createElement('span', 'look-none', {}, icon('close'));
  const sample = createElement('span', `look-${place}`);
  sample.style.setProperty('--k', colors.main);
  sample.style.setProperty('--k2', colors.second);
  if (place === 'crest') sample.append(icon(crestIcon(choice)!));
  else sample.innerHTML = drawSample(place, choice);
  return sample;
}

/** Emblem and level, as everybody sees them beside the name of a player. */
export function createKinMark(level: number, crest: number): HTMLElement {
  const symbol = crestIcon(crest);
  return createElement('span', 'kin-mark', {}, symbol ? icon(symbol) : null, String(level));
}
