// The check at the entrance: who belongs to the hive goes in, and the robber among the visitors is driven away.
import assert from 'node:assert/strict';
import test from 'node:test';
import { WAITING } from '../../server/bots/guest.ts';
import { possible } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Act, Hint } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { EntFlag } from '../../shared/protocol.ts';
import { INSPECT } from '../../shared/scenes.ts';
import { Surface } from '../../shared/world.ts';
import { care } from './couple.ts';
import { advance, type Player } from './helpers.ts';
import {
  begin,
  partsOf,
  playUntilDone,
  type Solo,
  scenesOf,
  standOnBoard,
  startPair,
  startSolo,
} from './scene-play.ts';

const news = (player: Player) =>
  player.messages('scene').flatMap(({ e, id }): [string, number][] => (e === 'came' ? [] : [[e, id]]));
const guestsOf = ({ entities }: Game) => entities.filter(({ isGuest }) => isGuest);
const waiting = (game: Game) => guestsOf(game).filter(({ bot }) => bot!.state === WAITING);
const robbersOf = ({ entities }: Game) => entities.filter(({ isRival }) => isRival);

function startInspection(): Solo {
  const solo = startSolo();
  const { game, player, entity } = solo;
  begin(game, player, 'inspect');
  standOnBoard(game, entity);
  return solo;
}

/** Steps beside a visitor and sniffs it until it is known who that is. */
function sniff(game: Game, player: Player, { id, body }: Entity) {
  const { entity, input } = player;
  const deeds = entity.stat.sniff ?? 0;
  const seconds = advance(game, 5, [player], () => {
    care(entity);
    Object.assign(entity.body, { x: body.x, y: body.y, z: body.z - 1.5, tag: body.tag, ref: body.ref });
    input.btn = entity.hint === Hint.sniff && !entity.mustRelease ? Button.use : 0;
    return (entity.stat.sniff ?? 0) > deeds;
  });
  assert.ok(seconds < 4, `${id} could not be sniffed`);
  input.btn = 0;
}

/** Waits for the one that does not belong there. */
function awaitRobber(game: Game, player: Player): Entity {
  let robber: Entity | undefined;
  advance(game, 40, [player], () => {
    care(player.entity);
    robber = waiting(game).find(({ act }) => act !== Act.groom);
    return !!robber;
  });
  assert.ok(robber, 'no robber among the visitors');
  return robber;
}

test('visitors land on the board. Those of the hive clean themselves, a robber runs to and fro', () => {
  const { game, player, entity } = startSolo();
  begin(game, player, 'inspect');
  advance(game, 4, [player]);
  assert.equal(entity.duty!.part, 'stand');
  assert.equal(guestsOf(game).length, 0, 'nobody comes as long as the gate is empty');

  standOnBoard(game, entity);
  advance(game, 0.2, [player]);
  assert.equal(entity.duty!.part, 'wait');
  const robber = awaitRobber(game, player);
  const honest = waiting(game).filter((bee) => bee !== robber);
  assert.ok(honest.length > 0, 'the first one is never a robber');
  const places = new Map([robber, ...honest].map((bee) => [bee, { ...bee.body }]));
  const way = new Map<Entity, number>();
  advance(game, 3, [player], () => {
    // also with somebody beside it
    Object.assign(entity.body, { x: robber.body.x, y: robber.body.y, z: robber.body.z - 2 });
    for (const [bee, place] of places) {
      assert.equal(bee.body.tag, Surface.fungus);
      way.set(bee, Math.max(way.get(bee) ?? 0, Math.hypot(bee.body.x - place.x, bee.body.z - place.z)));
    }
    return undefined;
  });
  assert.ok(way.get(robber)! > 2, `the robber: ${way.get(robber)}`);
  assert.equal(robber.pollen, 0);
  for (const bee of honest) {
    assert.ok(way.get(bee)! < 0.5, `one of the hive: ${way.get(bee)}`);
    assert.ok(bee.pollen > 0.4);
  }
  // the page does not learn from the messages who it is
  for (const { net } of [robber, ...honest]) assert.equal(net.flags & EntFlag.rival, 0);
});

test('all of them are sniffed, and the robber is stung until it flees', () => {
  const solo = startInspection();
  const { game, player, entity } = solo;
  playUntilDone(
    solo,
    'inspect',
    () => {
      const { part, foe } = entity.duty!;
      const other = part === 'check' || part === 'drive' ? game.byId.get(foe![0]) : undefined;
      player.input.btn = 0;
      if (!other) return;
      if (part === 'drive') {
        if (game.tick % 30 === 0) game.combat.hurt(other, 20, entity, 'sting');
        return;
      }
      const { x, y, z, tag, ref } = other.body;
      Object.assign(entity.body, { x, y, z: z - 1.5, tag, ref });
      if (entity.hint === Hint.sniff && !entity.mustRelease) player.input.btn = Button.use;
    },
    { risk: 2 },
  );
  const kinds = news(player).map(([e]) => e);
  assert.ok(kinds.includes('robber') && kinds.includes('driven'), kinds.join());
  assert.equal(kinds.filter((e) => e === 'friendly' || e === 'driven').length, INSPECT.visitors);
  assert.deepEqual(partsOf(player, 'inspect').slice(0, 3), ['stand', 'wait', 'check']);
  assert.ok(partsOf(player, 'inspect').includes('drive'));
  advance(game, 40, [player], () => guestsOf(game).length + robbersOf(game).length === 0);
  assert.equal(guestsOf(game).length + robbersOf(game).length, 0, 'nobody remains');
});

