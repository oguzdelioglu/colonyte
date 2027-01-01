// Tasks, assisted landing and attack, enemy signs and effects of an injury, on a real server with real keys. Silent.
// Four pages run at the same time; each one goes through its own steps in order.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { Hint, Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { Species as FlowerSpecies } from '../../shared/world.ts';
import { hasTask, inMode, shows } from './lib/conditions.ts';
import { evaluate, holdKey, releaseInBrightZone, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, PHONE, TestGame } from './lib/test-game.ts';
import { en, messagePattern, messagesInOrder } from './lib/texts.ts';

const MIDDLE_CELL = 17130;
/** Kind of the ground mark that shows the area of a task. */
const TASK_AREA_MARK = 13;

declare const game: any;

limitTime(90);
const report = new Report();
const testGame = await TestGame.start();
const step = (name: string, page: Page, action: () => Promise<void>) => report.step(name, action, () => [page]);

const currentTask = (page: Page) => evaluate<string>(page, 'game.guide.duty.k');
const lookStraightAhead = (page: Page) => evaluate(page, 'game.input.yaw=0;game.input.pitch=0');
const isTaskOtherThan = (task: string) => `game.guide.duty.k!=='${task}'`;

async function workWithTheUseKey(page: Page) {
  await step('landing: looking at a flower nearby and holding E is enough', page, async () => {
    await waitUntil(page, 'game.net.flowers');
    const lavender = await page.evaluate((species) => {
      const { net, world } = game;
      const flower = world.flowers.find(
        ({ id, species: ownSpecies, y }: any) =>
          world.open[ownSpecies] && ownSpecies === species && y < 60 && net.flowers[id] >> 4 > 8,
      );
      return flower && ({ x: flower.x, y: flower.y, z: flower.z } as { x: number; y: number; z: number });
    }, FlowerSpecies.lavender);
    assert.ok(lavender, 'no open lavender');
    await sendDev(page, { tp: [lavender.x + 4, lavender.y + 7, lavender.z + 15], set: FIT });
    await evaluate(page, 'game.input.yaw=0.1;game.input.pitch=-0.25');
    await waitUntil(page, 'game.assist.spot&&game.assist.spot.id>=0');
    const chosenFlower = await evaluate<number>(page, 'game.assist.spot.id');
    await waitUntil(page, shows('.prompt', messagePattern(en.actions.landOn)));
    await holdKey(page, 'KeyE', inMode(Mode.walk), 6000);
    const distance = await page.evaluate((id) => {
      const flower = game.world.flowers[id];
      const { self } = game;
      return Math.hypot(flower.x - self.x, flower.y - self.y, flower.z - self.z);
    }, chosenFlower);
    assert.ok(distance < 5, `landed ${distance.toFixed(1)} away from the chosen flower`);
  });

  await step('comb: each cell needs its own press, a release in the bright zone pays more', page, async () => {
    const PLAIN = 1;
    const FINE = 2;
    const grades = () => evaluate(page, 'window.grades');
    const goToTaskCell = async () => {
      // a bot may clean the cell first: then the guide names another one
      for (let attempt = 0; attempt < 6; attempt++) {
        await sendDev(page, { cell: await evaluate<number>(page, 'game.guide.step.cell') });
        const isThere = waitUntil(page, `game.guide.far<3&&game.self.hint===${Hint.clean}`, 1500);
        if (await isThere.then(Boolean, () => false)) return;
      }
      assert.fail('no dirty cell stayed dirty');
    };
    await sendDev(page, { cell: MIDDLE_CELL, duty: 'clean', set: FIT });
    await waitUntil(page, `${hasTask('clean')}&&game.guide.step&&game.guide.step.cell!==undefined`);
    await page.evaluate(() => {
      const grades: number[] = [];
      (window as any).grades = grades;
      game.net.listen('work', (message: any) => grades.push(message.q));
    });

    await goToTaskCell();
    await releaseInBrightZone(page);
    await waitUntil(page, 'game.guide.duty.n>=1', 3000);
    assert.deepEqual(await grades(), [FINE]);
    await waitUntil(page, `document.querySelector('.grade.g2')`, 2000);
    if (process.env.SHOT) await page.screenshot({ path: '.shots/work-fine.png' });
    await page.waitForTimeout(500);

    await goToTaskCell();
    await page.keyboard.down('KeyE');
    await waitUntil(page, 'game.guide.duty.n>=2', 9000);
    await page.waitForTimeout(3500);
    assert.equal(await evaluate(page, 'game.guide.duty.n'), 2, 'holding E went on to another cell');
    assert.ok(await evaluate(page, `!!document.querySelector('.prompt.spent')||game.self.hint===0`));
    await page.keyboard.up('KeyE');
    assert.deepEqual(await grades(), [FINE, PLAIN]);
  });

  await step('hunger: clinging to the comb and resting brings energy back when there is no honey', page, async () => {
    await sendDev(page, { cell: MIDDLE_CELL, set: { ...FIT, energy: 9 } });
    await waitUntil(page, 'game.self.energy<12');
    await holdKey(page, 'KeyE', 'game.self.energy>13', 12_000);
  });
}

