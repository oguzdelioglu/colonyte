// The chat in the browser: the rules before the first message, and a player who is too young for it; opened with a key and
// by touch, a message to everyone, a private one among bees, the news, the actions beside a name, a refused message, and
// the switch in the settings. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { HAS_JOINED, PAGE_IS_READY, VEIL_IS_GONE } from './lib/conditions.ts';
import { sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, LANDSCAPE, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

/** Whoever becomes 14 this year is in one of two age groups, so the month decides. */
const TURNS_14 = new Date().getFullYear() - 14;
const TURNS_11 = TURNS_14 + 3;

limitTime(60);
const report = new Report();
const testGame = await TestGame.start();

async function open(name: string, screen: Screen) {
  const page = await testGame.openPage(screen);
  page.setDefaultTimeout(6000);
  await page.goto(`${testGame.stage.url}/?auto=${name}&q=low`);
  await waitUntil(page, `${PAGE_IS_READY}&&${HAS_JOINED}&&${VEIL_IS_GONE}`, 30_000);
  await sendDev(page, { set: FIT });
  return page;
}
const isOpen = (page: Page) => waitUntil(page, 'hud.chat.isOpen');
const isClosed = (page: Page) => waitUntil(page, '!hud.chat.isOpen');
const logged = (page: Page, text: string) => page.locator('.ch-log .cl', { hasText: text });
const passing = (page: Page, text: string) => page.locator('.ch-feed .cl', { hasText: text });
const yearOf = (page: Page) => page.getByLabel(en.chat.birthYear);
const NO_WINDOW = `!document.querySelector('dialog')`;

const [ada, bora, mina] = await Promise.all([open('Ada', DESKTOP), open('Bora', PHONE), open('Mina', LANDSCAPE)]);

await Promise.all([
  report.step('the first message waits for the year and the rules, and is sent after them', async () => {
    await ada.keyboard.press('Enter');
    await isOpen(ada);
    await ada.keyboard.type('good morning');
    await ada.keyboard.press('Enter');
    await ada.getByRole('heading', { name: en.chat.rulesFirst }).waitFor();
    await ada.getByText(en.chat.rulePrivate).waitFor();
    assert.equal(await ada.evaluate('hud.chat.isOpen||game.input.enabled'), false);
    await ada.keyboard.type('19');
    await ada.keyboard.press('Enter');
    await ada.getByText(en.chat.birthYearWrong).waitFor();
    await ada.keyboard.type('90');
    await ada.keyboard.press('Enter');
    await waitUntil(ada, `${NO_WINDOW}&&game.input.enabled`);
    await passing(ada, 'good morning').waitFor();
  }),

  report.step('in the year of the birthday the month decides', async () => {
    await bora.tap('.tb.talk');
    await isOpen(bora);
    await bora.locator('.ch-write input').fill('hello');
    await bora.tap('.ch-send');
    assert.ok(await bora.locator('.months').isHidden());
    await yearOf(bora).fill(String(TURNS_14));
    await bora.getByRole('button', { name: en.chat.rulesAccept }).tap();
    await bora.getByText(en.chat.birthMonthMissing).waitFor();
    await bora.getByRole('radio', { name: 'Dec' }).tap();
    await bora.getByRole('button', { name: en.chat.rulesAccept }).tap();
    await waitUntil(bora, `${NO_WINDOW}&&game.input.enabled`);
    await passing(bora, 'hello').waitFor();
  }),

  report.step('for somebody who is too young the chat closes, and its button goes away', async () => {
    // a finger on the button opens the window, although the button that closes it comes up under the same finger
    await mina.tap('.tb.talk');
    await isOpen(mina);
    await mina.locator('.ch-write input').fill('can I come too?');
    await mina.tap('.ch-send');
    await yearOf(mina).fill(String(TURNS_11));
    await mina.getByRole('button', { name: en.chat.rulesAccept }).tap();
    await mina.getByRole('heading', { name: en.chat.closedTitle }).waitFor();
    await mina.getByText(messagePattern(en.chat.closed, { n: 13 })).waitFor();
    await mina.getByRole('button', { name: en.pause.back }).tap();
    await waitUntil(mina, `${NO_WINDOW}&&document.documentElement.classList.contains('no-chat')`);
    assert.ok(await mina.locator('.tb.talk').isHidden());
    assert.equal(await mina.evaluate(`game.chat.lines.some(({m,me})=>m&&me)`), false, 'the message was sent');
    await mina.reload();
    await waitUntil(mina, `${HAS_JOINED}&&document.documentElement.classList.contains('no-chat')`, 30_000);
    await mina.close();
  }),
]);

/** What came to the phone until now, which depends on who of the two was ready first. */
const unread = await bora.evaluate<number>('game.chat.unread');

await report.step('Enter opens, writes and closes; the bee does not move meanwhile', async () => {
  await ada.keyboard.press('Enter');
  await isOpen(ada);
  assert.equal(await ada.evaluate('game.input.enabled'), false);
  // letters that are keys of the game
  await ada.keyboard.type('we may fly');
  assert.equal(await ada.locator('.ch-write input').inputValue(), 'we may fly');
  assert.equal(await ada.locator('dialog').count(), 0);
  await ada.keyboard.press('Enter');
  await isClosed(ada);
  assert.equal(await ada.evaluate('game.input.enabled'), true);
  await Promise.all([passing(ada, 'we may fly').waitFor(), passing(bora, 'we may fly').waitFor()]);
});

await report.step('the button on the phone counts messages and opens the window', async () => {
  await waitUntil(bora, `document.querySelector('.tb.talk .un').textContent==='${unread + 1}'`);
  await bora.tap('.tb.talk');
  await isOpen(bora);
  await logged(bora, 'we may fly').waitFor();
  assert.equal(await bora.evaluate('game.chat.unread'), 0);
});

await report.step('a message to the own side, and the window stays open on the phone', async () => {
  await bora.getByRole('tab', { name: en.chat.bees }).tap();
  await bora.locator('.ch-write input').fill('only for bees');
  await bora.tap('.ch-send');
  await logged(bora, 'only for bees').waitFor();
  assert.ok(await bora.evaluate('hud.chat.isOpen'));
  await passing(ada, 'only for bees').waitFor();
  assert.ok(await ada.evaluate(`game.chat.lines.at(-1).ch==='side'`));
});

await report.step('the news have their own tab', async () => {
  await bora.getByRole('tab', { name: en.chat.news }).tap();
  await waitUntil(bora, `document.querySelectorAll('.ch-log .c-news').length>0`);
  assert.equal(await logged(bora, 'only for bees').count(), 0);
});

await report.step('a name leads to a friendship', async () => {
  await bora.getByRole('tab', { name: en.chat.any }).tap();
  await logged(bora, 'we may fly').locator('.who').tap();
  await bora.getByRole('button', { name: en.chat.befriend }).tap();
  await ada.locator('.party.ask').waitFor();
});

await report.step('the lines end below the task, however tall the question under them is', async () => {
  const texts = ['one', 'two', 'three', 'four', 'five'];
  await ada.evaluate('game.net.emit("joint",{k:"harvest",id:9,by:"Lavender",s:45})');
  await ada.locator('.party.duo').waitFor();
  const lines = texts.map((m, n) => ({ ch: 'all', n: 900_000 + n, at: 0, kind: 0, key: 'k', id: 0, name: 'Mira', m }));
  await ada.evaluate(`game.net.emit('chat',${JSON.stringify({ l: lines })})`);
  await passing(ada, 'five').waitFor();
  const boxes = `['.duty','.ch-feed .cl:first-child','.ch-feed .cl:last-child','.party'].map((part)=>document.querySelector(part).getBoundingClientRect())`;
  // the cards glide to their places
  await waitUntil(ada, `(([task,first,last,question])=>first.top>=task.bottom&&last.bottom<=question.top)(${boxes})`);
  await ada.evaluate('game.question.decline()');
});

await report.step('a link is refused, and the words are not lost', async () => {
  await bora.locator('.ch-write input').fill('come to www.example.com');
  await bora.tap('.ch-send');
  await logged(bora, en.chat.noLinks).waitFor();
  assert.equal(await bora.locator('.ch-write input').inputValue(), 'come to www.example.com');
  await bora.tap('.ch-x');
  await isClosed(bora);
  assert.ok(await bora.locator('#touch').isVisible());
});

await report.step('Escape and a click beside the window close it', async () => {
  await ada.keyboard.press('Enter');
  await isOpen(ada);
  await ada.keyboard.press('Escape');
  await isClosed(ada);
  assert.equal(await ada.locator('dialog').count(), 0);
  await ada.keyboard.press('Enter');
  await isOpen(ada);
  await ada.mouse.click(700, 200);
  await isClosed(ada);
});

await report.step('one press of Escape closes only the chat, a second one opens the pause menu', async () => {
  const isCaptured = '!!document.pointerLockElement';
  await ada.keyboard.press('Enter');
  await isOpen(ada);
  await ada.keyboard.down('Escape');
  await isClosed(ada);
  assert.equal(await ada.evaluate(isCaptured), false, 'captured while Escape is still down');
  await ada.keyboard.up('Escape');
  await waitUntil(ada, isCaptured);
  // the browser uses the end of the same press to let go of the mouse
  await ada.evaluate('document.exitPointerLock()');
  await ada.waitForTimeout(250);
  await waitUntil(ada, isCaptured);
  assert.equal(await ada.locator('dialog').count(), 0);
  await ada.waitForTimeout(700);
  await ada.evaluate('document.exitPointerLock()');
  await ada.locator('dialog.pause').waitFor();
  await ada.keyboard.press('Escape');
  await waitUntil(ada, isCaptured);
  assert.equal(await ada.locator('dialog').count(), 0);
});

await report.step('the switch in the settings takes the chat away', async () => {
  await ada.keyboard.press('Escape');
  await ada.getByText(en.pause.settings, { exact: true }).first().click();
  await ada.getByRole('tab', { name: en.settings.tabInterface }).click();
  await ada.getByRole('switch', { name: en.settings.chat, exact: true }).click();
  await waitUntil(ada, `document.querySelector('.chat').hidden`);
});

assert.deepEqual(testGame.consoleErrors(), []);
await testGame.close();
report.finish();
