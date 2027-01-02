// The settings of a player go with the account: what the server keeps, and who wins when two devices have changed something.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { merge } from '../../client/src/game/settings-sync.ts';
import { readMessage } from '../../server/message-shapes.ts';
import { MAX_SETTINGS_LENGTH } from '../../shared/people.ts';
import { advance, createGame, Player } from './helpers.ts';

const LATER = 3;

test('at the first meeting nothing is lost, and the account wins where both have chosen', () => {
  assert.deepEqual(merge({ fov: 1.1 }, { fov: 0.9, invert: true }, null), { fov: 1.1, invert: true });
});

test('later only what was changed here since the last time wins', () => {
  const theirs = { fov: 1.1, sens: 2 };
  const own = { fov: 0.9, sens: 1.5, invert: true };
  // somebody has changed the speed here, and the rest on another device
  assert.deepEqual(merge(theirs, own, { at: 1, changed: ['sens'] }), { fov: 1.1, sens: 1.5 });
  // back to how it comes: then it is not among the choices any more
  assert.deepEqual(merge(theirs, { sens: 2 }, { at: 1, changed: ['fov'] }), { sens: 2 });
  assert.deepEqual(merge(theirs, own, { at: 1, changed: [] }), theirs);
});

test('the server keeps the settings and gives them to the next device', () => {
  const game = createGame();
  const ada = new Player(game).join({ name: 'Ada' });
  assert.equal(ada.lastMessage('welcome').settings, undefined);
  game.message(ada.client, { t: 'settings', token: ada.token, v: { fov: 1.1 } });
  const { at } = ada.lastMessage('settings');
  assert.ok(at > 0);
  ada.leave();
  const again = new Player(game).join({ name: 'Ada', token: ada.token });
  assert.deepEqual(again.lastMessage('welcome').settings, { at, v: { fov: 1.1 } });

  advance(game, LATER, [again]);
  game.message(again.client, { t: 'settings', token: again.token, v: { fov: 1.2 } });
  assert.ok(again.lastMessage('settings').at > at, 'every version has a time of its own');
});

test('settings of a strange key or of any length are not kept', () => {
  const game = createGame();
  const ada = new Player(game).join({ name: 'Ada' });
  game.message(ada.client, { t: 'settings', token: 'x'.repeat(32), v: { fov: 1.1 } });
  assert.equal(ada.messages('settings').length, 0);
  for (const v of [{ keys: { a: 'x'.repeat(MAX_SETTINGS_LENGTH) } }, 'none', null, [1]])
    assert.throws(() => readMessage(JSON.stringify({ t: 'settings', token: ada.token, v }), false));
  assert.ok(readMessage(JSON.stringify({ t: 'settings', token: ada.token, v: { fov: 1.1 } }), false));
});
