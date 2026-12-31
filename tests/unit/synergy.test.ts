// Pairs of abilities with an extra effect, and the golden dew.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lookForGold } from '../../server/acts/golden-dew.ts';
import { Kind, PERKS } from '../../shared/constants.ts';
import { GOLD } from '../../shared/gold.ts';
import { completedBy, SYNERGIES, SYNERGY, synergiesOf } from '../../shared/synergy.ts';
import { FLOWERS } from '../../shared/world.ts';
import { advance, createGame, Player } from './helpers.ts';

/** A forager outside that has finished its lessons. */
function startForager(perks: string[] = []) {
  const game = createGame({ bees: 0 });
  const player = new Player(game).join({ kind: Kind.bee });
  advance(game, 0.2, [player]);
  const { entity } = player;
  game.emerge(entity);
  entity.owner!.profile.meta.taught = 3;
  Object.assign(entity, { age: 22, energy: 60, hp: 50, heat: 37, trait: '', perks });
  return { game, player, entity };
}
type Setup = ReturnType<typeof startForager>;

const nectarFlowers = ({ game }: Setup) =>
  game.world.flowers.filter(({ species }) => game.world.open[species] && FLOWERS[species]!.nectar);

/** Stands at a flower with others around it. */
function standInMeadow(setup: Setup) {
  const flowers = nectarFlowers(setup);
  const [center] = flowers;
  Object.assign(setup.entity.body, { x: center!.x, y: center!.y + 5, z: center!.z });
  for (const { id } of flowers) setup.game.flora.nectar[id] = 1;
  return flowers;
}

/** Visits flowers until one nearby has the drop. Returns how many it took. */
function findGold(setup: Setup) {
  const flowers = standInMeadow(setup);
  let visits = 0;
  while (!setup.entity.gold) lookForGold(setup.game, setup.entity, flowers[visits++]!.id);
  return visits;
}

test('every ability belongs to a pair, and every pair has two different abilities', () => {
  const paired = new Set<string>(Object.values(SYNERGIES).flat());
  assert.deepEqual([...paired].sort(), [...PERKS].sort());
  for (const [first, second] of Object.values(SYNERGIES)) assert.notEqual(first, second);
});

test('a pair is complete with its second ability, and is announced once', () => {
  assert.deepEqual(completedBy(['warm'], 'healer'), ['hearth']);
  assert.deepEqual(completedBy(['warm', 'healer'], 'armor'), ['bulwark']);
  assert.deepEqual(completedBy(['warm'], 'wings'), []);
  assert.deepEqual(synergiesOf(['swift', 'wings', 'crop']), ['gale']);
});

test('the inherited ability counts for a pair', () => {
  const { entity } = startForager(['scout']);
  assert.equal(entity.learning, 1);
  entity.trait = 'wise';
  assert.ok(entity.combines('insight'));
  assert.ok(Math.abs(entity.learning - 1.15 - SYNERGY.insight) < 1e-9);
});

test('golden dew comes after some flowers, at the latest after a fixed number', () => {
  for (let round = 0; round < 12; round++) {
    const setup = startForager();
    for (let i = 0; i < round * 7; i++) setup.game.rng.next();
    const visits = findGold(setup);
    assert.ok(visits >= GOLD.earliest && visits <= GOLD.latest, `${visits}`);
    const flower = setup.game.world.flowers[setup.entity.gold!.flower]!;
    const distance = Math.hypot(flower.x - setup.entity.body.x, flower.z - setup.entity.body.z);
    assert.ok(distance > GOLD.nearest && distance < GOLD.farthest, `${distance}`);
  }
});

test('the same flower again brings no golden dew closer', () => {
  const setup = startForager();
  const [flower] = standInMeadow(setup);
  for (let i = 0; i < 40; i++) lookForGold(setup.game, setup.entity, flower!.id);
  assert.equal(setup.entity.gold, null);
  assert.equal(setup.entity.sinceGold.length, 1);
});

test('golden dew gives skill, energy and health, once', () => {
  const setup = startForager();
  const { game, player, entity } = setup;
  findGold(setup);
  const { flower } = entity.gold!;
  const { energy, hp } = entity;
  const skill = entity.xp.forager;
  lookForGold(game, entity, flower);
  assert.equal(entity.energy, energy + GOLD.energy);
  assert.equal(entity.hp, hp + GOLD.hp);
  assert.ok(entity.xp.forager >= skill + GOLD.xp * 0.99);
  assert.equal(entity.gold, null);
  lookForGold(game, entity, flower);
  assert.equal(entity.energy, energy + GOLD.energy);
  advance(game, 0.1, [player]);
  assert.equal(player.messages('gold').length, 1);
  assert.equal(player.messages('goldgot').length, 1);
});

test('golden dew that dried up gives nothing and costs nothing', () => {
  const setup = startForager();
  const { game, entity } = setup;
  findGold(setup);
  const { flower, until } = entity.gold!;
  const { energy, hp } = entity;
  game.time = until + 1;
  lookForGold(game, entity, flower);
  assert.equal(entity.gold, null);
  assert.deepEqual([entity.energy, entity.hp], [energy, hp]);
});

test('there is no golden dew during the lessons', () => {
  const setup = startForager();
  setup.entity.owner!.profile.meta.taught = 0;
  for (const { id } of standInMeadow(setup).slice(0, 30)) lookForGold(setup.game, setup.entity, id);
  assert.equal(setup.entity.gold, null);
});

for (const [pair, energy, note] of [
  ['hearth', 50, 'heals outside with less energy'],
  ['bulwark', 50, 'loses venom faster'],
] as const) {
  test(`${pair}: ${note}`, () => {
    const measure = (perks: string[]) => {
      const { game, player, entity } = startForager(perks);
      const [x, y, z] = game.world.gate(60);
      Object.assign(entity.body, { x, y, z });
      Object.assign(entity, { energy, hp: 50, venom: 0.5, lastHurt: -99, inside: false });
      advance(game, 4, [player]);
      return pair === 'hearth' ? entity.hp : -entity.venom;
    };
    const [first, second] = SYNERGIES[pair];
    const alone = Math.max(measure([first]), measure([second]));
    assert.ok(measure([first, second]) > alone + 0.02, `${measure([first, second])} > ${alone}`);
  });
}
