// The honey league on the start screen: empty places, the own place after a game, the details of another player, both
// periods, a report of a name, and the window on a phone. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { MIN_POINTS } from '../../shared/ranking.ts';
import { REPORT_HOURS } from '../../shared/reports.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { joinFromMenu, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en, messagePattern, TURKISH, tr } from './lib/texts.ts';

const LAPTOP: Screen = { width: 1366, height: 768 };
const READY = 'window.ready===true';

limitTime(70);
const report = new Report();
const testGame = await TestGame.start();

const board = (page: Page) => page.locator('.m-league');
const place = (page: Page, number: number) => board(page).locator(`.lg-podium li:nth-child(${number})`);

async function openMenu(screen: Screen, locale?: string) {
  const page = await testGame.openPage(screen, locale ? { locale } : {});
  await page.goto(testGame.stage.url);
  await waitUntil(page, `${READY}&&session.ranking`, 30_000);
  return page;
}

/** Plays under a name, earns experience and comes back to the start screen. */
async function earn(page: Page, name: string, experience: number) {
  await joinFromMenu(page, name);
  await sendDev(page, { gain: experience });
  await waitUntil(page, `game.net.self`);
  await page.waitForTimeout(400);
  await page.reload();
  await waitUntil(page, `${READY}&&session.ranking`, 30_000);
}

const [first, second] = await Promise.all([openMenu(LAPTOP), openMenu(LAPTOP)]);

await report.step('nobody has played: the places are free and the board invites', async () => {
  assert.match((await place(first, 1).textContent())!, new RegExp(en.league.free));
  assert.equal(await board(first).getByText(en.league.empty).count(), 1);
  assert.equal(await board(first).getByText(en.league.invite).count(), 1);
});

await report.step('points bring a place, the leader and the next rival are named', async () => {
  await earn(first, 'Leader', 40);
  await earn(second, 'Chaser', 25);
  await place(second, 1).getByText('Leader', { exact: true }).waitFor();
  await place(second, 2).getByText('Chaser', { exact: true }).waitFor();
  const goal = await board(second).locator('.lg-goal').textContent();
  assert.match(goal!, messagePattern(en.league.yourPlace, { place: 2 }));
  assert.match(goal!, messagePattern(en.league.pass, { n: 151, name: 'Leader' }));
});

await report.step('a click shows the details of a player, in both periods', async () => {
  await place(second, 2).getByRole('button').click();
  const details = board(second).locator('.lg-info');
  assert.match((await details.textContent())!, /Chaser \(You\).*Larva.*Forager/s);
  await board(second).getByRole('radio', { name: 'All time' }).click();
  assert.equal(await place(second, 1).getByRole('button').getAttribute('aria-pressed'), 'true');
  assert.match((await details.textContent())!, /Leader/);
  assert.equal(await evaluate(second, `document.activeElement.dataset.key`), 'all');
});

await report.step('the name of another player can be reported, the own one cannot', async () => {
  const flag = board(second).locator('.lg-report');
  await flag.click();
  assert.equal(await flag.textContent(), en.league.reportSure);
  await flag.click();
  await board(second)
    .getByText(messagePattern(en.chat.reported, { n: REPORT_HOURS }))
    .waitFor();
  await place(second, 2).getByRole('button').click();
  await board(second).locator('.lg-info', { hasText: 'Chaser' }).waitFor();
  assert.equal(await flag.count(), 0);
});

await report.step('the bee stands between the text and the ranking', async () => {
  const [left, right] = await evaluate<[number, number]>(
    second,
    `(()=>{const box=(name)=>document.querySelector(name).getBoundingClientRect();return[box('.m-main').right,box('.m-league').left]})()`,
  );
  assert.ok(right - left > 300, `${right - left} px`);
});

await report.step('a phone opens the ranking in a window', async () => {
  const phone = await openMenu(PHONE, TURKISH);
  assert.equal(await board(phone).isVisible(), false);
  await phone.getByRole('button', { name: 'Bal Ligi' }).tap();
  const sheet = phone.locator('.sheet .league');
  await sheet.getByText('Leader', { exact: true }).first().waitFor();
  assert.match((await sheet.locator('.lg-goal').textContent())!, new RegExp(`${tr.league.invite}.*${MIN_POINTS}`, 's'));
  const overflow = await evaluate<number>(
    phone,
    `(()=>{const s=document.querySelector('.sheet');return s.scrollWidth-s.clientWidth})()`,
  );
  assert.equal(overflow, 0);
  await phone.getByRole('button', { name: String(tr.pause.back), exact: true }).tap();
  await phone.locator('.sheet').waitFor({ state: 'hidden' });
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
