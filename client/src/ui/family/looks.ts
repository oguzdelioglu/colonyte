// What stands on the seal of a family and in which colours it comes, by name. The game, the guide and the comb share
// these tables. Their order is that of the rules: new ones come at the end.
import { EMBLEMS, type Emblem } from '../../../../shared/family.ts';
import type { MessageKey } from '../../i18n/types.ts';
import type { IconName } from '../dom.ts';

interface EmblemLook {
  name: MessageKey;
  icon: IconName;
}
export const EMBLEM_LOOKS: Record<Emblem, EmblemLook> = {
  flower: { name: 'looks.flower', icon: 'flower' },
  heart: { name: 'family.heart', icon: 'heart' },
  leaf: { name: 'looks.leaf', icon: 'leaf' },
  drop: { name: 'looks.drop', icon: 'drop' },
  star: { name: 'looks.star', icon: 'star' },
  moon: { name: 'looks.moon', icon: 'moon' },
  sun: { name: 'looks.sun', icon: 'sun' },
  flame: { name: 'family.flame', icon: 'warm' },
  wing: { name: 'family.wing', icon: 'wing' },
  snow: { name: 'family.snow', icon: 'snow' },
  crown: { name: 'family.crown', icon: 'queen' },
  pair: { name: 'family.pair', icon: 'bond' },
};
/** The wing is drawn as a line of this width, all others as shapes. */
export const isLine = (symbol: IconName) => symbol === 'wing';
export const LINE_WIDTH = 2.1;
/** By its position in the rules. An unknown one is newer than this page. */
export const emblemLook = (emblem: number): EmblemLook => EMBLEM_LOOKS[EMBLEMS[emblem] ?? EMBLEMS[0]];

interface ColorLook {
  name: MessageKey;
  color: string;
}
export const SEAL_LOOKS: readonly ColorLook[] = [
  { name: 'family.red', color: '#e8604f' },
  { name: 'looks.honey', color: '#f5b335' },
  { name: 'family.green', color: '#a9cf54' },
  { name: 'family.teal', color: '#4fc1ae' },
  { name: 'family.blue', color: '#63aee8' },
  { name: 'family.purple', color: '#b096f2' },
  { name: 'family.pink', color: '#f28fc0' },
  { name: 'family.cream', color: '#fff0cf' },
];
export const sealColor = (color: number): string => (SEAL_LOOKS[color] ?? SEAL_LOOKS[0]!).color;
