// Why a bee cannot take off, told at once, and one short press that is enough: on the ground, in the pond, on a phone.
// The same words warn a bee in the air before it has to land. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { Mode } from '../../shared/actions.ts';
import { POND } from '../../shared/world.ts';
import { inMode } from './lib/conditions.ts';
import { comesTrue, evaluate, holdKey, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { hoverAt, IN_THE_AIR, MEADOW, ON_FOOT, standAt } from './lib/standing.ts';
import { DESKTOP, PHONE, TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

/** An answer to the fly key comes within this time. */
const ANSWER_MS = 500;
/** A computer with other work to do draws only a few pictures per second. The answer is in one of the first then. */
const ANSWER_FRAMES = 2;
/** A bee that waited would have taken off after this time. */
const LONG_ENOUGH_MS = 4500;
/** A bee that is still in the air after this time will not fall back on the ground. */
const STAYS_UP_MS = 900;

limitTime();
const report = new Report();
const testGame = await TestGame.start();

/** What the page shows after a press: when the note has come, in which picture and with which words, and when it flies. */
interface Answer {
  note: number;
  frames: number;
  text: string;
  flies: number;
}
/** Runs in the page: looks at every picture after the next press of a key or a button. */
const WATCH = `window.watchPress=()=>{
  const answer=window.answer={note:-1,frames:0,text:'',flies:-1};
  const begin=(press)=>{
    const look=()=>{
      const after=Math.round(performance.now()-press.timeStamp);
      const note=document.querySelector('.flight');
      if(answer.note<0)answer.frames++;
      if(answer.note<0&&note&&!note.hidden){answer.note=after;answer.text=note.textContent}
      if(answer.flies<0&&${IN_THE_AIR})answer.flies=after;
      if(window.answer===answer)requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  };
  for(const name of ['keydown','pointerdown'])addEventListener(name,begin,{once:true,capture:true});
}`;
const NOTE_IS_GONE = `document.querySelector('.flight').hidden`;
const notes = (text: string) =>
  `!${NOTE_IS_GONE}&&document.querySelector('.flight').textContent.includes(${JSON.stringify(text)})`;

/** Presses the fly key for a moment and waits for the note, or for the flight. */
async function pressOnce(page: Page, press: () => Promise<void>): Promise<Answer> {
  await evaluate(page, 'watchPress()');
  await press();
  await waitUntil(page, 'answer.note>=0||answer.flies>=0');
  const answer = await evaluate<Answer>(page, 'answer');
  const isQuick = answer.note <= ANSWER_MS || answer.frames <= ANSWER_FRAMES;
  assert.ok(isQuick, `the answer took ${answer.note} ms and ${answer.frames} pictures`);
  return answer;
}
const withSpace = (page: Page) => () => page.keyboard.press('Space', { delay: 60 });

/** Without another press, and it does not sink back. */
async function takesOffByItself(page: Page) {
  await waitUntil(page, IN_THE_AIR);
  await waitUntil(page, NOTE_IS_GONE);
  assert.equal(await comesTrue(page, `!(${IN_THE_AIR})`, STAYS_UP_MS), false, 'it has landed again');
}

async function open(screen: typeof DESKTOP) {
  const page = await testGame.openFitPlayer(screen);
  await sendDev(page, { taught: 1, clear: 1, duty: 'free', wx: 'clear' });
  await evaluate(page, WATCH);
  return page;
}
const [ada, phone] = await Promise.all([open(DESKTOP), open(PHONE)]);
const step = (name: string, action: () => Promise<void>) => report.step(name, action, () => [ada]);

const DELAYS = [
  { name: 'cold wings', state: { heat: 12 }, title: en.flight.cold, help: en.flight.coldHelp },
  { name: 'wet wings', state: { wet: 0.9 }, title: en.flight.wet, help: en.flight.wetHelp },
  { name: 'a daze', state: { stun: 2 }, title: en.flight.stunned, help: en.flight.stunnedHelp },
];
for (const { name, state, title, help } of DELAYS) {
  await step(`${name}: the page says so, and after one short press the bee takes off by itself`, async () => {
    await standAt(ada, MEADOW);
    await sendDev(ada, { set: state });
    await waitUntil(ada, '!(game.self.flags&1)||game.self.heat<20||game.self.wet>.5');
    const { text } = await pressOnce(ada, withSpace(ada));
    assert.ok(text.includes(title) && text.includes(help), text);
    await takesOffByItself(ada);
  });
}

await step('a healthy bee takes off at once, without a note, however short the press', async () => {
  await standAt(ada, MEADOW);
  const { note } = await pressOnce(ada, () => ada.keyboard.press('Space'));
  assert.equal(note, -1);
});

await step('without strength the bee stays down and hears what helps, for a moment', async () => {
  await standAt(ada, MEADOW);
  await sendDev(ada, { set: { energy: 0 } });
  await waitUntil(ada, 'game.self.energy<1');
  const { text } = await pressOnce(ada, withSpace(ada));
  assert.ok(text.includes(en.flight.tired), text);
  await waitUntil(ada, `document.querySelector('.flight kbd')?.textContent==='E'&&${notes(en.work.rest)}`);
  await waitUntil(ada, NOTE_IS_GONE);
  assert.equal(await evaluate(ada, 'game.self.mode'), Mode.walk);
});

await step('whoever opens a window does not take off behind it', async () => {
  await standAt(ada, MEADOW);
  await sendDev(ada, { set: { heat: 12 } });
  await waitUntil(ada, 'game.self.heat<14');
  await pressOnce(ada, withSpace(ada));
  await ada.keyboard.press('Escape');
  await waitUntil(ada, `document.querySelector('dialog[open]')&&!game.flight.isWaiting`);
  assert.equal(await comesTrue(ada, IN_THE_AIR, LONG_ENOUGH_MS), false);
  await ada.getByRole('button', { name: en.pause.back }).click();
  await waitUntil(ada, `!document.querySelector('dialog')&&game.input.enabled`);
});

await step('in the air the page warns first, and says why the bee sinks', async () => {
  await hoverAt(ada, MEADOW, 60, { heat: 25.2 });
  await waitUntil(ada, notes(en.flight.coldSoon));
  await sendDev(ada, { set: { heat: 18 } });
  await waitUntil(ada, notes(en.flight.coldAir));
  await waitUntil(ada, ON_FOOT);
  await waitUntil(ada, NOTE_IS_GONE);
});

await step('one press gets the bee out of the pond', async () => {
  const shallow = { x: POND.x, z: POND.z };
  await hoverAt(ada, shallow, 8);
  await holdKey(ada, 'KeyC', 'game.self.swim>0&&game.predictor.body.swim>0');
  await ada.keyboard.press('Space', { delay: 60 });
  await waitUntil(ada, `${IN_THE_AIR}&&game.self.y>${POND.level + 3}`);
});

await step('on a phone one tap is enough, and the button stays lit while the bee warms up', async () => {
  await standAt(phone, { x: MEADOW.x + 120, z: MEADOW.z });
  // the keys have put the buttons away
  await phone.touchscreen.tap(PHONE.width / 2, PHONE.height / 3);
  const button = phone.locator('.tb[data-name=up]');
  await button.waitFor();
  await sendDev(phone, { set: { heat: 12 } });
  await waitUntil(phone, 'game.self.heat<14');
  const { text } = await pressOnce(phone, () => button.tap());
  assert.ok(text.includes(en.flight.cold), text);
  await waitUntil(phone, `document.querySelector('.tb[data-name=up]').classList.contains('lit')&&${inMode(Mode.walk)}`);
  const { left, right } = await phone.locator('.flight').evaluate((note) => note.getBoundingClientRect());
  assert.ok(left >= 0 && right <= PHONE.width, `the note reaches from ${left} to ${right}`);
  await takesOffByItself(phone);
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
