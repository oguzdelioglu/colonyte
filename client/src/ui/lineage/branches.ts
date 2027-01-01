// The branches of the tree of inheritance as the player reads of them: name, symbol, effect and gifts.
import { BOON, type Branch, GIFT } from '../../../../shared/lineage.ts';
import type { MessageKey, MessageValues } from '../../i18n/types.ts';
import type { IconName } from '../dom.ts';

/** The language of the texts: that of the player in the game, and that of the page in the guide. */
export interface Words {
  t: (name: MessageKey, values?: MessageValues) => string;
  percent: (share: number) => string;
}

interface BranchLook {
  name: MessageKey;
  icon: IconName;
  /** What the branch does with this share of its points, 0..1. */
  describe: (share: number) => string;
  /** The gifts with five and with ten points. */
  gifts: readonly [string, string];
}

const describeFight =
  ({ t, percent }: Words, boon: { damage: number; wounds: number }) =>
  (share: number) =>
    t('branches.fightEffect', { damage: percent(boon.damage * share), wounds: percent(boon.wounds * share) });

export function branchLooks(words: Words): Record<Branch, BranchLook> {
  const { t, percent } = words;
  return {
    wing: {
      name: 'branches.wing',
      icon: 'wing',
      describe: (share) =>
        t('branches.wingEffect', {
          speed: percent(BOON.wing.speed * share),
          energy: percent(BOON.wing.energy * share),
        }),
      gifts: [t('branches.wingRain'), t('branches.wingTwice')],
    },
    sting: {
      name: 'branches.sting',
      icon: 'sting',
      describe: describeFight(words, BOON.sting),
      gifts: [t('branches.stingRiposte'), t('branches.stingSpring')],
    },
    claw: {
      name: 'branches.claw',
      icon: 'claw',
      describe: describeFight(words, BOON.claw),
      gifts: [t('branches.clawBurst'), t('branches.clawPrey')],
    },
    honey: {
      name: 'branches.honey',
      icon: 'drop',
      describe: (share) =>
        t('branches.honeyEffect', {
          load: percent(BOON.honey.load * share),
          gathering: percent(BOON.honey.gathering * share),
        }),
      gifts: [t('branches.honeyGlitter'), t('branches.honeyGold')],
    },
    hive: {
      name: 'branches.hive',
      icon: 'home',
      describe: (share) => t('branches.hiveEffect', { work: percent(BOON.hive.work * share) }),
      gifts: [t('branches.hiveNeighbour'), t('branches.hiveCompany')],
    },
    endurance: {
      name: 'branches.endurance',
      icon: 'heart',
      describe: (share) =>
        t('branches.enduranceEffect', {
          hunger: percent(BOON.endurance.hunger * share),
          recovery: percent(BOON.endurance.recovery * share),
        }),
      gifts: [t('branches.enduranceWounded', { n: GIFT.wounded }), t('branches.enduranceDays', { n: GIFT.days })],
    },
  };
}
