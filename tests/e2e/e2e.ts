// End to end: two real browser sessions play with real keys and clicks, from the menu to being born again. Silent.
// DIST=1: from the server itself with the built version, instead of vite.
// NET=1: Ada comes in through the local network, Bora through the Tailscale address.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { collectErrors } from '../../scripts/browser.ts';
import { addresses } from '../../server/net.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { inMode, PAGE_IS_READY, shows, showsToast, VEIL_IS_GONE } from './lib/conditions.ts';
import * as pageTools from './lib/page.ts';
import { evaluate, releaseInBrightZone, sendDev } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, joinFromMenu, TestGame } from './lib/test-game.ts';
import { en, exactly, messagePattern } from './lib/texts.ts';

/** Two neighbouring places on the middle comb. */
const ADAS_CELL = 17130;
const BORAS_CELL = 17132;
const POLLING_MS = 60;

declare const game: any;

const waitUntil = (page: Page, condition: string, timeout?: number) =>
  pageTools.waitUntil(page, condition, timeout, POLLING_MS);
const holdKey = (page: Page, key: string, condition: string, timeout = 12_000) =>
  pageTools.holdKey(page, key, condition, timeout, POLLING_MS);
const dialogButton = (page: Page, text: string) =>
  page
    .locator('dialog button')
    .filter({ hasText: exactly(text) })
    .first();

limitTime(100);
mkdirSync('.shots', { recursive: true });
const isBuilt = !!process.env.DIST;
const networkAddresses = process.env.NET ? addresses() : [];
const usesNetwork = networkAddresses.length > 0;
const testGame = await TestGame.start(usesNetwork ? { HOST: '0.0.0.0', LAN: '1' } : {});
const gameServerUrl = testGame.stage.api.replace('/api', '');
const report = new Report();

let ada!: Page;
let bora!: Page;
const step = (name: string, action: () => Promise<void>) => report.step(name, action, () => [ada, bora]);

function siteAddress(player: number) {
  if (usesNetwork) return gameServerUrl.replace('127.0.0.1', networkAddresses[player % networkAddresses.length]!.ip);
  return isBuilt ? gameServerUrl : testGame.stage.url;
}
async function openMenu(player: number, query = '') {
  const page = await testGame.openPage(DESKTOP, { bypassCSP: isBuilt || usesNetwork });
  const address = siteAddress(player);
  await page.goto(`${address}/?q=low${query}`);
  if (usesNetwork) console.log('   enters through', address);
  return page;
}

await step('the menu opens, nobody starts without a name', async () => {
  ada = await openMenu(0);
  await ada.waitForSelector('#menu .btn.go');
  await waitUntil(ada, PAGE_IS_READY, 25_000);
  await ada.click('.btn.go');
  await waitUntil(ada, shows('.m-note', en.menu.nameMissing));
  await ada.fill('#name', 'Ada');
  await waitUntil(ada, shows('.m-foot .now', messagePattern(en.status.bees.other)));
});

await step('birth: chews through the cap and leaves the cell', async () => {
  await ada.click('.btn.go');
  await waitUntil(ada, `game.joined&&game.self&&${inMode(Mode.cell)}`, 15_000);
  await waitUntil(ada, VEIL_IS_GONE);
  await holdKey(ada, 'KeyE', inMode(Mode.walk));
  await waitUntil(ada, 'game.guide.duty.step===1');
});

await step('invitation link: the friend is born in a cell next door', async () => {
  const invitation = await evaluate<string>(ada, 'session.inv');
  assert.match(invitation, /^\w{4,}$/);
  bora = await openMenu(1, `&with=${invitation}`);
  await waitUntil(bora, PAGE_IS_READY, 25_000);
  await joinFromMenu(bora, 'Bora', POLLING_MS);
  await waitUntil(bora, showsToast('Ada'));
  // whoever follows an invitation is in the party at once; then the mark of the party takes the place of this one
  await waitUntil(bora, '(game.guide.marks.get("friend")?.y??-9999)>-999||game.party.mates.some(m=>m.isPlaced)');
  const distance = await bora.evaluate(() => {
    const mark = game.guide.marks.get('friend');
    const friend = mark && mark.y > -999 ? mark : game.party.mates[0];
    const { self } = game;
    return friend ? Math.hypot(friend.x - self.x, friend.y - self.y, friend.z - self.z) : 99;
  });
  assert.ok(distance < 14, `distance ${distance}`);
  await holdKey(bora, 'KeyE', inMode(Mode.walk));
});

await step('walking: W moves the bee, Tab opens the colony panel', async () => {
  const [x, y, z] = await evaluate<number[]>(ada, '[game.self.x,game.self.y,game.self.z]');
  const hasMoved = `Math.hypot(game.self.x-(${x}),game.self.y-(${y}),game.self.z-(${z}))>1.5`;
  await holdKey(ada, 'KeyW', hasMoved, 4000);
  await ada.keyboard.press('Tab');
  await ada.waitForSelector('.board');
  await ada.keyboard.press('Tab');
  await waitUntil(ada, `document.querySelector('.board').hidden`);
});

