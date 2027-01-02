// What several parts of the admin page show about a player: the symbol, the place, the task, where the connection comes
// from.
import { Mode } from '../../../shared/actions.ts';
import type { AdminArrival, AdminPerson } from '../../../shared/admin.ts';
import { Kind } from '../../../shared/constants.ts';
import { hostOf } from '../../../shared/sources.ts';
import { zoneAt } from '../../../shared/world/zones.ts';
import { amount, chapterHeading, dutyText, taskText, zoneName } from '../i18n/index.ts';
import { createElement, type IconName, icon } from '../ui/dom.ts';
import { deviceTiles, sourceName, sourceTile } from './brands.ts';
import type { Company } from './company.ts';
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

/** What somebody does, with the story that it belongs to, and how far it is. */
export function taskOf({ task }: AdminPerson): string {
  if (!task) return '';
  const { tale, their, n, goal } = task;
  const { title } = dutyText(task);
  const progress = goal > 1 ? ` (${amount(n)}/${amount(goal)})` : '';
  if (tale) return `${chapterHeading(tale)}: ${title}${progress}`;
  return `${title}${their ? `: ${taskText(...their).title}` : ''}${progress}`;
}

/** What somebody does with others right now, and with whom. '' when everybody does something else. */
export function togetherText(person: AdminPerson, company: Company): string {
  const names = person.task?.with.map((key) => company.nameOf(key)).filter(Boolean) ?? [];
  return names.length ? `${taskOf(person)} · ${text('company.with', { names: names.join(', ') })}` : '';
}

/** A small sign beside a name, for example that of the leader of a party. */
export const createSign = (name: IconName, label: string) =>
  createElement('span', `sign ${name}`, { role: 'img', 'aria-label': label, title: label }, icon(name));

export const originText = ({ country, device }: { country: string; device: string }) =>
  [countryName(country), device].filter(Boolean).join(' · ');

/** Country and device with their symbols. The words for the device are only written where there is no country. */
export function showOrigin(line: HTMLElement, origin: { country: string; device: string }, otherwise: string) {
  const label = originText(origin) || otherwise;
  if (line.dataset.shown === label) return;
  line.dataset.shown = label;
  line.title = label;
  const words = origin.device && origin.country ? countryName(origin.country) : label;
  line.replaceChildren(...deviceTiles(origin.device), createElement('span', '', {}, words));
}

/** The page before without what every address has: 'reddit.com/r/IndieDev'. */
export function pageName(address: string): string {
  const host = hostOf(address);
  const path = address.replace(/^[a-z-]+:\/\/[^/]*/, '').replace(/\/$/, '');
  return host + path;
}

/** How somebody came: the platform with its symbol, and what is known beyond it. */
export function describeArrival({ source, referrer, campaign, invited }: AdminArrival): {
  name: string;
  details: string[];
} {
  const page = pageName(referrer);
  const details = [page.includes('/') || source === 'web' ? page : '', campaign];
  if (invited && source !== 'invite') details.push(text('source.invite'));
  return { name: sourceName(source), details: details.filter(Boolean) };
}

export function showArrival(line: HTMLElement, arrival: AdminArrival) {
  const { name, details } = describeArrival(arrival);
  const label = [name, ...details].join(' · ');
  if (line.dataset.shown === label) return;
  line.dataset.shown = label;
  line.title = label;
  line.replaceChildren(sourceTile(arrival.source), createElement('span', '', {}, label));
}

export function showMeter(meter: HTMLElement, label: string, percent: number) {
  meter.style.setProperty('--v', String(Math.max(0, Math.min(100, percent)) / 100));
  meter.classList.toggle('low', percent < LOW_SHARE);
  meter.title = `${label} ${percent}%`;
}
