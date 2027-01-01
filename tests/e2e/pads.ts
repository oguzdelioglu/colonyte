// Gamepads in the browser, with pads that exist only inside the pages. One player goes from the start screen into the
// second life without keyboard and mouse. Others change their buttons, lose the gamepad, take another device, set up a
// pad that the browser does not know, and connect one to a phone. Silent, opens no window.
// ONLY=story, devices, unknown, phone, start or windows: one of them. SMALL=1: start and windows on the screen of a phone.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { PadPart } from '../../client/src/game/pad-learner.ts';
import { PAD_IDS, VirtualPad } from '../../scripts/virtual-pad.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { HAS_JOINED, hasTask, inMode, PAGE_IS_READY, shows, VEIL_IS_GONE } from './lib/conditions.ts';
import { isMarked, PadPlayer } from './lib/pad-player.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

const MIDDLE_CELL = 17130;
/** Grade of a press that was let go in the bright zone. */
const FINE = 2;
/** Long enough to count as held. */
const LONG_PRESS_MS = 600;
/** The signal that lies to the upper right in the wheel. */
const FOOD_SIGNAL = 1;
const FOOD_DIRECTION = [0.87, -0.5] as const;

const NO_WINDOW = `!document.querySelector('dialog[open]')`;
const usesPad = `document.documentElement.classList.contains('pad')`;
const isPressed = (button: number) => `!!(game.input.buttons&${button})`;
const textOf = (selector: string) => `document.querySelector(${JSON.stringify(selector)})?.textContent??''`;

limitTime(100);
const report = new Report();
const testGame = await TestGame.start();

/** The steps of one player. After a failure the later ones have nothing to build on. */
function stepsOf(name: string, page: Page) {
  let hasFailed = false;
  return async (what: string, action: () => Promise<void>) => {
    if (hasFailed) return;
    hasFailed = true;
    await report.step(
      `${name}: ${what}`,
      async () => {
        await action();
        hasFailed = false;
      },
      () => [page],
    );
  };
}

/** A page with a gamepad that is connected, but has not been touched yet. */
async function openWithPad(screen: Screen, query: string, id: string, options = {}) {
  const page = await testGame.openPage(screen, options);
  page.setDefaultTimeout(9000);
  await VirtualPad.install(page);
  await page.goto(`${testGame.stage.url}/?q=low${query}`, { timeout: 30_000 });
  await waitUntil(page, PAGE_IS_READY, 30_000);
  return new PadPlayer(page, id);
}
async function openInGame(screen: Screen, name: string, id: string) {
  const player = await openWithPad(screen, `&auto=${name}`, id);
  await waitUntil(player.page, `${HAS_JOINED}&&${VEIL_IS_GONE}`, 30_000);
  await sendDev(player.page, { cell: MIDDLE_CELL, set: FIT });
  return player;
}

/** Writes down what the page tells the server. */
const recordOrders = (page: Page) =>
  evaluate(
    page,
    `window.orders=[];{const {net}=game;const send=net.send.bind(net);net.send=m=>{orders.push(m);send(m)}}`,
  );
/** A new ability may be on offer at any time, and then the cross belongs to its cards. */
const putCardsAway = (page: Page) => evaluate(page, 'hud.choice.clear()');
const hasOrdered = (order: string) => `orders.some(({t})=>t==='${order}')`;

async function walkWithStick({ page, pad }: PadPlayer) {
  await waitUntil(page, `${inMode(Mode.walk)}&&${VEIL_IS_GONE}`);
  const [x, y, z] = await evaluate<number[]>(page, '[game.self.x,game.self.y,game.self.z]');
  await pad.push('left', 0, -1);
  await waitUntil(page, `Math.hypot(game.self.x-(${x}),game.self.y-(${y}),game.self.z-(${z}))>1.5`);
  await pad.push('left', 0, 0);
}

// ---- from the start screen into the second life ----

