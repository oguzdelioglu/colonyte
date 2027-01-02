// Where players come from: platforms are told by the page before, a campaign, a mark in the address or the app.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listAccounts } from '../../server/admin/accounts.ts';
import type { Origin } from '../../server/origin.ts';
import { originOf, UNKNOWN_ORIGIN } from '../../server/origin.ts';
import type { AccountQuery } from '../../shared/admin.ts';
import { NO_ARRIVAL, sourceOf } from '../../shared/sources.ts';
import { createGame, Player } from './helpers.ts';

const fromPage = (referrer: string) => sourceOf({ ...NO_ARRIVAL, referrer }, '');
const fromApp = (agent: string) => sourceOf(NO_ARRIVAL, agent);

test('a platform is found by its hosts, but not by a name that only looks like one', () => {
  const expected = {
    'https://www.reddit.com/r/IndieDev/': 'reddit',
    'https://out.reddit.com/': 'reddit',
    'android-app://com.reddit.frontpage/': 'reddit',
    'https://t.co/abc': 'x',
    'https://www.google.com.tr/': 'google',
    'https://google.de/': 'google',
    'https://mail.google.com/': 'gmail',
    'https://yandex.com.tr/': 'yandex',
    'https://chatgpt.com/': 'chatgpt',
    'https://news.ycombinator.com/item': 'hackernews',
    'https://somebody.itch.io/': 'itch',
    'https://notreddit.com/': 'web',
    'https://google.evil.example/': 'web',
    'https://netflix.com/': 'web',
    '': 'direct',
    'no address': 'direct',
  };
  for (const [page, source] of Object.entries(expected)) assert.equal(fromPage(page), source, page);
});

test('the browsers of apps, marks and campaigns tell the platform when there is no page before', () => {
  assert.equal(fromApp('Mozilla/5.0 (iPhone) Mobile/15E148 Instagram 300.0'), 'instagram');
  assert.equal(fromApp('Mozilla/5.0 (iPhone) [FBAN/FBIOS;FBAV/400.0]'), 'facebook');
  assert.equal(fromApp('Mozilla/5.0 (Linux; Android 14) Chrome/140.0'), 'direct');
  assert.equal(sourceOf({ ...NO_ARRIVAL, mark: 'fbclid' }, ''), 'facebook');
  assert.equal(sourceOf({ ...NO_ARRIVAL, campaign: ['Twitter', 'social', ''] }, ''), 'x');
  assert.equal(sourceOf({ ...NO_ARRIVAL, campaign: ['chatgpt.com', '', ''] }, ''), 'chatgpt');
  assert.equal(sourceOf({ ...NO_ARRIVAL, campaign: ['newsletter', '', ''] }, ''), 'web');
  assert.equal(sourceOf({ ...NO_ARRIVAL, isInvited: true }, ''), 'invite');
  assert.equal(sourceOf({ ...NO_ARRIVAL, isInvited: true, referrer: 'https://web.whatsapp.com/' }, ''), 'whatsapp');
});

test('the address of the connection is only read as text of limited length', () => {
  const query = new URLSearchParams({
    r: 'https://www.reddit.com/r/IndieDev/?secret=1#x',
    s: 'post\u0007',
    c: 'launch',
  });
  const origin = originOf({}, `/ws?${query}`);
  assert.deepEqual([origin.source, origin.referrer], ['reddit', 'https://www.reddit.com/r/IndieDev/']);
  assert.equal(origin.campaign, 'post / launch');
  const nonsense = originOf({}, `/ws?r=javascript:alert(1)&c=${'x'.repeat(5000)}`);
  assert.equal(nonsense.referrer, '');
  assert.ok(nonsense.campaign.length <= 120);
});

test('an app names its store and its version instead of a browser', () => {
  const headers = { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148' };
  const app = originOf(headers, '/ws?v=15&a=ios&n=1.2.0');
  assert.deepEqual([app.protocol, app.device, app.source], [15, 'iPhone · App Store 1.2.0', 'direct']);
  const desktop = originOf({ 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/150.0' }, '/ws?v=15&a=steam&n=1.0');
  assert.equal(desktop.device, 'Windows · Steam 1.0');
  const website = originOf({ 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/150.0' }, '/ws?v=14');
  assert.deepEqual([website.protocol, website.device], [14, 'Windows · Chrome']);
});

test('the code of the screen at which two sit is only read if it looks like one', () => {
  const screenIn = (code: string) => originOf({}, `/ws?v=14&h=${encodeURIComponent(code)}`).screen;
  assert.equal(screenIn('0123456789abcdef'), '0123456789abcdef');
  for (const code of ['', 'short', 'x'.repeat(25), 'with a space', '<b>bold</b>', "quote'quote"])
    assert.equal(screenIn(code), '');
  assert.equal(originOf({}, '/ws?v=14').screen, '');
});

const EVERYONE: AccountQuery = { q: '', status: 'all', kind: -1, country: '', source: 'any', sort: 'seen', limit: 50 };

function visit(game: ReturnType<typeof createGame>, name: string, origin: Partial<Origin>, token = '') {
  const player = new Player(game);
  player.client.ip = `10.0.0.${name.length}`;
  player.client.origin = { ...UNKNOWN_ORIGIN, ...origin };
  player.join({ name, token });
  return player;
}

test('the admin sees what every platform has brought, and the first way of a player stays', () => {
  const game = createGame();
  const page = 'https://www.reddit.com/r/IndieDev/';
  const ada = visit(game, 'Ada', { source: 'reddit', referrer: page });
  visit(game, 'Beate', { source: 'reddit', referrer: page });
  visit(game, 'Cem', { source: 'invite', invited: true });
  ada.leave();
  game.store.visits.begin(ada.account, {
    ...UNKNOWN_ORIGIN,
    ip: '9.9.9.9',
    lang: 'en',
    kind: 0,
    source: 'direct',
  });

  const { sources, list } = listAccounts(game, EVERYONE);
  const reddit = sources.find(({ source }) => source === 'reddit')!;
  assert.deepEqual([reddit.players, reddit.firsts], [2, 2]);
  assert.deepEqual(reddit.pages, [{ address: page, players: 2 }]);
  assert.equal(sources[0], reddit, 'the source with the most players is first');
  assert.equal(list.find(({ name }) => name === 'Ada')!.source, 'direct', 'the list shows the last visit');
  assert.equal(game.store.accounts.get(ada.account)!.profile.meta.from!.source, 'reddit');
  const found = listAccounts(game, { ...EVERYONE, source: 'reddit' });
  assert.deepEqual(
    found.list.map(({ name }) => name),
    ['Beate'],
  );
});
