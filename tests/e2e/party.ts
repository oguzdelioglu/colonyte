// The party: an invitation by key and by touch, the list with places and health, the marks in the world, leaving,
// removing, and the link of a friend. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { HAS_JOINED, PAGE_IS_READY, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

limitTime(60);
const report = new Report();
const testGame = await TestGame.start();

async function open(name: string, screen: Screen, query = '') {
  const page = await testGame.openPage(screen);
  page.setDefaultTimeout(6000);
  await page.goto(`${testGame.stage.url}/?auto=${name}&q=low${query}`, { timeout: 30_000 });
  await waitUntil(page, `${PAGE_IS_READY}&&${HAS_JOINED}&&${VEIL_IS_GONE}`, 30_000);
  await sendDev(page, { set: FIT });
  return page;
}
async function flyTo(page: Page, x: number, z: number) {
  const y = await evaluate<number>(page, `game.world.height(${x},${z})+40`);
  await sendDev(page, { tp: [x, y, z], set: { ...FIT, energy: 95 } });
  await waitUntil(page, `Math.abs(game.self.x-(${x}))<25&&Math.abs(game.self.z-(${z}))<25`);
}
const mates = (page: Page, names: string[]) =>
  waitUntil(page, `game.party.mates.map(m=>m.name).sort().join()==='${names.sort().join()}'`, 6000);
const isAsked = (page: Page) => page.locator('.party.ask').waitFor({ timeout: 5000 });
const inviteFrom = async (page: Page, name: string) => {
  const button = page.locator('.pt-out li', { hasText: name }).getByRole('button', { name: en.party.invite });
  await button.click({ timeout: 6000 });
};

const [ada, bora, cem] = await Promise.all([open('Ada', DESKTOP), open('Bora', DESKTOP), open('Cem', PHONE)]);

await report.step('an invitation is accepted with a key; both see each other in the list', async () => {
  await ada.keyboard.press('KeyY');
  await inviteFrom(ada, 'Bora');
  await isAsked(bora);
  assert.match((await bora.locator('.party.ask').textContent())!, messagePattern(en.party.invites, { name: 'Ada' }));
  await bora.keyboard.press('KeyY');
  await Promise.all([mates(ada, ['Bora']), mates(bora, ['Ada'])]);
  await ada.locator('.pt-in li', { hasText: 'Bora' }).waitFor();
  assert.equal(await bora.locator('.party .pm').count(), 1);
});

await report.step('a phone answers by touch: no, and later yes', async () => {
  // two invitations need a short pause
  await ada.waitForTimeout(500);
  await inviteFrom(ada, 'Cem');
  await isAsked(cem);
  await cem.tap('.party .no');
  await waitUntil(cem, `document.querySelector('.party').hidden`);
  assert.equal(await cem.locator('dialog').count(), 0);
  const news = ada.locator('.pt-news', { hasText: messagePattern(en.party.newsDeclined, { name: 'Cem' }) });
  await news.waitFor({ timeout: 4000 });
  // whoever said no is not asked again by the same player, but by another member
  await bora.keyboard.press('KeyY');
  await inviteFrom(bora, 'Cem');
  await isAsked(cem);
  await cem.tap('.party .yes');
  await Promise.all([mates(ada, ['Bora', 'Cem']), mates(bora, ['Ada', 'Cem']), mates(cem, ['Ada', 'Bora'])]);
  await Promise.all([ada, bora].map((page) => page.keyboard.press('KeyY')));
  await Promise.all([ada, bora].map((page) => waitUntil(page, `!document.querySelector('dialog')`)));
});

// the steps build on each other
if (report.hasFailures) process.exit(1);

await report.step('members are marked far away, with distance and health', async () => {
  await Promise.all([flyTo(ada, 300, 100), flyTo(bora, 900, 100), flyTo(cem, -700, 400)]);
  await waitUntil(ada, `(()=>{const m=game.guide.marks.get('mate2');return m&&Math.abs(m.x-900)<60})()`, 6000);
  assert.equal(await evaluate(ada, `game.net.remotes.has(game.party.mates[0].id)`), false);
  await waitUntil(ada, `/6\\.\\d m/.test(document.querySelector('.party .pm small').textContent)`);
  await sendDev(bora, { set: { hp: 30 } });
  await waitUntil(ada, `game.party.mates.find(m=>m.name==='Bora').hp<60`, 4000);
  assert.equal(await evaluate(cem, `getComputedStyle(document.querySelector('.party .pn')).display`), 'none');
});

await report.step('the list of a phone opens the window; the leader removes, others leave', async () => {
  await cem.tap('.party .pm');
  await cem.locator('.party-window').waitFor();
  // Cem can look at a bond and make friends, but only the leader can remove somebody
  assert.equal(await cem.locator('.pt-in .px.bond').count(), 2);
  assert.equal(await cem.locator('.pt-in .px:not(.add, .bond)').count(), 0);
  await ada.keyboard.press('KeyY');
  const label = messagePattern(en.party.remove, { name: 'Bora' });
  await ada.getByRole('button', { name: label }).click();
  await Promise.all([mates(bora, []), mates(ada, ['Cem'])]);
  await waitUntil(bora, `document.querySelector('.party').hidden`);
  await cem.getByRole('button', { name: en.party.leave }).tap();
  await Promise.all([mates(ada, []), mates(cem, [])]);
});

await report.step('the link of a friend leads into the party, and a reload keeps it', async () => {
  const code = await evaluate<string>(ada, 'session.inv');
  const deniz = await open('Deniz', DESKTOP, `&with=${code}`);
  await Promise.all([mates(ada, ['Deniz']), mates(deniz, ['Ada'])]);
  await deniz.goto(`${testGame.stage.url}/?auto=Deniz&q=low`);
  await waitUntil(deniz, `${PAGE_IS_READY}&&${HAS_JOINED}`, 30_000);
  await Promise.all([mates(ada, ['Deniz']), mates(deniz, ['Ada'])]);
});

assert.deepEqual(testGame.consoleErrors(), []);
await testGame.close();
report.finish();
