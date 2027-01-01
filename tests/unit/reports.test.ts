// Reports: what players find bad waits for the admin, also over a restart, and what the admin decides holds.
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { readCommand, runCommand } from '../../server/admin/commands.ts';
import { listReports } from '../../server/admin/reports.ts';
import { eraseAccount } from '../../server/game/erase.ts';
import type { Game } from '../../server/game.ts';
import { Store } from '../../server/persist.ts';
import type { Channel, ChatLine } from '../../shared/chat.ts';
import { REPORT_DAYS } from '../../shared/retention.ts';
import { advance, createGame, Player } from './helpers.ts';

/** A Wednesday. */
const START = Date.UTC(2027, 0, 6, 12);
const SECOND = 1000;
const DAY = 86400 * SECOND;

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: START });
});

function createPlayers(store = new Store(':memory:')) {
  const game = createGame({ store });
  const join = (name: string, options: Record<string, unknown> = {}) =>
    new Player(game).join({ name, ...options }).acceptRules();
  return { game, store, join, ada: join('Ada'), bora: join('Bora'), cem: join('Cem') };
}

const tell = (player: Player, message: Record<string, unknown>) => player.client.game.message(player.client, message);
const say = (player: Player, text: string, ch: Channel = 'all') => tell(player, { t: 'chat', ch, m: text });
const linesOf = (player: Player): ChatLine[] => player.messages('chat').flatMap(({ l }: any) => l);
const reportMessage = (player: Player, text: string) =>
  tell(player, { t: 'report', n: linesOf(player).find(({ m }) => m === text)!.n });
const goneFor = (player: Player): number[] => player.messages('chatgone').flatMap(({ l }: any) => l);

/** Stores the points and waits until the boards of the league are read again. */
function refreshBoards(game: Game) {
  game.saveAll();
  mock.timers.tick(5 * SECOND);
}

const waiting = (game: Game) => listReports(game).waiting;
const verdicts = (game: Game) => listReports(game).settled.map(({ text, name, verdict }) => [text || name, verdict]);
function run(game: Game, message: Record<string, unknown>): boolean {
  const command = readCommand(JSON.stringify(message));
  assert.ok(command, `${message.t} is a command`);
  const answer = runCommand(game, command);
  return answer.t === 'done' && answer.ok;
}
const settle = (game: Game, decision: string, id = waiting(game)[0]!.id) => run(game, { t: 'settle', id, decision });

// ---- messages ----

test('a message that was reported waits with its words, also after a restart', () => {
  const { game, store, ada, bora, cem } = createPlayers();
  say(ada, 'something mean', 'side');
  reportMessage(bora, 'something mean');
  mock.timers.tick(5 * SECOND);
  reportMessage(bora, 'something mean');
  reportMessage(cem, 'something mean');
  const report = {
    kind: 'message',
    key: ada.account,
    name: 'Ada',
    nameNow: 'Ada',
    text: 'something mean',
    channel: 'side',
    reports: 2,
    at: START,
    closed: 0,
    verdict: '',
  };
  const [stored] = waiting(game);
  assert.deepEqual(stored, { id: stored!.id, ...report });
  assert.equal(listReports(game).count, 1);
  const noted = game.journal.list().filter(({ what }) => what === 'messageReported');
  assert.deepEqual(
    noted.map(({ name, note }) => [name, note]),
    [
      ['Bora', 'Ada'],
      ['Cem', 'Ada'],
    ],
  );

  game.saveAll(true);
  const next = createGame({ store });
  assert.deepEqual(waiting(next), [stored]);
  // nobody has the message on the screen any more, but the report can still be settled
  assert.ok(settle(next, 'withdrawn'));
  assert.deepEqual(waiting(next), []);
});

test('the admin takes a message back: it disappears from every page', () => {
  const { game, ada, bora } = createPlayers();
  say(ada, 'something mean');
  say(ada, 'something nice');
  reportMessage(bora, 'something mean');
  const { n } = linesOf(bora).find(({ m }) => m === 'something mean')!;
  assert.ok(settle(game, 'withdrawn'));
  assert.deepEqual(goneFor(bora), [n]);
  assert.deepEqual(goneFor(ada), [n]);
  assert.deepEqual(
    game.chat.list().map(({ text }) => text),
    ['something nice'],
  );
  assert.deepEqual(verdicts(game), [['something mean', 'withdrawn']]);
  assert.equal(listReports(game).settled[0]!.closed, START);
});

