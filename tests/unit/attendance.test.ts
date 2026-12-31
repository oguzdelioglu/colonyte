// Players who are away: the question, the answer, the rest of the bee, and the places that become free.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Mode } from '../../shared/actions.ts';
import { AWAY, Kind } from '../../shared/constants.ts';
import { advance, createGame, MIDDLE_CELL, Player, placeInAir } from './helpers.ts';

const LIMIT = 20;
/** Half of a short limit is for the answer. */
const ASKED_AFTER = 10;

const isPlaying = (player: Player) => player.client.entity !== null;

test('a player without a sign of life is asked, and then the bee goes to sleep', () => {
  const game = createGame({ awayLimit: LIMIT });
  const player = new Player(game).join({ name: 'Zeynep' });
  game.stand(player.entity, game.world.cell(MIDDLE_CELL));
  const bee = player.entity;
  bee.age = 9;
  advance(game, ASKED_AFTER - 2);
  assert.equal(player.lastMessage('away'), undefined);
  advance(game, 4);
  assert.deepEqual(player.lastMessage('away'), { t: 'away', s: LIMIT / 2 });
  assert.ok(isPlaying(player), 'there is time to answer');
  advance(game, LIMIT / 2 + 1);
  assert.ok(player.lastMessage('rest'));
  assert.equal(isPlaying(player), false);
  assert.ok(bee.gone, 'the bee sleeps in its cell and no longer takes a place');
  assert.ok(game.clients.has(player.client), 'the page stays connected');

  player.join({ token: player.token, name: 'Zeynep' });
  assert.ok(isPlaying(player));
  assert.ok(player.entity.age >= 9, 'the same life goes on');
});

test('every sign of life keeps the place, what the page sends by itself does not', () => {
  const game = createGame({ awayLimit: LIMIT });
  const present = new Player(game).join();
  const absent = new Player(game).join();
  advance(game, LIMIT * 3, [present, absent], (elapsed) => {
    if (elapsed % 5 === 0) game.message(present.client, { t: 'here' });
    if (elapsed % 2 === 0) for (const t of ['peek', 'ranking']) game.message(absent.client, { t });
    return undefined;
  });
  assert.ok(isPlaying(present));
  assert.equal(present.lastMessage('away'), undefined);
  assert.equal(isPlaying(absent), false, 'keys that are held down and requests of the page are no sign of life');
});

test('an answer at the last moment is enough', () => {
  const game = createGame({ awayLimit: LIMIT });
  const player = new Player(game).join();
  advance(game, LIMIT - 1, [player], () => undefined);
  assert.ok(player.lastMessage('away'));
  game.message(player.client, { t: 'here' });
  advance(game, ASKED_AFTER - 2);
  assert.ok(isPlaying(player));
  assert.equal(player.messages('away').length, 1);
});

test('outside, the bee of an absent player flies home by itself and can be taken over on the way', () => {
  const game = createGame({ awayLimit: LIMIT });
  const player = new Player(game).join();
  const { token, entity: bee } = player;
  advance(game, LIMIT - 1, [player]);
  placeInAir(bee, 300, game.world.height(300, 200) + 40, 200);
  Object.assign(bee, { energy: 90, heat: 37 });
  advance(game, 3, [player]);
  assert.ok(player.lastMessage('rest'));
  assert.equal(bee.gone, false);
  assert.ok(bee.bot, 'a bot steers it home');
  player.join({ token });
  assert.equal(player.entity, bee);
  assert.equal(bee.bot, null);
  assert.equal(bee.body.mode, Mode.fly);
});

test('the life card stays open: nobody is asked, the place becomes free, and the choice still counts', () => {
  const game = createGame({ awayLimit: LIMIT });
  const player = new Player(game).join({ name: 'Zeynep' });
  const { token } = player;
  player.entity.perks = ['scout'];
  player.entity.cause = 'age';
  game.fall(player.entity, null);
  advance(game, LIMIT + 3);
  assert.ok(player.lastMessage('death'));
  assert.equal(player.lastMessage('away'), undefined);
  assert.ok(player.lastMessage('rest'));
  assert.equal(isPlaying(player), false);
  game.message(player.client, { t: 'reborn', trait: 'scout', kind: Kind.bee, token, name: 'Zeynep', lang: 'tr' });
  assert.ok(isPlaying(player), 'the next life begins');
  assert.equal(player.entity.trait, 'scout', 'a perk of the last life passes on');
  assert.equal(player.lastMessage('welcome').lives, 1);
});

test('only a perk of the last life can be inherited', () => {
  const game = createGame();
  const player = new Player(game).join();
  player.entity.perks = ['scout'];
  player.entity.cause = 'age';
  game.fall(player.entity, null);
  game.message(player.client, { t: 'reborn', trait: 'healer', kind: Kind.bee });
  assert.equal(player.entity.trait, '');
});

test('a page that comes back alone after a long time does not take a place', () => {
  const game = createGame({ awayLimit: LIMIT });
  const player = new Player(game).join();
  const { token } = player;
  player.leave();
  const returned = new Player(game).join({ token, away: LIMIT * 100 });
  assert.equal(isPlaying(returned), false);
  assert.ok(returned.lastMessage('rest'));
  const inTime = new Player(game).join({ token, away: ASKED_AFTER - 1 });
  assert.ok(isPlaying(inTime));
  advance(game, 3);
  assert.ok(inTime.lastMessage('away'), 'the time before counts');
});

test('when places are short, players who are away have to leave sooner; without a limit never', () => {
  const crowded = createGame({ maxPlayers: 2, awayLimit: AWAY.limit });
  const patient = createGame({ awayLimit: 0 });
  const player = new Player(crowded).join();
  new Player(crowded).join();
  const other = new Player(patient).join();
  advance(crowded, AWAY.scarce + 2);
  assert.equal(isPlaying(player), false);
  advance(patient, AWAY.limit + 5);
  assert.ok(isPlaying(other));
});
