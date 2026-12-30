// The abilities a bee can choose: their symbols, names and descriptions.
import { type MessageKey, t } from '../i18n/index.ts';
import { type IconName, icon } from './dom.ts';

export interface PerkLook {
  name: MessageKey;
  note: MessageKey;
  icon: IconName;
}
export const PERK_LOOKS: Record<string, PerkLook> = {
  wings: { name: 'abilities.wings', note: 'abilities.wingsNote', icon: 'wing' },
  sting: { name: 'abilities.sting', note: 'abilities.stingNote', icon: 'sting' },
  crop: { name: 'abilities.crop', note: 'abilities.cropNote', icon: 'drop' },
  warm: { name: 'abilities.warm', note: 'abilities.warmNote', icon: 'warm' },
  wise: { name: 'abilities.wise', note: 'abilities.wiseNote', icon: 'book' },
  armor: { name: 'abilities.armor', note: 'abilities.armorNote', icon: 'guard' },
  quick: { name: 'abilities.quick', note: 'abilities.quickNote', icon: 'dash' },
  thrift: { name: 'abilities.thrift', note: 'abilities.thriftNote', icon: 'bolt' },
  scout: { name: 'abilities.scout', note: 'abilities.scoutNote', icon: 'eye' },
  healer: { name: 'abilities.healer', note: 'abilities.healerNote', icon: 'heart' },
  swift: { name: 'abilities.swift', note: 'abilities.swiftNote', icon: 'sprint' },
};

/** The abilities a bee has, as a row of small symbols. */
export const perkRow = (keys: string[]) =>
  keys
    .map((key) => PERK_LOOKS[key])
    .filter((perk) => perk !== undefined)
    .map((perk) => {
      const symbol = icon(perk.icon);
      symbol.title = `${t(perk.name)}: ${t(perk.note)}`;
      return symbol;
    });
