// The admin page: sign in, watch players come, rename and dissolve a family, settle what another player has reported, take
// a player out, ban and lift the ban, change the bots, see who plays with whom, delete an account. And in the game: the
// names of the bots carry their mark. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Frame, Locator } from 'playwright-core';
import { en as adminEn } from '../../client/src/admin/locales/en.ts';
import { halfOf, sitDown } from '../../scripts/halves.ts';
import { BOND_STEPS } from '../../shared/bond.ts';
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
/** Whoever looks at the panel has to see this soon who plays with whom. */
const SEEN_WITHIN_MS = 2000;

limitTime();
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
  await waitUntil(player, READY);
  await joinFromMenu(player, 'Ada');
  await online('Ada').getByText(adminEn.place.hive, { exact: false }).waitFor();
  assert.equal(await admin.locator('.t-players b').textContent(), '1');
  await admin.locator('.journal').getByText('Ada joined for the first time').waitFor();
});

await report.step('bots have names with a mark above them', async () => {
  // on the comb somebody is always near, while the foragers in front of the hive come and go
  await sendDev(player, { set: FIT, cell: MIDDLE_CELL });
  await player.locator('.nm.bo .bt').first().waitFor({ state: 'attached' });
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
  await waitUntil(other, `${READY}&&${HAS_JOINED}&&${VEIL_IS_GONE}`);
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
    await waitUntil(player, READY);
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
  await waitUntil(admin, `Number(document.querySelector('.t-bots b').textContent)<30`);
  await admin.reload();
  await admin.locator('.live.on').waitFor();
  await waitUntil(admin, `document.querySelector('input[name=bees]').value==='12'`);
});

// ---- who plays with whom ----

const sofa = await testGame.openPage(DESKTOP, { initScript: sitDown({ knowsTour: true }) });
const group = admin.locator('.c-people .group');
const row = (name: string) => group.locator('.halves > .person', { hasText: name });
const detail = admin.locator('dialog.detail');
let halves: Frame[] = [];
const couple = report.story('a couple', () => halves);

await couple('two at one screen stand in one card already while they look at the start screen', async () => {
  await sofa.goto(`${testGame.stage.url}/couch/?q=low`);
  halves = [await halfOf(sofa, 1), await halfOf(sofa, 2)];
  await group.getByText(adminEn.company.noParty).waitFor();
  assert.equal(await group.locator('.halves > .person.waiting').count(), 2);
  assert.equal(await admin.locator('.t-together b').textContent(), '2');
  await Promise.all(halves.map((half) => waitUntil(half, READY)));
});

await couple('two seconds after both have begun the card names the leader', async () => {
  for (const half of halves) {
    await evaluate(half, `document.querySelector('.btn.go').click()`);
    await waitUntil(half, HAS_JOINED);
  }
  const begunAt = Date.now();
  await group.locator('.group-head', { hasText: `${adminEn.company.leader}:Maya` }).waitFor();
  await row('Maya').getByRole('img', { name: adminEn.company.leads }).waitFor();
  const seconds = (Date.now() - begunAt) / 1000;
  assert.ok(seconds * 1000 < SEEN_WITHIN_MS, `after ${seconds.toFixed(1)} s`);
  assert.equal(await row('Elif').getByRole('img', { name: adminEn.company.leads }).isVisible(), false);
  assert.equal(await admin.locator('.t-together small').textContent(), '1 couple at one screen, 1 party');
  await account('Maya').getByRole('img', { name: adminEn.company.leads }).waitFor();
});

await couple('what both of them do stands once below the two', async () => {
  for (const half of halves) await sendDev(half, { taught: 1, set: FIT, cell: MIDDLE_CELL });
  await sendDev(halves[0]!, { joint: 'carry', bond: BOND_STEPS[0] });
  await group.locator('.below .together', { hasText: en.tasks.duties.carry.title }).waitFor();
  assert.deepEqual(await group.locator('.person .together').allTextContents(), ['', '']);
});

await couple('a press leads to the mate, the leader, the bond and the task that they share', async () => {
  const fact = (name: string) => detail.locator(`.f-${name} dd`);
  await row('Elif').getByRole('button', { name: 'Elif' }).click();
  await fact('beside').getByText(en.bond.step1).waitFor();
  await fact('doing')
    .getByText(messagePattern(adminEn.company.with, { names: 'Maya' }))
    .waitFor();
  assert.equal(await fact('mates').isVisible(), false, 'the mate is named twice');
  await fact('leader').getByRole('button', { name: 'Maya' }).click();
  await detail.locator('h2', { hasText: 'Maya' }).waitFor();
  await detail.locator('.top').getByRole('img', { name: adminEn.company.leads }).waitFor();
  await fact('beside').getByText('Elif').waitFor();
  await detail.getByRole('button', { name: adminEn.detail.close }).click();
});

await couple('the filter finds couples and those who are alone', async () => {
  const people = admin.locator('.c-people');
  const choose = (name: string) => people.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await choose(adminEn.filter.couple);
  await online(adminEn.people.menu).waitFor({ state: 'detached' });
  assert.equal(await people.locator('.person').count(), 2);
  await choose(adminEn.filter.alone);
  await online(adminEn.people.menu).waitFor();
  assert.equal(await group.count(), 0);
  await choose(adminEn.filter.everyone);
  await row('Maya').waitFor();
});

await couple('the buttons stay the same while the values change', async () => {
  await row('Maya').getByRole('button', { name: adminEn.people.kick }).focus();
  const time = `document.querySelector('.group .below .in-common:last-child span').textContent`;
  const before = await evaluate<string>(admin, time);
  await waitUntil(admin, `${time}!==${JSON.stringify(before)}`);
  assert.ok(await evaluate(admin, `document.activeElement.closest('.person')?.textContent.includes('Maya')`));
});

await couple('the card fits on a phone, with both names and the leader', async () => {
  await admin.setViewportSize(PHONE);
  assert.equal(await evaluate(admin, 'document.documentElement.scrollWidth'), PHONE.width);
  for (const name of ['Maya', 'Elif']) assert.ok(await row(name).getByRole('button', { name }).isVisible(), name);
  assert.ok(await row('Maya').getByRole('img', { name: adminEn.company.leads }).isVisible());
  await admin.setViewportSize(WIDE);
});

await couple('a lost connection leaves the place open, and both are beside each other again afterwards', async () => {
  const [, elif] = halves;
  await evaluate(elif!, 'game.net.drop()');
  await group.locator('.missing', { hasText: 'Elif' }).waitFor();
  assert.equal(await group.locator('ul.halves').count(), 0);
  await evaluate(elif!, 'session.connect()');
  await row('Elif').waitFor();
  await row('Maya').getByRole('img', { name: adminEn.company.leads }).waitFor();
  await sofa.close();
  halves = [];
  await group.waitFor({ state: 'detached' });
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
  await waitUntil(admin, `!window.isOldPage&&!!document.querySelector('.live.on')`);
  assert.equal(await admin.locator('.login').count(), 0);
});

await report.step('an account is deleted while its player is in the game', async () => {
  await admin.setViewportSize(WIDE);
  // whoever was taken out can come back: the server has started again
  await waitUntil(player, READY);
  await player.click('.btn.go');
  await waitUntil(player, HAS_JOINED);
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
