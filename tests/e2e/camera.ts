// Camera control: mouse, wheel, touch and settings, tried with real browser events. Silent.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { wrapPi } from '../../client/src/engine/math.ts';
import { Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { inMode } from './lib/conditions.ts';
import { connectFingers, type Finger } from './lib/fingers.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, hoverAboveMeadow, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

const MIDDLE_CELL = 17130;

declare const game: any;

limitTime(90);
mkdirSync('.shots', { recursive: true });
const report = new Report();
const testGame = await TestGame.start();

async function openHoveringPlayer(screen: Screen) {
  const page = await testGame.openPlayer(screen);
  await hoverAboveMeadow(page);
  await page.waitForTimeout(700);
  return page;
}
const [desktop, phone] = await Promise.all([openHoveringPlayer(DESKTOP), openHoveringPlayer(PHONE)]);

const readReach = (page: Page) => evaluate<number>(page, 'game.cam.reach');
const readYaw = (page: Page) => evaluate<number>(page, 'game.input.yaw');
const measureCameraDistance = () =>
  desktop.evaluate(() => {
    const camera = game.cam.cam.pos;
    const bee = game.predictor.view;
    return Math.hypot(camera.x - bee.x, camera.y - bee.y, camera.z - bee.z);
  });
const refusePointerLock = () =>
  evaluate(desktop, `game.canvas.requestPointerLock=()=>Promise.reject(new Error('not allowed'))`);
const assertTurned = (turn: number, expected: number, tolerance: number) =>
  assert.ok(Math.abs(turn - expected) < tolerance, `turned by ${turn.toFixed(3)}`);

await report.step('wheel: moves away, moves closer, stops at the limits, is remembered', async () => {
  await desktop.mouse.move(480, 200);
  const near = await measureCameraDistance();
  await desktop.mouse.wheel(0, 120);
  await desktop.mouse.wheel(0, 120);
  await waitUntil(desktop, 'game.cam.reach>1.3');
  await desktop.waitForTimeout(900);
  const far = await measureCameraDistance();
  assert.ok(far > near * 1.15, `${near.toFixed(2)} → ${far.toFixed(2)}`);
  for (let i = 0; i < 8; i++) await desktop.mouse.wheel(0, -240);
  await waitUntil(desktop, 'game.cam.reach<=0.5501');
  for (let i = 0; i < 11; i++) await desktop.mouse.wheel(0, 240);
  await waitUntil(desktop, 'game.cam.reach>=1.8999');
  const storedDistance = await desktop.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.includes('settings'))!;
    return JSON.parse(localStorage.getItem(key)!).dist as number;
  });
  assert.equal(storedDistance, 1.9);
});

await report.step('without pointer lock, holding the button and dragging looks around', async () => {
  await refusePointerLock();
  const start = await readYaw(desktop);
  await desktop.mouse.move(400, 300);
  await desktop.mouse.down();
  await desktop.mouse.move(500, 300, { steps: 5 });
  await desktop.mouse.up();
  const end = await readYaw(desktop);
  assertTurned(start - end, 0.23, 0.03);
  await desktop.mouse.move(600, 300, { steps: 3 });
  assert.equal(await readYaw(desktop), end);
  await evaluate(desktop, 'delete game.canvas.requestPointerLock');
});

