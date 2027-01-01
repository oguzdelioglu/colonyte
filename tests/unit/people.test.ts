// The people of a household in one browser: what belongs to each of them, guests, new players, children, codes of other
// devices, and who may sit in the second half of the screen.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createSum } from '../../client/src/ui/panels/grown-ups.ts';
import { FakeStorage, useFakeStorage } from './helpers.ts';

const { local, session } = useFakeStorage();
// they read the storage as soon as they are loaded
const storage = await import('../../client/src/ui/storage.ts');
const people = await import('../../client/src/ui/people.ts');
const { FIRST_PERSON, GUEST, NOBODY, load, loadOf, personInUse, save, saveOf, usePerson } = storage;

/** Gives an account and a name to a place of the list. */
function settle(id: string, name: string, token = `key-${name}`) {
  saveOf(id, 'name', name);
  saveOf(id, 'token', token);
}
const listed = () => people.knownPeople().map(({ id, name }) => `${id}:${name}`);

beforeEach(() => {
  local.clear();
  session.clear();
  usePerson(FIRST_PERSON);
  people.readPerson();
});

test('the first person keeps the place that every browser had before there were others', () => {
  local.setItem('colonyte.token', 'old-key');
  local.setItem('colonyte.name', 'Maya');
  assert.equal(load('token'), 'old-key');
  assert.deepEqual(people.knownPeople(), [{ id: '', name: 'Maya', isChild: false }]);
  assert.deepEqual(people.allKeys(), ['old-key']);
});

test('account, name and habits are personal, quality and sound belong to the device', () => {
  settle(FIRST_PERSON, 'Maya');
  save('quality', 'high');
  assert.ok(people.useNewPerson(false));
  assert.equal(personInUse(), '2');
  assert.deepEqual([load('name'), load('token'), load('quality')], ['', '', 'high']);
  settle('2', 'Deniz');
  save('tour', '1');
  assert.deepEqual(listed(), [':Maya', '2:Deniz']);
  usePerson(FIRST_PERSON);
  assert.deepEqual([load('name'), load('tour')], ['Maya', '']);
});

test('a guest leaves nothing behind in the browser', () => {
  settle(FIRST_PERSON, 'Maya');
  const before = local.copy();
  people.useGuest();
  save('token', 'guest-key');
  save('name', 'Visitor');
  storage.keepPerson();
  assert.equal(load('token'), 'guest-key');
  assert.deepEqual(local.copy(), before);
  assert.deepEqual(listed(), [':Maya'], 'and is not on the list');
  people.useGuest();
  assert.equal(load('token'), '', 'the next guest is somebody else');
  assert.ok(people.isVisitor());
  assert.equal(personInUse(), GUEST);
});

test('nothing is saved while nobody has said who plays', () => {
  usePerson(NOBODY);
  save('name', 'Maya');
  save('token', 'key');
  assert.equal(load('name'), '');
  assert.equal(local.length, 0);
});

test('the window comes back with the one who played in it, and another window with the last player', () => {
  settle(FIRST_PERSON, 'Maya');
  settle('2', 'Deniz');
  usePerson('2');
  assert.equal(session.getItem('colonyte.who'), '2');
  assert.equal(local.getItem('colonyte.who'), null, 'looking at the list is not playing');
  storage.keepPerson();
  assert.equal(local.getItem('colonyte.who'), '2');
});

test('there is room for eight people', () => {
  settle(FIRST_PERSON, 'Maya');
  for (let n = 2; n <= 8; n++) {
    assert.ok(people.hasRoomForPeople());
    assert.ok(people.useNewPerson(false));
    settle(personInUse(), `Player ${n}`);
  }
  assert.ok(!people.hasRoomForPeople());
  assert.ok(!people.useNewPerson(false));
  assert.equal(people.forgetPerson('5'), 'key-Player 5');
  assert.ok(people.useNewPerson(true), 'the place of somebody who was removed is free');
  assert.equal(personInUse(), '5');
  assert.equal(load('name'), '', 'and nothing is left of them');
});

