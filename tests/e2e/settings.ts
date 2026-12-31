// Settings window: every tab opens, every setting is really applied, keys can be changed, a broken store does not break
// the game, and the game speaks the language of the browser or the chosen one. Silent.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import type { Locator, Page } from 'playwright-core';
import { LANGUAGES } from '../../client/src/i18n/languages.ts';
import { PAGE_IS_READY } from './lib/conditions.ts';
import { connectFingers } from './lib/fingers.ts';
import { evaluate, setSlider, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, hoverAboveMeadow, type PlayerOptions, type Screen, TestGame } from './lib/test-game.ts';
import { en, escapeRegExp, TURKISH, tr } from './lib/texts.ts';

const { settings, controls } = en;
const TABS = [settings.tabCamera, settings.tabGraphics, settings.tabControls, settings.tabSound, settings.tabInterface];

/** Values out of range and of the wrong type. */
const BROKEN_SETTINGS =
  '{"dist":99,"fov":"x","shake":3,"keys":["a"],"vol":-4,"quality":"ultra","height":null,"hud":1e9}';
/** Stores the broken settings before the first load only, so that a reload keeps what the game wrote. */
const STORE_BROKEN_SETTINGS = `if(!sessionStorage.s){sessionStorage.s=1;localStorage.setItem('colonyte.settings',${JSON.stringify(BROKEN_SETTINGS)});localStorage.setItem('colonyte.cam','2')}`;

declare const game: any;

limitTime(110);
mkdirSync('.shots', { recursive: true });
const report = new Report();
const testGame = await TestGame.start();

async function openHoveringPlayer(screen: Screen, options: PlayerOptions) {
  const page = await testGame.openPlayer(screen, options);
  await hoverAboveMeadow(page);
  return page;
}
const [desktop, portrait, landscape] = await Promise.all([
  openHoveringPlayer({ width: 1280, height: 720 }, { quality: 'mid', initScript: STORE_BROKEN_SETTINGS }),
  openHoveringPlayer({ width: 390, height: 844, touch: true, density: 2 }, { quality: 'low' }),
  openHoveringPlayer({ width: 844, height: 390, touch: true, density: 2 }, { quality: 'low' }),
]);

/** A mouse click on a touch page would switch the game to the desktop controls, so there it is a tap. */
const press = (page: Page, target: Locator) =>
  page === desktop ? target.click({ timeout: 6000 }) : target.tap({ timeout: 6000 });
const openTab = (page: Page, name: string) => press(page, page.getByRole('tab', { name }));
const toggle = (page: Page, name: string) => press(page, page.getByRole('switch', { name, exact: true }));
const resetTab = () => desktop.getByRole('button', { name: settings.reset }).click();
const takePicture = (page: Page, name: string) => page.screenshot({ path: `.shots/settings-${name}.png` });

async function openSettings(page: Page) {
  if (page === desktop) await page.keyboard.press('KeyP');
  else
    await page.evaluate((pause) => {
      const button = document.querySelector(`#touch .tb.sm[aria-label="${pause}"]`)!;
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    }, controls.pause);
  await press(page, page.getByText(en.pause.settings, { exact: true }).first());
}

/** How far the settings window is wider than its place, how far it hangs out below, and how many rows it shows. */
const measureWindow = (page: Page) =>
  page.evaluate(() => {
    const sheet = document.querySelector('.sheet')!;
    const body = sheet.querySelector('.sbody')!;
    const foot = sheet.querySelector('.sfoot')!.getBoundingClientRect();
    return {
      sheetOverflow: sheet.scrollWidth - sheet.clientWidth,
      bodyOverflow: body.scrollWidth - body.clientWidth,
      belowScreen: foot.bottom - innerHeight,
      rows: body.childElementCount,
    };
  });

await report.step('broken store: values out of range or of the wrong type are sorted out', async () => {
  assert.deepEqual(await evaluate(desktop, '[game.cam.reach,game.cam.wide,game.shakeOn,game.cam.high]'), [
    1.9,
    1,
    true,
    0,
  ]);
  const displaySize = `getComputedStyle(document.documentElement).getPropertyValue('--hz').trim()`;
  assert.equal(await evaluate(desktop, displaySize), '1.35');
});

await report.step('the five tabs open without overflowing', async () => {
  const screens = [
    [desktop, 'desktop'],
    [portrait, 'portrait'],
    [landscape, 'landscape'],
  ] as const;
  await Promise.all(screens.map(([page]) => openSettings(page)));
  for (const tab of TABS) {
    await Promise.all(
      screens.map(async ([page, screenName]) => {
        await openTab(page, tab);
        await page.waitForTimeout(250);
        const { sheetOverflow, bodyOverflow, belowScreen, rows } = await measureWindow(page);
        assert.ok(
          sheetOverflow <= 1 && bodyOverflow <= 1 && belowScreen <= 0 && rows > 3,
          `${screenName} ${tab} ${[sheetOverflow, bodyOverflow, belowScreen, rows]}`,
        );
        await takePicture(page, `${screenName}-${tab.toLowerCase()}`);
      }),
    );
  }
});

