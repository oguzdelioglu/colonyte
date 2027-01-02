// Signing in with all four ways, each at a stand-in on this computer: an account gets its logins, a second browser opens
// the same bee with its settings, a household shares one login, a child does not get one alone, the second half of a screen
// signs in for itself, and a deleted account leaves no login behind. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Frame, Page } from 'playwright-core';
import { halfOf, sitDown } from '../../scripts/halves.ts';
import { PAGE_ORIGIN } from '../../scripts/stage.ts';
import { VirtualPad } from '../../scripts/virtual-pad.ts';
import { LOGIN_WAYS, type LoginWay } from '../../shared/login.ts';
import { SignInServers } from '../lib/sign-in-servers.ts';
import { HAS_JOINED, PAGE_IS_READY, showsToast, VEIL_IS_GONE } from './lib/conditions.ts';
import { PadPlayer } from './lib/pad-player.ts';
import { evaluate, sendDev, type View, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, joinFromMenu, PHONE, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

const AGE = 9;
const MIDDLE_CELL = 17130;
const ADDRESS = 'ada@example.com';
const NO_WINDOW = `!document.querySelector('dialog[open]')`;
const KNOWS_WAYS = `${PAGE_IS_READY}&&session.loginWays.length===${LOGIN_WAYS.length}`;
const IS_PLAYING = `${HAS_JOINED}&&game.self.hp>0&&${VEIL_IS_GONE}`;
const isNamed = (name: string) => `document.querySelector('#name').value==='${name}'`;
const WINDOW = '.login-window';
const PROBLEM = `${WINDOW} .m-note.err`;
/** A setting that goes with the account, and one that stays with the device. */
const CHOICES = { fov: 1.1, grass: 0.5 };
const readSettings = `import('/src/ui/store.ts').then(({settings})=>[settings.fov,settings.grass])`;

limitTime();
const report = new Report();
const servers = await SignInServers.start();
// as at the real ones, the player presses something there before the way leads back
servers.showsPage = true;
const testGame = await TestGame.start(servers.environment(PAGE_ORIGIN));
const { url } = testGame.stage;

async function openStart(page: Page, address = `${url}/?q=low`) {
  await page.goto(address);
  await waitUntil(page, KNOWS_WAYS);
}

/** From the window with the four buttons to the answer of the server. */
async function signIn(page: Page, way: LoginWay, view: View = page, address = ADDRESS) {
  await view.click(`${WINDOW} [data-way=${way}]`);
  if (way === 'mail') {
    const count = servers.mails.length;
    await view.fill(`${WINDOW} input`, address);
    await view.click(`${WINDOW} .go`);
    await view.waitForSelector('.digits');
    assert.equal(servers.mails.length, count + 1);
    assert.deepEqual(servers.mails.at(-1)!.to, [address]);
    await view.fill('.digits', servers.lastCode);
    return;
  }
  await page.click('#on');
  await page.waitForURL(`${url}/**`);
  // nobody has to see the secrets of the way back, and a login is no visit from another page
  assert.equal(new URL(page.url()).search.includes('code='), false);
  assert.equal(await page.evaluate('document.referrer'), '');
  await waitUntil(page, KNOWS_WAYS);
}

/** The settings of the account, from the start screen. */
async function openAccount(page: Page) {
  await page.getByRole('button', { name: en.pause.settings, exact: true }).click();
  await page.getByRole('tab', { name: en.settings.tabAccount }).click();
}

const leave = (page: Page) => page.context().close();
const accountOf = (view: View) => evaluate<string>(view, 'session.token');
const people = (page: Page) => page.locator(`${WINDOW} .people .who`).allInnerTexts();

const computer = await testGame.openPage(DESKTOP);

await report.step(
  'a player turns back at the provider, or the provider fails: nothing changes, and there is another way',
  async () => {
    await openStart(computer);
    await joinFromMenu(computer, 'Ada');
    // a life counts from the moment in which the bee leaves its cell
    await sendDev(computer, { set: { ...FIT, age: AGE }, cell: MIDDLE_CELL });
    await waitUntil(computer, `${IS_PLAYING}&&game.self.age>=${AGE}`);
    await computer.evaluate(`import('/src/ui/store.ts').then(({change})=>change(${JSON.stringify(CHOICES)}))`);
    await waitUntil(computer, `JSON.parse(localStorage.getItem('colonyte.synced')||'{}').changed?.length===0`);
    const key = await accountOf(computer);

    await openStart(computer);
    servers.isRefusing = true;
    await computer.click('.m-login');
    await signIn(computer, 'google');
    await computer.locator(PROBLEM, { hasText: en.login.refused }).waitFor();
    servers.isRefusing = false;
    servers.claims = (claims) => ({ ...claims, nonce: 'of somebody else' });
    await signIn(computer, 'apple');
    await computer.locator(PROBLEM, { hasText: en.login.failed }).waitFor();
    servers.claims = (claims) => claims;
    assert.equal(await accountOf(computer), key);
  },
  () => [computer],
);

await report.step(
  'a login that nobody has used asks whose it is, and the others are added in the settings',
  async () => {
    await openStart(computer);
    await computer.click('.m-login');
    await signIn(computer, 'google');
    await computer.getByRole('heading', { name: en.login.whose }).waitFor();
    await computer.locator(`${WINDOW} .who[aria-pressed=true]`, { hasText: 'Ada' }).waitFor();
    await computer.getByRole('button', { name: en.login.link, exact: true }).click();
    await computer.getByRole('heading', { name: en.login.savedTitle }).waitFor();
    await computer.click(`${WINDOW} .go`);
    await waitUntil(computer, `${NO_WINDOW}&&!document.querySelector('.m-login')?.checkVisibility()`);

    for (const way of LOGIN_WAYS.slice(1)) {
      await openAccount(computer);
      await computer.getByRole('button', { name: en.login.addMore }).click();
      await computer.getByText(messagePattern(en.login.saveNote, { name: 'Ada' })).waitFor();
      await signIn(computer, way);
      await computer.getByRole('heading', { name: en.login.savedTitle }).waitFor();
      await openStart(computer);
    }
    await openAccount(computer);
    await waitUntil(computer, `document.querySelectorAll('.logins .set').length===${LOGIN_WAYS.length}`);
  },
  () => [computer],
);

/** A browser that has never seen the game. */
const others = new Map<LoginWay, Page>();
await Promise.all(
  LOGIN_WAYS.map(async (way) => {
    const page = await testGame.openPage(way === 'apple' ? PHONE : DESKTOP);
    others.set(way, page);
    await report.step(
      `with ${en.login[way]} a second browser opens the same bee`,
      async () => {
        await openStart(page);
        await page.click('.m-login');
        await signIn(page, way);
        await page.getByRole('heading', { name: en.login.welcomeTitle }).waitFor();
        assert.match((await people(page)).join(), /^\S*\s*Ada/);
        await page.click(`${WINDOW} .go`);
        await waitUntil(page, `${PAGE_IS_READY}&&${isNamed('Ada')}&&${NO_WINDOW}&&!!session.peek?.me`);
        assert.notEqual(await accountOf(page), await accountOf(computer), 'every browser has a key of its own');
      },
      () => [page],
    );
  }),
);

await report.step(
  'the life goes on there, with the settings of the player but the picture of the device',
  async () => {
    const page = others.get('mail')!;
    await page.click('.btn.go');
    await waitUntil(page, `${IS_PLAYING}&&game.self.age>=${AGE}`);
    await waitUntil(page, `localStorage.getItem('colonyte.synced')`);
    const [fov, grass] = await page.evaluate<[number, number]>(readSettings);
    assert.equal(fov, CHOICES.fov);
    assert.notEqual(grass, CHOICES.grass);
  },
  () => [others.get('mail')],
);
// every open page draws its meadow, and the next ones would load slowly
await Promise.all([...others.values()].map(leave));

await report.step(
  'a household: somebody else in this browser is added to the login, and a third browser asks who plays',
  async () => {
    const family = await testGame.openPage(DESKTOP);
    await openStart(family);
    await joinFromMenu(family, 'Bora');
    const key = await accountOf(family);
    await openStart(family);
    await family.click('.m-login');
    await signIn(family, 'google');
    await family.getByRole('heading', { name: en.login.welcomeTitle }).waitFor();
    assert.equal((await people(family)).length, 2, 'Ada, and Bora below');
    assert.equal(await accountOf(family), key, 'nobody takes the place of Bora without being asked');
    await family.getByRole('button', { name: en.login.add, exact: true }).click();
    await waitUntil(family, `!document.querySelector('${WINDOW} h3')`);

    const third = await testGame.openPage(DESKTOP);
    await openStart(third);
    await third.click('.m-login');
    await signIn(third, 'google');
    await third.getByText(en.login.welcomeNote).waitFor();
    assert.equal((await people(third)).length, 2);
    await third.locator(`${WINDOW} .who`, { hasText: 'Bora' }).click();
    await waitUntil(third, `${NO_WINDOW}&&${isNamed('Bora')}`);
    await third.click('.m-who');
    assert.equal(await third.locator('.people .who').count(), 2);
    await Promise.all([family, third].map(leave));
  },
  () => [],
);

await report.step(
  'a child alone does not get a login, and a wrong code can be typed again',
  async () => {
    const page = await testGame.openPage(DESKTOP);
    await openStart(page);
    await page.click('.m-who');
    await page.locator('.people-window .pz-tile', { hasText: en.people.newChildNote }).click();
    await waitUntil(page, `${NO_WINDOW}&&document.querySelector('#name').value.length>1`);
    await page.click('.btn.go');
    await waitUntil(page, HAS_JOINED);
    await openStart(page);
    await page.click('.m-login');
    await page.click(`${WINDOW} [data-way=mail]`);
    await page.fill(`${WINDOW} input`, 'parent@example.com');
    await page.click(`${WINDOW} .go`);
    await page.fill('.digits', servers.lastCode === '000000' ? '111111' : '000000');
    await page.locator(PROBLEM, { hasText: messagePattern(en.login.badCode.other, { n: 4 }) }).waitFor();
    await page.fill('.digits', servers.lastCode);
    await page.getByRole('heading', { name: en.login.whose }).waitFor();
    if (await page.locator(`${WINDOW} .who[aria-pressed=false]`).count()) await page.click(`${WINDOW} .who`);
    await page.getByRole('button', { name: en.login.link, exact: true }).click();
    await page.locator(PROBLEM, { hasText: en.login.child }).waitFor();
    await leave(page);
  },
  () => [],
);

await report.step(
  'the second half of a screen signs in for itself',
  async () => {
    const page = await testGame.openPage({ width: 1280, height: 720 }, { initScript: sitDown({ knowsTour: true }) });
    await VirtualPad.install(page);
    await page.goto(`${url}/couch/?q=low`);
    /** The second player, who takes the half with a press of the gamepad. */
    const sitDownAgain = async (): Promise<PadPlayer<Frame>> => {
      const player = new PadPlayer(await halfOf(page, 2));
      await waitUntil(player.page, KNOWS_WAYS);
      await player.plug();
      await player.pad.press(player.select);
      await waitUntil(player.page, `!document.querySelector('.join-note:not([hidden])')`);
      return player;
    };
    const before = await sitDownAgain();
    await before.choose('.m-login');
    await before.markTo(`${WINDOW} [data-way=steam]`);
    // the page is gone before the button comes up again
    await before.pad.press(before.select).catch(() => null);
    await page.click('#on');
    await page.waitForURL(/\/couch\//);
    const second = await sitDownAgain();
    await second.page.locator(WINDOW, { hasText: 'Ada' }).waitFor();
    await second.choose(`${WINDOW} .go`);
    await waitUntil(second.page, `${NO_WINDOW}&&${isNamed('Ada')}`);
    assert.equal(await (await halfOf(page, 1)).locator(WINDOW).count(), 0, 'the first half has nothing to do with it');
    assert.doesNotMatch(page.url(), /login/, 'loading the page again does not open the window again');
    await leave(page);
  },
  () => [],
);

await report.step(
  'somebody else has added a login: the player is told once, and sees under “Other devices” what opens the account',
  async () => {
    await openStart(computer);
    // the browser has seen only one of them
    await computer.evaluate(`localStorage.setItem('colonyte.logins','1')`);
    await computer.click('.btn.go');
    await waitUntil(computer, IS_PLAYING);
    const ways = LOGIN_WAYS.slice(1).map((way) => en.login[way]);
    await waitUntil(computer, showsToast(messagePattern(en.login.strange, { ways: ways.join(', ') })));
    await computer.keyboard.press('Escape');
    await computer.getByText(en.account.devices, { exact: true }).click();
    await computer.getByText(messagePattern(en.login.stays)).waitFor();
    await openStart(computer);
    await computer.click('.btn.go');
    await waitUntil(computer, IS_PLAYING);
    assert.equal(await computer.getByText(messagePattern(en.login.strange)).count(), 0);
  },
  () => [computer],
);

await report.step(
  'a login is removed in the settings, and a deleted account leaves none behind',
  async () => {
    await openStart(computer);
    await openAccount(computer);
    const row = computer.locator('.logins .set', { hasText: en.login.steam });
    await row.getByRole('button', { name: en.login.remove }).click();
    await row.getByRole('button', { name: en.login.removeSure }).click();
    await waitUntil(computer, `document.querySelectorAll('.logins .set').length===${LOGIN_WAYS.length - 1}`);
    await computer.getByText(en.login.removed).waitFor();

    await computer.getByRole('button', { name: en.account.erase, exact: true }).click();
    await computer.getByRole('button', { name: en.account.eraseNow }).click();
    await computer.getByRole('button', { name: en.account.eraseSure }).click();
    await computer.getByText(en.account.erased).waitFor();

    const page = await testGame.openPage(DESKTOP);
    for (const way of ['steam', 'apple'] as const) {
      await openStart(page);
      await page.click('.m-login');
      await signIn(page, way);
      // nobody plays here, and the login opens nobody: somebody new begins
      await page.getByRole('heading', { name: en.login.freshTitle }).waitFor();
      await page.evaluate('localStorage.clear()');
      await page.context().clearCookies();
    }
    await openStart(page);
    await page.click('.m-login');
    await signIn(page, 'google');
    await page.getByRole('heading', { name: en.login.welcomeTitle }).waitFor();
    assert.match((await people(page)).join(), /Bora/);
    assert.doesNotMatch((await people(page)).join(), /Ada/);
  },
  () => [computer],
);

// the provider of the first step has said no
report.checkConsole(testGame.consoleErrors());
await testGame.close();
servers.stop();
report.finish();