async function liveWithPadOnly(ada: PadPlayer) {
  const { page, pad } = ada;
  const step = stepsOf('pad only', page);

  await step('the first press shows the mark and brings a ready name', async () => {
    assert.equal(await evaluate(page, `document.querySelector('#name').value`), '');
    await ada.plug();
    assert.equal(await evaluate(page, usesPad), false, 'a pad that lies on the table');
    await pad.press(ada.select);
    await waitUntil(page, `${usesPad}&&${isMarked('#menu .btn.go')}`);
    assert.ok(await evaluate(page, `document.querySelector('#name').value.length>1`), 'no name');
    assert.ok(await evaluate(page, 'menu.visible&&!menu.busy'), 'the first press has started the game');
    await waitUntil(page, shows('.pad-help', en.pad.select));
  });

  await step('a name on the keyboard on the screen', async () => {
    await ada.choose('#name');
    await page.waitForSelector('.glass-keys');
    for (let n = 0; n < 16 && (await evaluate(page, `document.querySelector('#name').value`)); n++)
      await pad.press('west');
    await ada.write('Ada B');
    assert.equal(await evaluate(page, `document.querySelector('#name').value`), 'Ada B');
    await pad.press('menu');
    await waitUntil(page, `!document.querySelector('.glass-keys')&&${isMarked('.btn.go')}`);
  });

  await step('settings: the shoulder buttons turn the tabs, left and right move a slider', async () => {
    // the sound as a whole is off during development
    const volume = `input[aria-label="${en.settings.volumeEffects}"]`;
    await ada.choose(`[aria-label="${en.pause.settings}"]`);
    await page.waitForSelector('dialog.sets');
    while (!(await evaluate(page, `document.querySelector('[role=tab][data-k=sound]').ariaSelected==='true'`)))
      await pad.press('r1');
    await ada.markTo(volume);
    const before = await evaluate<string>(page, `document.querySelector('${volume}').value`);
    await pad.hold('dpadLeft', LONG_PRESS_MS);
    const after = await evaluate<string>(page, `document.querySelector('${volume}').value`);
    assert.ok(Number(after) < Number(before) - 0.1, `${before} → ${after}`);
    await pad.press(ada.back);
    await waitUntil(page, `${NO_WINDOW}&&${isMarked(`[aria-label="${en.pause.settings}"]`)}`);
  });

  await step('the menu button begins the life, the tour of the screen shows the buttons', async () => {
    await pad.press('menu');
    await waitUntil(page, HAS_JOINED, 15_000);
    await waitUntil(page, `!!document.querySelector('.tour .greeting')`, 15_000);
    let withPicture = 0;
    for (let round = 0; round < 14 && (await evaluate(page, `!!document.querySelector('.tour')`)); round++) {
      await ada.choose('.tour .go');
      withPicture += await evaluate<number>(page, `document.querySelector('.tour .cap .pg')?1:0`);
    }
    await waitUntil(page, `!document.querySelector('.tour')&&game.input.enabled`);
    assert.ok(withPicture >= 4, `${withPicture} pages with a button`);
    assert.deepEqual(await ada.wrongCaps('pad'), []);
  });

  await step('X chews through the cap, the sticks walk and look around, A takes off', async () => {
    await ada.holdUntil('west', inMode(Mode.walk), 12_000);
    await walkWithStick(ada);
    const yaw = await evaluate<number>(page, 'game.input.yaw');
    await pad.push('right', 0.9, 0);
    await waitUntil(page, `Math.abs(game.input.yaw-(${yaw}))>0.4`);
    await pad.push('right', 0, 0);
    await sendDev(page, { set: FIT });
    await waitUntil(page, `game.self.age>20`);
    await ada.holdUntil('south', inMode(Mode.fly));
  });

  await step('timed work: X is let go in the bright zone', async () => {
    await sendDev(page, { cell: MIDDLE_CELL, duty: 'clean', set: FIT });
    await waitUntil(page, `${hasTask('clean')}&&game.guide.step&&game.guide.step.cell!==undefined`);
    await evaluate(page, `window.grades=[];game.net.listen('work',({q})=>grades.push(q))`);
    for (let attempt = 0; attempt < 5 && !(await evaluate(page, `grades.includes(${FINE})`)); attempt++) {
      // a bot may be faster: then the guide names another cell
      await sendDev(page, { cell: await evaluate<number>(page, 'game.guide.step.cell') });
      const isThere = waitUntil(page, `game.guide.far<3&&game.self.hint===${Hint.clean}`, 1500);
      if (!(await isThere.then(Boolean, () => false))) continue;
      await ada.holdUntil('west', `document.querySelector('.prompt.now')`);
      await waitUntil(page, 'grades.length>0', 3000).catch(() => {});
    }
    assert.ok(await evaluate(page, `grades.includes(${FINE})`), 'no press in the bright zone');
  });

  await step('the cross picks a card while there are some, and has its usual work afterwards', async () => {
    await sendDev(page, { offer: 1 });
    await waitUntil(page, `document.querySelectorAll('.choice.offer .cc').length===3&&hud.choice.isSpread`);
    const title = await evaluate<string>(page, textOf('.choice.offer .cc:nth-child(2) b'));
    await page.waitForTimeout(450);
    await pad.press('dpadUp');
    await waitUntil(page, `!document.querySelector('.choice.offer:not([hidden])')`);
    await waitUntil(page, `${textOf('.duty h2')}===${JSON.stringify(title)}`);
    await putCardsAway(page);
    assert.equal(await evaluate(page, 'game.visionOn'), false);
    await pad.press('dpadUp');
    assert.equal(await evaluate(page, 'game.visionOn'), true);
    await pad.press('dpadUp');
    assert.equal(await evaluate(page, 'game.visionOn'), false);
  });

  await step('map with a short press, league with a long one; another task', async () => {
    await pad.press('view');
    await waitUntil(page, 'hud.isMapOpen');
    await pad.press('east');
    await waitUntil(page, '!hud.isMapOpen');
    await pad.hold('view', LONG_PRESS_MS);
    await waitUntil(page, 'hud.isBoardOpen&&!hud.isMapOpen');
    const openPeriod = `document.querySelector('.board [role=radio][aria-checked=true]').dataset.key`;
    assert.equal(await evaluate(page, openPeriod), 'week');
    await pad.press('r1');
    await waitUntil(page, `${openPeriod}==='all'`);
    await pad.press('l1');
    await waitUntil(page, `${openPeriod}==='week'`);
    await pad.press('view');
    await waitUntil(page, '!hud.isBoardOpen');
    const task = await evaluate<string>(page, 'game.guide.duty.k');
    await pad.hold('dpadRight', LONG_PRESS_MS);
    await waitUntil(page, `game.guide.duty.k!==${JSON.stringify(task)}`, 6000);
  });

  await step('the wheel stays open after a short press, the right stick aims, A sends', async () => {
    await recordOrders(page);
    await putCardsAway(page);
    await pad.press('dpadLeft');
    await page.waitForSelector('.wheel.stays');
    await pad.push('right', ...FOOD_DIRECTION);
    await waitUntil(page, `document.querySelectorAll('.wheel button')[${FOOD_SIGNAL}].classList.contains('on')`);
    await pad.push('right', 0, 0);
    await pad.press(ada.select);
    await waitUntil(page, `!document.querySelector('.wheel')`);
    assert.deepEqual(await evaluate(page, `orders.filter(({t})=>t==='sig').map(({k})=>k)`), [FOOD_SIGNAL]);
  });

  await step('chat: from the pause menu, with the keyboard on the screen', async () => {
    await pad.press('menu');
    await page.waitForSelector('dialog.pause');
    await ada.choose('.pz-tile[data-tile=chat]');
    await waitUntil(page, `hud.chat.isOpen&&${isMarked('.ch-write input')}`);
    await page.waitForTimeout(300);
    await pad.press(ada.select);
    await page.waitForSelector('.glass-keys');
    await ada.write('hi all');
    await pad.press('menu');
    await waitUntil(page, `!hud.chat.isOpen&&game.chat.lines.some(({m,me})=>me&&m==='Hi all')`);
    await waitUntil(page, 'game.input.enabled');
  });

  await step('the guide opens in a window, with the buttons of this pad', async () => {
    await pad.press('menu');
    await page.waitForSelector('dialog.pause');
    await ada.choose('a.pz-tile');
    const guide = `document.querySelector('.guide-window iframe')?.contentDocument`;
    await waitUntil(page, `${guide}?.documentElement.classList.contains('in-game')`, 15_000);
    assert.ok(await evaluate(page, `${guide}.querySelectorAll('[data-k] .pg.xbox').length>10`), 'no pictures');
    await pad.press('r1', 'r1');
    await waitUntil(page, `document.querySelector('.guide-window iframe').contentWindow.scrollY>200`);
    await pad.press(ada.back);
    await waitUntil(page, `!!document.querySelector('dialog.pause')&&${isMarked('a.pz-tile')}`);
    await pad.press(ada.back);
    await waitUntil(page, `${NO_WINDOW}&&game.input.enabled`);
  });

  await step('wounded: X calls for help, B is held to give up', async () => {
    await sendDev(page, { hurt: 500 });
    await waitUntil(page, `${inMode(Mode.down)}&&game.self.hp<=0`);
    assert.ok(await evaluate(page, 'window.rumbles>0'), 'no vibration');
    assert.deepEqual(await ada.wrongCaps('pad'), []);
    await pad.press('west');
    await waitUntil(page, hasOrdered('help'));
    await pad.press('east');
    assert.ok(!(await evaluate(page, hasOrdered('giveup'))), 'a short press gives up');
    await ada.holdUntil('east', hasOrdered('giveup'), 3000);
  });

  await step('the second life begins with one press', async () => {
    await page.waitForSelector('.finale .photo', { timeout: 9000 });
    await waitUntil(page, isMarked('.finale .btn.go'));
    await pad.press(ada.select);
    assert.ok(await evaluate(page, `!!document.querySelector('.finale')`), 'a press of the game begins the next life');
    await page.waitForTimeout(900);
    await ada.markTo('.finale .trait:nth-child(2)');
    await pad.press(ada.select);
    await waitUntil(page, `document.querySelector('.finale .trait:nth-child(2)').ariaChecked==='true'`);
    await ada.choose('.finale .btn.go');
    await waitUntil(
      page,
      `!document.querySelector('.finale')&&game.self.hp===100&&game.self.age<1&&game.input.enabled`,
    );
    assert.equal(await evaluate(page, 'session.lives'), 1);
    // whoever knows the lessons begins on their feet
    await walkWithStick(ada);
  });
}

