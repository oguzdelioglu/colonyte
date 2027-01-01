// The game loop, played with real keys: waste, hunting, ambush, dodging, race, honeydew, ability and colony event. Silent.
// Four pages run at the same time; each one goes through its own steps in order.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { Ring } from '../../client/src/game/guide.ts';
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { Flag } from '../../shared/protocol.ts';
import { hasTask, hasTaskWithPlace, inMode } from './lib/conditions.ts';
import { evaluate, holdKey, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, TestGame } from './lib/test-game.ts';

const MIDDLE_CELL = 17130;
/** Values that keep a bee alive in a fight. */
const UNHURT = { hp: 100, energy: 90 };

declare const game: any;

limitTime(90);
const report = new Report();
const testGame = await TestGame.start();
const step = (name: string, page: Page, action: () => Promise<void>) => report.step(name, action, () => [page]);

const moveTo = (page: Page, x: number, y: number, z: number) => sendDev(page, { set: FIT, tp: [x, y, z] });

/** Puts the bee high above the meadow, away from everything. */
async function flyAboveMeadow(page: Page, x: number, z: number) {
  const y = await evaluate<number>(page, `game.world.height(${x},${z})+40`);
  await moveTo(page, x, y, z);
  await waitUntil(page, `Math.abs(game.self.x-(${x}))<8&&Math.abs(game.self.z-(${z}))<8`);
}

/** Turns the view to the place of the current task. */
const lookAtTaskPlace = (page: Page) =>
  page.evaluate(() => {
    const place = game.guide.step?.target;
    const bee = game.predictor.view;
    if (!place) return;
    const x = place[0] - bee.x;
    const y = place[1] - bee.y;
    const z = place[2] - bee.z;
    game.input.yaw = Math.atan2(-x, -z);
    game.input.pitch = Math.atan2(y, Math.hypot(x, z));
  });

/** Turns the view to the animal of the current task and returns the progress. */
const lookAtPrey = (page: Page) =>
  page.evaluate(() => {
    const { step: taskStep, duty } = game.guide;
    const bee = game.predictor.view;
    const animal = taskStep?.targetId !== undefined && game.seen(taskStep.targetId);
    const target: number[] = animal ? [animal.x, animal.y, animal.z] : taskStep?.target || [0, 0, 0];
    const x = target[0]! - bee.x;
    const y = target[1]! - bee.y;
    const z = target[2]! - bee.z;
    game.input.yaw = Math.atan2(-x, -z);
    game.input.pitch = Math.atan2(y, Math.hypot(x, z));
    return {
      task: (duty ? duty.k : '') as string,
      hits: (duty ? duty.n : 99) as number,
      distance: Math.hypot(x, y, z),
      target,
    };
  });

/** Goes to the animal of a hunting task, looks at it and strikes until it counts. Only the way is shortened by teleport. */
async function hunt(page: Page, task: string, hitsNeeded = 1) {
  const TIME_LIMIT_MS = 22_000;
  const FAR = 20;
  /** The server drops messages of a page that sends too many, and the next task would be among them. */
  const HEAL_INTERVAL_MS = 400;
  await sendDev(page, { duty: task, set: FIT });
  await waitUntil(page, `game.guide.duty&&${hasTaskWithPlace(task)}`, 12_000);
  await page.mouse.move(480, 270);
  await page.mouse.down();
  await page.mouse.up();
  await waitUntil(page, 'game.input.locked', 3000).catch(() => {});
  await page.mouse.down();
  try {
    const start = Date.now();
    let healedAt = 0;
    let last = '';
    while (Date.now() - start < TIME_LIMIT_MS) {
      const progress = await lookAtPrey(page);
      if (progress.task !== task || progress.hits >= hitsNeeded) return;
      const [x, y, z] = progress.target as [number, number, number];
      const isFar = progress.distance > FAR;
      if (isFar || Date.now() - healedAt > HEAL_INTERVAL_MS) {
        healedAt = Date.now();
        await sendDev(page, { set: UNHURT, ...(isFar ? { tp: [x, y + 6, z + 9] } : {}) });
      }
      await page.waitForTimeout(isFar ? 350 : 100);
      last = `${progress.hits}/${hitsNeeded}, distance ${progress.distance.toFixed(1)}`;
    }
    throw new Error(`no progress in ${task}: ${last}`);
  } finally {
    await page.mouse.up();
  }
}

