// Signing in: the four ways open the same accounts in another browser, nobody else gets in, and a deleted account leaves
// no login behind. Stand-ins answer in place of the providers (tests/lib/sign-in-servers.ts).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, afterEach, before, test } from 'node:test';
import { eraseAccount } from '../../server/game/erase.ts';
import { Guard } from '../../server/guard.ts';
import { Attempts } from '../../server/login/attempts.ts';
import { mailboxOf, readAddress } from '../../server/login/mail.ts';
import { Seal } from '../../server/login/seal.ts';
import { readLoginSettings, waysOf } from '../../server/login/settings.ts';
import { LoginDesk } from '../../server/login.ts';
import { CODE_TRIES, LOGIN_WAYS, type LoginWay, MAILS_FOR_NEW } from '../../shared/login.ts';
import { SignInServers, STEAM_IDENTITY, strangeKey } from '../lib/sign-in-servers.ts';
import { advance, createGame, Player } from './helpers.ts';

/** Where a browser is when it says nothing else. */
const HOME = '198.51.100.7';

let providers: SignInServers;
const closers: (() => void)[] = [];
before(async () => {
  providers = await SignInServers.start();
});
afterEach(() => {
  for (const close of closers.splice(0)) close();
  Object.assign(providers, {
    person: '76561190000000001',
    isRefusing: false,
    isBroken: false,
    doesSteamAgree: true,
    claims: (claims: object) => claims,
    header: { alg: 'RS256', kid: 'key-1' },
    signingKey: (providers as any).rsa.privateKey,
    steamAnswer: (answer: URLSearchParams) => answer,
  });
  providers.mails.length = 0;
  providers.revoked.length = 0;
});
after(() => providers.stop());

