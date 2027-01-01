// Bots with names: marked, unique, adjustable, never in the ranking, and on the move.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Store } from '../../server/persist.ts';
import { BOT_LIMITS, markedBotName, plainBotName, readBotSettings } from '../../shared/bots.ts';
import { Kind } from '../../shared/constants.ts';
import { advance, createGame, Player } from './helpers.ts';

const namesIn = (game: ReturnType<typeof createGame>, kind: number) =>
  game.entities.filter((entity) => entity.kind === kind && !entity.owner && entity.name).map(({ name }) => name);

test('names: every one carries the mark and is there only once', () => {
  // in autumn the nest of the hornets has all its workers
  const game = createGame({ bees: 28, hornets: true, season: 2.2 });
  advance(game, 20);
  const bees = namesIn(game, Kind.bee);
  const hornets = namesIn(game, Kind.hornet);
  assert.equal(bees.length, 16);
  assert.equal(hornets.length, 3);
  for (const name of [...bees, ...hornets]) assert.ok(plainBotName(name), name);
  assert.equal(new Set([...bees, ...hornets]).size, bees.length + hornets.length);
  assert.equal(plainBotName('Pollen'), null);
  assert.equal(plainBotName(markedBotName('Pollen')), 'Pollen');
});

test('settings: kept inside the limits, stored, and followed one bot after the other', () => {
  const store = new Store(':memory:');
  const game = createGame({ bees: undefined, hornets: true, store });
  game.setBots({ bees: 9999, hornets: -3, named: 'many' });
  assert.deepEqual(game.bots, { bees: BOT_LIMITS.bees[1], hornets: 0, named: 16 });
  assert.deepEqual(store.world('bots'), game.bots);
  assert.deepEqual(readBotSettings(null, game.bots), game.bots);
  game.setBots({ bees: 20, hornets: 0, named: 5 });
  advance(game, 90);
  assert.equal(namesIn(game, Kind.bee).length, 5);
  assert.ok(game.countAlive(Kind.bee) <= 26, `${game.countAlive(Kind.bee)} bees`);
});

test('bots with names see much of the meadow, and are neither counted as players nor ranked', () => {
  const game = createGame({ bees: 28, hornets: true });
  const player = new Player(game).join();
  const parts = new Set<string>();
  let outside = 0;
  let samples = 0;
  advance(game, 240, [player], (elapsed) => {
    if (elapsed % 5 < 1 / 60) {
      for (const { name, owner, inside, body } of game.entities) {
        if (!name || owner) continue;
        samples++;
        if (inside > 0.5) continue;
        outside++;
        parts.add(`${Math.round(body.x / 400)},${Math.round(body.z / 400)}`);
      }
    }
    return false;
  });
  assert.ok(outside / samples > 0.4, `${Math.round((outside / samples) * 100)}% outside`);
  assert.ok(parts.size >= 8, `${parts.size} parts of the meadow`);
  assert.equal(game.summary().players, 1);
  assert.equal(game.store.accounts.count(), 1);
});

test('the bee of a player who has left does not carry the mark of a bot', () => {
  const game = createGame();
  const player = new Player(game).join();
  const { entity } = player;
  advance(game, 1, [player]);
  Object.assign(entity.body, { x: 300, y: 80, z: 300 });
  entity.inside = 0;
  player.leave();
  assert.ok(entity.bot);
  assert.equal(entity.name, 'Test');
  assert.equal(plainBotName(entity.name), null);
});