test('the profile of a child belongs to one person, and the page hears of a change', () => {
  let changes = 0;
  people.onPerson(() => {
    changes++;
  });
  settle(FIRST_PERSON, 'Maya');
  people.useNewPerson(true);
  people.readPerson();
  assert.ok(people.isChild() && !people.mayChat());
  settle('2', 'Ada');
  assert.deepEqual(
    people.knownPeople().map(({ isChild }) => isChild),
    [false, true],
  );
  changes = 0;
  people.noteChild(true);
  assert.equal(changes, 0, 'the server has only said the same');
  people.noteChild(false);
  assert.equal(changes, 1);
  assert.ok(people.mayChat());
  assert.equal(loadOf('2', 'child'), '');
});

/** The account that a code opens. */
const NEWCOMER = { key: 'new-key', name: 'Ada', child: 1 } as const;

test('a code from another device does not take the place of somebody else', () => {
  settle(FIRST_PERSON, 'Maya');
  assert.ok(people.makePlaceFor(NEWCOMER));
  assert.equal(personInUse(), '2', 'Maya stays on the list');
  assert.deepEqual(people.allKeys(), ['key-Maya', 'new-key']);
  assert.deepEqual(people.knownPeople()[1], { id: '2', name: 'Ada', isChild: true });
  // the same account once more
  usePerson(FIRST_PERSON);
  assert.ok(people.makePlaceFor(NEWCOMER));
  assert.equal(personInUse(), '2');
  assert.equal(people.allKeys().length, 2);
});

test('a code in an empty browser takes the first place', () => {
  save('name', 'Typed');
  assert.ok(people.makePlaceFor(NEWCOMER));
  assert.equal(personInUse(), FIRST_PERSON);
  assert.deepEqual([load('token'), load('name')], ['new-key', 'Ada'], 'the account brings its own name');
});

test('everybody is back after the browser has emptied its storage', () => {
  people.restorePeople([
    { key: 'a', name: 'Maya' },
    { key: 'b', name: 'Ada', child: 1 },
  ]);
  assert.deepEqual(people.knownPeople(), [
    { id: '', name: 'Maya', isChild: false },
    { id: '2', name: 'Ada', isChild: true },
  ]);
  assert.deepEqual(people.allKeys(), ['a', 'b']);
});

test('the second half: the same person cannot sit in both, and who stays alone keeps their place', () => {
  settle(FIRST_PERSON, 'Maya');
  settle('2', 'Deniz');
  storage.prepareHalf(2);
  assert.equal(session.getItem('colonyte.who2'), null, 'a new second half asks by itself');
  session.setItem('colonyte.who2', '2');
  storage.prepareHalf(2);
  assert.equal(session.getItem('colonyte.who2'), '2', 'Deniz sits there again');
  session.setItem('colonyte.who', '2');
  storage.prepareHalf(2);
  assert.equal(session.getItem('colonyte.who2'), NOBODY, 'but not when Deniz plays in the first half already');
  session.setItem('colonyte.who2', '');
  storage.takeWholeScreen();
  assert.equal(session.getItem('colonyte.who'), '');
});

test('a blocked storage is no reason to stop', () => {
  const blocked = new FakeStorage();
  blocked.setItem = () => {
    throw new Error('blocked');
  };
  blocked.getItem = blocked.setItem as never;
  Object.assign(globalThis, { localStorage: blocked, sessionStorage: blocked });
  try {
    save('name', 'Maya');
    assert.equal(load('name'), '');
    usePerson('3');
    assert.deepEqual(people.knownPeople(), []);
  } finally {
    Object.assign(globalThis, { localStorage: local, sessionStorage: session });
  }
});

test('the question for grown-ups has one right answer among four', () => {
  for (const random of [Math.random, () => 0, () => 0.5, () => 0.999])
    for (let round = 0; round < 200; round++) {
      const { a, b, result, answers } = createSum(random);
      assert.equal(a * b, result);
      assert.equal(new Set(answers).size, 4, String(answers));
      assert.ok(answers.includes(result) && answers.every((value) => value > 0));
      if (random !== Math.random) break;
    }
});
