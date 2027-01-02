// The friendly contests of two players on two pages, each of them from the start to its end: the countdown, the score on both
// cards, who has won, and how it stands between the two. Two at one screen are in together.ts. Silent, opens no window.
import type { Contest } from '../../shared/joint.ts';
import { RINGS } from '../../shared/rings.ts';
import { shows, showsToast } from './lib/conditions.ts';
import { Couple, hasBeenTold, hasDone, hasPart } from './lib/couple.ts';
import { evaluate, holdKey, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { standOnFlower } from './lib/standing.ts';
import { TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

/** So near the two hover beside each other at the start (cm). */
const SIDE_BY_SIDE = 12;
const WON = en.joint.won;
const lost = (winner: string) => en.joint.lost.replace('{name}', winner);
const tally = (own: number, other: number) =>
  en.joint.tally.replace('{n}', String(own)).replace('{rival}', String(other));
const against = (name: string) => en.joint.against.replace('{name}', name);

limitTime();
const report = new Report();
const testGame = await TestGame.start();
const couple = await Couple.open(testGame);
const { ada, bora } = couple;
const story = report.story('contests', () => [...couple.pages]);

/** Both come to the start, and it is counted down. */
async function start(contest: Contest) {
  await couple.begin(contest);
  await waitUntil(ada, shows('.duty .who', against('Bora')));
  await waitUntil(bora, shows('.duty .who', against('Ada')));
  await couple.sideBySide(SIDE_BY_SIDE);
  await couple.bothSee(shows('.countdown.on', '3'));
  await couple.bothSee(shows('.countdown.on', en.joint.go));
  await couple.bothSee(`!${hasPart('start', 'await', 'ready')}`);
}

const SCORE = '.duty b.n';

await story('ring duel: whoever is first through the last ring has won', async () => {
  await start('ringrace');
  const isOver = `game.guide.duty.k!=='ringrace'`;
  for (let ring = 1; ring <= RINGS.ringrace!; ring++) {
    await couple.toPlace(ada);
    await waitUntil(ada, `${isOver}||${hasDone(ring)}`);
    if (ring > 2) continue;
    await couple.toPlace(bora);
    await couple.bothSee(shows(SCORE, `${ring} : ${ring}`));
  }
  await couple.checkEnd(WON, lost('Ada'));
  await waitUntil(ada, hasBeenTold(tally(1, 0)));
  await waitUntil(bora, hasBeenTold(tally(0, 1)));
});

await story('pollen duel: whoever has more when the time is up has won', async () => {
  await start('pollenrace');
  await standOnFlower(bora, { pollen: 12 });
  await holdKey(bora, 'KeyE', hasDone(4));
  await waitUntil(bora, shows(SCORE, /^\d+ : 0 · \d+/));
  await waitUntil(ada, shows(SCORE, /^0 : [1-9]\d* · \d+/));
  await sendDev(ada, { left: 1 });
  await couple.checkEnd(lost('Bora'), WON);
});

await story('tag: a touch makes the other one it, and nobody counts seconds outside the field', async () => {
  await start('tag');
  const [catcher, runner] = await couple.whoHas('chase');
  await waitUntil(runner, `${hasPart('flee')}&&${hasDone(4)}`);
  const { x, y, z } = await evaluate<{ x: number; y: number; z: number }>(
    runner,
    '({x:game.self.x,y:game.self.y,z:game.self.z})',
  );
  await couple.flyTo(catcher, [x + 2, y, z]);
  await waitUntil(catcher, hasPart('flee'));
  await waitUntil(runner, hasPart('chase'));
  await waitUntil(runner, showsToast(en.joint.caughtYou));
  await couple.flyTo(catcher, [x + 260, y + 20, z]);
  await waitUntil(catcher, hasPart('outside'));
  await sendDev(ada, { left: 1 });
  // the one who was caught first has been free for longer
  const [winner, loser] = catcher === ada ? ([1, 0] as const) : ([0, 1] as const);
  const ends: [string, string] = ['', ''];
  ends[winner] = WON;
  ends[loser] = lost(winner ? 'Bora' : 'Ada');
  await couple.checkEnd(...ends);
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