async function meetHornets(page: Page) {
  await step('enemy: a hornet from behind is shown with an arrow at the edge and a warning', page, async () => {
    await page.evaluate((warning) => {
      const watch = window as any;
      watch.warnings = 0;
      setInterval(() => {
        const isWarning = [...document.querySelectorAll('.th.hornet.hot')].some(
          (sign) => sign.textContent!.includes(warning) && !sign.querySelector<HTMLElement>('.ar')!.hidden,
        );
        if (isWarning) watch.warnings++;
      }, 30);
    }, en.creatures.hunting);
    await sendDev(page, { tp: [260, 50, -420], set: FIT });
    await lookStraightAhead(page);
    await page.waitForTimeout(250);
    await sendDev(page, { hornet: [10, 6, 60], chase: 8 });
    await waitUntil(page, 'game.threats.hunter&&window.warnings>0', 6000);
    const glow = await evaluate<number>(page, `Number(document.querySelector('.peril').style.opacity)`);
    assert.ok(glow > 0.05, 'no glow from the direction of the hornet');
  });

  await step('injury: flash on the screen, number and wound', page, async () => {
    await page.evaluate(() => {
      const watch = window as any;
      watch.strongestFlash = 0;
      watch.hasSeenNumber = false;
      setInterval(() => {
        if (game.fx.hit) watch.strongestFlash = Math.max(watch.strongestFlash, game.fx.hit[2]);
        if (document.querySelector('.num')) watch.hasSeenNumber = true;
      }, 8);
    });
    await sendDev(page, { set: { hp: 90 }, hurt: 30 });
    await waitUntil(page, 'window.strongestFlash>0.2&&window.hasSeenNumber', 4000);
    await waitUntil(page, 'game.self.hp<70');
  });

  await step('attack: looking at the enemy and holding the key catches up and stings', page, async () => {
    await sendDev(page, { tp: [-300, 60, 300], set: FIT });
    await evaluate(page, `window.hits=0;game.net.listen('hit',()=>window.hits++)`);
    await lookStraightAhead(page);
    await page.waitForTimeout(250);
    await sendDev(page, { hornet: [5, 3, -24], still: 1 });
    await waitUntil(page, 'game.assist.foe', 5000);
    const startDistance = await evaluate<number>(page, 'game.assist.foe.distance');
    await evaluate(page, `game.input.touchButtons|=${Button.attack}`);
    await waitUntil(page, `game.assist.busy==='foe'`, 3000);
    await waitUntil(page, 'window.hits>1', 9000);
    await evaluate(page, `game.input.touchButtons&=~${Button.attack}`);
    assert.ok(startDistance > 14, `distance at the start ${startDistance}`);
  });
}

async function followTasks(page: Page) {
  await step('task: the area is marked on the ground and with a beam of light', page, async () => {
    await sendDev(page, { tp: [230, 110, 330], duty: 'visit', set: FIT });
    await waitUntil(page, `${hasTask('visit')}&&game.fx.goalColor&&game.fx.goalColor[3]>0`);
    const [x, , z, radius] = await evaluate<[number, number, number, number]>(page, 'game.guide.duty.at');
    assert.ok(radius > 5);
    await waitUntil(page, `game.effects.marks.some(mark=>mark[7]===${TASK_AREA_MARK})`, 3000);
    const ground = await evaluate<number>(page, `game.world.height(${x},${z})`);
    await sendDev(page, { tp: [x, ground + 30, z] });
  });

  await step('finished task: the reward is announced, the chosen next task is introduced', page, async () => {
    await waitUntil(page, `document.querySelector('.fest.f-done')`, 7000);
    assert.match(
      await evaluate<string>(page, `document.querySelector('.fest.f-done').textContent`),
      messagesInOrder(en.play.taskDone, en.tasks.duties.visit.title, en.play.rewardEnergy),
    );
    await waitUntil(page, `document.querySelectorAll('.choice.offer .cc').length===3`, 9000);
    const chosen = await evaluate<string>(page, `document.querySelectorAll('.choice.offer .cc b')[1].textContent`);
    await page.keyboard.press('Digit2');
    const introduced = `document.querySelector('.fest.f-duty h2')?.textContent===${JSON.stringify(chosen)}`;
    await waitUntil(page, introduced, 9000);
    assert.equal(await evaluate(page, `document.querySelector('.duty h2').textContent`), chosen);
    assert.equal(await evaluate(page, `document.querySelector('.choice.offer:not([hidden])')`), null);
  });

  await step('another task: N brings a new one, but not a second one right after it', page, async () => {
    await page.waitForTimeout(400);
    const first = await currentTask(page);
    await page.keyboard.press('KeyN');
    await waitUntil(page, isTaskOtherThan(first), 6000);
    const second = await currentTask(page);
    await page.keyboard.press('KeyN');
    await page.waitForTimeout(500);
    assert.equal(await currentTask(page), second);
  });

  await step('flight rings: flying through the next ring counts', page, async () => {
    const DISTANCE_BEFORE_RING = 9;
    await sendDev(page, { duty: 'orient', set: FIT });
    await waitUntil(page, `${hasTask('orient')}&&game.guide.rings().length>0`);
    const ring = await evaluate<number[]>(page, 'game.guide.rings()[0]');
    const [x, y, z, , directionX, , directionZ] = ring as [number, number, number, number, number, number, number];
    await sendDev(page, { tp: [x - directionX * DISTANCE_BEFORE_RING, y, z - directionZ * DISTANCE_BEFORE_RING] });
    await evaluate(page, `game.input.yaw=${Math.atan2(-directionX, -directionZ)};game.input.pitch=0`);
    await page.waitForTimeout(150);
    await holdKey(page, 'KeyW', 'game.guide.duty.n>=1', 6000);
  });
}