await report.step(
  'if the lock is never allowed, the free mouse looks too, the edge keeps turning, a click attacks',
  async () => {
    await refusePointerLock();
    await desktop.mouse.move(480, 300);
    for (let i = 0; i < 2; i++) {
      await desktop.mouse.down();
      await desktop.mouse.up();
    }
    await waitUntil(desktop, 'game.input.free', 5000);
    const start = await readYaw(desktop);
    await desktop.mouse.move(580, 300, { steps: 5 });
    assertTurned(start - (await readYaw(desktop)), 0.23, 0.03);

    await desktop.mouse.move(955, 300, { steps: 6 });
    const atEdge = await readYaw(desktop);
    await desktop.waitForTimeout(500);
    const later = await readYaw(desktop);
    const turned = Math.atan2(Math.sin(atEdge - later), Math.cos(atEdge - later));
    assert.ok(turned > 0.3, `turned by ${turned.toFixed(3)} at the edge`);

    await desktop.mouse.move(480, 300);
    await desktop.mouse.down();
    await desktop.waitForTimeout(80);
    assert.ok((await evaluate<number>(desktop, 'game.input.buttons')) & Button.attack, 'the click did not attack');
    await desktop.mouse.up();
    await evaluate(desktop, 'delete game.canvas.requestPointerLock;game.input.free=false');
  },
);

await report.step('a finger that slips on the wheel while looking does not change the distance', async () => {
  const start = await readReach(desktop);
  /** Small wheel events; `lookT` is the time since the last look movement. */
  const scrollGently = `game.canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:-6,cancelable:true}))`;
  for (let i = 0; i < 12; i++) await evaluate(desktop, `(()=>{game.input.secondsSinceLook=0;${scrollGently}})()`);
  assert.equal(await readReach(desktop), start);
  await evaluate(desktop, 'game.input.secondsSinceLook=9');
  for (let i = 0; i < 12; i++) await evaluate(desktop, scrollGently);
  assert.ok((await readReach(desktop)) < start, 'scrolling on purpose did not move closer');
});

await report.step('a false big jump under pointer lock does not throw the view around', async () => {
  await desktop.mouse.click(480, 270);
  await waitUntil(desktop, 'game.input.locked', 3000);
  await desktop.waitForTimeout(80);
  const { jump, fastTurn } = await desktop.evaluate(() => {
    const { input } = game;
    const moveMouse = (movementX: number, movementY: number) =>
      document.dispatchEvent(new MouseEvent('mousemove', { movementX, movementY, bubbles: true }));
    for (let i = 0; i < 8; i++) moveMouse(6, 0);
    const beforeJump: number = input.yaw;
    moveMouse(1400, -900);
    const afterJump: number = input.yaw;
    for (let i = 0; i < 4; i++) moveMouse(40 + i * 40, 0);
    return { jump: beforeJump - afterJump, fastTurn: afterJump - input.yaw };
  });
  // The yaw itself wraps around, so its differences have to wrap too.
  assert.ok(Math.abs(wrapPi(jump)) < 1e-9, `jumped by ${jump}`);
  assert.ok(wrapPi(fastTurn) > 0.8, `fast movement was filtered too: ${fastTurn}`);
});

await report.step('settings: distance and field of view are applied at once', async () => {
  const { settings } = en;
  const setSliderFully = (label: string, value: number) =>
    desktop
      .getByLabel(label)
      .first()
      .evaluate((slider, newValue) => {
        (slider as HTMLInputElement).value = String(newValue);
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        slider.dispatchEvent(new Event('change', { bubbles: true }));
      }, value);
  await desktop.keyboard.press('KeyP');
  await desktop.getByText(en.pause.settings, { exact: true }).first().click();
  assert.ok(await desktop.getByRole('tab', { name: settings.tabCamera }).isVisible());
  await setSliderFully(settings.distance, 1);
  await setSliderFully(settings.fieldOfView, 1.2);
  await waitUntil(desktop, 'Math.abs(game.cam.reach-1)<.03&&Math.abs(game.cam.wide-1.2)<.03');
  await desktop.screenshot({ path: '.shots/camera-settings.png' });
  await setSliderFully(settings.fieldOfView, 1);
  await desktop.keyboard.press('Escape');
  await desktop.keyboard.press('Escape');
  await waitUntil(desktop, 'game.input.enabled', 4000);
});

