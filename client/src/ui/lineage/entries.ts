// The entries of the notebook as the player sees them: a name and a symbol for each.
import type { Kind } from '../../../../shared/constants.ts';
import { type MomentName, PAGES, type PageName } from '../../../../shared/notebook.ts';
import { FLOWERS } from '../../../../shared/world/flowers.ts';
import { KIND_OF } from '../../game/threat.ts';
import { eventText, flowerName, type MessageKey, t, zoneName } from '../../i18n/index.ts';
import type { IconName } from '../dom.ts';
import { FOE_LOOKS } from '../foes.ts';
import { eventIcon } from '../hud/symbols.ts';
import { SEASONS } from '../seasons.ts';
import type { PageLook } from './names.ts';

const SEASON_ICONS: readonly IconName[] = ['flower', 'sun', 'leaf', 'snow'];

interface MomentLook extends PageLook {
  note: MessageKey;
}
export const MOMENT_LOOKS: Record<MomentName, MomentLook> = {
  flight: { name: 'moments.flight', note: 'moments.flightNote', icon: 'wing' },
  dance: { name: 'moments.dance', note: 'moments.danceNote', icon: 'dance' },
  queen: { name: 'moments.queen', note: 'moments.queenNote', icon: 'queen' },
  race: { name: 'moments.race', note: 'moments.raceNote', icon: 'flag' },
  haul: { name: 'moments.haul', note: 'moments.haulNote', icon: 'bag' },
  surge: { name: 'moments.surge', note: 'moments.surgeNote', icon: 'surge' },
  nestfood: { name: 'moments.nestfood', note: 'moments.nestfoodNote', icon: 'nest' },
  rescue: { name: 'moments.rescue', note: 'moments.rescueNote', icon: 'heart' },
  gold: { name: 'moments.gold', note: 'moments.goldNote', icon: 'star' },
  riposte: { name: 'moments.riposte', note: 'moments.riposteNote', icon: 'sting' },
  escape: { name: 'moments.escape', note: 'moments.escapeNote', icon: 'exit' },
  wrestle: { name: 'moments.wrestle', note: 'moments.wrestleNote', icon: 'guard' },
  prey: { name: 'moments.prey', note: 'moments.preyNote', icon: 'claw' },
  loot: { name: 'moments.loot', note: 'moments.lootNote', icon: 'drop' },
  ball: { name: 'moments.ball', note: 'moments.ballNote', icon: 'warm' },
  fulllife: { name: 'moments.fulllife', note: 'moments.fulllifeNote', icon: 'moon' },
};

export interface EntryLook {
  name: string;
  icon: IconName;
}

function creatureLook(kind: Kind): EntryLook {
  const look = FOE_LOOKS[KIND_OF[kind] ?? 'queen'];
  return { name: t(look.name), icon: look.icon };
}

/** Name and symbol of an entry of this page. */
export function lookOf(page: PageName, subject: number | string): EntryLook {
  const index = Number(subject);
  switch (page) {
    case 'flower':
      return { name: flowerName(FLOWERS[index]?.key), icon: 'flower' };
    case 'creature':
      return creatureLook(index as Kind);
    case 'zone':
      return { name: zoneName(index), icon: 'come' };
    case 'event':
      return { name: eventText(String(subject)).title, icon: eventIcon(String(subject)) };
    case 'season':
      return { name: t(SEASONS[index]!), icon: SEASON_ICONS[index]! };
    case 'moment': {
      const { name, icon } = MOMENT_LOOKS[subject as MomentName];
      return { name: t(name), icon };
    }
  }
}

/** The same for the name under which an entry is stored. Null: this page does not know it, because it is older. */
export function lookOfEntry(entry: string): EntryLook | null {
  const [page, subject = ''] = entry.split(':') as [PageName, string];
  return PAGES[page]?.some((known) => String(known) === subject) ? lookOf(page, subject) : null;
}
