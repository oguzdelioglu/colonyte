// Symbols and colours of the HUD: markers, signals, colony events and tasks.
import type { Adventure } from '../../../../shared/adventures.ts';
import type { Mark, MarkKind } from '../../game/guide.ts';
import type { MessageKey } from '../../i18n/index.ts';
import type { IconName } from '../dom.ts';

const HONEY = '#f5b335';
const POLLEN = '#ffd76a';
const DANGER = '#ef6d4b';
const LEAF = '#b9d66b';
const SKY = '#8fd3ee';
const CREAM = '#fff1c4';

const MARK_ICON: Record<MarkKind, IconName> = {
  goal: 'come',
  hive: 'home',
  nest: 'nest',
  exit: 'exit',
  site: 'flower',
  food: 'drop',
  dance: 'dance',
  alarm: 'alarm',
  sos: 'sos',
  signal: 'come',
  friend: 'friend',
  mate: 'friend',
  event: 'star',
  gold: 'star',
  corner: 'seal',
  guest: 'question',
};

/** Colours on the canvases, which cannot use the colours of the style sheet. */
const MARK_COLOR: Record<MarkKind, string> = {
  goal: HONEY,
  hive: HONEY,
  nest: HONEY,
  exit: HONEY,
  site: POLLEN,
  food: POLLEN,
  dance: POLLEN,
  alarm: DANGER,
  sos: DANGER,
  signal: LEAF,
  friend: SKY,
  mate: SKY,
  event: LEAF,
  gold: POLLEN,
  corner: HONEY,
  guest: CREAM,
};

/** Most of those who wait are a riddle, and what these are everybody knows. By task. */
const GUEST_LOOK: Record<string, { icon: IconName; color: string }> = {
  shift: { icon: 'drop', color: CREAM },
  mothhunt: { icon: 'moth', color: DANGER },
  cobweb: { icon: 'sos', color: DANGER },
};
const guestLook = ({ kind, icon }: Mark) => (kind === 'guest' ? GUEST_LOOK[icon ?? ''] : undefined);

export const markColor = (mark: Mark): string => mark.color ?? guestLook(mark)?.color ?? MARK_COLOR[mark.kind];

const EVENT_ICON: Record<string, IconName> = {
  flow: 'flower',
  ants: 'ant',
  moths: 'moth',
  swarm: 'dragonfly',
  robbers: 'sting',
  storm: 'storm',
  exodus: 'queen',
  frost: 'snow',
  mouse: 'mouse',
};
export const eventIcon = (event: string): IconName => EVENT_ICON[event] ?? 'star';

interface SignalLook {
  name: MessageKey;
  icon: IconName;
}
/** The signals of the wheel, in the order in which they are sent. */
export const SIGNAL_LOOKS: SignalLook[] = [
  { name: 'signals.come', icon: 'come' },
  { name: 'signals.food', icon: 'flower' },
  { name: 'signals.danger', icon: 'alarm' },
  { name: 'signals.empty', icon: 'empty' },
  { name: 'signals.thanks', icon: 'thanks' },
  { name: 'signals.follow', icon: 'follow' },
];
/** Position of the danger signal in SIGNAL_LOOKS. */
export const DANGER_SIGNAL = 2;

export const DUTY_ICON: Record<string, IconName> = {
  escort: 'friend',
  trash: 'trash',
  moth: 'moth',
  ant: 'ant',
  crab: 'crab',
  dodge: 'dash',
  field: 'flower',
  race: 'flag',
  dew: 'resin',
  trip: 'bag',
  mantis: 'mantis',
  lizard: 'lizard',
  dragonfly: 'dragonfly',
  grub: 'grub',
  loot: 'drop',
  clean: 'hex',
  feed: 'drop',
  queen: 'queen',
  build: 'hex',
  honey: 'drop',
  guard: 'guard',
  resin: 'resin',
  nectar: 'drop',
  pollen: 'pollen',
  dance: 'dance',
  water: 'water',
  prey: 'sting',
  bite: 'sting',
  nestfood: 'nest',
  sap: 'drop',
  warm: 'warm',
  repair: 'hex',
  royal: 'queen',
  uncap: 'drop',
  snow: 'snow',
  thaw: 'warm',
  airing: 'wing',
  emerge: 'exit',
  ask: 'drop',
  exit: 'exit',
  sip: 'flower',
  orient: 'come',
  patrol: 'guard',
  groom: 'use',
  give: 'drop',
  flowers: 'flower',
  taste: 'flower',
  visit: 'eye',
  follow: 'dance',
  defend: 'hornet',
  rescue: 'sos',
  // the livelier ones
  breeze: 'note',
  hungry: 'antennae',
  shift: 'drop',
  inspect: 'guard',
  beetle: 'beetle',
  butterfly: 'butterfly',
  young: 'young',
  stray: 'heart',
  cobweb: 'web',
  scout: 'antennae',
  skim: 'water',
  mothhunt: 'moth',
  lights: 'lantern',
  // for two
  relay: 'flag',
  mouth: 'drop',
  find: 'dance',
  decoy: 'dash',
  cluster: 'warm',
  harvest: 'guard',
  carry: 'twig',
  lantern: 'lantern',
  convoy: 'young',
  duet: 'note',
  ringrace: 'ring',
  pollenrace: 'pollen',
  tag: 'tag',
  trail: 'dance',
  care: 'heart',
  wake: 'warm',
};

const STORY_ICON: Record<Adventure, IconName> = { sister: 'heart', winter: 'snow', home: 'home' };
export const storyIcon = (adventure: Adventure): IconName => STORY_ICON[adventure] ?? 'book';

/** Markers this deep have no place in the world, such as a friend who is far away. */
const NO_PLACE_BELOW = -9000;
export const isPlaced = (mark: Mark) => mark.y >= NO_PLACE_BELOW;

/** What is wrong with a member of the party. */
const MATE_ICON: Record<string, IconName> = { sos: 'sos', cold: 'snow' };

/** Symbol of a marker. The goal gets the symbol of its task. */
export function markIcon(mark: Mark, dutyIcon: IconName): IconName {
  if (mark.kind === 'goal') return dutyIcon;
  if (mark.kind === 'signal') return SIGNAL_LOOKS[Number(mark.icon)]?.icon ?? 'come';
  if (mark.kind === 'mate') return MATE_ICON[mark.icon ?? ''] ?? 'friend';
  if (mark.kind === 'event') return eventIcon(mark.icon ?? '');
  return guestLook(mark)?.icon ?? MARK_ICON[mark.kind];
}
