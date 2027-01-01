// The admin page: sign in, watch players come, rename and dissolve a family, settle what another player has reported, take
// a player out, ban and lift the ban, change the bots, delete an account. And in the game: the names of the bots carry their
// mark. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Locator } from 'playwright-core';
import { en as adminEn } from '../../client/src/admin/locales/en.ts';
import { REPORT_HOURS } from '../../shared/reports.ts';
import { HAS_JOINED, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, joinFromMenu, PHONE, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

const PASSWORD = 'a-long-test-password';
const WIDE = { width: 1440, height: 900 };
const READY = 'window.ready===true';
/** In the middle of a comb. */
const MIDDLE_CELL = 17130;

limitTime(110);
const report = new Report();
const testGame = await TestGame.start({ ADMIN_PASSWORD: PASSWORD });
const [admin, player] = await Promise.all([testGame.openPage(WIDE), testGame.openPage(DESKTOP)]);

const online = (name: string) => admin.locator('.c-people .person', { hasText: name });
const account = (name: string) => admin.locator('.c-accounts .person', { hasText: name });

await report.step('a wrong password is refused, the right one opens the panel and is remembered', async () => {
  await admin.goto(`${testGame.stage.url}/admin/`);
  await admin.fill('input[type=password]', 'not the password');
  await admin.click('button.main');
  await admin.getByText(adminEn.login.wrong).waitFor();
  await admin.fill('input[type=password]', PASSWORD);
  await admin.click('button.main');
  await admin.locator('.panel').waitFor();
  await admin.reload();
  await admin.locator('.live.on').waitFor();
  assert.equal(await admin.locator('.person').count(), 0);
});

await report.step('a visitor appears at once, and as a player with name and place', async () => {
  await player.goto(testGame.stage.url);
  await online(adminEn.people.menu).waitFor();
  await waitUntil(player, READY, 30_000);
  await joinFromMenu(player, 'Ada');
  await online('Ada').getByText(adminEn.place.hive, { exact: false }).waitFor();
  assert.equal(await admin.locator('.t-players b').textContent(), '1');
  await admin.locator('.journal').getByText('Ada joined for the first time').waitFor();
});

await report.step('bots have names with a mark above them', async () => {
  // on the comb somebody is always near, while the foragers in front of the hive come and go
  await sendDev(player, { set: FIT, cell: MIDDLE_CELL });
  await player.locator('.nm.bo .bt').first().waitFor({ state: 'attached', timeout: 20_000 });
  const marks = await evaluate<string[]>(player, `[...document.querySelectorAll('.nm .bt')].map(e=>e.textContent)`);
  assert.ok(marks.every((mark) => mark === 'bot'));
});

await report.step('all players: live, with filters, and a press opens the details', async () => {
  const accounts = admin.locator('.c-accounts');
  await account('Ada').getByText(adminEn.accounts.online, { exact: true }).waitFor();
  await accounts.getByRole('button', { name: adminEn.filter.hornets }).click();
  await account('Ada').waitFor({ state: 'detached' });
  await accounts.getByRole('button', { name: adminEn.filter.anyKind }).click();
  await accounts.getByRole('button', { name: adminEn.filter.online }).click();
  await account('Ada').getByText('127.0.0.1').click();
  const detail = admin.locator('dialog.detail');
  await detail.locator('code', { hasText: '127.0.0.1' }).waitFor();
  await detail.locator('.s-visits tbody tr').waitFor();
  await detail.getByRole('button', { name: adminEn.detail.close }).click();
  await accounts.getByRole('button', { name: adminEn.filter.all }).click();
});

await report.step('a family appears with its member, gets another name, and is dissolved', async () => {
  const card = admin.locator('.c-families');
  const family = (name: string) => card.locator('li', { hasText: name });
  await card.getByText(adminEn.families.empty).waitFor();
  await evaluate(player, `game.family.found('Bad Words',{emblem:0,color:2})`);
  await family('Bad Words').getByRole('button', { name: 'Ada' }).waitFor();
  await family('Bad Words').getByRole('button', { name: adminEn.families.rename }).click();
  await card.getByLabel(adminEn.families.name).fill('Good Words');
  await card.getByRole('button', { name: adminEn.families.save }).click();
  await waitUntil(player, `game.family.now?.name==='Good Words'`);
  const dissolve = family('Good Words').getByRole('button', { name: adminEn.families.dissolve });
  await dissolve.click();
  assert.equal(await dissolve.textContent(), adminEn.families.dissolveSure);
  await dissolve.click();
  await card.getByText(adminEn.families.empty).waitFor();
  await waitUntil(player, '!game.family.now');
});

await report.step('a reported message is deleted, and a reported name is taken away', async () => {
  const bad = 'nobody wants to read this';
  const other = await testGame.openPage(DESKTOP);
  await other.goto(`${testGame.stage.url}/?auto=Bora&q=low`);
  await waitUntil(other, `${READY}&&${HAS_JOINED}&&${VEIL_IS_GONE}`, 30_000);
  const reports = admin.locator('.c-reports');
  const waiting = (text: string) => reports.locator('.waiting > li', { hasText: text });
  const isWritten = `game.chat.lines.some(({m})=>m===${JSON.stringify(bad)})`;
  const settled = reports.locator('.settled > li');
  const settle = (row: Locator, decision: string) => row.getByRole('button', { name: decision }).click();
  await reports.getByText(adminEn.reports.empty).waitFor();

  await sendDev(player, { chat: 30 });
  await evaluate(player, `game.chat.say('all',${JSON.stringify(bad)})`);
  await waitUntil(other, isWritten);
  const key = await evaluate<string>(other, `game.chat.lines.find(({m})=>m).key`);
  await other.keyboard.press('Enter');
  await other.locator('.ch-log li', { hasText: bad }).locator('.who').click();
  await other.getByRole('button', { name: en.chat.report }).click();
  await other
    .locator('.ch-log')
    .getByText(messagePattern(en.chat.reported, { n: REPORT_HOURS }))
    .waitFor();
  await waiting(bad).getByText(adminEn.chat.all, { exact: true }).waitFor();
  assert.equal(await admin.locator('.t-reports b').textContent(), '1');
  await settle(waiting(bad), adminEn.reports.withdraw);
  await Promise.all([player, other].map((page) => waitUntil(page, `!${isWritten}`)));
  await settled.getByText(adminEn.reports.wasWithdrawn).waitFor({ state: 'attached' });

  await evaluate(other, `session.reportName({key:${JSON.stringify(key)}})`);
  await settle(waiting('Ada'), adminEn.reports.takeName);
  await settle(waiting('Ada'), adminEn.reports.sure);
  await reports.getByText(adminEn.reports.empty).waitFor();
  await player.getByText(messagePattern(en.notices.renamed, { name: 'Bee' })).waitFor();
  assert.deepEqual(await evaluate(player, `[session.name,document.querySelector('#name').value]`), ['Bee', 'Bee']);
  await admin.locator('.c-accounts .person').getByText('Bee', { exact: true }).waitFor();
  await other.close();
});

await report.step('the name that was taken away is refused, another one is not', async () => {
  const comeBackAs = async (name: string) => {
    await player.reload();
    await waitUntil(player, READY, 30_000);
    await joinFromMenu(player, name);
  };
  await comeBackAs('ADA');
  await player.getByText(messagePattern(en.notices.renamed, { name: 'Bee' })).waitFor();
  await comeBackAs('Cleo');
  await account('Cleo').waitFor();
});

await report.step(
  'kicked: back on the start screen with the reason, and at the start screen for the panel',
  async () => {
    await online('Cleo').getByRole('button', { name: adminEn.people.kick }).click();
    await player.getByText(en.app.kicked).waitFor();
    await online('Cleo').getByText(adminEn.people.menu).waitFor();
  },
);

await report.step('the account banned: cannot come in and reads why, until the ban is lifted', async () => {
  await account('Cleo').getByRole('button', { name: adminEn.people.ban }).click();
  await admin.locator('dialog input[name=network]').uncheck();
  await admin.locator('dialog input[name=reason]').fill('Spoils the game');
  await admin.locator('dialog button[type=submit]').click();
  await admin.locator('.c-bans li', { hasText: 'Cleo' }).waitFor();
  await player.click('.btn.go');
  await player.getByText(messagePattern(en.app.reason, { reason: 'Spoils the game' })).waitFor();
  const lift = admin.locator('.c-bans button');
  await lift.click();
  await lift.click();
  await admin.getByText(adminEn.bans.empty).waitFor();
});

await report.step('a visitor can be banned by the network and comes back when the ban is lifted', async () => {
  await online(adminEn.people.menu).getByRole('button', { name: adminEn.people.ban }).click();
  await admin.locator('dialog input[name=network]').check();
  await admin.locator('dialog button[type=submit]').click();
  await player.getByText(/You have been banned from the game until/).waitFor();
  await waitUntil(player, `session.status==='offline'`);
  const lift = admin.locator('.c-bans button');
  await lift.click();
  await lift.click();
  await admin.getByText(adminEn.bans.empty).waitFor();
  await player.reload();
  await online(adminEn.people.menu).waitFor();
});

await report.step('the number of bots can be changed', async () => {
  await admin.locator('input[name=bees]').fill('12');
  await admin.locator('.c-bots button').click();
  await waitUntil(admin, `Number(document.querySelector('.t-bots b').textContent)<30`, 15_000);
  await admin.reload();
  await admin.locator('.live.on').waitFor();
  await waitUntil(admin, `document.querySelector('input[name=bees]').value==='12'`);
});

await report.step('the page fits on a phone', async () => {
  await admin.setViewportSize(PHONE);
  assert.equal(await evaluate(admin, 'document.documentElement.scrollWidth'), PHONE.width);
  await account('Cleo').click();
  const frame = `document.querySelector('.frame')`;
  await admin.locator('.s-visits').waitFor();
  assert.ok(await evaluate(admin, `${frame}.scrollWidth<=${frame}.clientWidth`));
  await admin.keyboard.press('Escape');
});

await report.step('a restart of the server does not ask for the password again', async () => {
  await admin.evaluate('window.isOldPage=true');
  await testGame.stage.restart(3000);
  await waitUntil(admin, `!window.isOldPage&&!!document.querySelector('.live.on')`, 15_000);
  assert.equal(await admin.locator('.login').count(), 0);
});

await report.step('an account is deleted while its player is in the game', async () => {
  await admin.setViewportSize(WIDE);
  // whoever was taken out can come back: the server has started again
  await waitUntil(player, READY, 30_000);
  await player.click('.btn.go');
  await waitUntil(player, HAS_JOINED, 15_000);
  await account('Cleo').click();
  const erase = admin.locator('dialog.detail .s-erase button');
  await erase.click();
  await erase.getByText(adminEn.detail.eraseSure).waitFor();
  await erase.click();
  await player.getByText(en.account.erased).waitFor();
  assert.equal(await evaluate(player, `document.querySelector('#name').value+session.token`), '');
  await admin.locator('dialog.detail').waitFor({ state: 'hidden' });
  await account('Cleo').waitFor({ state: 'detached' });
  await admin.locator('.journal').getByText(adminEn.journal.erased).waitFor();
  assert.equal(
    await admin
      .locator('.journal')
      .getByText(/Ada|Cleo/)
      .count(),
    0,
    'the journal still has a name',
  );
});

await report.step('after signing out the panel is closed', async () => {
  await admin.getByRole('button', { name: adminEn.login.leave }).click();
  await admin.locator('.login').waitFor();
  await admin.reload();
  await admin.locator('.login').waitFor();
});

report.checkConsole(testGame.consoleErrors(/401|502|WebSocket/));
await testGame.close();
report.finish();