test('what was found fine stays fine', () => {
  const { game, join, ada, bora, cem } = createPlayers();
  say(ada, 'harmless words');
  reportMessage(bora, 'harmless words');
  reportMessage(cem, 'harmless words');
  assert.ok(settle(game, 'fine'));
  assert.equal(settle(game, 'fine', listReports(game).settled[0]!.id), false, 'it is settled already');
  for (const player of [join('Dora'), join('Ece'), join('Filiz')]) reportMessage(player, 'harmless words');
  assert.deepEqual(waiting(game), []);
  assert.equal(game.chat.list()[0]!.reports, 0);
  advance(game, 1);
  say(ada, 'still here');
  assert.equal(linesOf(bora).at(-1)!.m, 'still here');
  assert.deepEqual(goneFor(bora), []);
});

test('whoever is muted or banned loses every message that was reported', () => {
  const { game, ada, bora, cem } = createPlayers();
  for (const text of ['first words', 'second words']) {
    say(ada, text);
    reportMessage(bora, text);
  }
  say(cem, 'third words');
  reportMessage(bora, 'third words');
  assert.ok(settle(game, 'muted'));
  assert.deepEqual(verdicts(game), [
    ['second words', 'muted'],
    ['first words', 'muted'],
  ]);
  assert.equal(goneFor(bora).length, 2);
  say(ada, 'and now?');
  assert.equal(ada.lastMessage('chatno').why, 'muted');
  assert.deepEqual(
    game.journal
      .list()
      .filter(({ what }) => what === 'mute')
      .map(({ name }) => name),
    ['Ada'],
  );
  assert.ok(run(game, { t: 'ban', key: cem.account, network: false, hours: 1, reason: '' }));
  assert.deepEqual(verdicts(game)[0], ['third words', 'banned']);
  assert.deepEqual(waiting(game), []);
});

// ---- names of players ----

test('a name can be reported from a board of the league and from the list of a player', () => {
  const { game, ada, bora, cem } = createPlayers();
  game.gain(ada.entity, 'builder', 20);
  game.gain(bora.entity, 'builder', 30);
  refreshBoards(game);
  const visitor = new Player(game);
  const badName = (message: Record<string, unknown>, player = visitor) => tell(player, { t: 'badname', ...message });
  badName({ board: 'week', name: 'Ada' });
  badName({ board: 'week', name: 'Ada', token: 'nobody-has-this-token' });
  badName({ board: 'week', name: 'Ada', token: ada.token });
  badName({ board: 'week', name: 'Nobody', token: cem.token });
  badName({ key: 'unknown' }, cem);
  badName({}, cem);
  assert.deepEqual(waiting(game), []);

  badName({ board: 'week', name: 'Ada', token: cem.token });
  badName({ board: 'all', name: 'Ada' }, bora);
  assert.deepEqual(
    waiting(game).map(({ kind, key, name, text, reports }) => [kind, key, name, text, reports]),
    [['name', ada.account, 'Ada', '', 2]],
  );

  // somebody who is blocked and has left
  const { key } = bora.entity.owner!.profile.meta;
  tell(cem, { t: 'friends', do: 'block', id: bora.entity.id });
  bora.leave();
  game.saveAll();
  badName({ key }, cem);
  assert.deepEqual(
    waiting(game).map(({ name, reports }) => [name, reports]),
    [
      ['Ada', 2],
      ['Bora', 1],
    ],
  );
  assert.ok(settle(game, 'fine'));
  badName({ board: 'week', name: 'Ada', token: cem.token });
  assert.equal(listReports(game).count, 1);
});

