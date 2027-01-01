// The winter: snow that is pushed out of the entrance, a numb bee that somebody warms on a phone, a mouse on the comb that
// runs away, and a night of frost in which two bees keep the cluster warm. Silent, opens no window.
import assert from 'node:assert/strict';
import { offsetFor } from '../../scripts/stage.ts';
import { Act, Mode } from '../../shared/actions.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { announces, hasTaskWithPlace, inMode, shows } from './lib/conditions.ts';
import { evaluate, holdKey, sendDev, type View, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, PHONE, TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

const WINTER = 3.3;
const NOON = 0.5;
const MIDDLE_CELL = 17130;
/** Snow that nearly closes the entrance, and what is left after the first load. */
const DEEP_SNOW = 0.9;
const LESS_SNOW = 0.8;
/** A bee that leaves the cluster walks for a while before she gets numb. */
const STRAYING_MS = 40_000;
/** With this the rim of the picture is clearly frozen. */
const ICY = 0.12;

/** So far from the place of the task the bee can lie (cm). */
const NUMB_RANGE = 4;

/** The bee who cannot move any more, as soon as she lies still. Others only sleep: the task says where she is. */
const NUMB_BEE = `[...game.net.remotes.values()].find(({net,act})=>{
  const place=game.seen(net.id);
  const [x,y,z]=game.guide.duty.at??[];
  return act===${Act.sleep}&&!!place&&Math.hypot(place.x-x,place.y-y,place.z-z)<${NUMB_RANGE};
})`;
const CELL_ABOVE_HER = `(()=>{
  const {x,y,z}=game.seen(${NUMB_BEE}.net.id);
  const distances=Array.from(game.net.comb,(_,cell)=>{
    const [cellX,cellY,cellZ]=game.world.cell(cell);
    return Math.hypot(cellX-x,cellY-y-1.6,cellZ-z);
  });
  return distances.indexOf(Math.min(...distances.filter(Number.isFinite)));
})()`;
const IS_MOUSE_INSIDE = `(()=>{
  const mouse=[...game.net.remotes.values()].find(({net})=>net.kind===${Kind.mouse});
  const place=mouse&&game.seen(mouse.net.id);
  return !!place&&game.world.inHive(place.x,place.y,place.z)>.9;
})()`;

limitTime(110);
const report = new Report();
const testGame = await TestGame.start({ TIME_OFFSET: String(offsetFor(WINTER, NOON)) });
const [ada, bora] = await Promise.all([testGame.openFitPlayer(DESKTOP), testGame.openFitPlayer(PHONE)]);
const pages = [ada, bora];

/** Presses a button of the phone until a condition is true. */
async function holdTouch(page: View, button: number, condition: string, timeout?: number) {
  await evaluate(page, `game.input.touchButtons|=${button}`);
  await waitUntil(page, condition, timeout);
  await evaluate(page, `game.input.touchButtons&=~${button}`);
}
const standOn = async (page: View, cell: number) => {
  await sendDev(page, { cell, set: FIT });
  await waitUntil(page, inMode(Mode.walk));
};
const bothSee = (condition: string, timeout?: number) =>
  Promise.all(pages.map((page) => waitUntil(page, condition, timeout)));

await Promise.all(pages.map((page) => sendDev(page, { taught: 1, duty: 'free', wx: 'clear', cell: MIDDLE_CELL })));
await bothSee(inMode(Mode.walk));

const clearSnow = () =>
  report.step(
    'snow in the entrance is pushed out',
    async () => {
      await sendDev(ada, { hive: { snow: DEEP_SNOW }, duty: 'snow' });
      await waitUntil(ada, `${hasTaskWithPlace('snow')}&&session.colony.snow>${LESS_SNOW}`);
      await waitUntil(ada, `game.scene.props.drift>${LESS_SNOW}`);
      const [x, y, z] = await evaluate<number[]>(ada, 'game.world.gate(0)');
      await sendDev(ada, { tp: [x! - 1.5, y! - 3, z! + 9], mode: Mode.walk, set: FIT });
      await holdKey(ada, 'KeyE', 'game.guide.duty.n>=1', 12_000);
      await waitUntil(ada, `session.colony.snow<${LESS_SNOW}`);
    },
    () => [ada],
  );

const warmNumbBee = () =>
  report.step(
    'a numb bee is warmed up',
    async () => {
      await standOn(bora, MIDDLE_CELL);
      await sendDev(bora, { hive: { numb: 1 }, duty: 'thaw' });
      await waitUntil(bora, hasTaskWithPlace('thaw'));
      await waitUntil(bora, `!!${NUMB_BEE}`, STRAYING_MS);
      await standOn(bora, await evaluate<number>(bora, CELL_ABOVE_HER));
      await holdTouch(bora, Button.use, 'game.guide.duty.n>=1', 12_000);
    },
    () => [bora],
  );

await Promise.all([clearSnow(), warmNumbBee()]);

await report.step(
  'a mouse comes in, and the sting of a bee drives it off',
  async () => {
    await standOn(ada, MIDDLE_CELL);
    await sendDev(ada, { event: 'mouse' });
    await bothSee(shows('.evt .a', en.tasks.events.mouse.title));
    await waitUntil(ada, IS_MOUSE_INSIDE, 20_000);
    await sendDev(ada, { slay: Kind.mouse });
    await bothSee(announces(en.play.eventWon), 15_000);
    await waitUntil(ada, `!document.querySelector('.evt').checkVisibility()`);
  },
  () => pages,
);

await report.step(
  'in a night of frost the picture freezes at its rim, and two bees warm the cluster',
  async () => {
    await Promise.all([standOn(ada, MIDDLE_CELL), standOn(bora, MIDDLE_CELL + 2)]);
    await sendDev(ada, { event: 'frost' });
    await bothSee(shows('.evt .a', en.tasks.events.frost.title));
    await bothSee(`game.fx.frost>${ICY}`);
    await Promise.all([
      holdKey(ada, 'KeyR', `parseInt(document.querySelector('.evt .n').textContent)>=5`, 15_000),
      holdTouch(bora, Button.warm, `parseInt(document.querySelector('.evt .n').textContent)>=5`, 15_000),
    ]);
    const temperature = await evaluate<number>(ada, 'session.colony.temp');
    assert.ok(temperature < 36, `${temperature} °C`);
  },
  () => pages,
);

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