await step('flight and flower: lands and drinks nectar', async () => {
  await sendDev(ada, { set: { heat: 36, energy: 80, nectar: 0 } });
  await waitUntil(ada, 'game.net.flowers');
  const foundFlower = await ada.evaluate(() => {
    const { net, world, input } = game;
    const NECTAR_BITS = 15;
    const flower = world.flowers.find(
      (candidate: any) =>
        world.open[candidate.species] && (net.flowers[candidate.id] & NECTAR_BITS) >= 11 && candidate.y < 60,
    );
    if (!flower) return false;
    input.yaw = 0;
    input.pitch = -0.5;
    net.send({ t: 'dev', tp: [flower.x, flower.y + 4, flower.z + 5] });
    return true;
  });
  assert.ok(foundFlower, 'no open flower');
  await ada.waitForTimeout(250);
  await holdKey(ada, 'KeyE', 'game.self.nectar>0.02', 9000);
});

await step('feeding: Ada feeds Bora mouth to mouth', async () => {
  await sendDev(ada, { cell: ADAS_CELL, set: { nectar: 0.8 } });
  await sendDev(bora, { cell: BORAS_CELL, set: { energy: 30, nectar: 0 } });
  await waitUntil(ada, `game.net.remotes.has(${await evaluate<number>(bora, 'game.self.id')})`);
  await evaluate(ada, 'game.input.yaw=Math.PI;game.input.pitch=0');
  await holdKey(ada, 'KeyW', `game.self.hint===${Hint.give}`, 4000);
  await releaseInBrightZone(ada, POLLING_MS);
  await waitUntil(ada, 'game.self.nectar<0.7', 3000);
  await waitUntil(bora, `game.self.energy>31&&${showsToast('Ada')}`);
});

await step('dance: Bora learns the true direction (within 10°)', async () => {
  const patch = { x: 620, z: 240 };
  await sendDev(ada, { cell: ADAS_CELL, set: { site: { ...patch, sp: 2, q: 9 } } });
  await sendDev(bora, { cell: BORAS_CELL });
  await ada.waitForTimeout(350);
  await ada.keyboard.press('KeyG', { delay: 90 });
  await waitUntil(ada, inMode(Mode.dance));
  await waitUntil(bora, 'game.guide.marks.has("dance")', 12_000);
  const error = await bora.evaluate((danced) => {
    const HIVE_Z = -700;
    const learned = game.guide.marks.get('dance');
    const turn = Math.atan2(learned.x, -(learned.z - HIVE_Z)) - Math.atan2(danced.x, -(danced.z - HIVE_Z));
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * 57.3;
  }, patch);
  assert.ok(error <= 10, `error ${error}°`);
  await ada.keyboard.press('KeyG', { delay: 90 });
  await waitUntil(ada, inMode(Mode.walk));
});

await step('hornet: the sting hits', async () => {
  await sendDev(ada, { tp: [260, 40, -420], set: { heat: 36, energy: 90, hp: 100 } });
  await ada.waitForTimeout(200);
  await ada.evaluate(() => {
    const counters = window as any;
    counters.hits = 0;
    game.input.yaw = 0;
    game.input.pitch = 0;
    game.net.listen('hit', () => counters.hits++);
  });
  await sendDev(ada, { hornet: [0, 0, -2.2], still: 1 });
  await waitUntil(ada, `[...game.net.remotes.values()].some(remote=>remote.net.kind===${Kind.hornet})`);
  await ada.waitForTimeout(300);
  for (let attempt = 0; attempt < 6 && !(await evaluate<number>(ada, 'window.hits')); attempt++) {
    await evaluate(ada, `game.input.touchButtons|=${Button.attack}`);
    await ada.waitForTimeout(110);
    await evaluate(ada, `game.input.touchButtons&=~${Button.attack}`);
    await ada.waitForTimeout(700);
  }
  assert.ok(await evaluate<number>(ada, 'window.hits'), 'no hit');
});

await step('pheromone wheel: opens with T, the message reaches the other player', async () => {
  await sendDev(bora, { tp: [275, 45, -400] });
  await ada.waitForTimeout(300);
  await ada.keyboard.down('KeyT');
  await ada.waitForSelector('.wheel');
  await ada.keyboard.up('KeyT');
  await waitUntil(ada, `!document.querySelector('.wheel')`);
  await ada.keyboard.press('Digit2');
  await waitUntil(bora, showsToast(en.signals.food));
});

