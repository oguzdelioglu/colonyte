// What belongs to a lineage by name: the looks, and the pages of the notebook. The game and the guide share these tables.
import { type Adventure, adventureOf } from '../../../../shared/adventures.ts';
import { LOOKS, type LookPlace } from '../../../../shared/lineage.ts';
import type { PageName } from '../../../../shared/notebook.ts';
import type { MessageKey } from '../../i18n/types.ts';
import type { IconName } from '../dom.ts';

type LookName = (typeof LOOKS)[LookPlace][number][0];

export const LOOK_NAMES: Record<LookName, MessageKey> = {
  leaf: 'looks.leaf',
  drop: 'looks.drop',
  star: 'looks.star',
  moon: 'looks.moon',
  sun: 'looks.sun',
  honey: 'looks.honey',
  dew: 'looks.dew',
  rose: 'looks.rose',
  moss: 'looks.moss',
  opal: 'looks.opal',
  daisy: 'looks.daisy',
  poppy: 'looks.poppy',
  cornflower: 'looks.cornflower',
  buttercup: 'looks.buttercup',
  snowdrop: 'looks.snowdrop',
  gold: 'looks.gold',
  blossom: 'looks.blossom',
  violet: 'looks.violet',
  mint: 'looks.mint',
  stars: 'looks.stars',
};

/** What an adventure has brought. */
const STORY_FLOWERS: Record<Adventure, MessageKey> = {
  sister: 'looks.forgetMeNot',
  winter: 'looks.winterRose',
  home: 'looks.appleBlossom',
};

interface PlaceLook {
  name: MessageKey;
  /** Where on the bee it is. */
  note: MessageKey;
}
export const PLACE_LOOKS: Record<LookPlace, PlaceLook> = {
  crest: { name: 'looks.crest', note: 'looks.crestNote' },
  shimmer: { name: 'looks.shimmer', note: 'looks.shimmerNote' },
  flower: { name: 'looks.flower', note: 'looks.flowerNote' },
  trail: { name: 'looks.trail', note: 'looks.trailNote' },
};

/** Name of a choice, 1 for the first one of the place. It can have been made in a newer version of the game. */
export function lookName(place: LookPlace, choice: number): MessageKey {
  if (!choice) return 'looks.none';
  const look = LOOKS[place][choice - 1];
  if (look) return LOOK_NAMES[look[0]];
  const adventure = place === 'flower' ? adventureOf(choice) : undefined;
  return adventure ? STORY_FLOWERS[adventure] : 'app.unknown';
}

export interface PageLook {
  name: MessageKey;
  icon: IconName;
}
export const PAGE_LOOKS: Record<PageName, PageLook> = {
  flower: { name: 'notebook.flowers', icon: 'flower' },
  creature: { name: 'notebook.creatures', icon: 'ant' },
  zone: { name: 'notebook.places', icon: 'map' },
  event: { name: 'notebook.events', icon: 'alarm' },
  season: { name: 'notebook.seasons', icon: 'sun' },
  moment: { name: 'notebook.moments', icon: 'star' },
};
