// What several parts of the admin page show about a player: the symbol, the place, where the connection comes from.
import { Mode } from '../../../shared/actions.ts';
import type { AdminPerson } from '../../../shared/admin.ts';
import { Kind } from '../../../shared/constants.ts';
import { zoneAt } from '../../../shared/world/zones.ts';
import { zoneName } from '../i18n/index.ts';
import { type IconName, icon } from '../ui/dom.ts';
import { type AdminKey, countryName, text } from './texts.ts';

const LOW_SHARE = 30;

/** Whoever is not in the game looks at the start screen. */
const SYMBOLS: Record<number, IconName> = { [Kind.bee]: 'wing', [Kind.hornet]: 'hornet' };
export const symbolOf = (kind: number) => icon(SYMBOLS[kind] ?? 'eye');
export const kindName = (kind: number) => text(kind === Kind.hornet ? 'map.hornet' : 'map.bee');

const ACTIVITIES: Partial<Record<number, AdminKey>> = {
  [Mode.fly]: 'place.flying',
  [Mode.walk]: 'place.walking',
  [Mode.dance]: 'place.dancing',
  [Mode.cell]: 'place.cell',
  [Mode.cling]: 'place.fighting',
  [Mode.held]: 'place.fighting',
  [Mode.grapple]: 'place.fighting',
  [Mode.down]: 'place.wounded',
};

export function placeOf({ state, kind, inside, x, z, mode }: AdminPerson): string {
  if (state !== 'playing') return text(state === 'menu' ? 'people.menu' : 'people.card');
  const activity = ACTIVITIES[mode];
  const home = kind === Kind.hornet ? 'place.nest' : 'place.hive';
  const place = inside ? text(home) : zoneName(zoneAt(x, z));
  return activity ? `${place} · ${text(activity)}` : place;
}

export const originText = ({ country, device }: { country: string; device: string }) =>
  [countryName(country), device].filter(Boolean).join(' · ');

export function showMeter(meter: HTMLElement, label: string, percent: number) {
  meter.style.setProperty('--v', String(Math.max(0, Math.min(100, percent)) / 100));
  meter.classList.toggle('low', percent < LOW_SHARE);
  meter.title = `${label} ${percent}%`;
}