await report.step(
  'walking around: the view turns only as the player turns it, the bee is in the picture unless the player looks away',
  async () => {
    await sendDev(desktop, { cell: MIDDLE_CELL });
    await waitUntil(desktop, inMode(Mode.walk));
    await desktop.waitForTimeout(500);
    await desktop.evaluate(() => {
      const NOT_VISIBLE = 9;
      const { input, predictor, cam } = game;
      /** Per frame: distance of the bee from the middle of the picture, 1 is the edge. */
      const beeOffsets: number[] = [];
      (window as any).beeOffsets = beeOffsets;
      (window as any).ownTurn = 0;
      let last = { yaw: input.yaw, pitch: input.pitch };
      let own = { yaw: 0, pitch: 0 };
      input.enabled = true;
      let time = 0;
      game.onFrame = (dt: number) => {
        time += dt;
        // At the wall of wax the view stops: taking back what the player has just turned is not a turn of its own.
        const turnBeyond = (turn: number, player: number) =>
          Math.max(0, Math.abs(turn) - (turn * player < 0 ? Math.abs(player) : 0));
        const turned =
          turnBeyond(Math.sin(input.yaw - last.yaw), own.yaw) + turnBeyond(input.pitch - last.pitch, own.pitch);
        if (time > 0.5) (window as any).ownTurn += turned;
        own = { yaw: 1.6 * dt, pitch: 1.5 * Math.cos(time * 1.3) * dt };
        input.yaw += own.yaw;
        input.pitch += own.pitch;
        last = { yaw: input.yaw, pitch: input.pitch };
        const place = cam.cam.project(predictor.view.x, predictor.view.y, predictor.view.z, 2, 2);
        const offset = place ? Math.max(Math.abs(place[0] - 1), Math.abs(place[1] - 1)) : NOT_VISIBLE;
        beeOffsets.push(cam.hide || cam.lookingAway > 0 ? 0 : offset);
      };
    });
    await desktop.keyboard.down('KeyW');
    await desktop.waitForTimeout(4000);
    await desktop.keyboard.up('KeyW');
    const offsets = await evaluate<number[]>(desktop, '(game.onFrame=()=>{},window.beeOffsets)');
    const outside = offsets.filter((offset) => offset > 0.97).length;
    assert.ok(offsets.length > 60, `only ${offsets.length} frames`);
    const ownTurn = await evaluate<number>(desktop, 'window.ownTurn');
    assert.ok(ownTurn < 0.05, `the camera turned by itself: ${ownTurn}`);
    assert.ok(outside <= offsets.length * 0.02, `out of the picture in ${outside} of ${offsets.length} frames`);
  },
);

const fingers = await connectFingers(phone);

await report.step('two fingers: spreading moves closer, letting go does not throw the view around', async () => {
  const startReach = await readReach(phone);
  await fingers.press({ id: 1, x: 280, y: 380 });
  await fingers.press({ id: 1, x: 280, y: 380 }, { id: 2, x: 320, y: 420 });
  for (let i = 1; i <= 6; i++)
    await fingers.move({ id: 1, x: 280 - i * 5, y: 380 - i * 5 }, { id: 2, x: 320 + i * 5, y: 420 + i * 5 });
  const endReach = await readReach(phone);
  assert.ok(endReach < startReach * 0.75, `${startReach} → ${endReach}`);
  const beforeLift = await readYaw(phone);
  await fingers.lift({ id: 2, x: 350, y: 450 });
  await fingers.move({ id: 2, x: 351, y: 450 });
  const turned = Math.abs(beforeLift - (await readYaw(phone)));
  assert.ok(turned < 0.05, `turned by ${turned.toFixed(3)}`);
  await fingers.lift();
});

