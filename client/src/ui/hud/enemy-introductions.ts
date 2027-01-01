// When a kind of enemy comes near for the first time, the game explains what it is and what to do.
import { Flag } from '../../../../shared/protocol.ts';
import type { ThreatKind } from '../../game/threat.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import { type IconName, rich } from '../dom.ts';
import type { Announcement } from '../fest.ts';
import { hasFlag } from '../player-state.ts';
import type { HudContext } from './context.ts';
import type { Tips } from './tips.ts';

interface Introduction {
  name: MessageKey;
  note: MessageKey;
  icon: IconName;
  /** How near the enemy must come. One that chases the player is introduced at any distance. */
  distance: number;
}
const INTRODUCTIONS: Partial<Record<ThreatKind, Introduction>> = {
  hornet: { name: 'creatures.hornet', note: 'creatures.hornetNote', icon: 'hornet', distance: 190 },
  web: { name: 'creatures.spiderWeb', note: 'creatures.webNote', icon: 'web', distance: 60 },
  spider: { name: 'creatures.spiderWeb', note: 'creatures.webNote', icon: 'web', distance: 50 },
  frog: { name: 'creatures.frog', note: 'creatures.frogNote', icon: 'frog', distance: 120 },
  bird: { name: 'creatures.bird', note: 'creatures.birdNote', icon: 'bird', distance: 300 },
  crab: { name: 'creatures.crab', note: 'creatures.crabNote', icon: 'crab', distance: 20 },
  mantis: { name: 'creatures.mantis', note: 'creatures.mantisNote', icon: 'mantis', distance: 60 },
  dragonfly: { name: 'creatures.dragonfly', note: 'creatures.dragonflyNote', icon: 'dragonfly', distance: 150 },
  lizard: { name: 'creatures.lizard', note: 'creatures.lizardNote', icon: 'lizard', distance: 75 },
  robber: { name: 'creatures.robber', note: 'creatures.robberNote', icon: 'sting', distance: 70 },
  ant: { name: 'creatures.raidingAnt', note: 'creatures.antNote', icon: 'ant', distance: 24 },
};
const VISIBLE_SECONDS = 6.5;

/** Introduces at most one enemy that the player has not met yet. */
export function introduceEnemies({ game, fest }: HudContext, tips: Tips) {
  if (fest.busy) return;
  const isSpared = !!game.self && hasFlag(game.self, Flag.spared);
  for (const threat of game.threats.list) {
    const introduction = INTRODUCTIONS[threat.kind];
    if (!introduction || (threat.distance > introduction.distance && !threat.isHunting)) continue;
    // Hornets leave new players alone. The real warning follows when the protection is over, so it is remembered apart.
    const isCalm = isSpared && threat.kind === 'hornet';
    const lesson = isCalm ? 'tips.spared' : introduction.name;
    if (tips.hasSeen(lesson)) continue;
    tips.remember(lesson);
    fest.push(isCalm ? calmMeeting(introduction) : warning(introduction));
    return;
  }
}

const warning = ({ name, note, icon }: Introduction): Announcement => ({
  kind: 'enemy',
  small: t('signals.danger'),
  title: t(name),
  sub: rich(t(note)),
  icon,
  seconds: VISIBLE_SECONDS,
});

const calmMeeting = ({ name }: Introduction): Announcement => ({
  kind: 'event',
  small: t('play.protected'),
  title: t(name),
  sub: rich(t('tips.spared')),
  icon: 'guard',
  seconds: VISIBLE_SECONDS,
});