// ---- changing buttons and devices ----

async function changeDevices(bora: PadPlayer) {
  const { page, pad } = bora;
  const step = stepsOf('devices', page);

  await step('the texts follow the device that was used last', async () => {
    await bora.plug();
    assert.deepEqual(await bora.wrongCaps('keys'), []);
    await pad.press('l1');
    assert.deepEqual(await bora.wrongCaps('pad'), []);
    await waitUntil(page, `!!document.querySelector('.cap .pg.switch')`);
    await page.keyboard.press('KeyW');
    assert.deepEqual(await bora.wrongCaps('keys'), []);
    assert.equal(await evaluate(page, usesPad), false);
    await pad.push('left', 0, -1);
    await waitUntil(page, usesPad);
    await pad.push('left', 0, 0);
  });

  await step('two buttons change places, and the game follows', async () => {
    const button = (usual: string) => `.pad-bind[data-key=${usual}]`;
    await pad.press('menu');
    await page.waitForSelector('dialog.pause');
    await bora.choose('.pz-tile[data-tile=keys]');
    await page.waitForSelector('dialog.controls-window');
    await bora.choose('.controls-window .btn');
    await page.waitForSelector(button('west'));
    // a switch at the edge is the next one below the tabs, not the large button at the bottom
    await bora.markTo('[role=tab][data-k=control]');
    await pad.press('dpadDown');
    assert.ok(await evaluate(page, isMarked('.sbody .sw')), 'the rows were passed over');
    await bora.choose(button('west'));
    await waitUntil(page, `document.querySelector('${button('west')}').classList.contains('wait')`);
    await pad.press('north');
    await waitUntil(
      page,
      `!!document.querySelector('${button('west')} .north')&&!!document.querySelector('${button('north')} .west')`,
    );
    await pad.press(bora.back);
    await page.waitForSelector('dialog.pause');
    await pad.press(bora.back);
    await waitUntil(page, `${NO_WINDOW}&&game.input.enabled`);
    await pad.set('north', 1);
    await waitUntil(page, isPressed(Button.use));
    await pad.set('north', 0);
    await waitUntil(page, `!${isPressed(Button.use)}`);
  });

  await step('a gamepad that is switched off opens the pause menu, and is welcome again', async () => {
    await pad.set('r1', 1);
    await waitUntil(page, isPressed(Button.sprint));
    await pad.unplug();
    await page.waitForSelector('dialog.pause .pz-lost');
    assert.equal(await evaluate(page, isPressed(Button.sprint)), false, 'a button stays pressed');
    await bora.plug();
    await pad.press('dpadDown');
    await waitUntil(page, `document.querySelector('.pz-lost').hidden`);
    await pad.press(bora.back);
    await waitUntil(page, `${NO_WINDOW}&&game.input.enabled`);
  });
}