test('a name is taken away: everybody learns the new one, and the old one does not come back', () => {
  const { game, join, ada, bora, cem } = createPlayers();
  const { token, account } = ada;
  game.gain(ada.entity, 'builder', 20);
  say(ada, 'hello');
  say(bora, 'hello Ada');
  refreshBoards(game);
  tell(cem, { t: 'badname', board: 'week', name: 'Ada' });
  for (const { known } of game.clients) known.set(ada.entity.id, { ...ada.entity.net });
  assert.ok(settle(game, 'renamed'));
  assert.deepEqual(verdicts(game), [['Ada', 'renamed']]);
  assert.equal(listReports(game).settled[0]!.nameNow, 'Bee');
  assert.equal(ada.entity.name, 'Bee');
  assert.equal(ada.lastMessage('renamed').name, 'Bee');
  for (const { known } of game.clients) assert.equal(known.has(ada.entity.id), false);
  assert.deepEqual(
    game.chat.list().map(({ text }) => text),
    ['hello Ada'],
    'the lines with this name are gone',
  );
  refreshBoards(game);
  tell(bora, { t: 'ranking', long: 1 });
  assert.ok(JSON.stringify(bora.lastMessage('ranking')).includes('"Bee"'));
  assert.ok(!JSON.stringify(bora.lastMessage('ranking')).includes('"Ada"'));

  // the page still knows the old name and sends it at the next visit
  ada.leave();
  for (const name of ['Ada', 'A.D.A', '4da']) {
    const again = join(name, { token });
    assert.equal(again.account, account);
    assert.equal(again.entity.name, 'Bee', name);
    assert.equal(again.lastMessage('renamed')?.name, 'Bee');
    again.leave();
  }
  const other = join('Adalet', { token });
  assert.equal(other.entity.name, 'Adalet');
  assert.equal(other.lastMessage('renamed'), undefined);
});

test('the name of somebody who is away, and the present one from the window of a player', () => {
  const { game, join, ada, bora, cem } = createPlayers();
  const { token, account } = ada;
  tell(cem, { t: 'badname', key: ada.entity.owner!.profile.meta.key });
  ada.leave();
  // a new name is no way out: the old one stays forbidden
  const next = join('Adalet', { token });
  next.leave();
  game.saveAll();
  const again = createGame({ store: game.store });
  assert.ok(settle(again, 'renamed'));
  assert.equal(again.store.accounts.nameOf(account), 'Adalet');
  const back = new Player(again).join({ name: 'Ada', token });
  assert.equal(back.entity.name, 'Adalet');
  back.leave();
  assert.ok(run(again, { t: 'takename', key: account }));
  assert.equal(again.store.accounts.nameOf(account), 'Bee');
  assert.equal(run(again, { t: 'takename', key: account }), false, 'nothing is left to take away');
  assert.equal(run(again, { t: 'takename', key: 'f'.repeat(64) }), false);
  assert.equal(again.store.accounts.nameOf(bora.account), 'Bora');
});

// ---- names of families ----

function createFamily() {
  const players = createPlayers();
  const { game, ada, bora } = players;
  tell(ada, { t: 'family', do: 'found', name: 'Clover', emblem: 1, color: 3 });
  const id = game.store.families.idOf(ada.account);
  const report = (player: Player) => tell(player, { t: 'family', do: 'report', id });
  const rename = (name: string) => {
    // the pause between two changes
    advance(game, 2.1);
    tell(ada, { t: 'family', do: 'change', name });
  };
  report(bora);
  return { ...players, id, report, rename, family: () => game.families.get(id)! };
}

test('the name of a family: fine, or taken away for good', () => {
  const { game, ada, bora, cem, id, report, rename, family } = createFamily();
  const [waits] = waiting(game);
  assert.deepEqual([waits!.kind, waits!.key, waits!.name, waits!.reports], ['family', '', 'Clover', 1]);
  assert.ok(settle(game, 'fine'));
  assert.deepEqual(family().reporters, []);
  report(cem);
  assert.equal(bora.lastMessage('familynews').k, 'reported', 'the player hears nothing else');
  assert.deepEqual([waiting(game).length, family().reporters.length], [0, 0], 'it stays fine');

  rename('Thistle');
  report(cem);
  assert.equal(waiting(game)[0]!.name, 'Thistle');
  assert.ok(settle(game, 'renamed'));
  assert.equal(family().name, `Family ${id}`);
  assert.equal(listReports(game).settled[0]!.nameNow, `Family ${id}`);
  rename('THISTLE');
  assert.equal(ada.lastMessage('familynews').k, 'badName');
  rename('Reed');
  assert.equal(family().name, 'Reed');
});

