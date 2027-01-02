// Cards of the animals. Their numbers come from the rules of the game.
import { Kind } from '../../../../shared/constants.ts';
import { BUTTERFLY } from '../../../../shared/scenes.ts';
import { GROUNDS, WILD } from '../../../../shared/wild.ts';
import type { MessageKey } from '../../i18n/types.ts';
import { type Fact, image, terms } from './html.ts';
import type { Text } from './text.ts';

const POND_ZONE = 6;
const FOREST_ZONE = 7;
/** Damage and health of the hunters that are not in the table of wild animals. */
const HORNET = { damage: '34', health: '100' };
const ROBBER_BEE = { damage: '11–24', health: '60', skill: 8 };
const FROG_DAMAGE = '72';
const BIRD_DAMAGE = '78';

const card = (id: string, name: string, description: string, facts: readonly Fact[]) =>
  `<article class="beast" id="foe-${id}">${image(id, name, 720, 480)}<div><h3>${name}</h3><p>${description}</p><dl>${terms(facts)}</dl></div></article>`;

export function creatureCards({ g, t, game, rich, zone, seconds }: Text): string {
  const zonesOf = (kind: Kind) =>
    GROUNDS.flatMap((ground, index) => (ground.foes.some(([foe]) => foe === kind) ? [zone(index)] : [])).join(', ');
  const where = (place: string): Fact => [g('labels.where'), place];
  const damage = (value: string): Fact => [g('labels.damage'), value];
  const health = (value: string): Fact => [g('labels.health'), value];
  const skill = (value: number): Fact => [g('labels.skill'), `+${value}`];

  const hunter = (kind: Kind, name: MessageKey, description: MessageKey, place = zonesOf(kind)) => {
    const animal = WILD[kind]!;
    return card(animal.key, t(name), t(description), [
      where(place),
      damage(String(animal.dmg)),
      [g('labels.warning'), seconds(animal.aim, 2)],
      health(String(animal.hp)),
      skill(animal.xp),
    ]);
  };
  const moth = WILD[Kind.moth]!;
  const grub = WILD[Kind.grub]!;
  const mouse = WILD[Kind.mouse]!;
  return [
    card('hornet', t('creatures.hornet'), t('creatures.hornetNote'), [
      where(g('creatures.hornetWhere')),
      damage(HORNET.damage),
      health(HORNET.health),
    ]),
    card('robber', t('creatures.robber'), t('creatures.robberNote'), [
      where(g('creatures.robberWhere')),
      damage(ROBBER_BEE.damage),
      health(ROBBER_BEE.health),
      skill(ROBBER_BEE.skill),
    ]),
    hunter(Kind.crab, 'creatures.crab', 'creatures.crabNote'),
    hunter(Kind.mantis, 'creatures.mantis', 'creatures.mantisNote'),
    hunter(Kind.lizard, 'creatures.lizard', 'creatures.lizardNote'),
    hunter(
      Kind.dragonfly,
      'creatures.dragonfly',
      'creatures.dragonflyNote',
      `${zone(POND_ZONE)}, ${g('creatures.dragonflySwarm')}`,
    ),
    card('frog', t('creatures.frog'), t('creatures.frogNote'), [where(zone(POND_ZONE)), damage(FROG_DAMAGE)]),
    card('spider', t('creatures.spiderWeb'), t('creatures.webNote'), [
      where(zone(FOREST_ZONE)),
      damage(g('creatures.perSecond')),
    ]),
    card('bird', t('creatures.bird'), t('creatures.birdNote'), [where(g('creatures.birdWhere')), damage(BIRD_DAMAGE)]),
    hunter(Kind.ant, 'creatures.ant', 'creatures.antNote'),
    card(mouse.key, t('creatures.mouse'), g('creatures.mouse'), [
      where(g('creatures.mouseWhere')),
      damage(String(mouse.dmg)),
      [g('labels.warning'), seconds(mouse.aim, 2)],
      health(String(mouse.hp)),
    ]),
    card('moth', t('creatures.moth'), g('creatures.moth'), [
      where(g('creatures.mothWhere')),
      health(String(moth.hp)),
      skill(moth.xp),
    ]),
    card('beetle', rich(game.tasks.duties.beetle.title), g('creatures.beetle'), [where(g('creatures.beetleWhere'))]),
    card('butterfly', g('creatures.butterflyName'), g('creatures.butterfly', { n: BUTTERFLY.touches }), [
      where(g('creatures.butterflyWhere')),
    ]),
    card('grub', t('creatures.grub'), g('creatures.grub'), [where(zonesOf(Kind.grub)), health(String(grub.hp))]),
  ].join('');
}