// ---- a gamepad that the browser does not know ----

/** Another order of the buttons, the cross as one axis, and the right stick on other axes. */
const ODD_BUTTONS: Partial<Record<PadPart, number>> = {
  north: 0,
  east: 1,
  south: 2,
  west: 3,
  l1: 4,
  r1: 5,
  l2: 6,
  r2: 7,
  view: 8,
  menu: 9,
  l3: 10,
  r3: 11,
};
const CROSS_AXIS = 9;
/** What the axis of the cross reports at rest: more than its end. */
const CROSS_AT_REST = 3.286;
const ODD_AXES: Partial<Record<PadPart, readonly [axis: number, value: number]>> = {
  dpadUp: [CROSS_AXIS, -1],
  dpadRight: [CROSS_AXIS, -0.429],
  dpadDown: [CROSS_AXIS, 0.143],
  dpadLeft: [CROSS_AXIS, 0.714],
  leftX: [0, 1],
  leftY: [1, 1],
  rightX: [2, 1],
  rightY: [5, 1],
};
const PARTS_OF_THE_PAD = 20;

async function setUpUnknownPad({ page, pad }: PadPlayer) {
  const step = stepsOf('unknown pad', page);
  const pressOdd = async (part: PadPart) => {
    const [axis, value] = ODD_AXES[part] ?? [];
    if (axis === undefined) {
      await pad.set(ODD_BUTTONS[part]!, 1);
      await pad.waitFrames(6);
      await pad.set(ODD_BUTTONS[part]!, 0);
      return;
    }
    await pad.setAxis(axis, value!);
    await pad.waitFrames(12);
    await pad.setAxis(axis, axis === CROSS_AXIS ? CROSS_AT_REST : 0);
  };
  const axes = Array.from({ length: CROSS_AXIS + 1 }, (_, axis) => (axis === CROSS_AXIS ? CROSS_AT_REST : 0));

  await step('the player shows every button once', async () => {
    await pad.plug(PAD_IDS.unknown, { mapping: '', buttons: 12, axes });
    await page.keyboard.press('KeyP');
    await page.locator('.pz-tile[data-tile=gear]').click();
    await page.locator('[role=tab][data-k=control]').click();
    await waitUntil(page, shows('.pads', en.pad.isUnknown));
    await page.locator('.set-up .btn').click();
    await page.waitForSelector('.set-up-pad');
    // the browser tells of a pad only after its first press
    await waitUntil(page, shows('.su-task', en.pad.none));
    await pressOdd('north');
    for (let n = 0; n < PARTS_OF_THE_PAD; n++) {
      // the pad has to rest before the next part counts
      await waitUntil(
        page,
        `Number(document.querySelector('.su-bar').style.getPropertyValue('--v'))>=${n / PARTS_OF_THE_PAD - 0.01}`,
      );
      const place = await evaluate<string>(page, textOf('.su-part'));
      const part = (Object.keys(en.padPlaces) as PadPart[]).find((name) => en.padPlaces[name] === place);
      assert.ok(part, `nothing is asked for: ${place}`);
      await pad.waitFrames(8);
      await pressOdd(part);
    }
    await waitUntil(page, shows('.su-task', en.pad.setUpDone));
  });

  await step('now every button does what the game shows', async () => {
    await waitUntil(page, `!!document.querySelector('dialog.sets')&&!${shows('.pads', en.pad.isUnknown)}`);
    await pad.waitFrames(20);
    await pressOdd('leftY');
    await waitUntil(page, usesPad);
    for (const window of ['dialog.sets', 'dialog.pause']) {
      await page.waitForSelector(window);
      await page.waitForTimeout(300);
      await pressOdd('east');
      await waitUntil(page, `!document.querySelector('${window}')`);
    }
    await waitUntil(page, 'game.input.enabled');
    await pressOdd('dpadUp');
    await waitUntil(page, 'game.visionOn');
    await pad.set(ODD_BUTTONS.west!, 1);
    await waitUntil(page, isPressed(Button.use));
    await pad.set(ODD_BUTTONS.west!, 0);
    await pad.setAxis(5, 1);
    await waitUntil(page, 'game.input.pad.lookY>0.5');
    await pad.setAxis(5, 0);
  });
}