/** A game with a desk, and a server that opens it to browsers. */
async function open(guard: Guard | null = null) {
  const game = createGame();
  let desk: LoginDesk | null = null;
  const server = createServer((request, response) => {
    const isOwnPage = request.headers.origin === site;
    void desk!.answer(request, response, isOwnPage, String(request.headers['x-network'] ?? HOME));
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const settings = readLoginSettings(providers.environment(site))!;
  const create = () => new LoginDesk({ settings, store: game.store, guard, profileOf: (id) => game.profileOf(id) });
  desk = create();
  closers.push(() => {
    server.close();
    server.closeAllConnections();
  });
  const join = (name: string, child?: 1) => new Player(game).join({ name, child });
  return { game, site, desk, join, store: game.store };
}

/** A browser as far as a login needs one: a cookie, the keys of its people, and the way to the provider and back. */
class Browser {
  cookie = '';
  keys: string[];
  readonly site: string;
  private readonly network: string;
  constructor(site: string, keys: string[] = [], network = HOME) {
    this.site = site;
    this.keys = keys;
    this.network = network;
  }

  async post(step: string, body: object, headers: Record<string, string> = { origin: this.site }) {
    const response = await fetch(`${this.site}/api/login/${step}`, {
      method: 'POST',
      headers: { ...headers, cookie: this.cookie, 'x-network': this.network },
      body: JSON.stringify(body),
    });
    this.keepCookie(response);
    return response.ok ? response.json() : response.status;
  }
  private keepCookie(response: Response) {
    const cookie = response.headers.get('set-cookie');
    if (cookie) this.cookie = cookie.split(';')[0]!;
  }

  start(way: LoginWay, more: object = {}) {
    return this.post('start', { way, ...(way === 'mail' ? { address: 'elif@example.com' } : {}), ...more });
  }
  /** The provider sends the browser back to this address. */
  async visit(url: string): Promise<string> {
    const response = await fetch(url, { redirect: 'manual' });
    return response.headers.get('location') ?? '';
  }
  async comeBack(address: string): Promise<string> {
    const response = await fetch(address, { redirect: 'manual', headers: { cookie: this.cookie } });
    assert.equal(response.status, 303);
    return response.headers.get('location') ?? '';
  }
  async end(more: object = {}) {
    const answer = await this.post('end', { keys: this.keys, room: 8 - this.keys.length, ...more });
    if (answer.people) this.keys = answer.people.map(({ key }: { key: string }) => key);
    return answer;
  }

  /** The whole way. */
  async signIn(way: LoginWay, { start = {}, end = {} }: { start?: object; end?: object } = {}) {
    const begun = await this.start(way, start);
    if (begun.problem) return begun;
    if (way === 'mail') return this.end({ code: providers.lastCode, ...end });
    await this.comeBack(await this.visit(begun.url));
    return this.end(end);
  }
}

/** Every text in the database. */
const everythingIn = (store: any): string =>
  store.db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
    .all()
    .map(({ name }: any) => JSON.stringify(store.db.prepare(`SELECT * FROM "${name}"`).all()))
    .join();

for (const way of LOGIN_WAYS) {
  test(`${way}: a login that was added to an account opens it in another browser`, async () => {
    const { site, join, store, game } = await open();
    const elif = join('Elif');
    const first = await new Browser(site, [elif.token]).signIn(way, { start: { for: [elif.token] } });
    assert.deepEqual(first, {
      way,
      people: [{ key: elif.token, name: 'Elif' }],
      linked: ['Elif'],
      left: 0,
    });

    const phone = new Browser(site);
    const second = await phone.signIn(way);
    assert.deepEqual([second.people.length, second.people[0].name, second.linked], [1, 'Elif', []]);
    assert.notEqual(second.people[0].key, elif.token, 'every browser has a key of its own');
    assert.equal(store.keys.accountOf(second.people[0].key), elif.account);

    for (const secret of [providers.person, 'elif@example.com', `refresh-${providers.person}`])
      assert.ok(!everythingIn(store).includes(secret), 'the database does not say who it is');

    eraseAccount(game, elif.account);
    assert.deepEqual(store.logins.of(elif.account), []);
    assert.deepEqual(await new Browser(site).signIn(way), { way, isNew: 1 }, 'the login opens nothing any more');
  });
}

test('a whole household comes back with one login, and nothing is replaced', async () => {
  const { site, join } = await open();
  const people = ['Elif', 'Kerem'].map((name) => join(name));
  const kid = join('Can', 1);
  const keys = [...people, kid].map(({ token }) => token);
  const home = new Browser(site, keys);
  const answer = await home.signIn('google', { end: { for: keys } });
  assert.deepEqual(answer.linked, ['Elif', 'Kerem', 'Can']);

  const guest = join('Deniz');
  const other = new Browser(site, [guest.token]);
  const result = await other.signIn('google');
  const names = result.people.map(({ name, child }: any) => name + (child ? ' (child)' : ''));
  assert.deepEqual(names, ['Elif', 'Kerem', 'Can (child)'], 'only those of the login; the page keeps the one it has');
  assert.deepEqual(result.linked, [], 'the one who plays there already does not get the login by accident');

  const full = new Browser(site);
  const few = await full.signIn('google', { end: { room: 1 } });
  assert.deepEqual([few.people.length, few.left], [1, 2], 'who has no room is not lost');
});

test('keys are handed out once for a login, but more people of the household can still be added', async () => {
  const { site, join, store } = await open();
  const [elif, kerem] = [join('Elif'), join('Kerem')];
  await new Browser(site, [elif.token]).signIn('google', { start: { for: [elif.token] } });
  const browser = new Browser(site, [kerem.token]);
  const first = await browser.signIn('google');
  assert.equal(first.people.length, 1);
  const count = store.keys.countOf(elif.account);
  browser.keys = [kerem.token];
  const again = await browser.end({ for: [kerem.token] });
  assert.deepEqual([again.linked, again.people.map(({ name }: any) => name), again.left], [['Kerem'], ['Kerem'], 1]);
  assert.equal(store.keys.countOf(elif.account), count);
});

test('a login that nobody has used asks whose it is, and can begin a new account', async () => {
  const { site, game, store } = await open();
  const browser = new Browser(site);
  assert.deepEqual(await browser.signIn('steam'), { way: 'steam', isNew: 1 });
  const { people, linked } = await browser.end({ fresh: 1 });
  assert.deepEqual([people.length, people[0].name, linked], [1, '', ['']]);
  const player = new Player(game).join({ token: people[0].key, name: 'Mina' });
  assert.equal(player.account, store.keys.accountOf(people[0].key), 'the first life belongs to the login');
  assert.equal(typeof player.entity.owner!.profile.meta.from?.at, 'number');
  const other = await new Browser(site).signIn('steam');
  assert.equal(other.people[0].name, 'Mina');
});

test('a child does not get a login alone, only beside a grown-up', async () => {
  const { site, join, store } = await open();
  const kid = join('Can', 1);
  const browser = new Browser(site, [kid.token]);
  assert.deepEqual(await browser.signIn('google', { start: { for: [kid.token] } }), { problem: 'child' });
  const young = join('Ece');
  young.entity.owner!.profile.meta.chat = { age: 0, at: 1 } as any;
  assert.deepEqual(await new Browser(site).signIn('google', { end: { for: [young.token] } }), { problem: 'child' });
  assert.equal(store.logins.has(kid.account), false);
  const parent = join('Elif');
  const both = await new Browser(site, [kid.token]).signIn('google', { end: { for: [parent.token, kid.token] } });
  assert.deepEqual(both.linked, ['Elif', 'Can']);
});

test('whoever turns back at the provider, or meets one with a bad day, learns of it', async () => {
  const { site } = await open();
  for (const way of ['google', 'apple', 'steam'] as const) {
    providers.isRefusing = true;
    assert.deepEqual(await new Browser(site).signIn(way), { problem: 'refused' });
    providers.isRefusing = false;
  }
  const browser = new Browser(site);
  const { url } = await browser.start('google');
  const back = await browser.visit(url);
  providers.isBroken = true;
  await browser.comeBack(back);
  assert.deepEqual(await browser.end(), { problem: 'failed' });
  assert.deepEqual(await new Browser(site).start('mail'), { problem: 'failed' });
  providers.isBroken = false;
  assert.deepEqual(await new Browser(site).end(), { problem: 'late' });
});

test('a signed note counts only with the right signature, for this game, this login and this moment', async () => {
  const { site } = await open();
  const now = Math.floor(Date.now() / 1000);
  const changes: Record<string, object> = {
    issuer: { iss: 'https://accounts.example.com' },
    audience: { aud: 'another-game' },
    audiences: { aud: ['google-id', 'another-game'] },
    party: { azp: 'another-game' },
    expiry: { exp: now - 3600 },
    'no expiry': { exp: undefined },
    age: { iat: now - 7200 },
    nonce: { nonce: 'of another login' },
    'no nonce': { nonce: undefined },
    nobody: { sub: '' },
    number: { sub: 7 },
  };
  for (const way of ['google', 'apple'] as const)
    for (const [what, change] of Object.entries(changes)) {
      providers.claims = (claims) => ({ ...claims, ...change });
      assert.deepEqual(await new Browser(site).signIn(way), { problem: 'failed' }, `${way}: ${what}`);
    }
  providers.claims = (claims) => claims;
  const own = providers.signingKey;
  providers.signingKey = strangeKey();
  assert.deepEqual(await new Browser(site).signIn('google'), { problem: 'failed' }, 'another key');
  providers.signingKey = own;
  for (const header of [
    { alg: 'none', kid: 'key-1' },
    { alg: 'HS256', kid: 'key-1' },
    { alg: 'RS256', kid: 'key-2' },
  ]) {
    providers.header = header;
    assert.deepEqual(await new Browser(site).signIn('google'), { problem: 'failed' }, JSON.stringify(header));
  }
  providers.header = { alg: 'RS256', kid: 'key-1' };
  assert.deepEqual(await new Browser(site).signIn('google'), { way: 'google', isNew: 1 });
});

test('the answer of Steam counts only as Steam has written it', async () => {
  const { site } = await open();
  const other = `${STEAM_IDENTITY}76561190000000002`;
  const changes: Record<string, (answer: URLSearchParams) => void> = {
    'another person': (answer) => {
      answer.set('openid.claimed_id', other);
      answer.set('openid.identity', other);
    },
    'two persons': (answer) => answer.set('openid.identity', other),
    'a name twice': (answer) => answer.append('openid.claimed_id', other),
    'another endpoint': (answer) => answer.set('openid.op_endpoint', 'https://example.com/openid/login'),
    'another page': (answer) => answer.set('openid.return_to', 'https://example.com/'),
    'another state': (answer) =>
      answer.set('openid.return_to', answer.get('openid.return_to')!.replace(/state=.*/, 'state=x')),
    'a number elsewhere': (answer) => {
      for (const name of ['openid.claimed_id', 'openid.identity'])
        answer.set(name, 'https://steamcommunity.com.example.com/openid/id/76561190000000001');
    },
    'less signed': (answer) => answer.set('openid.signed', 'signed,op_endpoint,identity,return_to,response_nonce'),
    'an old answer': (answer) => answer.set('openid.response_nonce', '2026-01-01T00:00:00Zabc'),
    'no mode': (answer) => answer.delete('openid.mode'),
  };
  for (const [what, change] of Object.entries(changes)) {
    providers.steamAnswer = (answer) => {
      change(answer);
      return answer;
    };
    assert.deepEqual(await new Browser(site).signIn('steam'), { problem: 'failed' }, what);
  }
  providers.steamAnswer = (answer) => answer;
  providers.doesSteamAgree = false;
  assert.deepEqual(await new Browser(site).signIn('steam'), { problem: 'failed' }, 'Steam does not confirm it');
});

test('an answer belongs to the browser that has begun, and counts once', async () => {
  const { site, join, store } = await open();
  const elif = join('Elif');
  await new Browser(site, [elif.token]).signIn('google', { start: { for: [elif.token] } });

  // somebody sends the address of a finished login to another player
  const [villain, victim] = [new Browser(site), new Browser(site)];
  const begun = await villain.start('google');
  const back = await villain.visit(begun.url);
  await victim.comeBack(back);
  assert.deepEqual(await victim.end(), { problem: 'late' }, 'without the cookie');
  await victim.start('google');
  await victim.comeBack(back);
  assert.deepEqual(await victim.end(), { problem: 'late' }, 'with the cookie of another login');

  await villain.comeBack(back);
  const asked = providers.asked.length;
  await villain.comeBack(back);
  assert.equal(providers.asked.length, asked, 'the second time nobody is asked');
  assert.equal((await villain.end()).people.length, 1);
  assert.equal(store.keys.countOf(elif.account), 2);
});

test('only the pages of the game can begin and end a login, and it always leads back to them', async () => {
  const { site } = await open();
  const browser = new Browser(site);
  for (const step of ['start', 'end'])
    for (const headers of [{}, { origin: 'https://example.com' }] as Record<string, string>[])
      assert.equal(await browser.post(step, { way: 'google', keys: [], room: 8 }, headers), 403);
  assert.equal(await browser.post('elsewhere', {}), 404);
  assert.equal((await fetch(`${site}/api/login/mail`)).status, 404);
  const returns: [unknown, string][] = [
    [undefined, '/#login'],
    [1, '/couch/#login'],
    [2, '/couch/#login-2'],
    ['https://example.com/', '/#login'],
  ];
  for (const [half, address] of returns) {
    const { url } = await browser.start('google', { half, back: 'https://example.com/' });
    assert.equal(await browser.comeBack(await browser.visit(url)), address);
  }
});

test('a code from an e-mail works for one browser, five attempts and ten minutes', async (context) => {
  const { site } = await open();
  const browser = new Browser(site);
  assert.deepEqual(await browser.start('mail', { address: ' Elif@Example.com ', lang: 'tr' }), { sent: 1 });
  const mail = providers.mails.at(-1)!;
  assert.deepEqual(mail.to, ['elif@example.com']);
  assert.match(mail.subject, /^COLONYTE kodun: \d{6}$/);
  assert.ok(mail.html.includes(providers.lastCode) && !/https?:/.test(mail.html + mail.text), 'a code and no link');
  const code = providers.lastCode;
  assert.deepEqual(await new Browser(site).end({ code }), { problem: 'late' }, 'not in another browser');
  const wrong = code === '000000' ? '000001' : '000000';
  for (let left = CODE_TRIES - 1; left >= 0; left--)
    assert.deepEqual(await browser.end({ code: wrong }), { problem: 'code', tries: left });
  assert.deepEqual(await browser.end({ code }), { problem: 'late' }, 'not even the right one after that');

  await browser.start('mail');
  context.mock.timers.enable({ apis: ['Date'], now: Date.now() + 10 * 60_000 + 1000 });
  assert.deepEqual(await browser.end({ code: providers.lastCode }), { problem: 'late' });
  context.mock.timers.reset();

  await browser.start('mail');
  const spaced = `${providers.lastCode.slice(0, 3)} ${providers.lastCode.slice(3)}`;
  assert.deepEqual(await browser.end({ code: spaced }), { way: 'mail', isNew: 1 });
});

test('e-mails: only plain addresses, and not more than an address, a network and a day can take', async () => {
  for (const wrong of [
    '',
    'elif',
    'a@b',
    'a@b..com',
    'a@b.com, c@d.com',
    '<a@b.com>',
    'a b@c.com',
    'a@b.com\nbcc:c@d.com',
    7,
  ])
    assert.equal(readAddress(wrong), '', String(wrong));
  assert.equal(readAddress(' Elif.K+bee@Mail.Example.COM '), 'elif.k+bee@mail.example.com');

  const { site, store, desk } = await open();
  for (let n = 0; n < 3; n++) assert.deepEqual(await new Browser(site).start('mail'), { sent: 1 });
  assert.deepEqual(await new Browser(site).start('mail'), { problem: 'often' });
  assert.deepEqual(await new Browser(site).start('mail', { address: 'kerem@example.com' }), { sent: 1 });
  assert.equal(desk.mailsToday, 4);
  store.setWorld('loginMails', { day: Math.floor(Date.now() / 86400_000), count: 95 });
  assert.deepEqual(await new Browser(site).start('mail', { address: 'mina@example.com' }), { problem: 'busy' });
  assert.equal(providers.mails.length, 4);

  const guarded = await open(new Guard());
  const answers = [];
  for (let n = 0; n < 6; n++)
    answers.push(await new Browser(guarded.site).start('mail', { address: `p${n}@example.com` }));
  assert.deepEqual(answers.at(-1), { problem: 'often' }, 'one network');
  for (let n = 0; n < 12; n++) await new Browser(guarded.site).start('steam');
  assert.deepEqual(await new Browser(guarded.site).start('steam'), { problem: 'often' });
});

test('nobody can use up the e-mails of all others, or those of one mailbox', async () => {
  const { site, store, join } = await open(new Guard());
  const elif = join('Elif');
  await new Browser(site).signIn('mail', { start: { for: [elif.token] } });

  // a connection with IPv6 has thousands of networks, and they count together
  const answers = [];
  for (let n = 0; n < 12; n++) {
    const browser = new Browser(site, [], `2001:db8:7:${n}::1`);
    answers.push(await browser.start('mail', { address: `someone${n}@example.com` }));
  }
  assert.equal(answers.filter(({ sent }) => sent).length, 10);
  assert.deepEqual(answers.at(-1), { problem: 'often' });

  // the last ones of the day are for whoever has a login, and the answer does not say who that is
  store.setWorld('loginMails', { day: Math.floor(Date.now() / 86400_000), count: MAILS_FOR_NEW });
  const before = providers.mails.length;
  const stranger = new Browser(site, [], '192.0.2.1');
  assert.deepEqual(await stranger.start('mail', { address: 'nobody@example.com' }), { sent: 1, few: 1 });
  assert.deepEqual(await stranger.end({ code: '000000x' }), { problem: 'code', tries: CODE_TRIES - 1 });
  const phone = new Browser(site, [], '192.0.2.2');
  assert.deepEqual(await phone.start('mail'), { sent: 1, few: 1 });
  while (providers.mails.length === before) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(providers.mails.at(-1)!.to, ['elif@example.com']);
  assert.equal((await phone.end({ code: providers.lastCode })).people[0].name, 'Elif');
  assert.equal(providers.mails.length, before + 1);
});

test('one mailbox: names behind a plus count together, and another network has some left', async () => {
  assert.equal(mailboxOf('e.li.f+1@googlemail.com'), 'elif@gmail.com');
  assert.equal(mailboxOf('e.lif+1@example.com'), 'e.lif@example.com');
  const { site } = await open();
  const ask = (name: string, network: string) =>
    new Browser(site, [], network).start('mail', { address: `${name}@gmail.com` });
  for (const name of ['elif+1', 'e.lif', 'elif+x']) assert.deepEqual(await ask(name, '192.0.2.1'), { sent: 1 });
  assert.deepEqual(await ask('elif', '192.0.2.1'), { problem: 'often' });
  assert.deepEqual(await ask('elif', '192.0.2.2'), { sent: 1 }, 'the owner is not locked out');
});

test('a login that is under way does not reach an account any more that is gone or has signed it out', async () => {
  const { site, join, store, game } = await open();
  const [elif, kerem] = [join('Elif'), join('Kerem')];
  const stolen = store.keys.addKey(elif.account);
  const thief = new Browser(site);
  await thief.comeBack(await thief.visit((await thief.start('google', { for: [stolen] })).url));
  store.keys.dropOthers(elif.account, elif.token);
  assert.deepEqual(await thief.end(), { way: 'google', isNew: 1 });

  const late = new Browser(site);
  await late.comeBack(await late.visit((await late.start('steam', { for: [kerem.token] })).url));
  eraseAccount(game, kerem.account);
  assert.deepEqual(await late.end(), { way: 'steam', isNew: 1 });
  assert.deepEqual(store.logins.of(kerem.account), []);
});

test('a flood of beginnings throws out nobody who waits for a code', () => {
  const gone: string[] = [];
  const attempts = new Attempts(({ id }) => gone.push(id));
  const waiting = attempts.begin('mail', [], '/');
  waiting.code = '123456';
  const first = attempts.begin('steam', [], '/');
  for (let n = 0; n < 20_000; n++) attempts.begin('steam', [], '/');
  assert.ok(attempts.find(waiting.id));
  assert.equal(attempts.find(first.id), null);
  assert.equal(gone[0], first.id);
});

test('the page learns of logins when somebody comes in', async () => {
  const { site, join, game } = await open();
  const elif = join('Elif');
  assert.equal(elif.lastMessage('welcome').logins, undefined);
  await new Browser(site).signIn('steam', { start: { for: [elif.token] } });
  elif.leave();
  const again = new Player(game).join({ name: 'Elif', token: elif.token });
  assert.deepEqual(
    again.lastMessage('welcome').logins.map(({ way }: { way: LoginWay }) => way),
    ['steam'],
  );
});

test('the account shows its logins and can part with them; Apple is told', async () => {
  const { site, join, game, store, desk } = await open();
  const [elif, kerem] = [join('Elif'), join('Kerem')];
  for (const way of ['apple', 'mail'] as const)
    await new Browser(site, [elif.token]).signIn(way, { start: { for: [elif.token, kerem.token] } });
  const ask = (player: Player, request: string, more = {}) => {
    advance(game, 1, [player]);
    game.message(player.client, { t: 'account', do: request, token: player.token, ...more });
    return player.lastMessage('account').logins;
  };
  const logins = ask(elif, 'logins');
  assert.deepEqual(
    logins.map(({ way }: any) => way),
    ['apple', 'mail'],
  );
  assert.ok(Math.abs(logins[0].at - Date.now()) < 60_000);
  assert.equal(ask(elif, 'unlink', { id: logins[0].id }).length, 1);
  await desk.sayFarewell();
  assert.deepEqual(providers.revoked, [], 'Kerem still signs in with it');
  assert.equal(ask(elif, 'unlink', { id: logins[0].id }).length, 1, 'only the own ones');
  assert.equal(store.logins.of(kerem.account).length, 2);

  eraseAccount(game, kerem.account);
  assert.equal(store.logins.farewells().length, 1);
  providers.isBroken = true;
  await desk.sayFarewell();
  assert.equal(store.logins.farewells().length, 1, 'later once more');
  providers.isBroken = false;
  await desk.sayFarewell();
  assert.deepEqual(providers.revoked, [`refresh-${providers.person}`]);
  assert.deepEqual(store.logins.farewells(), []);
  assert.equal(ask(elif, 'signout').length, 1, 'other browsers are signed out, the logins stay');
});

test('somebody who has signed in with Apple and then belongs to nobody is forgotten there as well', async (context) => {
  const { site, desk } = await open();
  await new Browser(site).signIn('apple');
  context.mock.timers.enable({ apis: ['Date'], now: Date.now() + 700_000 });
  desk.tidy();
  context.mock.timers.reset();
  await desk.sayFarewell();
  assert.deepEqual(providers.revoked, [`refresh-${providers.person}`]);
});

test('without its values a way does not exist, and without a secret nobody signs in', () => {
  const all = providers.environment('https://example.com');
  assert.equal(readLoginSettings({}), null);
  assert.equal(readLoginSettings({ ...all, LOGIN_SECRET: 'short' }), null);
  assert.equal(readLoginSettings({ ...all, SITE: '' }), null);
  assert.deepEqual(waysOf(readLoginSettings(all)!), [...LOGIN_WAYS]);
  const { APPLE_KEY_ID, GOOGLE_CLIENT_SECRET, STEAM_LOGIN, ...rest } = all;
  assert.deepEqual(waysOf(readLoginSettings(rest)!), ['mail']);

  const key = all.APPLE_PRIVATE_KEY!;
  const appleWith = (APPLE_PRIVATE_KEY: string) => readLoginSettings({ ...all, APPLE_PRIVATE_KEY })!.apple;
  assert.equal(appleWith('no key'), null, 'a broken key does not keep the game from starting');
  const wholeFile = `-----BEGIN PRIVATE KEY-----\n${key}\n-----END PRIVATE KEY-----`;
  assert.equal(appleWith(wholeFile)?.privateKey, key);

  // only on this computer does somebody else answer for the providers
  const standInOf = (more: object) => readLoginSettings({ ...all, ...more })!.standIn;
  assert.equal(standInOf({}), providers.url);
  assert.equal(standInOf({ NODE_ENV: 'production' }), '');
  assert.equal(standInOf({ LOGIN_STAND_IN: 'https://evil.example' }), '');
});

test('a seal opens only with its own secret, and the same person has the same digest', () => {
  const [one, other] = [new Seal('one secret'), new Seal('another secret')];
  const sealed = one.close('a token');
  assert.equal(one.open(sealed), 'a token');
  assert.notEqual(one.close('a token'), sealed);
  assert.deepEqual([other.open(sealed), one.open(`${sealed.slice(0, -2)}AA`), one.open('')], ['', '', '']);
  assert.equal(one.digest('steam', '1'), one.digest('steam', '1'));
  assert.equal(new Set([one.digest('steam', '1'), one.digest('google', '1'), other.digest('steam', '1')]).size, 3);
});
