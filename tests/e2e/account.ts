// One account in several browsers: a code for another device, a browser that has emptied its storage, and a life that has
// ended while the player was away. Several accounts in one browser: a code brings another one, and a full list has no room
// for it. And the end of an account: deleted from the settings, by a child only with the help of a grown-up. Silent, opens
// no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { MAX_PEOPLE } from '../../shared/people.ts';
import { HAS_JOINED, PAGE_IS_READY, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, joinFromMenu, PHONE, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

const MIDDLE_CELL = 17130;
const IS_ALIVE = `${HAS_JOINED}&&game.self.hp>0&&${VEIL_IS_GONE}`;
const NO_WINDOW = `!document.querySelector('dialog')`;
const isNamed = (name: string) => `document.querySelector('#name').value==='${name}'`;
const READY_MS = 30_000;

limitTime(90);
const report = new Report();
const testGame = await TestGame.start();
const { url } = testGame.stage;

/** Opens the start page and waits until the game could begin. */
async function openStart(page: Page, address = `${url}/?q=low`) {
  await page.goto(address);
  await waitUntil(page, PAGE_IS_READY, READY_MS);
}

/** Begins to play with a bee that has left its cell. */
async function play(page: Page, name: string, age: number) {
  await openStart(page);
  await joinFromMenu(page, name);
  await sendDev(page, { set: { ...FIT, age }, cell: MIDDLE_CELL });
  await waitUntil(page, `${IS_ALIVE}&&game.self.age>=${age}`);
}

/** Opens the window that deletes the account, from the pause menu. */
async function openErasing(page: Page) {
  const pause = page.getByRole('button', { name: en.controls.pause, exact: true });
  if (await pause.isVisible()) await pause.tap();
  else await page.keyboard.press('Escape');
  await page.locator('dialog.pause [data-tile=gear]').click();
  await page.getByRole('tab', { name: en.settings.tabAccount }).click();
  await page.getByRole('button', { name: en.account.erase, exact: true }).click();
  await page.getByRole('heading', { name: en.account.eraseTitle }).waitFor();
}

/** The account of this page is gone, and the page is back at the start as if nobody had played there. */
async function isErased(page: Page, name: string) {
  await page.getByText(en.account.erased).waitFor();
  await waitUntil(page, `menu.visible&&${NO_WINDOW}&&${isNamed('')}`);
  assert.equal(await evaluate(page, 'session.token'), '');
  assert.ok(!(await evaluate<string>(page, 'JSON.stringify(localStorage)')).includes(name), 'the name is still there');
}

async function openDevices(page: Page) {
  await page.keyboard.press('Escape');
  await page.getByText(en.account.devices, { exact: true }).click();
  await waitUntil(page, `/^\\w{4}-\\w{4}$/.test(document.querySelector('.transfer .code').textContent)`);
  return (await page.locator('.transfer .code').textContent())!;
}

/** Opens the page again with a code in its address. */
async function openWithCode(page: Page, code: string) {
  await evaluate(page, `location.hash='code=${code}'`);
  // a new hash alone does not load the page again
  await page.reload();
}

const [computer, phone, tablet, mourner] = await Promise.all([
  testGame.openPage(DESKTOP),
  testGame.openPage(PHONE),
  testGame.openPage(DESKTOP),
  testGame.openPage(DESKTOP),
]);

await report.step('a code from the pause menu opens the same account on a phone, and the bee moves there', async () => {
  await play(computer, 'Wanderer', 9);
  const code = await openDevices(computer);
  assert.equal(await computer.locator('.transfer .qr svg').count(), 1);
  await phone.goto(`${url}/?q=low#code=${code.replace('-', '')}`);
  await phone.getByText(en.account.done).waitFor({ timeout: READY_MS });
  assert.doesNotMatch(phone.url(), /code/, 'the code is gone from the address');
  await waitUntil(phone, PAGE_IS_READY, READY_MS);
  await waitUntil(phone, `${isNamed('Wanderer')}&&${NO_WINDOW}`);
  await phone.tap('.btn.go');
  await waitUntil(phone, `${IS_ALIVE}&&game.self.age>=9`, READY_MS);
  await waitUntil(computer, `session.status==='other'`);
  assert.notEqual(await evaluate(phone, 'session.token'), await evaluate(computer, 'session.token'));
});

await Promise.all([
  report.step('a browser that has emptied its storage finds the account again', async () => {
    await evaluate(phone, `localStorage.clear()`);
    await openStart(phone);
    await waitUntil(phone, isNamed('Wanderer'));
    assert.match((await phone.locator('.m-go .btn').textContent())!, new RegExp(en.menu.wakeUp));
  }),

  report.step('where somebody plays already a code asks first, and a wrong one changes nothing', async () => {
    await play(tablet, 'Local', 5);
    const key = await evaluate(tablet, 'session.token');
    await openWithCode(tablet, 'AAAABBBB');
    await tablet.getByText(messagePattern(en.account.staysToo, { name: 'Local' })).waitFor({ timeout: READY_MS });
    assert.equal(await tablet.inputValue('dialog input'), 'AAAABBBB');
    assert.equal(await tablet.locator('dialog .m-note').textContent(), '', 'nothing happens without a press');
    await tablet.click('dialog .btn.go');
    await tablet.getByText(en.account.failed).waitFor();
    await waitUntil(tablet, PAGE_IS_READY, READY_MS);
    assert.equal(await evaluate(tablet, 'session.token'), key);
  }),

  report.step('a life that has ended while nobody was there: the card comes first, and the choice counts', async () => {
    await play(mourner, 'Late', 12);
    await sendDev(mourner, { kill: 'spider' });
    await waitUntil(mourner, 'game.self.hp<=0');
    await openStart(mourner);
    await mourner.locator('.m-go .btn').click();
    await mourner.locator('.finale .news').getByText(en.lifeCard.diedAway).waitFor();
    assert.equal(await evaluate(mourner, 'game.joined'), false, 'the next life has not begun');
    await mourner.locator('.trait', { hasText: en.abilities.warm }).click();
    await mourner.locator('.finale .btn.go').click();
    await waitUntil(mourner, `${IS_ALIVE}&&game.self.age<9`, READY_MS);
    await waitUntil(mourner, `game.perks.includes('warm')`);
    assert.equal(await mourner.locator('.finale').count(), 0);
  }),
]);

await report.step('a right code brings another account into the browser, and the first one stays', async () => {
  const key = await evaluate(tablet, 'session.token');
  await openWithCode(tablet, (await openDevices(mourner)).replace('-', ''));
  await tablet.click('dialog .btn.go');
  await tablet.getByText(en.account.done).waitFor();
  await waitUntil(tablet, `${PAGE_IS_READY}&&${isNamed('Late')}&&${NO_WINDOW}`, READY_MS);
  await tablet.click('.m-who');
  const people = tablet.locator('.people .who');
  assert.equal(await people.count(), 2);
  await people.filter({ hasText: 'Late' }).filter({ hasText: en.people.inUse }).waitFor();
  await people.filter({ hasText: 'Local' }).click();
  await waitUntil(tablet, `${isNamed('Local')}&&${NO_WINDOW}`);
  assert.equal(await evaluate(tablet, 'session.token'), key);
});

await report.step('a full list has no room: the account of the code takes the place of the one in use', async () => {
  for (let place = 3; place <= MAX_PEOPLE; place++)
    await evaluate(tablet, `localStorage.setItem('colonyte.${place}.name','Person ${place}')`);
  await openWithCode(tablet, 'AAAABBBB');
  await tablet.getByText(messagePattern(en.account.replaces, { name: 'Local' })).waitFor({ timeout: READY_MS });
  // this browser gives a code to the one that comes after it
  await tablet.getByText(en.account.keepOther).click();
  await tablet.getByText(en.account.write, { exact: true }).click();
  await waitUntil(
    tablet,
    `[...document.querySelectorAll('.devices .code')].some(({textContent})=>/^\\w{5}-\\w{5}$/.test(textContent))`,
  );
});

await Promise.all([
  report.step('deleted from the settings: the page is back at the start, and other devices begin anew', async () => {
    await phone.tap('.btn.go');
    await waitUntil(phone, IS_ALIVE, READY_MS);
    await openErasing(phone);
    await phone.getByText(messagePattern(en.account.eraseWho, { name: 'Wanderer' })).waitFor();
    await phone.getByRole('button', { name: en.account.eraseNow }).click();
    await phone.getByRole('button', { name: en.account.eraseSure }).click();
    await isErased(phone, 'Wanderer');
    await openStart(computer);
    await waitUntil(computer, isNamed('Wanderer'));
    const key = await evaluate(computer, 'session.token');
    await computer.click('.btn.go');
    await waitUntil(computer, IS_ALIVE, READY_MS);
    assert.notEqual(await evaluate(computer, 'session.token'), key);
    assert.ok(await evaluate(computer, 'game.self.age<9'), 'the old life goes on');
  }),

  report.step('a child needs somebody who can multiply', async () => {
    await openStart(mourner);
    await mourner.click('.m-who');
    await mourner.locator('.people-window .pz-tile', { hasText: en.people.newChildNote }).click();
    await waitUntil(mourner, `${NO_WINDOW}&&document.querySelector('#name').value.length>1`);
    const name = await mourner.inputValue('#name');
    await mourner.click('.btn.go');
    await waitUntil(mourner, `${IS_ALIVE}&&document.documentElement.classList.contains('child')`, READY_MS);
    await mourner.click('.tour .link');
    await openErasing(mourner);
    assert.equal(await mourner.getByRole('button', { name: en.account.eraseNow }).count(), 0);
    const numbers = (await mourner.locator('.ask-adult').textContent())!.match(/\d+/g)!;
    await mourner.getByRole('button', { name: String(Number(numbers[0]) * Number(numbers[1])), exact: true }).click();
    await mourner.getByRole('button', { name: en.account.eraseNow }).click();
    await mourner.getByRole('button', { name: en.account.eraseSure }).click();
    await isErased(mourner, name);
  }),
]);

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
