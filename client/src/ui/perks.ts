// The abilities a bee can choose: their symbols, names and descriptions.
import { SYNERGIES, type SynergyName, synergiesOf } from '../../../shared/synergy.ts';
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

/** An ability that only a newer server knows. */
const UNKNOWN_PERK: PerkLook = { name: 'app.unknown', note: 'app.unknownNote', icon: 'star' };
export const perkLook = (key: string): PerkLook => PERK_LOOKS[key] ?? UNKNOWN_PERK;

/** Pairs of abilities with an extra effect. */
export const SYNERGY_LOOKS: Record<SynergyName, Omit<PerkLook, 'icon'>> = {
  gale: { name: 'synergies.gale', note: 'synergies.galeNote' },
  hearth: { name: 'synergies.hearth', note: 'synergies.hearthNote' },
  flurry: { name: 'synergies.flurry', note: 'synergies.flurryNote' },
  harvest: { name: 'synergies.harvest', note: 'synergies.harvestNote' },
  insight: { name: 'synergies.insight', note: 'synergies.insightNote' },
  bulwark: { name: 'synergies.bulwark', note: 'synergies.bulwarkNote' },
};

/** The abilities a bee has, as a row of small symbols. Those of a complete pair glow. */
export function perkRow(keys: string[]): HTMLElement[] {
  const pairs = synergiesOf(keys);
  return keys.flatMap((key) => {
    const perk = PERK_LOOKS[key];
    if (!perk) return [];
    const own = pairs.filter((name) => (SYNERGIES[name] as readonly string[]).includes(key));
    const symbol = icon(perk.icon);
    symbol.classList.toggle('duo', own.length > 0);
    symbol.title = [perk, ...own.map((name) => SYNERGY_LOOKS[name])]
      .map(({ name, note }) => `${t(name)}: ${t(note)}`)
      .join('\n');
    return [symbol];
  });
}