/** Finds a distance label of a sign that lies under the task card or a touch button. Returns '' when all are free. */
const findCoveredSign = (page: Page) =>
  page.evaluate(() => {
    const MARGIN = 4;
    const covers = [...document.querySelectorAll('.duty,#touch .tb')]
      .map((element) => element.getBoundingClientRect())
      .filter((box) => box.width > 8);
    for (const label of document.querySelectorAll('.th .d,.pin .d,.mark .d')) {
      const box = label.getBoundingClientRect();
      if (!box.width || getComputedStyle(label).visibility === 'hidden') continue;
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const isCovered = covers.some(
        (cover) =>
          x > cover.left + MARGIN && x < cover.right - MARGIN && y > cover.top + MARGIN && y < cover.bottom - MARGIN,
      );
      if (isCovered) return `${label.parentElement!.parentElement!.className} ${Math.round(x)},${Math.round(y)}`;
    }
    return '';
  });

async function playOnPhone(page: Page) {
  await step('phone: signs do not slip under the task card and the buttons', page, async () => {
    await sendDev(page, { tp: [300, 60, 100], duty: 'nectar', set: { ...FIT, nectar: 0 } });
    await waitUntil(page, `game.guide.step&&${hasTask('nectar')}`);
    await sendDev(page, { hornet: [-40, 10, 30], still: 1 });
    let covered = '';
    // looks all around in 14 turns
    for (let turn = 0; turn < 14 && !covered; turn++) {
      await evaluate(page, 'game.input.yaw+=0.45');
      await page.waitForTimeout(420);
      covered = await findCoveredSign(page);
    }
    assert.equal(covered, '');
  });

  await step(
    'phone: the card opens, its button for another task does not overlap the counter and works',
    page,
    async () => {
      const skip = page.locator('.duty .skip');
      // on a phone the card of a new task folds up after a while, and is one line until it is touched
      await skip.waitFor({ state: 'hidden' });
      await page.locator('.duty h2').tap();
      await skip.waitFor();
      const overlap = await page.evaluate(() => {
        const button = document.querySelector('.duty .skip')!.getBoundingClientRect();
        const counter = document.querySelector('.duty .n')!.getBoundingClientRect();
        const width = Math.min(button.right, counter.right) - Math.max(button.left, counter.left);
        return Math.min(width, Math.min(button.bottom, counter.bottom) - Math.max(button.top, counter.top));
      });
      assert.ok(overlap <= 1, `overlap ${overlap}px`);
      const task = await currentTask(page);
      await skip.tap();
      await waitUntil(page, isTaskOtherThan(task), 6000);
    },
  );
}

const [worker, fighter, scout, phone] = await Promise.all([
  testGame.openFitPlayer(DESKTOP),
  testGame.openFitPlayer(DESKTOP),
  testGame.openFitPlayer(DESKTOP),
  testGame.openFitPlayer(PHONE),
]);
await Promise.all([workWithTheUseKey(worker), meetHornets(fighter), followTasks(scout), playOnPhone(phone)]);
report.checkConsole(testGame.consoleErrors(/WebSocket|pointer ?lock/i));
await testGame.close();
report.finish();