await report.step('camera: every slider is applied at once', async () => {
  await openTab(desktop, settings.tabCamera);
  await resetTab();
  assert.equal(await evaluate(desktop, 'game.cam.reach'), 1);
  /** Place of the bee on the screen, 0..1 from the left and from the top. */
  const findBee = () =>
    desktop.evaluate(() => {
      const { view, predictor } = game;
      const [x, y] = game.project(predictor.view.x, predictor.view.y, predictor.view.z);
      return { x: x / view.w, y: y / view.h } as { x: number; y: number };
    });
  await evaluate(desktop, 'game.input.pitch=-.12');
  await desktop.waitForTimeout(900);
  const before = await findBee();
  await setSlider(desktop, settings.shoulder, 1);
  await setSlider(desktop, settings.height, 1);
  // the camera glides to its new place, on a busy computer more slowly
  let after = before;
  for (let i = 0; i < 12 && Math.abs(after.x - before.x) < 0.12; i++) {
    await desktop.waitForTimeout(450);
    after = await findBee();
  }
  assert.ok(Math.abs(after.x - before.x) > 0.08, `shoulder ${before.x} → ${after.x}`);
  assert.ok(after.y - before.y > 0.04, `height ${before.y} → ${after.y}`);
  assert.ok(after.x > 0.12 && after.x < 0.88 && after.y < 0.92, `bee out of the picture ${after.x},${after.y}`);
  await takePicture(desktop, 'shoulder');
  await toggle(desktop, settings.cameraMotion);
  assert.deepEqual(await evaluate(desktop, '[game.shakeOn,game.cam.bank]'), [false, 0]);
  await resetTab();
  assert.deepEqual(await evaluate(desktop, '[game.shakeOn,game.cam.aside,game.cam.high]'), [true, 0, 0]);
});

await report.step('graphics: resolution, shadows and depth of field change while the game runs', async () => {
  await openTab(desktop, settings.tabGraphics);
  const fullWidth = await evaluate<number>(desktop, 'game.canvas.width');
  await setSlider(desktop, settings.resolution, 0.5);
  // on a busy computer the game lowers the resolution a little by itself
  await waitUntil(desktop, `game.canvas.width<${fullWidth * 0.7}`);
  await toggle(desktop, settings.depthOfField);
  await toggle(desktop, settings.shadows);
  await waitUntil(desktop, 'game.quality.dof===0&&game.quality.cascades===1');
  await desktop.waitForTimeout(400);
  await setSlider(desktop, settings.bloom, 0);
  await setSlider(desktop, settings.brightness, 1.3);
  assert.deepEqual(await evaluate(desktop, '[game.fx.bloom,game.fx.light]'), [0, 1.3]);
  assert.equal(await evaluate(desktop, 'checkPrograms().length??0'), 0);

  await toggle(desktop, settings.meter);
  await waitUntil(desktop, `/fps/.test(document.querySelector('.fpsm').textContent)`);
  await desktop.getByRole('radio', { name: '30' }).click();
  await desktop.waitForTimeout(1300);
  const framesPerSecond = await evaluate<number>(desktop, `parseInt(document.querySelector('.fpsm').textContent)`);
  assert.ok(framesPerSecond <= 33, `limit 30, measured ${framesPerSecond}`);

  const reloadNote = desktop.locator('.reload');
  assert.equal(await reloadNote.isVisible(), false);
  await setSlider(desktop, settings.grass, 0.4);
  assert.equal(await reloadNote.isVisible(), true);
  await takePicture(desktop, 'graphics');
  await resetTab();
  await waitUntil(desktop, `game.canvas.width>${fullWidth * 0.55}&&game.quality.dof>0&&game.quality.cascades>1`);
  assert.equal(await reloadNote.isVisible(), false);
});

await report.step('keys: a new key works, key labels and conflicts are updated', async () => {
  await openTab(desktop, settings.tabControls);
  const keyButton = (action: string) => desktop.getByRole('button', { name: new RegExp(`^${escapeRegExp(action)}: `) });
  const assignKey = async (action: string, key: string) => {
    await keyButton(action).click();
    await desktop.waitForTimeout(120);
    await desktop.keyboard.press(key);
  };
  await assignKey(controls.dash, 'KeyE');
  assert.equal(await keyButton(controls.dash).textContent(), 'E');
  assert.equal(await keyButton(controls.use).textContent(), 'V');
  await assignKey(controls.warm, 'Escape');
  assert.equal(await keyButton(controls.warm).textContent(), 'R');
  await assignKey(controls.forward, 'KeyI');
  await takePicture(desktop, 'keys');

  await desktop.keyboard.press('Escape');
  await desktop.keyboard.press('Escape');
  await waitUntil(desktop, 'game.input.enabled', 4000);
  await desktop.keyboard.down('KeyI');
  await waitUntil(desktop, 'game.input.forward===1');
  await desktop.keyboard.up('KeyI');
  await desktop.keyboard.down('KeyW');
  await desktop.waitForTimeout(120);
  assert.equal(await evaluate(desktop, 'game.input.forward'), 0);
  await desktop.keyboard.up('KeyW');
  await desktop.keyboard.press('KeyE');
  await waitUntil(desktop, 'game.predictor.body.dash>0', 3000);

  await openSettings(desktop);
  await openTab(desktop, settings.tabControls);
  await resetTab();
  assert.equal(await keyButton(controls.dash).textContent(), 'V');
});

