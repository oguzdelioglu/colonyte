// The work for two on two pages, each task from its start to its end with the keys of both: from mouth to mouth, found by a
// dance, decoy, cluster, guarded harvest, heavy load, lantern, convoy and wing duet. The relay race is in bond.ts, the
// contests are in contests.ts. Silent, opens no window.
import type { Page } from 'playwright-core';
import { offsetFor } from '../../scripts/stage.ts';
import { CARRY, CONVOY, DUET, type JointTask, MOUTH } from '../../shared/joint.ts';
import { RINGS } from '../../shared/rings.ts';
import { Couple, hasDone, hasPart } from './lib/couple.ts';
import { comesTrue, evaluate, holdKey, IS_BRIGHT, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { cellAt, hoverAt, IN_THE_AIR, land, MEADOW, standOnCell, standOnFlower } from './lib/standing.ts';
import { TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

/** A cell in the middle of a comb. Two bees on cells with this distance can reach each other. */
const CELL = cellAt(3, 45, 30);
const BESIDE = 2;
/** More flowers than a harvest can take, and more presses than any work on the comb. */
const MOST_FLOWERS = 12;
const MOST_PRESSES = 12;
/** After this time the next flower has more. */
const LONGEST_DRINK_MS = 2500;
/** So long after a beat the turn has changed, unless the key was released too early. */
const LATEST_TURN_MS = 2000;
/** Season and time of day of the lantern: the evening before a long night. */
const NIGHT = offsetFor(1.35, 0.85);

limitTime();
const report = new Report();
const testGame = await TestGame.start();
const couple = await Couple.open(testGame);
const { ada, bora } = couple;
const story = report.story('activities', () => [...couple.pages]);

const isOver = (task: JointTask) => `game.guide.duty.k!=='${task}'`;

/** Plays a task, and looks at the end whether both have got their reward. */
async function play(task: JointTask, act: () => Promise<void>) {
  await couple.begin(task);
  await act();
  const { title } = en.tasks.duties[task];
  await couple.checkEnd(title, title);
}

/** One well-timed press after the other until the condition is true. */
async function work(page: Page, until: string) {
  for (let i = 0; i < MOST_PRESSES && !(await evaluate<boolean>(page, until)); i++) {
    await holdKey(page, 'KeyE', `${until}||${IS_BRIGHT}`);
    await waitUntil(page, `!${IS_BRIGHT}`);
  }
  await waitUntil(page, until);
}

/** Drinks from one flower after the other until the condition is true. `beside`: what the other one does at each of them. */
async function gather(page: Page, until: string, beside: (flower: { x: number; z: number }) => Promise<void>) {
  for (let i = 0; i < MOST_FLOWERS && !(await evaluate<boolean>(page, until)); i++) {
    await standOnFlower(page, { nectar: 6, pollen: 6, which: (0.13 + i * 0.37) % 1 });
    await beside(await evaluate(page, '({x:game.self.x,z:game.self.z})'));
    await page.keyboard.down('KeyE');
    // until nothing is left in the flower
    await comesTrue(page, until, LONGEST_DRINK_MS);
    await page.keyboard.up('KeyE');
  }
}

await story('from mouth to mouth: one brings nectar, the other one stores it', () =>
  play('mouth', async () => {
    await standOnCell(ada, CELL, { nectar: MOUTH.crop + 0.2 });
    await standOnCell(bora, CELL + BESIDE);
    await waitUntil(ada, hasPart('give'));
    await work(ada, hasPart('stay'));
    await waitUntil(bora, `${hasPart('store')}&&game.guide.step.cell>=0`);
    const [cell, nectar] = await evaluate<[number, number]>(bora, '[game.guide.step.cell,game.self.nectar]');
    await standOnCell(bora, cell, { nectar });
    await work(bora, isOver('mouth'));
  }),
);

await story('found by a dance: one dances, the other one reads it, and both harvest there', async () => {
  await sendDev(ada, { set: { site: { ...MEADOW, sp: 0, q: 6 } } });
  await play('find', async () => {
    await standOnCell(ada, CELL);
    await standOnCell(bora, CELL + BESIDE);
    await waitUntil(ada, hasPart('dance'));
    await ada.keyboard.press('KeyG');
    await couple.bothSee(hasPart('seek'));
    await Promise.all(couple.pages.map((page, index) => hoverAt(page, { ...MEADOW, x: MEADOW.x + index * 30 }, 16)));
    await couple.bothSee(hasPart('gather'));
    // what is in the baskets counts as soon as they are full
    for (const page of couple.pages) await sendDev(page, { set: { pollen: 1 } });
  });
});

await story('decoy: while the animal looks at one of them, the other one strikes', () =>
  play('decoy', async () => {
    await waitUntil(ada, 'game.guide.duty.foe');
    await couple.toPlace(ada, [12, 8, 10]);
    await couple.toPlace(bora, [-50, 14, 40]);
    for (let i = 0; i < 20 && !(await comesTrue(bora, hasPart('strike', 'lure'), 600)); i++)
      await couple.toPlace(ada, [12, 8, 10]);
    const [striker] = await couple.whoHas('strike');
    await sendDev(striker, { slay: await evaluate<number>(striker, 'game.guide.duty.foe[1]') });
  }),
);

await story('cluster: the two warm the hive side by side', () =>
  play('cluster', async () => {
    await standOnCell(ada, CELL);
    await standOnCell(bora, CELL + BESIDE);
    await couple.bothSee(hasPart('warm'));
    await Promise.all(couple.pages.map((page) => holdKey(page, 'KeyR', isOver('cluster'))));
  }),
);

await story('guarded harvest: the robber has to go before it continues', () =>
  play('harvest', async () => {
    const [bee, guard] = await couple.whoHas('gather', 'alone');
    const keepWatch = async (flower: { x: number; z: number }) => {
      await hoverAt(guard, { x: flower.x + 20, z: flower.z }, 20);
      await waitUntil(bee, hasPart('gather', 'hide'));
    };
    await gather(bee, hasPart('hide'), keepWatch);
    await waitUntil(guard, hasPart('defend'));
    await sendDev(guard, { clear: 1 });
    await waitUntil(bee, hasPart('gather', 'alone'));
    await gather(bee, isOver('harvest'), keepWatch);
  }),
);

await story('heavy load: both lift it, carry it through the rings and drop it', () =>
  play('carry', async () => {
    await Promise.all(couple.pages.map((page) => couple.toPlace(page, [0, 2, 0])));
    await couple.bothSee(hasPart('bring'));
    for (let ring = 1; ring <= RINGS.carry!; ring++) {
      await couple.sideBySide(CARRY.length);
      await couple.bothSee(hasDone(ring + 1));
    }
    await couple.sideBySide(CARRY.length, 4);
  }),
);

await story('convoy: one flies ahead, the other one fetches back those that stray', () =>
  play('convoy', async () => {
    await couple.sideBySide(12);
    const [leader, shepherd] = await couple.whoHas('lead', 'pause');
    for (let ring = 1; ring <= RINGS.convoy!; ring++) {
      await couple.toPlace(leader);
      await couple.toPlace(shepherd, [0, 4, 12]);
      await couple.bothSee(`${isOver('convoy')}||${hasDone(ring)}`);
      if (!(CONVOY.straysAfter as readonly number[]).includes(ring)) continue;
      await waitUntil(shepherd, hasPart('fetch'));
      while (!(await comesTrue(shepherd, hasPart('follow'), 500))) await couple.toPlace(shepherd);
    }
  }),
);

await story('wing duet: one beat each in turn, in the entrance of the hive', () =>
  play('duet', async () => {
    await couple.sideBySide(5, 2);
    for (const page of couple.pages) await land(page);
    await couple.bothSee(hasPart('beat', 'listen'));
    // a beat that is missed gives the turn to the other one
    for (let beat = 0; beat < DUET.beats * 2 && !(await evaluate<boolean>(ada, isOver('duet'))); beat++) {
      const [bee, listener] = await couple.whoHas('beat');
      await waitUntil(bee, `!${IS_BRIGHT}`);
      await holdKey(bee, 'KeyE', IS_BRIGHT);
      await comesTrue(listener, `${isOver('duet')}||${hasPart('beat')}`, LATEST_TURN_MS);
    }
  }),
);

await story('lantern: at night one of them brings the light, and half-way they change places', async () => {
  await sendDev(ada, { offset: NIGHT });
  await play('lantern', async () => {
    for (const half of [1, 2]) {
      const [bee, light] = await couple.whoHas('pick', 'dark');
      const bringLight = async (flower: { x: number; z: number }) => {
        await hoverAt(light, { x: flower.x + 9, z: flower.z }, 20);
        await waitUntil(light, IN_THE_AIR);
      };
      await gather(bee, half === 1 ? hasPart('shine', 'near') : isOver('lantern'), bringLight);
    }
  });
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