test('a family that has changed its name in the meantime keeps the new one', () => {
  const { game, rename, family } = createFamily();
  rename('Reed');
  assert.ok(settle(game, 'renamed'));
  assert.equal(family().name, 'Reed');
  rename('Clover');
  assert.equal(family().name, 'Reed');
});

test('what the admin does in the list of the families settles the reports too', () => {
  const renamed = createFamily();
  assert.ok(run(renamed.game, { t: 'rename', id: renamed.id, name: 'Reed' }));
  assert.deepEqual(verdicts(renamed.game), [['Clover', 'renamed']]);
  const accepted = createFamily();
  assert.ok(run(accepted.game, { t: 'rename', id: accepted.id, name: 'Clover' }));
  assert.deepEqual(verdicts(accepted.game), [['Clover', 'fine']]);
  const dissolved = createFamily();
  assert.ok(run(dissolved.game, { t: 'dissolve', id: dissolved.id }));
  assert.deepEqual(verdicts(dissolved.game), [['Clover', 'gone']]);
  const left = createFamily();
  tell(left.ada, { t: 'family', do: 'leave' });
  assert.deepEqual(verdicts(left.game), [['Clover', 'gone']]);
});

// ---- order ----

test('nobody can fill the list: twenty reports in an hour', () => {
  const { game, ada, bora } = createPlayers();
  for (let i = 0; i < 25; i++) {
    say(ada, `number ${i}`);
    advance(game, 4);
    reportMessage(bora, `number ${i}`);
  }
  assert.equal(waiting(game).length, 20);
  game.time += 3600;
  reportMessage(bora, 'number 24');
  assert.equal(waiting(game).length, 21);
});

test('a deleted account leaves no report about it, and its own reports have no name', () => {
  const { game, store, ada, bora, cem } = createPlayers();
  const accounts = [ada.account, bora.account];
  say(ada, 'from Ada');
  reportMessage(bora, 'from Ada');
  say(cem, 'from Cem');
  reportMessage(bora, 'from Cem');
  reportMessage(ada, 'from Cem');
  tell(cem, { t: 'badname', key: ada.entity.owner!.profile.meta.key });
  assert.equal(waiting(game).length, 3);
  for (const account of accounts) eraseAccount(game, account);
  assert.deepEqual(
    waiting(game).map(({ text, reports }) => [text, reports]),
    [['from Cem', 2]],
  );
  const stored = JSON.stringify((store as any).db.prepare('SELECT * FROM reports').all());
  for (const account of accounts) assert.ok(!stored.includes(account));
});

test('what was settled is deleted after a while, what waits stays', () => {
  const { game, store, ada, bora } = createPlayers();
  for (const text of ['first words', 'second words']) {
    say(ada, text);
    reportMessage(bora, text);
  }
  assert.ok(settle(game, 'fine'));
  mock.timers.tick((REPORT_DAYS - 1) * DAY);
  game.reports.tidy();
  assert.equal(listReports(game).settled.length, 1);
  mock.timers.tick(2 * DAY);
  game.reports.tidy();
  assert.equal(listReports(game).settled.length, 0);
  store.prune();
  assert.deepEqual(
    waiting(game).map(({ text }) => text),
    ['second words'],
  );
});

test('only what the admin page can send is a command', () => {
  const key = 'a'.repeat(64);
  const read = (message: unknown) => readCommand(JSON.stringify(message));
  assert.deepEqual(read({ t: 'settle', id: 3, decision: 'fine' }), { t: 'settle', id: 3, decision: 'fine' });
  assert.deepEqual(read({ t: 'takename', key }), { t: 'takename', key });
  for (const bad of [
    { t: 'settle', id: 3 },
    { t: 'settle', id: '3', decision: 'fine' },
    { t: 'settle', id: 3, decision: 'banned' },
    { t: 'takename', key: 'short' },
  ])
    assert.equal(read(bad), null);
  const { game, ada, bora } = createPlayers();
  say(ada, 'some words');
  reportMessage(bora, 'some words');
  assert.equal(settle(game, 'renamed'), false, 'this is not for a message');
  assert.equal(settle(game, 'fine', 999), false);
});
