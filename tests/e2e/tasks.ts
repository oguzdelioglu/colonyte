// The livelier tasks on real pages, each from its start to its end with the keys: five in the hive, six outside by day and
// two at night. Three players are at it at the same time, and at the end the night begins. What a party does with them is in
// tests/unit/. `node tests/e2e/tasks.ts young stray` plays only these. Silent, opens no window.

import { offsetFor } from '../../scripts/stage.ts';
import { Hint } from '../../shared/actions.ts';
import { RINGS } from '../../shared/rings.ts';
import { COBWEB, HUNGRY, LIGHTS, MOTHS, type SceneTask, SHIFT, STRAY, YOUNG } from '../../shared/scenes.ts';
import { hasPart } from './lib/couple.ts';
import { work } from './lib/joint-work.ts';
import { comesTrue, evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { isOffered, press, SEES_FOE, Solo } from './lib/solo.ts';
import { cellAt, flyTo, HEALTHY, land, type Place, standOnCell } from './lib/standing.ts';
import { TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

/** Season and time of day of the last two tasks. */
const NIGHT = offsetFor(1.35, 0.9);
/** On the comb in the middle: among the brood, and where the foragers land. */
const BROOD = cellAt(2, 40, 30);
const DANCE_FLOOR = cellAt(2, 20, 42);
/** More visitors, or foragers, than one of the tasks has. */
const MOST_GUESTS = 16;
/** More attempts to catch the beetle than it takes. */
const MOST_GRASPS = 40;

type Play = (solo: Solo) => Promise<void>;

/** The cell to which the task leads, on the side of the middle comb on which the bee walks. */
const CELL_OF_TASK = '(([,y,z])=>game.world.nearestCell(1,game.self.x<0?-1:1,y,z))(game.guide.duty.at)';
/** The cell beside the being that the task is about, on the same side of the comb. -1: it is not seen. */
const cellBesideFoe = (up: number, aside: number) =>
  `(()=>{const foe=game.seen(game.guide.duty.foe?.[0]);
    return foe?game.world.nearestCell(1,game.self.x<0?-1:1,foe.y+${up},foe.z+${aside}):-1})()`;

const PLAYS: Record<SceneTask | 'skim', Play> = {
  async breeze(solo) {
    await solo.toPlace([0, 3, 0]);
    await land(solo.page);
    await waitUntil(solo.page, hasPart('beat'));
    await work(solo.page, solo.isOver);
  },

  async hungry({ page, hasDone }) {
    await standOnCell(page, BROOD);
    for (let fed = 1; fed <= HUNGRY.larvae; fed++) {
      await waitUntil(page, `${hasPart('seek')}&&game.guide.step.smell`);
      await standOnCell(page, await evaluate<number>(page, CELL_OF_TASK));
      await work(page, hasDone(fed));
    }
  },

  async shift({ page, isOver, hasDone, hasLeft }) {
    await standOnCell(page, DANCE_FLOOR);
    for (let taken = 1; taken <= SHIFT.foragers; taken++) {
      for (let i = 0; i < MOST_GUESTS && !(await evaluate<boolean>(page, hasDone(taken))); i++) {
        await waitUntil(page, `${isOver}||${hasPart('take')}&&${SEES_FOE}`);
        const cell = await evaluate<number>(page, cellBesideFoe(1.6, 1));
        if (cell < 0) continue;
        await standOnCell(page, cell);
        await work(page, `${hasDone(taken)}||${hasLeft('take')}`);
      }
    }
  },

  async inspect(solo) {
    const { page, isOver } = solo;
    await solo.toPlace([0, 3, 0]);
    await land(page);
    for (let i = 0; i < MOST_GUESTS && !(await evaluate<boolean>(page, isOver)); i++) {
      await waitUntil(page, `${isOver}||${hasPart('check', 'drive')}`);
      // the guards of the hive have driven the robber away
      if (await evaluate<boolean>(page, hasPart('drive'))) await sendDev(page, { clear: 1 });
      else await sniffAtVisitor(solo);
      await waitUntil(page, solo.hasLeft('drive'));
    }
  },

  async beetle(solo) {
    const { page } = solo;
    await standOnCell(page, BROOD);
    await waitUntil(page, `${hasPart('chase')}&&${SEES_FOE}`);
    for (let i = 0; i < MOST_GRASPS && !(await evaluate<boolean>(page, hasPart('carry'))); i++) {
      const cell = await evaluate<number>(page, cellBesideFoe(0, 1.4));
      if (cell >= 0) await standOnCell(page, cell);
      if (await comesTrue(page, isOffered(Hint.grab), 300)) await page.keyboard.press('KeyE', { delay: 60 });
      await comesTrue(page, hasPart('carry'), 300);
    }
    await waitUntil(page, hasPart('carry'));
    await solo.toPlace();
  },

  async young(solo) {
    const { page } = solo;
    await solo.toPlace();
    const straysAfter: readonly number[] = YOUNG.straysAfter;
    for (let ring = 1; ring <= YOUNG_RINGS; ring++) {
      await waitUntil(page, hasPart('lead', 'pause'));
      await solo.toPlace();
      await solo.stay(solo.hasDone(ring));
      if (!straysAfter.includes(ring)) continue;
      await waitUntil(page, `${hasPart('fetch')}&&${SEES_FOE}`);
      await solo.follow(solo.hasLeft('fetch'));
    }
  },

  async stray(solo) {
    const { page } = solo;
    for (let trace = 1; trace <= STRAY.traces; trace++) {
      await solo.toPlace([2, 1, 0]);
      await waitUntil(page, solo.hasDone(trace));
    }
    await sendDev(page, { set: { nectar: 4 } });
    await waitUntil(page, `${hasPart('feed')}&&${SEES_FOE}`);
    const [x, y, z] = (await solo.placeOfFoe())!;
    await sendDev(page, { tp: [x + 2.1, y + 0.5, z + 0.8], mode: 1, set: { ...HEALTHY, nectar: 4 } });
    await waitUntil(page, isOffered(Hint.give));
    await work(page, hasPart('bring'));
    // she follows by herself, and is at home when she is there as well
    await solo.toPlace();
    await solo.stay(solo.isOver);
  },

  async scout(solo) {
    const { page } = solo;
    await waitUntil(page, 'game.guide.step.smell&&!game.guide.step.target');
    await solo.toPlace([0, 20, 0]);
    await waitUntil(page, hasPart('home'));
    await standOnCell(page, BROOD);
    await waitUntil(page, hasPart('dance'));
    await page.keyboard.press('KeyG');
  },

  async butterfly(solo) {
    await waitUntil(solo.page, SEES_FOE);
    await solo.follow(solo.isOver);
  },

  async cobweb(solo) {
    const { page } = solo;
    const [nx, nz] = await evaluate<[number, number]>(
      page,
      `(()=>{const [x,,z]=game.guide.duty.at;
        const web=game.world.webs.reduce((a,b)=>Math.hypot(a.x-x,a.z-z)<Math.hypot(b.x-x,b.z-z)?a:b);return [web.nx,web.nz]})()`,
    );
    await solo.toPlace([nx * 40, 3, nz * 40]);
    for (let thread = 1; thread <= COBWEB.threads; thread++) {
      await waitUntil(page, `${hasPart('cut')}&&(game.guide.duty.cut?.length??0)===${thread - 1}`);
      await solo.toPlace();
      // the key may still be offered for the thread before
      await waitUntil(page, solo.isWithin(COBWEB.reach));
      await press(page, Hint.cut);
      await waitUntil(page, solo.hasDone(thread));
    }
  },

  async skim(solo) {
    for (let ring = 1; ring <= RINGS.skim!; ring++) {
      const place = await evaluate<Place>(solo.page, '(({x,y,z})=>[x,y,z])(game.guide.rings()[0])');
      await flyTo(solo.page, place);
      await waitUntil(solo.page, solo.hasDone(ring));
    }
  },

  async lights(solo) {
    const { page } = solo;
    for (let light = 1; light <= LIGHTS.lights; light++) {
      await waitUntil(page, hasPart('follow'));
      await solo.toPlace([3, 0, 0]);
      await waitUntil(page, solo.hasDone(light));
    }
    await waitUntil(page, hasPart('land'));
    await solo.toPlace([0, 2.5, 0]);
    await land(page);
  },

  async mothhunt(solo) {
    for (let caught = 1; caught <= MOTHS.moths; caught++) {
      await solo.toPlace();
      await waitUntil(solo.page, `${hasPart('catch')}&&${SEES_FOE}`);
      await solo.follow(solo.hasDone(caught));
    }
  },
};
const YOUNG_RINGS = RINGS.young!;

/** One well-timed press beside it, and it turns out to be a bee of the hive or a robber. */
async function sniffAtVisitor(solo: Solo) {
  const { page } = solo;
  const place = await solo.placeOfFoe();
  if (!place) return;
  const visitor = await evaluate<number>(page, 'game.guide.duty.foe[0]');
  const [x, y, z] = place;
  await sendDev(page, { tp: [x, y + 0.2, z + 1.9], mode: 1, set: HEALTHY });
  if (!(await comesTrue(page, isOffered(Hint.sniff), 1500))) return;
  await work(page, `${solo.hasLeft('check')}||game.guide.duty.foe?.[0]!==${visitor}`);
}

limitTime();
const report = new Report();
const testGame = await TestGame.start();
const [ada, bora, elif] = await Promise.all([
  Solo.open(testGame, 'Ada', { x: 40, z: -520 }),
  Solo.open(testGame, 'Bora', { x: 90, z: -480 }),
  Solo.open(testGame, 'Elif', { x: 700, z: 420 }),
]);

const wanted = process.argv.slice(2);

async function play(solo: Solo, tasks: (keyof typeof PLAYS)[]) {
  for (const task of tasks.filter((one) => !wanted.length || wanted.includes(one)))
    await report.step(
      `${en.tasks.duties[task].title} (${task})`,
      async () => {
        await solo.begin(task);
        await PLAYS[task](solo);
        await solo.checkEnd();
      },
      () => [solo.page],
    );
}

await Promise.all([
  play(ada, ['breeze', 'hungry', 'shift', 'inspect', 'beetle']),
  play(bora, ['young', 'stray', 'scout']),
  play(elif, ['skim', 'butterfly', 'cobweb']),
]);
await sendDev(ada.page, { offset: NIGHT });
await Promise.all([play(bora, ['mothhunt']), play(elif, ['lights'])]);

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