await report.step('one finger looks around; the stick alone turns too', async () => {
  // the bee may have come down on an upright stem, where the stick walks without turning the view
  await hoverAboveMeadow(phone);
  const start = await readYaw(phone);
  await fingers.press({ id: 1, x: 250, y: 300 });
  for (let i = 1; i <= 5; i++) await fingers.move({ id: 1, x: 250 + i * 10, y: 300 });
  await fingers.lift();
  const afterFinger = await readYaw(phone);
  assertTurned(start - afterFinger, 0.31, 0.04);
  await fingers.press({ id: 1, x: 80, y: 600 });
  await fingers.move({ id: 1, x: 130, y: 600 });
  // a busy machine draws fewer frames, and with them the view turns later
  let stickTurn = 0;
  for (let i = 0; i < 20 && stickTurn <= 0.4; i++) {
    await phone.waitForTimeout(250);
    stickTurn = wrapPi(afterFinger - (await readYaw(phone)));
  }
  await fingers.lift();
  assert.ok(stickTurn > 0.4, `turned by ${stickTurn.toFixed(3)} with the stick`);
  await phone.screenshot({ path: '.shots/camera-phone.png' });
});

/** Sends touches with chosen numbers. `all`: every finger on the screen, `changed`: the ones the event is about. */
const touch = (type: string, all: Finger[], changed: Finger[]) =>
  phone.evaluate(
    ([eventType, onScreen, news]) => {
      const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
      const create = ({ id, x, y }: { id: number; x: number; y: number }) =>
        new Touch({ identifier: id, target: canvas, clientX: x, clientY: y });
      const touches = onScreen.map(create);
      const changedTouches = news.map(create);
      canvas.dispatchEvent(new TouchEvent(eventType, { touches, changedTouches, bubbles: true, cancelable: true }));
    },
    [type, all, changed] as const,
  );
const isWalking = () => evaluate<boolean>(phone, 'new Promise(done=>setTimeout(()=>done(game.input.forward>0.8),120))');

await report.step(
  'the stick works with negative finger numbers, and after a finger that was never lifted',
  async () => {
    const lost = { id: -1204, x: 90, y: 600 };
    await touch('touchstart', [lost], [lost]);
    await touch('touchmove', [{ ...lost, y: 540 }], [{ ...lost, y: 540 }]);
    assert.equal(await isWalking(), true, 'a negative number');
    // no touchend: the phone has shown something else meanwhile
    const next = { id: -1207, x: 170, y: 620 };
    await touch('touchstart', [next], [next]);
    assert.equal(await isWalking(), false, 'the lost finger still steers');
    await touch('touchmove', [{ ...next, y: 550 }], [{ ...next, y: 550 }]);
    assert.equal(await isWalking(), true, 'the next finger');
    await evaluate(phone, `dispatchEvent(new Event('blur'))`);
    assert.equal(await isWalking(), false, 'another app');
  },
);

await report.step('upright, a finger that slides over a button near the thumb steers, a tap presses it', async () => {
  const eye = (await phone.locator('.tb.thumb').nth(1).boundingBox())!;
  const x = eye.x + eye.width / 2;
  const y = eye.y + eye.height / 2;
  const vision = () => evaluate<boolean>(phone, 'game.visionOn');
  const before = await vision();
  await fingers.press({ id: 1, x, y });
  await fingers.move({ id: 1, x, y: y - 20 });
  await fingers.move({ id: 1, x, y: y - 56 });
  assert.equal(await isWalking(), true);
  await fingers.lift();
  assert.equal(await isWalking(), false);
  assert.equal(await vision(), before);
  await phone.touchscreen.tap(x, y);
  assert.equal(await vision(), !before);
  await phone.touchscreen.tap(x, y);
});

await report.step('a finger that came down too early steers as soon as the game is ready', async () => {
  await evaluate(phone, 'game.input.enabled=false');
  const early = { id: 7, x: 90, y: 600 };
  await touch('touchstart', [early], [early]);
  await evaluate(phone, 'game.input.enabled=true');
  await touch('touchmove', [early], [early]);
  await touch('touchmove', [{ ...early, y: 530 }], [{ ...early, y: 530 }]);
  assert.equal(await isWalking(), true);
  await touch('touchend', [], [early]);
  assert.equal(await isWalking(), false);
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
