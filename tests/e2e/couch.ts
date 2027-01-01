// Two players at one screen: the way there, one with the keyboard and one with a gamepad, a gamepad that is lost, devices
// and sides that change hands, and the way back to a single player. Besides that the people of a browser, the profile of a
// child, and the layout of halves and televisions. Silent, opens no window.
// ONLY=together, child, join or layout: one of them.
import assert from 'node:assert/strict';
import type { Frame, Page } from 'playwright-core';
import type { Seat } from '../../client/src/game/seat.ts';
import { halfOf, sitDown } from '../../scripts/halves.ts';
import { PAD_IDS, VirtualPad } from '../../scripts/virtual-pad.ts';
import { HAS_JOINED, PAGE_IS_READY, shows, VEIL_IS_GONE } from './lib/conditions.ts';
import { isMarked, PadPlayer } from './lib/pad-player.ts';
import { evaluate, sendDev, type View, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { FIT, hoverAboveMeadow, type PageOptions, type Screen, TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

const MIDDLE_CELL = 17130;
/** A part of the display that does not appear within this time never does. */
const LONGEST_WAIT_MS = 6000;
const READY_MS = 30_000;
/** A bee that stands still is pushed aside by others, but not this far. */
const STEP = 1.6;
/** Names and lines at the edge of two boxes may touch. */
const TOLERANCE = 3;
/** The smallest letters on a television: 26 pixels when it has 1080 lines. */
const SMALLEST_ON_TV = 13;

const NO_WINDOW = `!document.querySelector('dialog[open]')`;
const IS_PLAYING = `${HAS_JOINED}&&${VEIL_IS_GONE}`;
const PAUSE = 'dialog.pause[open]';
const NAME = `document.querySelector('#name').value`;
const hasClass = (name: string) => `document.documentElement.classList.contains('${name}')`;
const exists = (selector: string) => `!!document.querySelector(${JSON.stringify(selector)})`;
const isShown = (selector: string) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].some((element)=>element.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))`;

limitTime(110);
const report = new Report();
const testGame = await TestGame.start();
const { url } = testGame.stage;

async function openPage(screen: Screen, options?: PageOptions) {
  const page = await testGame.openPage(screen, options);
  page.setDefaultTimeout(9000);
  await VirtualPad.install(page);
  return page;
}

const placeOf = (view: View) => evaluate<number[]>(view, '[game.self.x,game.self.y,game.self.z]');
const isFarFrom = ([x, y, z]: number[], far = STEP) =>
  `Math.hypot(game.self.x-(${x}),game.self.y-(${y}),game.self.z-(${z}))>${far}`;

/** What one player does moves their bee, and leaves the other one where it is. */
async function movesAlone(own: View, other: View, start: () => Promise<unknown>, stop: () => Promise<unknown>) {
  const [mine, theirs] = [await placeOf(own), await placeOf(other)];
  await start();
  await waitUntil(own, isFarFrom(mine));
  await stop();
  assert.equal(await evaluate(other, isFarFrom(theirs)), false, 'both bees move');
}

const walkWithKeys = (page: Page) => [() => page.keyboard.down('KeyW'), () => page.keyboard.up('KeyW')] as const;
const walkWithStick = ({ pad }: PadPlayer<Frame>) =>
  [() => pad.push('left', 0, -1), () => pad.push('left', 0, 0)] as const;

// ---- a household ----

async function playTogether() {
  const page = await openPage({ width: 1920, height: 1080 });
  const step = report.story('together', () => [left, right?.page]);
  let left!: Frame;
  let right!: PadPlayer<Frame>;
  /** Which bee the first player has. */
  let own = 0;

  await step('the start screen divides, and the second half waits for a gamepad', async () => {
    await page.goto(`${url}/?q=low`);
    await waitUntil(page, PAGE_IS_READY, READY_MS);
    await page.click('.m-add');
    await page.waitForURL(/\/couch\//);
    left = await halfOf(page, 1);
    right = new PadPlayer(await halfOf(page, 2));
    await Promise.all([left, right.page].map((half) => waitUntil(half, PAGE_IS_READY, READY_MS)));
    await waitUntil(right.page, shows('.join-note:not([hidden]) p', en.couch.pressPad));
    assert.equal(await evaluate(right.page, exists('.pad-mark')), false, 'a mark that nobody can move');
    assert.equal(await evaluate(page, 'couch.hasKeyboard(1)&&!couch.hasDevice(2)'), true);
  });

  await step('the first press of a gamepad takes the half and chooses nothing in it', async () => {
    await right.plug();
    await right.pad.press(right.select);
    await waitUntil(right.page, `${exists('dialog.people-window[open]')}&&${isMarked('.pz-tile')}`);
    assert.equal(await evaluate(right.page, exists('.join-note:not([hidden])')), false);
    await page.waitForTimeout(300);
    assert.equal(await evaluate(right.page, exists('dialog.people-window[open]')), true, 'the press has chosen');
  });

  await step('one writes a name while the other one chooses, and no key is lost', async () => {
    await left.click('#name');
    await page.keyboard.type('Ma');
    await right.choose('.pz-tile');
    await page.keyboard.type('y');
    await waitUntil(right.page, NO_WINDOW);
    await page.keyboard.type('a');
    assert.equal(await evaluate(left, NAME), 'Maya');
    assert.ok(await evaluate(right.page, `${NAME}.length>1`), 'the second player has no ready name');
  });

  await step('both begin, and the second bee is born beside the first one and in its party', async () => {
    await page.keyboard.press('Enter');
    await waitUntil(left, IS_PLAYING, 15_000);
    own = await evaluate(left, 'game.self.id');
    await right.pad.press('menu');
    await waitUntil(right.page, IS_PLAYING, 15_000);
    for (const half of [left, right.page]) await waitUntil(half, 'game.party.members.length===2');
    const [one, other] = await Promise.all([placeOf(left), placeOf(right.page)]);
    const distance = Math.hypot(...one.map((value, axis) => value - other[axis]!));
    assert.ok(distance < 30, `${distance.toFixed(0)} away from each other`);
  });

  await step('the tour of the second player does not take the keyboard from the first one', async () => {
    await waitUntil(right.page, exists('.tour .go'));
    await page.waitForTimeout(400);
    assert.equal(await evaluate(page, `document.activeElement.src.includes('seat=1')`), true);
    await right.choose('.tour .link');
    await waitUntil(right.page, `!${exists('.tour')}&&game.input.enabled`);
  });

  await step('the keys move one bee, the stick moves the other one', async () => {
    await sendDev(left, { cell: MIDDLE_CELL, set: FIT });
    await sendDev(right.page, { cell: MIDDLE_CELL + 400, set: FIT });
    await page.waitForTimeout(500);
    await movesAlone(left, right.page, ...walkWithKeys(page));
    await movesAlone(right.page, left, ...walkWithStick(right));
  });

  await step('each half shows the buttons of its own device', async () => {
    assert.deepEqual(await new PadPlayer(left).wrongCaps('keys'), []);
    assert.deepEqual(await right.wrongCaps('pad'), []);
  });

  await step('a pause in one half leaves the other one alone', async () => {
    await right.pad.press('menu');
    await waitUntil(right.page, exists(PAUSE));
    const before = await placeOf(left);
    await page.keyboard.down('KeyS');
    await waitUntil(left, isFarFrom(before));
    await page.keyboard.up('KeyS');
    await page.keyboard.press('Escape');
    await waitUntil(left, exists(PAUSE));
    await page.keyboard.press('Escape');
    await waitUntil(left, `!${exists(PAUSE)}`);
    assert.equal(await evaluate(right.page, exists(PAUSE)), true, 'Escape has closed both windows');
    await right.pad.press(right.back);
    await waitUntil(right.page, `${NO_WINDOW}&&game.input.enabled`);
  });

  await step('a lost gamepad opens the pause in its half only, and another one takes over', async () => {
    await right.pad.unplug();
    await waitUntil(right.page, shows('.pz-lost:not([hidden])', en.pad.lost));
    assert.equal(await evaluate(left, NO_WINDOW), true);
    right = new PadPlayer(right.page, PAD_IDS.playstation, 1);
    await right.plug();
    await right.pad.press(right.select);
    await waitUntil(right.page, `${exists('.pz-lost[hidden]')}&&${exists('.pad-on')}`);
    await right.pad.press(right.back);
    await waitUntil(right.page, `${NO_WINDOW}&&game.input.enabled`);
  });

  await step('in the settings the devices change hands, and the halves change sides', async () => {
    await right.pad.press('menu');
    await right.choose('.pz-ways .pz-wide');
    await right.choose('[data-key="d-1-2"]');
    await waitUntil(page, 'couch.hasKeyboard(2)&&couch.hasDevice(1)');
    await waitUntil(left, hasClass('pad'));
    await waitUntil(right.page, `!${hasClass('pad')}`);
    await waitUntil(page, `document.activeElement.src.includes('seat=2')`);
    await right.page.click('[data-key="d-1-1"]');
    await waitUntil(page, 'couch.hasKeyboard(1)&&couch.hasDevice(2)');
    await right.page.click('.two-buttons .btn');
    await waitUntil(right.page, hasClass('on-left'));
    assert.equal(await evaluate(page, `document.querySelector('[src*="seat=2"]').getBoundingClientRect().left`), 0);
    assert.equal(await evaluate(left, 'game.self.id'), own, 'the life has not gone on');
  });

  await step('the second player leaves, and the first one goes on with the whole screen', async () => {
    await page.bringToFront();
    await waitUntil(page, `document.activeElement.src.includes('seat=1')`);
    await page.keyboard.press('Escape');
    await left.click('.pz-ways .pz-wide');
    await left.click('.two-buttons .btn:last-child');
    await left.click('.two-buttons .btn:last-child');
    await waitUntil(page, `document.querySelectorAll('iframe').length===1`);
    await waitUntil(left, `innerWidth===1920&&!${hasClass('half')}`);
    assert.equal(await evaluate(left, 'game.self.id'), own);
    assert.equal(await evaluate(left, 'session.status'), 'online');
    await waitUntil(page, 'couch.hasDevice(1)&&!couch.isShared');
  });

  await step('after a reload the one who is left has an ordinary page', async () => {
    await page.reload();
    await page.waitForURL((address) => address.pathname === '/');
    await waitUntil(page, `${PAGE_IS_READY}&&${NAME}==='Maya'`, READY_MS);
  });
}

// ---- somebody joins in the middle of a life ----

async function joinLater() {
  const page = await openPage({ width: 1366, height: 768 });
  const step = report.story('join', () => [first]);
  let first: View = page;
  let one!: PadPlayer<Frame>;
  let other!: PadPlayer<Frame>;

  await step('a second player joins from the pause, and the life of the first one goes on', async () => {
    await page.goto(`${url}/?q=low`);
    await waitUntil(page, PAGE_IS_READY, READY_MS);
    await page.fill('#name', 'Solo');
    await page.click('.btn.go');
    await waitUntil(page, IS_PLAYING, 15_000);
    await sendDev(page, { cell: MIDDLE_CELL, set: FIT });
    await waitUntil(page, `game.self.age>=${FIT.age}`);
    const place = await placeOf(page);
    await page.keyboard.press('Escape');
    await page.getByText(en.couch.add, { exact: true }).click();
    await page.waitForURL(/\/couch\//);
    first = await halfOf(page, 1);
    await waitUntil(first, `${IS_PLAYING}&&game.self.age>=${FIT.age}`, READY_MS);
    assert.equal(await evaluate(first, isFarFrom(place, 12)), false, 'the bee is somewhere else');
  });

  await step('two gamepads and nobody at the keyboard', async () => {
    const second = await halfOf(page, 2);
    await waitUntil(second, `${PAGE_IS_READY}&&${exists('.join-note:not([hidden])')}`, READY_MS);
    [one, other] = [new PadPlayer(first as Frame), new PadPlayer(second, PAD_IDS.switch, 1)];
    await other.plug();
    await other.pad.press(other.select);
    await waitUntil(page, 'couch.hasDevice(2)');
    await one.plug();
    await one.pad.press(one.select);
    await waitUntil(first, hasClass('pad'));
    // in the order in which the devices were used: the keyboard, the second gamepad, the first one
    assert.deepEqual(await evaluate(page, 'couch.devices.map(({seat})=>seat)'), [1, 2, 1]);
  });

  await step('each of two sticks moves its own bee', async () => {
    await other.choose('.people-window .pz-tile');
    await waitUntil(other.page, NO_WINDOW);
    await other.pad.press('menu');
    await waitUntil(other.page, IS_PLAYING, 15_000);
    await other.choose('.tour .link');
    for (const [index, { page: half }] of [one, other].entries()) {
      await sendDev(half, { cell: MIDDLE_CELL + 400 * index, set: FIT });
      await waitUntil(half, `!${exists('.tour')}&&game.input.enabled&&game.self.age>=${FIT.age}`);
    }
    await page.waitForTimeout(500);
    await movesAlone(one.page, other.page, ...walkWithStick(one));
    await movesAlone(other.page, one.page, ...walkWithStick(other));
    assert.deepEqual([await one.wrongCaps('pad'), await other.wrongCaps('pad')], [[], []]);
  });
}

// ---- the people of a browser ----

async function playAsChild() {
  const page = await openPage({ width: 1366, height: 768 });
  const step = report.story('child', () => [page]);

  await step('a child takes a name from the list and is always a bee', async () => {
    await page.goto(`${url}/?q=low`);
    await waitUntil(page, PAGE_IS_READY, READY_MS);
    await page.click('.m-who');
    await page.locator('.people-window .pz-tile', { hasText: en.people.newChildNote }).click();
    await page.getByText(en.people.childHint).waitFor();
    assert.equal(await evaluate(page, `document.querySelector('#name').readOnly&&${NAME}.length>1`), true);
    assert.equal(await page.locator('#menu .pick').count(), 0, 'a choice between bee and hornet');
    const before = await evaluate(page, NAME);
    await page.click('.dice');
    assert.notEqual(await evaluate(page, NAME), before);
  });

  await step('the game has no chat and no league for a child', async () => {
    await page.click('.btn.go');
    await waitUntil(page, IS_PLAYING, 15_000);
    assert.equal(await evaluate(page, hasClass('child')), true, 'the server knows nothing of it');
    await page.click('.tour .link');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(300);
    assert.equal(await evaluate(page, 'hud.chat.isOpen||hud.isBoardOpen'), false);
    await page.keyboard.press('Escape');
    await page.waitForSelector(PAUSE);
    for (const tile of ['chat', 'queen']) assert.equal(await page.locator(`${PAUSE} [data-tile=${tile}]`).count(), 0);
  });

  await step('only somebody who can multiply turns the profile off', async () => {
    await page.click('.pz-leave');
    await waitUntil(page, 'menu.visible');
    await page.click('.m-who');
    const toggle = page.getByLabel(en.people.isChild);
    const right = `(()=>{const [a,b]=document.querySelector('.ask-adult').textContent.match(/\\d+/g);return String(a*b)})()`;
    await toggle.click();
    const answer = await evaluate<string>(page, right);
    await page.locator('.ask-adult button').filter({ hasNotText: answer }).first().click();
    await page.getByText(en.people.wrong).waitFor();
    assert.equal(await evaluate(page, hasClass('child')), true);
    await page
      .locator('.ask-adult')
      .getByText(await evaluate<string>(page, right), { exact: true })
      .click();
    await waitUntil(page, `!${hasClass('child')}&&!${exists('.ask-adult')}`);
  });

  await step('a guest is forgotten, and everybody else stays on the list', async () => {
    await page.locator('.people-window .pz-tile', { hasText: en.people.guestNote }).click();
    await waitUntil(page, `${NO_WINDOW}&&${shows('.m-who', en.people.guest)}`);
    await page.click('.m-who');
    assert.equal(await page.locator('.people .who').count(), 1);
    await page.locator('.people .px').click();
    await page.locator('.people .btn').click();
    await waitUntil(page, `!${exists('.people')}`);
    assert.deepEqual(
      await evaluate(page, `Object.keys(localStorage).filter(key=>/token|name$|child/.test(key))`),
      [],
      'something is left of the one who was taken off the list',
    );
  });
}

// ---- layout ----

/** Every part of the display that may not lie over another one. */
const PARTS = [
  ...[
    '.duty',
    '.cells',
    '.life',
    '.party',
    '.minimap',
    '.ground',
    '.evt',
    '.haul',
    '.choice',
    '.fest',
    '.toast',
    '.tip',
  ],
  ...['.ball', '.prompt', '.ch-feed'],
];

/** Parts that lie over each other or reach out of the page, and letters that are too small. */
function findFaults(view: View, smallest: number): Promise<string[]> {
  return (view as Page).evaluate(
    ([selectors, tolerance, least]) => {
      const isVisible = (element: Element) =>
        element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
        element.getBoundingClientRect().width > tolerance;
      const boxes = selectors.flatMap((name) =>
        [...document.querySelectorAll(name)]
          .filter(isVisible)
          .map((element) => ({ name, element, box: element.getBoundingClientRect() })),
      );
      const faults: string[] = [];
      for (const [index, { name, element, box }] of boxes.entries()) {
        const { left, top, right, bottom } = box;
        if (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1)
          faults.push(`${name} leaves the page: ${[left, top, right, bottom].map(Math.round)}`);
        for (const other of boxes.slice(index + 1)) {
          if (element.contains(other.element) || other.element.contains(element)) continue;
          const wide = Math.min(right, other.box.right) - Math.max(left, other.box.left);
          const high = Math.min(bottom, other.box.bottom) - Math.max(top, other.box.top);
          if (wide > tolerance && high > tolerance)
            faults.push(`${name} over ${other.name}: ${wide.toFixed(0)}×${high.toFixed(0)}`);
        }
      }
      const texts = document.createTreeWalker(document.querySelector('#hud')!, NodeFilter.SHOW_TEXT);
      while (least && texts.nextNode()) {
        const { parentElement: element, textContent } = texts.currentNode;
        if (!element || !textContent?.trim() || !isVisible(element)) continue;
        // the letters of a picture grow and shrink with it
        const scale = element instanceof SVGGraphicsElement ? (element.getScreenCTM()?.a ?? 1) : 1;
        const size = Number.parseFloat(getComputedStyle(element).fontSize) * scale;
        if (size < least - 0.05)
          faults.push(`${size.toFixed(1)}px: ${textContent.trim().slice(0, 30)} (${element.outerHTML})`);
      }
      return [...new Set(faults)];
    },
    [PARTS, TOLERANCE, smallest] as const,
  );
}

/** What others write, with numbers from this one on. */
const chatLines = (from: number, ...texts: string[]) => ({
  l: texts.map((m, n) => ({ ch: 'all', n: 100_000 + from + n, at: 0, kind: 0, key: `k${n}`, id: 0, name: 'Mira', m })),
});
const GREETINGS = ['Good morning', 'Two hornets at the gate, we need guards', 'I have found sunflowers, come'];

interface Layout {
  name: string;
  screen: Screen;
  halves?: Seat[];
  isTv?: boolean;
}
const LAYOUTS: Layout[] = [
  { name: 'large screen', screen: { width: 1920, height: 1080 } },
  { name: 'large window', screen: { width: 1920, height: 950 } },
  { name: 'laptop', screen: { width: 1366, height: 768 } },
  { name: 'laptop with bars', screen: { width: 1366, height: 641 } },
  { name: 'small laptop', screen: { width: 1280, height: 720 } },
  { name: 'handheld', screen: { width: 1280, height: 800 } },
  { name: 'television', screen: { width: 1920, height: 1080 }, isTv: true },
  { name: 'television for one', screen: { width: 1920, height: 1080 }, halves: [1], isTv: true },
];

async function checkLayout({ name, screen, halves = [1, 2], isTv = false }: Layout) {
  const page = await openPage(screen, { initScript: sitDown({ halves, isTv, knowsTour: true }) });
  const step = report.story(name);
  const least = isTv ? SMALLEST_ON_TV : 0;
  let views: Frame[] = [];

  const everywhere = (act: (view: Frame, index: number) => Promise<unknown>) => Promise.all(views.map(act));
  const emit = (view: View, message: string, data: object) =>
    evaluate(view, `game.net.emit('${message}',${JSON.stringify(data)})`);
  /** Waits until these parts are on the screen, and then looks how they lie. meanwhile: runs again and again until then. */
  const check = async (moment: string, parts: string[], meanwhile = 'true') => {
    await everywhere(async (view, index) => {
      try {
        await waitUntil(view, `(${meanwhile},${parts.map(isShown).join('&&')})`, LONGEST_WAIT_MS);
      } catch {
        const missing: string[] = [];
        for (const part of parts) if (!(await evaluate(view, isShown(part)))) missing.push(part);
        assert.fail(`${moment}, half ${halves[index]}: ${missing} cannot be seen`);
      }
      // until everything has come to its place
      await page.waitForTimeout(350);
      const faults = await findFaults(view, least);
      assert.deepEqual(faults, [], `${moment}, half ${halves[index]}: ${faults.join(' | ')}`);
    });
  };

  await step('no part of the display lies over another one', async () => {
    await page.goto(`${url}/couch/?auto=Tester&q=low`);
    views = await Promise.all(halves.map((seat) => halfOf(page, seat)));
    await everywhere((view) => waitUntil(view, IS_PLAYING, READY_MS));
    if (halves.length > 1) {
      const pad = new VirtualPad(page);
      await pad.plug();
      await pad.press('north');
    }
    const usual = halves.length > 1 ? ['.duty', '.cells', '.life', '.party'] : ['.duty', '.cells', '.life'];
    await everywhere(async (view, index) => {
      await sendDev(view, { cell: MIDDLE_CELL + 400 * index, set: FIT, duty: 'clean' });
      await emit(view, 'chat', chatLines(0, ...GREETINGS));
    });
    await check('a new task in the hive', [...usual, '.ch-feed']);
    await sendDev(views[0]!, { event: 'flow' });
    await everywhere(async (view) => {
      await sendDev(view, { perk: 1 });
      await emit(view, 'haul', { n: 7, pts: 29 });
    });
    await check('an announcement', [...usual, '.evt', '.haul', '.fest']);
    // all screens of this test are on one server, each event is announced to everybody, and the cards wait for that
    await check('an event and a new ability', [...usual, '.evt', '.choice'], 'hud.fest.clear()');
    await everywhere((view) => evaluate(view, 'hud.choice.clear()'));
    await everywhere((view) => emit(view, 'invited', { id: 9, by: 'Lavender', s: 45 }));
    await check('a question', ['.duty', '.cells', '.life', '.party.ask']);
    await everywhere(async (view) => {
      await evaluate(view, 'game.question.decline()');
      await emit(view, 'joint', { k: 'harvest', id: 9, by: 'Lavender', s: 45 });
      await emit(view, 'chat', chatLines(20, ...GREETINGS, ...GREETINGS));
    });
    await check('a large question below many lines', ['.duty', '.cells', '.life', '.party.ask', '.ch-feed']);
    await everywhere(async (view) => {
      await evaluate(view, 'game.question.decline()');
      await hoverAboveMeadow(view);
      await evaluate(view, 'hud.zoneTitle.show(0,false)');
      await emit(view, 'chat', chatLines(50, ...GREETINGS));
    });
    await check('above the meadow', [...usual, '.minimap', '.ground', '.ch-feed']);
    await everywhere(async (view) => {
      await emit(view, 'level', { job: 'forager', lv: 2 });
      await emit(view, 'friend', { id: 9, by: 'Lavender' });
    });
    await check('above the meadow, with news', [...usual, '.minimap', '.ground', '.ch-feed', '.fest']);
  });
  await page.context().close();
}

const { ONLY } = process.env;
const STORIES: Record<string, () => Promise<unknown>> = {
  together: playTogether,
  join: joinLater,
  child: playAsChild,
  // each of these pages draws two games, so not all of them at once
  layout: async () => {
    const queue = [...LAYOUTS];
    const work = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await checkLayout(next);
    };
    await Promise.all([work(), work(), work()]);
  },
};
await Promise.all(
  Object.entries(STORIES).map(([name, run]) => (!ONLY || ONLY.split(',').includes(name) ? run() : null)),
);

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
