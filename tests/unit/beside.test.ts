// Two people at one screen: the second one starts beside the first one and joins its party, but only from the same network.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Mode } from '../../shared/actions.ts';
import { cellSide } from '../../shared/comb.ts';
import { Kind } from '../../shared/constants.ts';
import { Hit, Surface } from '../../shared/world.ts';
import { advance, createGame, makeExperienced, Player, placeInAir } from './helpers.ts';

/** Two people who sit next to each other are not further apart than this, in cm. */
const ARMS_LENGTH = 12;

const membersOf = (player: Player): string[] => (player.lastMessage('party')?.l ?? []).map(({ name }: any) => name);
const codeOf = (player: Player): string => player.lastMessage('welcome').inv;
const distance = (one: Entity, other: Entity) => Math.sqrt(one.distanceSquaredTo(other.body));

function addVeteran(game: Game, name: string, kind: number = Kind.bee) {
  const player = new Player(game).join({ name, kind });
  if (player.entity.isBee) game.emerge(player.entity);
  makeExperienced(player.entity);
  Object.assign(player.entity, { age: 9, energy: 90, heat: 37 });
  return player;
}

/** Leaves the game at home. The life is stored, and the place is forgotten as after a longer break. */
function rest(game: Game, player: Player) {
  const { profile } = player.entity.owner!;
  player.leave();
  profile.meta.at = null;
  game.store.put(player.account, profile);
}

function flyOut({ world }: Game, entity: Entity, x = 300, z = 200) {
  placeInAir(entity, x, world.height(x, z) + 50, z);
  entity.inside = 0;
}

test('a stored bee starts in the air beside the one who is already out there, and both are in one party', () => {
  const game = createGame();
  const [ada, bora] = [addVeteran(game, 'Ada'), addVeteran(game, 'Bora')];
  rest(game, bora);
  flyOut(game, ada.entity);
  const back = new Player(game).join({ token: bora.token, name: 'Bora', beside: codeOf(ada) });
  const { body } = back.entity;
  assert.ok(distance(back.entity, ada.entity) < ARMS_LENGTH);
  assert.equal(body.mode, Mode.fly);
  assert.ok(game.world.nearest(body.x, body.y, body.z, new Hit()).d > 1);
  advance(game, 1, [ada, back]);
  assert.deepEqual(membersOf(back), ['Ada', 'Bora']);
  assert.equal(back.lastMessage('friend').by, 'Ada');
  assert.equal(ada.lastMessage('friend').by, 'Bora');
});

test('on the comb both stand on the same side', () => {
  const game = createGame();
  const [ada, bora] = [addVeteran(game, 'Ada'), addVeteran(game, 'Bora')];
  rest(game, bora);
  const { entity } = new Player(game).join({ token: bora.token, name: 'Bora', beside: codeOf(ada) });
  assert.deepEqual([entity.body.mode, entity.body.tag], [Mode.walk, Surface.comb]);
  assert.ok(distance(entity, ada.entity) < ARMS_LENGTH);
  const sideOf = ({ body }: Entity) => cellSide(game.world.nearestCell(body.ref, body.nx, body.y, body.z));
  assert.equal(sideOf(entity), sideOf(ada.entity));
});

test('somebody new wakes up in a cell near the other one, and learns the game first', () => {
  const game = createGame();
  const ada = new Player(game).join({ name: 'Ada' });
  const bora = new Player(game).join({ name: 'Bora', beside: codeOf(ada) });
  assert.equal(bora.entity.body.mode, Mode.cell);
  assert.equal(cellSide(bora.entity.cell), cellSide(ada.entity.cell));
  assert.ok(distance(bora.entity, ada.entity) < ARMS_LENGTH);
  advance(game, 1, [ada, bora]);
  assert.deepEqual(membersOf(ada), ['Ada', 'Bora']);
});

test('from another network the code only works as the link of a friend', () => {
  const game = createGame();
  const [ada, bora] = [addVeteran(game, 'Ada'), addVeteran(game, 'Bora')];
  rest(game, bora);
  flyOut(game, ada.entity);
  const far = new Player(game);
  far.client.ip = '203.0.113.9';
  far.join({ token: bora.token, name: 'Bora', beside: codeOf(ada) });
  assert.ok(distance(far.entity, ada.entity) > 50);
  advance(game, 1);
  assert.deepEqual(membersOf(far), []);
});

