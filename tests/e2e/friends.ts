// Friends: a question answered with a key and by touch, the list, an invitation to a friend, blocking, a report of a name,
// and the choice of who can invite. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { REPORT_HOURS } from '../../shared/reports.ts';
import { HAS_JOINED, PAGE_IS_READY, VEIL_IS_GONE } from './lib/conditions.ts';
import { sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

limitTime(60);
const report = new Report();
const testGame = await TestGame.start();

async function open(name: string, screen: Screen) {
  const page = await testGame.openPage(screen);
  page.setDefaultTimeout(6000);
  await page.goto(`${testGame.stage.url}/?auto=${name}&q=low`, { timeout: 30_000 });
  await waitUntil(page, `${PAGE_IS_READY}&&${HAS_JOINED}&&${VEIL_IS_GONE}`, 30_000);
  await sendDev(page, { set: FIT });
  return page;
}
const friends = (page: Page, list: string) =>
  waitUntil(page, `game.friends.list.map(f=>f.name+' '+f.is).sort().join()==='${list}'`, 6000);
const isAsked = (page: Page) => page.locator('.party.ask').waitFor({ timeout: 5000 });
const lineOf = (page: Page, section: string, name: string) => page.locator(`.${section} li`, { hasText: name });
const isClosed = (page: Page) => waitUntil(page, `!document.querySelector('dialog')`);

const [ada, bora] = await Promise.all([open('Ada', DESKTOP), open('Bora', PHONE)]);

await report.step('a question from the window, a yes by touch', async () => {
  await ada.keyboard.press('KeyY');
  const label = messagePattern(en.party.befriend, { name: 'Bora' });
  await lineOf(ada, 'pt-out', 'Bora').getByRole('button', { name: label }).click();
  await isAsked(bora);
  assert.match(
    (await bora.locator('.party.ask').textContent())!,
    messagePattern(en.party.wantsFriendship, { name: 'Ada' }),
  );
  await bora.tap('.party .yes');
  await Promise.all([friends(ada, 'Bora friend'), friends(bora, 'Ada friend')]);
  await lineOf(ada, 'pt-friends', 'Bora').getByText(en.party.asBee).waitFor();
  assert.equal(await bora.locator('dialog').count(), 0);
});

if (report.hasFailures) process.exit(1);

await report.step('a friend is invited from the list', async () => {
  await lineOf(ada, 'pt-friends', 'Bora').getByRole('button', { name: en.party.invite }).click();
  await isAsked(bora);
  await bora.tap('.party .yes');
  await waitUntil(ada, `game.party.mates.length===1`);
  await ada.getByRole('button', { name: en.party.leave }).click();
  await waitUntil(ada, `game.party.mates.length===0`);
});

await report.step('blocking at the invitation: it is gone and no other one arrives', async () => {
  // the same player can only be invited again after a while
  await bora.tap('.party .pm').catch(() => {});
  await ada.keyboard.press('KeyY');
  await isClosed(ada);
  await bora.evaluate(`game.net.emit('invited',{id:game.friends.list[0].id,by:'Ada',s:45})`);
  await isAsked(bora);
  await bora.tap('.party .never');
  await Promise.all([friends(bora, 'Ada blocked'), friends(ada, '')]);
  await waitUntil(bora, `document.querySelector('.party').hidden`);
});

await report.step('the window lists blocked players, frees them, and sets who can invite', async () => {
  await bora.evaluate(`hud.onParty()`);
  await bora.locator('.party-window').waitFor();
  const blocked = lineOf(bora, 'pt-blocked', 'Ada');
  await blocked.getByRole('button', { name: messagePattern(en.party.reportName, { name: 'Ada' }) }).tap();
  await blocked.getByText(messagePattern(en.chat.reported, { n: REPORT_HOURS })).waitFor();
  await blocked.getByRole('button', { name: en.party.unblock }).tap();
  await friends(bora, '');
  await bora.getByRole('radio', { name: en.party.fromNobody }).tap();
  await bora.reload();
  await waitUntil(bora, `${PAGE_IS_READY}&&${HAS_JOINED}&&${VEIL_IS_GONE}`, 30_000);
  await waitUntil(bora, `game.friends.inviters==='none'`);
});

assert.deepEqual(testGame.consoleErrors(), []);
await testGame.close();
report.finish();