// ---- every button of every window ----

async function visitStartScreen(elif: PadPlayer) {
  const { page, pad } = elif;
  const step = stepsOf('start screen', page);
  await elif.plug();
  await pad.press('l1');

  await step('the mark reaches every button', async () => {
    assert.ok((await elif.visitAll()) >= 9);
  });
  await step('and every button of the league and of the code from another device', async () => {
    for (const [button, least] of [
      ['.m-chip', 3],
      ['.m-foot button', 2],
    ] as const) {
      if (!(await evaluate(page, `document.querySelector('${button}').getClientRects().length`))) continue;
      await elif.choose(button);
      await page.waitForSelector('dialog[open]');
      assert.ok((await elif.visitAll()) >= least, button);
      await pad.press(elif.back);
      await waitUntil(page, NO_WINDOW);
    }
  });
}

async function visitWindows(fatma: PadPlayer) {
  const { page, pad } = fatma;
  const step = stepsOf('windows', page);
  await fatma.plug();
  await pad.press('l1');
  await pad.press('menu');
  await page.waitForSelector('dialog.pause');

  await step('the mark reaches every button of the pause menu', async () => {
    assert.ok((await fatma.visitAll()) >= 10);
  });
  await step('and of the windows behind it', async () => {
    for (const tile of ['friend', 'keys', 'key']) {
      await fatma.choose(`.pz-tile[data-tile=${tile}]`);
      await page.waitForSelector('dialog[open]:not(.pause)');
      assert.ok((await fatma.visitAll()) >= 2, tile);
      await pad.press(fatma.back);
      await page.waitForSelector('dialog.pause');
    }
  });
  await step('and of all settings', async () => {
    await fatma.choose('.pz-tile[data-tile=gear]');
    await page.waitForSelector('dialog.sets');
    for (let tab = 0; tab < 5; tab++) {
      assert.ok((await fatma.visitAll()) >= 9, `tab ${tab}`);
      await pad.press('r1');
    }
  });
}