test('nobody is put beside a bee in trouble, and a bee that is still out there stays where it is', () => {
  const game = createGame();
  const [ada, bora] = [addVeteran(game, 'Ada'), addVeteran(game, 'Bora')];
  rest(game, bora);
  flyOut(game, ada.entity);
  ada.entity.hp = 0;
  const back = new Player(game).join({ token: bora.token, name: 'Bora', beside: codeOf(ada) });
  assert.equal(back.entity.body.tag, Surface.comb);
  ada.entity.hp = 100;
  flyOut(game, back.entity, -400, 100);
  back.leave();
  const again = new Player(game).join({ token: bora.token, name: 'Bora', beside: codeOf(ada) });
  assert.ok(distance(again.entity, ada.entity) > 300);
  advance(game, 1);
  assert.deepEqual(membersOf(again), ['Ada', 'Bora'], 'but they play together');
});

test('whoever was away only for a moment goes on in the same place', () => {
  const game = createGame();
  const [ada, bora] = [addVeteran(game, 'Ada'), addVeteran(game, 'Bora')];
  const { x, y, z } = bora.entity.body;
  bora.leave();
  flyOut(game, ada.entity);
  const { entity } = new Player(game).join({ token: bora.token, name: 'Bora', beside: codeOf(ada) });
  assert.ok(Math.sqrt(entity.distanceSquaredTo({ x, y, z })) < 1);
});

test('the two can take different sides, and two hornets start together outside', () => {
  const game = createGame();
  const ada = addVeteran(game, 'Ada');
  const vespa = new Player(game).join({ name: 'Vespa', kind: Kind.hornet, beside: codeOf(ada) });
  advance(game, 1);
  assert.deepEqual(membersOf(vespa), []);
  const crabro = addVeteran(game, 'Crabro', Kind.hornet);
  rest(game, crabro);
  flyOut(game, vespa.entity);
  const back = new Player(game).join({
    token: crabro.token,
    name: 'Crabro',
    kind: Kind.hornet,
    beside: codeOf(vespa),
  });
  assert.ok(distance(back.entity, vespa.entity) < ARMS_LENGTH);
});

test('at the screen the party of the host counts, a link leaves everybody in the own one', () => {
  const game = createGame();
  const names = ['Ada', 'Bora', 'Cem'];
  const [ada, bora, cem] = names.map((name) => addVeteran(game, name)) as [Player, Player, Player];
  game.message(bora.client, { t: 'party', do: 'invite', id: cem.entity.id });
  game.message(cem.client, { t: 'party', do: 'accept' });
  const return_ = (how: object) => new Player(game).join({ token: cem.token, name: 'Cem', ...how });
  cem.leave();
  const linked = return_({ with: codeOf(ada) });
  advance(game, 1);
  assert.deepEqual(membersOf(linked), ['Bora', 'Cem']);
  linked.leave();
  const seated = return_({ beside: codeOf(ada) });
  advance(game, 1);
  assert.deepEqual(membersOf(seated), ['Ada', 'Cem']);
  assert.deepEqual(membersOf(bora), []);
});

test('the next life after a death does not begin beside the other one', () => {
  const game = createGame();
  const [ada, bora] = [addVeteran(game, 'Ada'), addVeteran(game, 'Bora')];
  flyOut(game, ada.entity);
  bora.entity.cause = 'age';
  game.die(bora.entity, null);
  game.message(bora.client, { t: 'reborn', trait: '', kind: Kind.bee, token: bora.token, beside: codeOf(ada) });
  assert.ok(distance(bora.entity, ada.entity) > 50);
});

test('a child plays with somebody in the same home, and a link from elsewhere does not reach it', () => {
  const game = createGame();
  const ada = new Player(game).join({ name: 'Ada' });
  const near = new Player(game).join({ name: 'Mina', child: 1, with: codeOf(ada) });
  const far = new Player(game);
  far.client.ip = '203.0.113.9';
  far.join({ name: 'Deniz', child: 1, with: codeOf(ada) });
  advance(game, 1);
  assert.deepEqual(membersOf(near), ['Ada', 'Mina']);
  assert.deepEqual(membersOf(far), []);
});