await report.step('interface: a hidden display goes away, an enlarged one grows', async () => {
  await openTab(desktop, settings.tabInterface);
  await resetTab();
  const taskCardWidth = () =>
    evaluate<number>(desktop, `document.querySelector('.duty').getBoundingClientRect().width`);
  const normalWidth = await taskCardWidth();
  await setSlider(desktop, settings.displaySize, 1.35);
  assert.ok((await taskCardWidth()) > normalWidth * 1.25);
  await toggle(desktop, settings.compass);
  assert.equal(await desktop.locator('.compass').isVisible(), false);
  await toggle(desktop, settings.markers);
  await waitUntil(desktop, `!document.querySelector('#hud .mk')`);
  await takePicture(desktop, 'interface');
  await resetTab();
});

await report.step('map: a key opens and closes the large one, the setting hides the small one', async () => {
  const small = desktop.locator('.minimap');
  const large = desktop.locator('.bigmap');
  assert.ok(await small.isVisible());
  await toggle(desktop, settings.minimap);
  await small.waitFor({ state: 'hidden', timeout: 3000 });
  await toggle(desktop, settings.minimap);
  await desktop.keyboard.press('Escape');
  await desktop.keyboard.press('Escape');
  await waitUntil(desktop, 'game.input.enabled', 4000);
  await desktop.keyboard.press('KeyM');
  await large.waitFor({ state: 'visible', timeout: 3000 });
  await desktop.waitForTimeout(300);
  const { left, right, top, bottom } = await large.evaluate((map) => map.getBoundingClientRect().toJSON());
  assert.ok(Math.abs(left + right - 1280) < 2 && Math.abs(top + bottom - 720) < 2 && top >= 0, 'not in the middle');
  await takePicture(desktop, 'map');
  await desktop.keyboard.press('KeyM');
  await large.waitFor({ state: 'hidden', timeout: 3000 });
  await desktop.keyboard.press('KeyM');
  await desktop.keyboard.press('Escape');
  await large.waitFor({ state: 'hidden', timeout: 3000 });
  assert.equal(await desktop.locator('dialog').count(), 0, 'Escape closes the map first');
  await openSettings(desktop);
  await openTab(desktop, settings.tabInterface);
});

await report.step('language: the switch in the settings changes the open window', async () => {
  await desktop.getByRole('radio', { name: LANGUAGES.tr.name }).click();
  assert.ok(await desktop.getByRole('tab', { name: String(tr.settings.tabGraphics) }).isVisible());
  await desktop.getByRole('radio', { name: LANGUAGES.en.name }).click();
  assert.ok(await desktop.getByRole('tab', { name: settings.tabGraphics }).isVisible());
});

await report.step('touch: the left-handed layout has the buttons on the left and the stick on the right', async () => {
  await openTab(portrait, settings.tabControls);
  await toggle(portrait, settings.leftHanded);
  await setSlider(portrait, settings.buttonSize, 1.2);
  // closes the settings and the pause menu below them
  for (let i = 0; i < 3 && (await portrait.locator('dialog').count()); i++) {
    await portrait.keyboard.press('Escape');
    await portrait.waitForTimeout(150);
  }
  await waitUntil(portrait, 'game.input.enabled');
  const buttonX = await portrait.evaluate(() => {
    const box = document.querySelector('#touch .tb.big:not([hidden])')!.getBoundingClientRect();
    return box.left + box.width / 2;
  });
  assert.ok(buttonX < 195, `button at ${buttonX}`);
  const fingers = await connectFingers(portrait);
  await fingers.press({ id: 1, x: 320, y: 600 });
  await fingers.move({ id: 1, x: 320, y: 550 });
  await waitUntil(portrait, 'game.input.forward>.5', 3000);
  await takePicture(portrait, 'left-handed');
  await fingers.lift();
});

await report.step('a Turkish browser gets Turkish, the language button of the menu changes it', async () => {
  const page = await testGame.openPage(DESKTOP, { locale: TURKISH });
  await page.goto(`${testGame.stage.url}/?q=low`);
  await waitUntil(page, PAGE_IS_READY, 30_000);
  const pageLanguage = () => page.locator('html').getAttribute('lang');
  assert.equal(await page.locator('.m-tag').textContent(), tr.menu.tagline);
  assert.equal(await pageLanguage(), 'tr');
  await page.locator('.m-top').getByText(LANGUAGES.en.name, { exact: true }).click();
  assert.equal(await page.locator('.m-tag').textContent(), en.menu.tagline);
  assert.equal(await pageLanguage(), 'en');
  await page.context().close();
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