async function workInColony(page: Page) {
  await step('waste: picked up at a dirty cell, dropped far outside the entrance', page, async () => {
    const isCarrying = `game.self.flags&${Flag.cargo}`;
    await sendDev(page, { cell: MIDDLE_CELL, duty: 'trash', set: FIT });
    await waitUntil(page, `${hasTask('trash')}&&game.guide.step&&game.guide.step.cell!==undefined`);
    await sendDev(page, { cell: await evaluate<number>(page, 'game.guide.step.cell') });
    await waitUntil(page, 'game.guide.far<3');
    await holdKey(page, 'KeyE', isCarrying, 14_000);
    const [x, y, z] = await evaluate<[number, number, number]>(page, 'game.world.gate(95)');
    const loadsBefore = await evaluate<number>(page, 'game.guide.duty.n');
    await moveTo(page, x, y + 5, z + 30);
    await waitUntil(page, `game.guide.duty.k!=='trash'||game.guide.duty.n>${loadsBefore}`, 6000);
    assert.equal(await evaluate<number>(page, isCarrying), 0);
  });

  await step('ability: a new level offers three, the chosen one appears on the display', page, async () => {
    await sendDev(page, { perk: 1 });
    await waitUntil(page, `document.querySelectorAll('.choice.perk .cc').length===3`);
    await page.keyboard.press('Digit1');
    await waitUntil(
      page,
      `game.perks.length===1&&document.querySelectorAll('.pk .iw').length===1&&document.querySelector('.choice').hidden`,
    );
  });

  await step('race: the clock runs after the first ring', page, async () => {
    const [x, y, z] = await evaluate<[number, number, number]>(page, 'game.world.gate(60)');
    await moveTo(page, x, y + 8, z);
    await sendDev(page, { duty: 'race' });
    await waitUntil(page, `${hasTask('race')}&&game.guide.rings().length>0`);
    const first = await evaluate<Ring>(page, 'game.guide.rings()[0]');
    await sendDev(page, { tp: [first.x, first.y, first.z] });
    await waitUntil(page, `document.querySelector('.duty .n').textContent.startsWith('1/6 · ')`, 5000);
  });

  await step('colony event: is announced and counted in the bar', page, async () => {
    await sendDev(page, { event: 'flow' });
    await waitUntil(
      page,
      `document.querySelector('.fest.f-event')&&!document.querySelector('.evt').hidden&&document.querySelector('.evt .n').textContent.includes('/')`,
      12_000,
    );
  });
}

async function huntSmallAnimals(page: Page) {
  await flyAboveMeadow(page, 100, -300);
  for (const [task, animal, hitsNeeded] of [
    ['ant', 'ant', 1],
    ['lizard', 'lizard', 2],
    ['crab', 'crab spider', 1],
  ] as const)
    await step(`hunt: the ${animal} is found and hit`, page, () => hunt(page, task, hitsNeeded));

  await step('a kill never covers the screen', page, async () => {
    // the kill marks once shared a class with the death screen
    await flyAboveMeadow(page, 100, -300);
    await page.evaluate(() => {
      const watch = window as any;
      watch.tooLarge = [];
      watch.kills = 0;
      game.net.listen('hit', (message: any) => {
        if (message.end) watch.kills++;
      });
      const look = () => {
        for (const mark of document.querySelectorAll('.tick,.num')) {
          const { width, height } = mark.getBoundingClientRect();
          const isFixed = getComputedStyle(mark).position === 'fixed';
          if (isFixed || width > innerWidth * 0.3 || height > innerHeight * 0.3) watch.tooLarge.push(mark.className);
        }
        requestAnimationFrame(look);
      };
      look();
    });
    // the number of a kill is only drawn where the camera looks, and the hunt has turned it anywhere
    await page.evaluate(() => {
      game.input.yaw = 0;
      game.input.pitch = -0.4;
    });
    await sendDev(page, { beast: Kind.ant, at: [0, -3, -5] });
    await page.waitForTimeout(500);
    await sendDev(page, { slay: Kind.ant });
    await waitUntil(page, `window.kills>0&&document.querySelector('.num.kill')`, 5000);
    await page.waitForTimeout(600);
    assert.deepEqual(await evaluate(page, 'window.tooLarge'), []);
  });
}

/** Moves the bee right in front of the hunter of the current task. */
async function moveInFrontOfHunter(page: Page) {
  const place = await page.evaluate((): number[] | null => {
    const taskStep = game.guide.step;
    const hunter = taskStep?.targetId !== undefined && game.seen(taskStep.targetId);
    if (hunter) return [hunter.x + hunter.hx * 2.4, hunter.y + 1.8, hunter.z + hunter.hz * 2.4];
    return taskStep?.target ? [taskStep.target[0], taskStep.target[1] + 3, taskStep.target[2] + 4] : null;
  });
  if (place) await sendDev(page, { tp: place, set: UNHURT });
}

