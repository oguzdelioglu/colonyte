// The game inside of an app from a store, with a stand-in for what the app lends to the page: see
// client/src/platform/shell.ts. The keys outlive the storage, addresses lead to the server, and the lineage has achievements.
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import type { Shell } from '../../client/src/platform/shell.ts';
import { MOMENT_NAMES, PAGES } from '../../shared/notebook.ts';
import { MAX_PEOPLE } from '../../shared/people.ts';
import { useFakeStorage } from './helpers.ts';

useFakeStorage();
const SERVER = 'https://game.example';
const kept: string[] = [];
const opened: string[] = [];
let recall: () => Promise<string | null> = async () => null;
const shell: Shell = {
  store: 'ios',
  version: '1.2.0',
  server: SERVER,
  openPage: (address) => opened.push(address),
  openStore: () => {},
  keep: (text) => kept.push(text),
  recall: () => recall(),
};
const location = { origin: 'capacitor://localhost', search: '' };
Object.assign(globalThis, { location, window: { colonyteShell: shell } });
// they look for the app as soon as they are loaded
const { backUpKeys, forgetKey, restoreKeys } = await import('../../client/src/net/account-keys.ts');
const { openLinksOutside, pageAddress, serverAddress } = await import('../../client/src/platform/addresses.ts');
const { achievementsOf } = await import('../../client/src/game/achievements.ts');

const keyOf = (name: string) => name.padEnd(43, '-');
const MAYA = { key: keyOf('maya'), name: 'Maya' };
const DENIZ = { key: keyOf('deniz'), name: 'Deniz', child: 1 } as const;

beforeEach(() => {
  kept.length = 0;
  opened.length = 0;
});

test('the app keeps everybody who plays, and gives them back to an empty storage', async () => {
  await backUpKeys([MAYA]);
  await backUpKeys([MAYA]);
  assert.equal(kept.length, 1, 'the same list is kept once');
  await backUpKeys([MAYA, DENIZ]);
  recall = async () => kept.at(-1)!;
  assert.deepEqual(await restoreKeys(), [MAYA, DENIZ]);
  await forgetKey(MAYA.key, [DENIZ]);
  assert.deepEqual(await restoreKeys(), [DENIZ]);
  await forgetKey(DENIZ.key, []);
  assert.deepEqual(await restoreKeys(), [], 'nobody is left');
});

test('whatever else the app gives back is passed over', async () => {
  const read = (text: string | null) => {
    recall = async () => text;
    return restoreKeys();
  };
  for (const text of [null, '', 'no list', '7', '{"key":"x"}', '[null,7,"x",{}]', '[{"key":"short"}]'])
    assert.deepEqual(await read(text), [], String(text));
  assert.deepEqual(await read(JSON.stringify([{ ...MAYA, name: 7, age: 9 }])), [{ key: MAYA.key, name: '' }]);
  const crowd = Array.from({ length: MAX_PEOPLE + 3 }, (_, index) => ({ key: keyOf(`k${index}`), name: '' }));
  assert.equal((await read(JSON.stringify(crowd))).length, MAX_PEOPLE);
  recall = () => Promise.reject(new Error('no cloud'));
  assert.deepEqual(await restoreKeys(), []);
});

test('the start page does not wait for an app that gives no answer', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  recall = () => new Promise(() => {});
  const people = restoreKeys();
  mock.timers.tick(3000);
  assert.deepEqual(await people, []);
  mock.timers.reset();
});

test('the server has a fixed address, and a page of the game is a file of the app', () => {
  assert.equal(serverAddress(), SERVER);
  assert.equal(serverAddress('/?with=ABC'), `${SERVER}/?with=ABC`);
  assert.equal(pageAddress('/guide/'), '/guide/index.html');
});

test('links to other pages open in the browser of the device', () => {
  let press: (event: unknown) => void = () => {};
  openLinksOutside({ addEventListener: (_: string, handler: typeof press) => (press = handler) } as never);
  const click = (href: string, { isSaved = false, isUsed = false } = {}) => {
    let isStopped = false;
    const link = { getAttribute: () => href, hasAttribute: () => isSaved };
    press({ target: { closest: () => link }, defaultPrevented: isUsed, preventDefault: () => (isStopped = true) });
    return isStopped;
  };
  assert.ok(click('/privacy/'));
  assert.ok(click('https://github.com/somebody'));
  assert.deepEqual(opened, [`${SERVER}/privacy/`, 'https://github.com/somebody']);
  assert.ok(!click('#bees'), 'a chapter of the same page');
  assert.ok(!click('blob:picture', { isSaved: true }), 'a picture that is saved');
  assert.ok(!click('/guide/', { isUsed: true }), 'the guide opens in a window');
  press({ target: null });
  assert.equal(opened.length, 2);
});

test('achievements follow from the lineage: moments, full pages of the notebook, and levels', () => {
  const book = (...entries: string[]) => Object.fromEntries(entries.map((entry) => [entry, 20_000]));
  assert.deepEqual(achievementsOf({ level: 0, book: {} }), []);
  assert.deepEqual(achievementsOf({ level: 31, book: book('moment:flight', 'season:0') }), [
    'moment_flight',
    'level_10',
    'level_30',
  ]);
  const seasons = PAGES.season.map((season) => `season:${season}`);
  assert.deepEqual(achievementsOf({ level: 1, book: book(...seasons) }), ['page_season']);
  const everything = Object.entries(PAGES).flatMap(([page, subjects]) =>
    subjects.map((subject) => `${page}:${subject}`),
  );
  const all = achievementsOf({ level: 100, book: book(...everything) });
  // every page but the one of the moments, which are achievements themselves
  assert.equal(all.length, MOMENT_NAMES.length + Object.keys(PAGES).length - 1 + 4);
  for (const name of all) assert.match(name, /^[a-z_0-9]+$/, 'a name that every store takes');
});