await step('lost connection: reconnects by itself, the same life goes on', async () => {
  await sendDev(ada, { cell: ADAS_CELL, set: { age: 7.5, nectar: 0.33 } });
  await waitUntil(ada, 'game.self.age>7.4&&game.self.nectar>0.3');
  await ada.waitForTimeout(300);
  await evaluate(ada, 'game.net.ws.close()');
  await waitUntil(ada, `session.status==='offline'`);
  await waitUntil(ada, `session.status==='online'&&game.self&&game.self.age>7.4&&game.predictor.ready`, 9000);
  assert.ok((await evaluate<number>(ada, 'game.self.nectar')) > 0.3);
});

/** Replaces the clipboard of the page, so the real one of the computer is not touched. */
async function fakeClipboard(page: Page) {
  await page.evaluate(() => {
    // pages on an http address have no clipboard API: the fallback of the game is tried
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    document.execCommand = (command) => {
      (window as any).copiedText = command === 'copy' && (document.activeElement as HTMLInputElement).value;
      return true;
    };
  });
}

await step('pause: Esc, settings, invitation, leaving and continuing in the same place', async () => {
  await ada.waitForTimeout(500);
  await ada.keyboard.press('KeyP');
  await ada.waitForSelector('dialog[open]');
  await dialogButton(ada, en.pause.settings).click();
  await waitUntil(ada, `document.querySelector('dialog h2').textContent===${JSON.stringify(en.pause.settings)}`);
  await dialogButton(ada, en.pause.back).click();

  await fakeClipboard(ada);
  await dialogButton(ada, en.party.open).click();
  await dialogButton(ada, en.party.link).click();
  assert.ok((await evaluate<number>(ada, `document.querySelectorAll('.qr path').length`)) >= 1, 'no QR code');
  await dialogButton(ada, en.pause.copyLink).click();
  const invitation = await evaluate<string>(ada, 'session.inv');
  await waitUntil(
    ada,
    `/with=${invitation}$/.test(window.copiedText)&&${shows('dialog .btn.go', en.pause.linkCopied)}`,
  );
  // back through the window of the party
  await dialogButton(ada, en.pause.back).click();
  await dialogButton(ada, en.party.link).waitFor();
  await dialogButton(ada, en.pause.back).click();

  await ada.locator('dialog .pz-leave', { hasText: en.pause.leave }).click();
  const showsWakeUp = `document.querySelector('.btn.go').textContent===${JSON.stringify(en.menu.wakeUp)}`;
  await waitUntil(ada, `!document.querySelector('#menu').hidden&&${showsWakeUp}`);
  await waitUntil(ada, shows('.m-saved', messagePattern(en.menu.savedBee, { day: 8 })));
  await ada.click('.btn.go');
  await waitUntil(ada, 'game.joined&&game.self&&game.self.age>7.4', 9000);
});

await step('death: Life Card, inheritance and being born again', async () => {
  await ada.waitForTimeout(700);
  await sendDev(ada, { kill: 'hornet' });
  await ada.waitForSelector('.finale .photo', { timeout: 9000 });
  await ada.locator('.trait', { hasText: en.abilities.warm }).first().click();
  await ada.waitForTimeout(900);
  await ada.screenshot({ path: '.shots/e2e-card.png' });
  await ada.click('.finale .btn.go');
  await waitUntil(ada, `!document.querySelector('.finale')&&${inMode(Mode.cell)}`);
  assert.equal(await evaluate<number>(ada, 'session.lives'), 1);
});

if (isBuilt)
  await step('built version: the security policy does not block the game, files are compressed', async () => {
    const html = await (await fetch(gameServerUrl)).text();
    const mainScript = /src="(\/assets\/main-[^"]+)"/.exec(html)![1]!;
    const response = await fetch(gameServerUrl + mainScript, { headers: { 'accept-encoding': 'br' } });
    assert.equal(response.headers.get('content-encoding'), 'br');
    assert.match(html, /property="og:image" content="http:\/\/127/);
    assert.equal((await fetch(`${gameServerUrl}/..%2f..%2fpackage.json`)).status, 403);

    // this page keeps the content security policy, so it is asked with evaluate instead of waitForFunction
    const page = await testGame.browser.newPage({ viewport: { width: 640, height: 360 } });
    const errors = collectErrors(page);
    await page.goto(`${gameServerUrl}/?q=low&auto=Csp`);
    const isPlaying = () =>
      evaluate<boolean>(page, `${PAGE_IS_READY}&&!!window.game&&game.joined&&game.predictor.ready`);
    for (let attempt = 0; attempt < 100 && !(await isPlaying()); attempt++) await page.waitForTimeout(100);
    await page.waitForTimeout(1200);
    assert.ok(await evaluate<boolean>(page, '!!window.game&&game.joined'), 'could not join');
    assert.equal(errors.length, 0, errors.slice(0, 2).join(' | '));
    await page.close();
  });

report.checkConsole(testGame.consoleErrors(/WebSocket|pointer ?lock/i));
await testGame.close();
report.finish();
