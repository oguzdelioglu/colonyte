// Places that grow with the number of players, for both kinds.
import assert from 'node:assert/strict';
import test from 'node:test';
import { countPlaces } from '../../server/game/places.ts';
import { HORNET_RATIO, Kind, MIN_BEES } from '../../shared/constants.ts';
import { beePlaces, hornetPlaces, MAX_BEES } from '../../shared/places.ts';
import { advance, createGame, Player } from './helpers.ts';

const join = (game: ReturnType<typeof createGame>, count: number, kind: number) =>
  Array.from({ length: count }, () => new Player(game).join({ kind }));

test('places grow in proportion to the players, and some are always free', () => {
  assert.equal(beePlaces(0), 30);
  assert.equal(hornetPlaces(0, 0), 4);
  for (let players = 1; players <= 200; players++) {
    assert.ok(beePlaces(players) >= beePlaces(players - 1));
    assert.ok(beePlaces(players) >= players * 1.5);
    assert.ok(hornetPlaces(players, 0) >= hornetPlaces(players - 1, 0));
  }
  assert.ok(beePlaces(40) >= 2 * beePlaces(5));
  assert.ok(hornetPlaces(40, 0) >= 2 * hornetPlaces(5, 0));
  for (let hornets = 0; hornets < 30; hornets++) assert.ok(hornetPlaces(0, hornets) > hornets);
  assert.ok(hornetPlaces(200, 200) * HORNET_RATIO <= MAX_BEES);
});

test('every player who joins opens places for others; when players leave, the places shrink again', () => {
  const game = createGame({ bees: MIN_BEES });
  const atStart = countPlaces(game);
  assert.deepEqual(atStart, { bees: { taken: 0, total: 30 }, hornets: { taken: 0, total: 4 } });
  const bees = join(game, 12, Kind.bee);
  const crowded = countPlaces(game);
  assert.equal(crowded.bees.taken, 12);
  assert.ok(crowded.bees.total > atStart.bees.total);
  assert.ok(crowded.hornets.total > atStart.hornets.total);
  for (const player of bees) player.leave();
  assert.deepEqual(countPlaces(game), atStart);
});

test('many hornets find a place, and bots keep seven bees for each of them', () => {
  const game = createGame({ bees: MIN_BEES, hornets: true });
  const hornets = join(game, 9, Kind.hornet);
  assert.ok(hornets.every((player) => player.client.entity));
  advance(game, 9 * HORNET_RATIO);
  assert.ok(game.countAlive(Kind.bee) >= 9 * HORNET_RATIO);
  assert.equal(game.countAlive(Kind.hornet), 9, 'bot hornets make room for the players');
  for (const player of hornets) player.leave();
  advance(game, 130);
  assert.ok(game.countAlive(Kind.bee) <= MIN_BEES + 6, 'the additional bots leave again');
});

test('at the limit of the server nobody else comes in, but everybody inside stays', () => {
  const game = createGame({ maxPlayers: 6 });
  const inside = [...join(game, 4, Kind.bee), ...join(game, 2, Kind.hornet)];
  assert.ok(inside.every((player) => player.client.entity));
  assert.deepEqual(countPlaces(game), { bees: { taken: 4, total: 4 }, hornets: { taken: 2, total: 2 } });
  const [bee] = join(game, 1, Kind.bee);
  const [hornet] = join(game, 1, Kind.hornet);
  assert.ok(bee!.lastMessage('full') && hornet!.lastMessage('full'));
  inside[0]!.leave();
  bee!.join();
  assert.ok(bee!.client.entity, 'a place that becomes free can be taken');
});

test('a server that is too slow takes nobody else until it has recovered', () => {
  const game = createGame();
  join(game, 3, Kind.bee);
  game.tickAverage = 20;
  assert.deepEqual(countPlaces(game).bees, { taken: 3, total: 3 });
  assert.ok(join(game, 1, Kind.bee)[0]!.lastMessage('full'));
  game.tickAverage = 5;
  assert.ok(join(game, 1, Kind.bee)[0]!.client.entity);
});

test('without room for more bees there is no place for another hornet', () => {
  const game = createGame();
  const most = Math.floor(MAX_BEES / HORNET_RATIO);
  const hornets = join(game, most + 1, Kind.hornet);
  assert.equal(hornets.filter((player) => player.client.entity).length, most);
  assert.ok(hornets.at(-1)!.lastMessage('nohornet'));
  assert.ok(join(game, 1, Kind.bee)[0]!.client.entity, 'bees still find a place');
});