async function fightMantis(page: Page) {
  const isAimedAt = () => evaluate<boolean>(page, '!!game.threats.aim');
  const wasSeen = (message: 'dodge' | 'hurt') => evaluate<boolean>(page, `seenMessages.includes('${message}')`);

  await flyAboveMeadow(page, -780, 280);
  await step('hunt: the mantis is found and hit', page, () => hunt(page, 'mantis', 1));

  await flyAboveMeadow(page, -780, 280);
  await step('slipping away when it aims prevents the damage and counts', page, async () => {
    await sendDev(page, { duty: 'mantis' });
    await waitUntil(page, hasTaskWithPlace('mantis'));
    await page.evaluate(() => {
      const seenMessages: string[] = [];
      (window as any).seenMessages = seenMessages;
      for (const type of ['dodge', 'hurt']) game.net.listen(type, () => seenMessages.push(type));
    });
    let hasDodged = false;
    for (let attempt = 0; attempt < 5 && !hasDodged; attempt++) {
      for (let i = 0; i < 30 && !(await isAimedAt()); i++) {
        await moveInFrontOfHunter(page);
        await page.waitForTimeout(220);
      }
      const isAboutToStrike = 'game.threats.aim&&game.threats.aim.seconds-game.threats.aim.elapsed<0.24';
      await waitUntil(page, `${isAboutToStrike}&&game.predictor.body.dash<=0`, 9000);
      await page.keyboard.press('KeyV');
      await page.waitForTimeout(500);
      hasDodged = await wasSeen('dodge');
    }
    assert.ok(hasDodged, 'the dodge did not count');
  });

  await step('a bee that stays gets hurt', page, async () => {
    await evaluate(page, 'seenMessages.length=0');
    // the hunter rests between two attacks, sometimes for long
    for (let i = 0; i < 80 && !(await wasSeen('hurt')); i++) {
      if (!(await isAimedAt())) await moveInFrontOfHunter(page);
      await page.waitForTimeout(250);
    }
    assert.ok(await wasSeen('hurt'));
  });
}

async function travelFar(page: Page) {
  await flyAboveMeadow(page, -200, 200);

  await step('pine honeydew: lands on the trunk and drinks', page, async () => {
    const DISTANCE_FROM_SPOT = 9;
    await sendDev(page, { duty: 'dew', set: { ...FIT, nectar: 0, water: 0 } });
    await waitUntil(page, hasTaskWithPlace('dew'));
    const { spot, trunk } = await page.evaluate(() => {
      const [x, y, z] = game.guide.duty.at as [number, number, number];
      const distanceTo = (tree: any) => Math.hypot(tree.x - x, tree.z - z);
      const pines = game.world.trees.filter((tree: any) => tree.pine);
      const nearest = pines.sort((a: any, b: any) => distanceTo(a) - distanceTo(b))[0];
      return { spot: { x, y, z }, trunk: { x: nearest.x as number, z: nearest.z as number } };
    });
    const outX = spot.x - trunk.x;
    const outZ = spot.z - trunk.z;
    const length = Math.hypot(outX, outZ) || 1;
    await sendDev(page, {
      tp: [spot.x + (outX / length) * DISTANCE_FROM_SPOT, spot.y, spot.z + (outZ / length) * DISTANCE_FROM_SPOT],
    });
    await page.waitForTimeout(250);
    await lookAtTaskPlace(page);
    await holdKey(page, 'KeyE', `game.guide.duty.k!=='dew'||game.guide.duty.n>0.05`, 12_000);
  });

  await step('expedition: loads up in a distant field and ends at home', page, async () => {
    const LOADED = 2;
    const progress = () => evaluate<number>(page, 'game.guide.duty.n');
    await sendDev(page, { duty: 'trip', set: { ...FIT, nectar: 0 } });
    await waitUntil(page, `${hasTask('trip')}&&game.guide.duty.at`);
    const [x, y, z] = await evaluate<[number, number, number]>(page, 'game.guide.duty.at');
    await sendDev(page, { tp: [x, y + 10, z] });
    await waitUntil(page, 'game.guide.duty.n>=1&&game.guide.step.flower!==undefined', 6000);
    for (let i = 0; i < 14 && (await progress()) < LOADED; i++) await drinkFromTaskFlower(page);
    assert.ok((await progress()) >= LOADED, 'load not collected');
    await sendDev(page, { cell: MIDDLE_CELL });
    await waitUntil(page, `document.querySelector('.fest.f-done')||game.guide.duty.k!=='trip'`, 6000);
  });
}

/** Flies to the flower of the current task, lands, drinks and lets go. */
async function drinkFromTaskFlower(page: Page) {
  const flower = await page.evaluate(() => {
    const { x, y, z } = game.world.flowers[game.guide.step.flower];
    return { x, y, z } as { x: number; y: number; z: number };
  });
  await sendDev(page, { tp: [flower.x, flower.y + 6, flower.z + 6], set: UNHURT });
  await page.waitForTimeout(200);
  await lookAtTaskPlace(page);
  await page.keyboard.down('KeyE');
  try {
    await waitUntil(page, `${inMode(Mode.walk)}&&game.self.hint>1`, 6000);
    await waitUntil(page, 'game.guide.duty.n>=2||game.self.hint===0', 6000);
  } catch {
    // a flower may be empty or hard to reach: the next one is tried
  } finally {
    await page.keyboard.up('KeyE');
  }
}

const [worker, hunter, fighter, traveller] = (await Promise.all(
  Array.from({ length: 4 }, () => testGame.openFitPlayer(DESKTOP)),
)) as [Page, Page, Page, Page];
await Promise.all([workInColony(worker), huntSmallAnimals(hunter), fightMantis(fighter), travelFar(traveller)]);
report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