// ---- a phone in a holder with buttons ----

async function usePadOnPhone(derya: PadPlayer) {
  const { page, pad } = derya;
  const hasTouchButtons = `!document.querySelector('#touch').hidden`;
  await stepsOf('phone', page)('the gamepad takes the touch buttons away, a finger brings them back', async () => {
    await derya.plug();
    assert.ok(await evaluate(page, hasTouchButtons));
    assert.deepEqual(await derya.wrongCaps('touch'), []);
    await pad.press('l1');
    await waitUntil(page, `${usesPad}&&!${hasTouchButtons}`);
    assert.ok(await evaluate(page, `document.documentElement.classList.contains('phone')`), 'the layout has changed');
    assert.deepEqual(await derya.wrongCaps('pad'), []);
    await pad.press('menu');
    await page.waitForSelector('dialog.pause');
    await pad.press(derya.back);
    await waitUntil(page, NO_WINDOW);
    await page.touchscreen.tap(200, 300);
    await waitUntil(page, `!${usesPad}&&${hasTouchButtons}`);
    assert.deepEqual(await derya.wrongCaps('touch'), []);
  });
}

const screen = process.env.SMALL ? PHONE : DESKTOP;
const stories: Record<string, () => Promise<void>> = {
  story: async () => liveWithPadOnly(await openWithPad(DESKTOP, '', PAD_IDS.xbox, { hasTour: true })),
  devices: async () => changeDevices(await openInGame(DESKTOP, 'Bora', PAD_IDS.switch)),
  unknown: async () => setUpUnknownPad(await openInGame(DESKTOP, 'Cem', PAD_IDS.unknown)),
  start: async () => visitStartScreen(await openWithPad(screen, '', PAD_IDS.xbox)),
  windows: async () => visitWindows(await openInGame(screen, 'Fatma', PAD_IDS.playstation)),
  phone: async () => usePadOnPhone(await openInGame(PHONE, 'Derya', PAD_IDS.playstation)),
};
const { ONLY } = process.env;
await Promise.all(ONLY ? [stories[ONLY]!()] : Object.values(stories).map((run) => run()));

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
