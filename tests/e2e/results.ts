// The end of a week in the league and of a year of the colony: both players hear of their place, the best one wears the
// crown for everybody to see, and the champions stand on the board, in the game and on the start page. Somebody who was away
// hears of it at the next visit. The crown survives a reload in the air and a restart of the server. Silent, opens no window.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { Mode } from '../../shared/actions.ts';
import { styleOf } from '../../shared/lineage.ts';
import { CROWN_LOOK, prizeFor } from '../../shared/results.ts';
import { announces, HAS_JOINED, inMode, PAGE_IS_READY, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { FIT, hoverAboveMeadow, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

/** A window in which the start page has room for the league. */
const LAPTOP: Screen = { width: 1366, height: 768 };
const MIDDLE_CELL = 17130;
/** Skill they get, each unit is worth ten points. It is enough for a place in the week and in the year. */
const SKILL_OF_ADA = 60;
const SKILL_OF_BORA = 30;
/** News of the lineage are told first, one after another. */
const QUIET_MS = 30_000;
const OWN_STYLE = 'game.kin.style';
const STYLE_OF_ADA = `[...game.net.remotes.values()].find(({net})=>net.name==='Ada')?.net.style`;

limitTime(110);
const report = new Report();
const directory = mkdtempSync(join(tmpdir(), 'colonyte-results-'));
process.on('exit', () => rmSync(directory, { recursive: true, force: true }));
const testGame = await TestGame.start({ DB: join(directory, 'game.db') });
const { url } = testGame.stage;

async function enter(page: Page, name: string) {
  await page.goto(`${url}/?auto=${name}&q=low`, { timeout: 30_000 });
  await waitUntil(page, `${PAGE_IS_READY}&&${HAS_JOINED}&&${VEIL_IS_GONE}`, 30_000);
}
async function open(name: string, screen: Screen, skill: number) {
  const page = await testGame.openPage(screen);
  await enter(page, name);
  await sendDev(page, { set: FIT, taught: 1, duty: 'free', wx: 'clear', cell: MIDDLE_CELL, gain: skill });
  await waitUntil(page, `${inMode(Mode.walk)}&&game.kin.level>0`);
  return page;
}
const [ada, bora] = await Promise.all([open('Ada', LAPTOP, SKILL_OF_ADA), open('Bora', PHONE, SKILL_OF_BORA)]);

const wearsCrown = async (page: Page, style: string) =>
  styleOf((await evaluate<number | undefined>(page, style)) ?? 0, 'flower') === CROWN_LOOK;
const prize = (place: number) => messagePattern(en.results.prize, { n: prizeFor('week', place).toLocaleString('en') });
const story = report.story('results', () => [ada, bora]);

await story('the week is over: both hear of their place and of what it brings', async () => {
  assert.equal(await wearsCrown(ada, OWN_STYLE), false);
  await sendDev(ada, { end: 'week' });
  const ofBora = messagePattern(en.results.weekPlace, { place: 2 });
  await Promise.all([
    waitUntil(ada, `${announces(en.results.weekWon)}&&${announces(prize(1))}`, QUIET_MS),
    waitUntil(bora, `${announces(ofBora)}&&${announces(prize(2))}`, QUIET_MS),
  ]);
});

await story('the best one wears the crown, and the other one sees it', async () => {
  assert.equal(await wearsCrown(ada, OWN_STYLE), true);
  assert.equal(await wearsCrown(bora, STYLE_OF_ADA), true);
  assert.equal(await wearsCrown(bora, OWN_STYLE), false);
});

await story('the year is over while one of them is away, who hears of it at the next visit', async () => {
  await bora.goto('about:blank');
  await waitUntil(ada, `!${STYLE_OF_ADA.replace('Ada', 'Bora')}`);
  await sendDev(ada, { end: 'year' });
  const isOver = announces(messagePattern(en.results.yearOver, { n: 1 }));
  await waitUntil(ada, `${isOver}&&${announces(en.results.yearWon)}`, QUIET_MS);
  await enter(bora, 'Bora');
  await waitUntil(bora, `${isOver}&&${announces(messagePattern(en.results.yearPlace, { place: 2 }))}`, QUIET_MS);
});

await story('the panel in the game shows the champions, the year and the own trophies', async () => {
  await ada.keyboard.press('Tab');
  const board = ada.locator('.board');
  await board.locator('[data-key=champions]').click();
  await board.locator('.lg-podium li:nth-child(1)', { hasText: 'Ada' }).waitFor();
  await board.locator('.lg-podium li:nth-child(2)', { hasText: 'Bora' }).waitFor();
  const year = board.locator('.lg-past', { hasText: messagePattern(en.results.year, { n: 1 }) });
  assert.match((await year.textContent())!, /Ada.*Bora/s);
  const trophies = (await board.locator('.lg-trophies').textContent())!;
  assert.match(trophies, new RegExp(`${en.results.ofWeeks}.*${en.results.ofYears}`, 's'));
  await ada.keyboard.press('Tab');
});

await story('a page that is opened again while the bee is in the air has her level and her crown at once', async () => {
  await hoverAboveMeadow(ada);
  const level = await evaluate<number>(ada, 'game.kin.level');
  await enter(ada, 'Ada');
  assert.equal(await evaluate<number>(ada, 'game.self.mode'), Mode.fly);
  assert.equal(await evaluate<number>(ada, 'game.kin.level'), level);
  assert.equal(await wearsCrown(ada, OWN_STYLE), true);
});

await story('the crown survives a restart of the server, and the start page names the champion', async () => {
  await Promise.all([ada, bora].map((page) => page.goto('about:blank')));
  await testGame.stage.restart(0);
  await ada.goto(`${url}/?q=low`);
  await waitUntil(ada, `${PAGE_IS_READY}&&session.isCrowned`, 30_000);
  const league = ada.locator('.m-league');
  await league.locator('.lg-champion', { hasText: 'Ada' }).waitFor();
  await league.locator('[data-key=champions]').click();
  await league.locator('.lg-podium li:nth-child(1)', { hasText: 'Ada' }).waitFor();
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