test('a robber that has been found out fights, and nobody else comes until it is gone', () => {
  const { game, player, entity } = startInspection();
  const robber = awaitRobber(game, player);
  sniff(game, player, robber);
  const before = entity.duty!.n;
  const others = guestsOf(game).length;
  assert.ok(robber.isRival && !robber.isGuest);
  assert.equal(robber.bot!.state, 'duel');
  advance(game, 0.2, [player]);
  assert.deepEqual([entity.duty!.part, entity.duty!.foe![0]], ['drive', robber.id]);
  assert.equal(player.lastMessage('hunt').id, robber.id);
  const hp = entity.hp;
  advance(game, 8, [player]);
  assert.ok(entity.hp < hp, 'it stings');
  assert.ok(guestsOf(game).length <= others, 'nobody else has come');
  assert.equal(entity.duty!.n, before);
  for (let stings = 0; stings < 2; stings++) game.combat.hurt(robber, 20, entity, 'sting');
  advance(game, 0.2, [player]);
  assert.equal(entity.duty!.n, before + 1);
  assert.equal(robber.bot!.state, 'escape');
  assert.deepEqual(news(player).at(-1), ['driven', robber.id]);
});

test('whoever is not checked in time goes in: a bee of the hive without a word, a robber for the honey', () => {
  const { game, player, entity } = startInspection();
  const robber = awaitRobber(game, player);
  const [first] = waiting(game).filter((bee) => bee !== robber);
  const passed = advance(game, INSPECT.patience + 2, [player], () => {
    care(entity);
    return robber.isRival;
  });
  assert.ok(Math.abs(passed - INSPECT.patience) < 1, `${passed} s`);
  assert.equal(robber.bot!.state, 'enter');
  assert.notEqual(first!.bot?.state, WAITING);
  advance(game, 0.2, [player]);
  assert.deepEqual(news(player), [['slipped', robber.id]]);
  assert.equal(entity.duty!.n, 0);
  advance(game, 30, [player], () => robber.bot!.state === 'loot');
  assert.equal(robber.bot!.state, 'loot');
});

test('a robber that nobody drives away gets in after half a minute', () => {
  const { game, player, entity } = startInspection();
  const robber = awaitRobber(game, player);
  sniff(game, player, robber);
  const before = entity.duty!.n;
  const passed = advance(game, 50, [player], () => {
    care(entity);
    entity.hp = 100;
    return news(player).some(([e]) => e === 'slipped');
  });
  assert.ok(passed > 28 && passed < 45, `${passed} s`);
  assert.equal(entity.duty!.n, before);
  assert.ok(robber.alive && robber.isRival);
  advance(game, 0.3, [player]);
  assert.notEqual(entity.duty!.part, 'drive');
});

test('when the task ends nobody finds out any more who the robber was', () => {
  const { game, player } = startInspection();
  const robber = awaitRobber(game, player);
  game.message(player.client, { t: 'skip' });
  advance(game, 0.3, [player]);
  assert.ok(scenesOf(game).every(({ k }) => k !== 'inspect'));
  assert.ok(!robber.isRival);
  advance(game, 40, [player], () => guestsOf(game).length === 0);
  assert.equal(guestsOf(game).length, 0);
  assert.ok(robber.gone);
  assert.equal(robbersOf(game).length, 0);

  const second = startInspection();
  const found = awaitRobber(second.game, second.player);
  sniff(second.game, second.player, found);
  second.game.message(second.player.client, { t: 'skip' });
  advance(second.game, 0.3, [second.player]);
  assert.equal(found.bot!.state, 'escape');
});

test('two at the gate check different visitors and drive the same robber away', () => {
  const { game, both } = startPair();
  const [ada, bora] = both;
  begin(game, ada, 'inspect');
  for (const [index, { entity }] of both.entries()) standOnBoard(game, entity, index * 5 - 2);
  const act = () => {
    for (const { entity, client } of both) {
      care(entity);
      client.activeAt = game.time;
    }
  };
  let robber: Entity | undefined;
  advance(game, 40, both, () => {
    act();
    robber = waiting(game).find((bee) => bee.act !== Act.groom);
    return !!robber && waiting(game).length > 1;
  });
  advance(game, 0.3, both);
  const [one, other] = both.map(({ entity }) => entity.duty!.foe?.[0]);
  assert.ok(one !== undefined && other !== undefined && one !== other, `${one}, ${other}`);
  sniff(game, bora, robber!);
  advance(game, 0.2, both);
  for (const { entity } of both) assert.deepEqual([entity.duty!.part, entity.duty!.foe![0]], ['drive', robber!.id]);
  const before = ada.entity.duty!.n;
  game.combat.hurt(robber!, 40, ada.entity, 'sting');
  advance(game, 0.3, both);
  assert.equal(ada.entity.duty!.n, before + 1);
  for (const player of both) assert.ok(news(player).some(([e]) => e === 'driven'));
});

test('new bees are not asked, and nobody in the rain', () => {
  const { game, entity } = startSolo();
  assert.ok(possible(game, entity, 'inspect'));
  const { meta } = entity.owner!.profile;
  Object.assign(meta, { lives: 0 });
  entity.age = 2;
  assert.ok(!possible(game, entity, 'inspect'));
  entity.age = 22;
  game.sky.rain = 0.8;
  assert.ok(!possible(game, entity, 'inspect'));
});
